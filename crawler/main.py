"""
AMBISINASN - Daily Crawler, Sanitizer, Quality Gate & 2-Layer Deduplicator
Fitur sesuai PRD:
1. Incremental Crawl (`crawl_logs.json` via ETag / Last-Modified / Content SHA-256 + Auto-Pause 3x gagal)
2. Raw Text Snapshot (`raw_cache/`) & `--replay-from` untuk debug tanpa crawl ulang
3. Sanitasi HTML & Automated Quality Gate (5 opsi unik, deteksi missing gambar, TKP 1-5, konflik kunci-pembahasan)
4. Deduplikasi 2 Lapis terhadap Bank Soal Live Supabase (SHA-256 + TF-IDF Cosine Similarity >= 0.80)
5. Batch AI Formatter dengan retry backoff (Gemini Free Tier) -> Push ke Google Sheets `Staging_Review`
"""

import argparse
import hashlib
import html
import json
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests
from bs4 import BeautifulSoup
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

BASE_DIR = Path(__file__).parent
SOURCES_FILE = BASE_DIR / "sources.json"
CRAWL_LOGS_FILE = BASE_DIR / "crawl_logs.json"
DRY_RUN_OUTPUT = BASE_DIR / "dry_run_output.json"
RAW_CACHE_DIR = BASE_DIR / "raw_cache"

VISUAL_KEYWORDS = (
    "gambar di bawah",
    "gambar di atas",
    "perhatikan gambar",
    "tabel berikut",
    "diagram berikut",
    "pola gambar",
)


def sanitize_plain_text(value: str) -> str:
    """Bersihkan seluruh tag HTML berbahaya dan normalisasi entitas untuk mencegah XSS."""
    if not value:
        return ""
    soup = BeautifulSoup(str(value), "html.parser")
    for bad in soup(["script", "style", "iframe", "object", "embed"]):
        bad.decompose()
    cleaned = html.unescape(soup.get_text(separator=" ", strip=True))
    return re.sub(r"\s+", " ", cleaned).strip()


def normalize_for_dedup(text: str) -> str:
    text = sanitize_plain_text(text)
    text = re.sub(r"^\s*\d+[\.\)]\s*", "", text)
    return re.sub(r"[^a-z0-9\s]", " ", text.lower()).strip()


def compute_sha256(text: str) -> str:
    norm = re.sub(r"\s+", " ", normalize_for_dedup(text))
    return hashlib.sha256(norm.encode("utf-8")).hexdigest()


def load_json(path: Path, default: Any) -> Any:
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return default


def save_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")


def fetch_existing_from_supabase() -> list[dict]:
    """Tarik seluruh soal aktif dari Supabase menggunakan Range pagination (mengatasi limit default 1000 baris PostgREST)."""
    supa_url = os.getenv("SUPABASE_URL", "").rstrip("/")
    supa_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    if not supa_url or not supa_key:
        print("[INFO] SUPABASE_URL/SERVICE_ROLE_KEY tidak diset; deduplikasi hanya terhadap batch saat ini.")
        return []

    all_rows: list[dict] = []
    page_size = 1000
    offset = 0

    try:
        while offset < 50000:
            resp = requests.get(
                f"{supa_url}/rest/v1/questions?select=id,hash_teks,pertanyaan&is_active=eq.true&order=created_at.asc",
                headers={
                    "apikey": supa_key,
                    "Authorization": f"Bearer {supa_key}",
                    "Range": f"{offset}-{offset + page_size - 1}",
                },
                timeout=20,
            )
            if resp.status_code == 416:  # Range Not Satisfiable = habis
                break
            resp.raise_for_status()
            batch = resp.json()
            if not isinstance(batch, list) or not batch:
                break
            all_rows.extend(batch)
            if len(batch) < page_size:
                break
            offset += page_size

        print(f"[OK] Berhasil menarik {len(all_rows)} soal aktif dari Supabase untuk acuan deduplikasi.")
        return all_rows
    except requests.RequestException as exc:
        print(f"[WARN] Gagal menarik bank soal Supabase: {exc}")
        return all_rows


def fetch_existing_from_staging_sheet() -> list[dict]:
    """Tarik hash_teks & pertanyaan yang sudah ada di Google Sheets Staging_Review agar tidak pernah di-insert ganda."""
    sa_json = os.getenv("GOOGLE_SERVICE_ACCOUNT_JSON")
    sheet_id = os.getenv("GOOGLE_SHEET_ID")
    if not sa_json or not sheet_id:
        return []

    try:
        import gspread
        from google.oauth2.service_account import Credentials

        creds = Credentials.from_service_account_info(
            json.loads(sa_json),
            scopes=["https://www.googleapis.com/auth/spreadsheets.readonly"],
        )
        ws = gspread.authorize(creds).open_by_key(sheet_id).worksheet("Staging_Review")
        rows = ws.get_all_values()
        items = []
        for idx, r in enumerate(rows[1:], start=2):
            if len(r) >= 9 and r[8].strip():
                items.append({
                    "id": f"staging_row_{idx}",
                    "hash_teks": r[1].strip() if len(r) > 1 else "",
                    "pertanyaan": r[8].strip(),
                })
        print(f"[OK] Berhasil menarik {len(items)} soal dari Staging_Review untuk acuan deduplikasi.")
        return items
    except Exception as exc:
        print(f"[WARN] Gagal menarik Staging_Review: {exc}")
        return []


def fetch_incremental(source: dict, logs: dict, snapshot_dir: Path) -> str | None:
    url = source["url"]
    entry = logs.get(url, {"consecutive_failures": 0})

    if entry.get("status") == "PAUSED":
        print(f"[SKIP] {url} berstatus PAUSED karena 3x gagal berturut-turut.")
        return None

    if source.get("frequency") == "ONCE" and entry.get("last_success_at"):
        print(f"[SKIP] {url} dilewati karena frequency=ONCE dan sudah pernah sukses.")
        return None

    headers = {"User-Agent": "AmbisinASN-EducationalBot/1.0"}
    if entry.get("etag"):
        headers["If-None-Match"] = entry["etag"]
    if entry.get("last_modified"):
        headers["If-Modified-Since"] = entry["last_modified"]

    try:
        resp = requests.get(url, headers=headers, timeout=25)
        if resp.status_code == 304:
            print(f"[SKIP 304] {url} belum berubah.")
            return None
        resp.raise_for_status()
    except requests.RequestException as exc:
        failures = entry.get("consecutive_failures", 0) + 1
        entry["consecutive_failures"] = failures
        entry["last_error"] = str(exc)
        if failures >= 3:
            entry["status"] = "PAUSED"
        logs[url] = entry
        print(f"[ERROR] Gagal fetch {url} ({failures}/3): {exc}")
        return None

    soup = BeautifulSoup(resp.text, "html.parser")
    for tag in soup(["script", "style", "nav", "footer", "header", "aside", "noscript"]):
        tag.decompose()
    main_text = soup.get_text(separator="\n", strip=True)

    content_hash = hashlib.sha256(main_text.encode("utf-8")).hexdigest()
    if entry.get("content_hash") == content_hash:
        print(f"[SKIP HASH] Konten utama {url} tidak berubah.")
        return None

    # Simpan snapshot mentah untuk fitur Replay Debug (PRD 5.5)
    slug = hashlib.md5(url.encode("utf-8")).hexdigest()[:12]
    snapshot_dir.mkdir(parents=True, exist_ok=True)
    (snapshot_dir / f"{slug}.txt").write_text(main_text, encoding="utf-8")

    logs[url] = {
        "etag": resp.headers.get("ETag"),
        "last_modified": resp.headers.get("Last-Modified"),
        "content_hash": content_hash,
        "consecutive_failures": 0,
        "status": "ACTIVE",
        "last_success_at": datetime.now(timezone.utc).isoformat(),
    }
    return main_text


def sanitize_and_validate_item(item: dict) -> tuple[bool, str, dict]:
    """Sanitasi teks & jalankan Quality Gate berlapis sesuai PRD 5.2."""
    pertanyaan = sanitize_plain_text(item.get("pertanyaan", ""))
    pembahasan = sanitize_plain_text(item.get("pembahasan", ""))
    tahap = sanitize_plain_text(item.get("tahap", "SKD")).upper()
    if tahap not in ("SKD", "SKB"):
        tahap = "SKD"

    kategori_raw = sanitize_plain_text(item.get("kategori", ""))
    kategori = kategori_raw.upper() if tahap == "SKD" else kategori_raw
    sub_kategori = sanitize_plain_text(item.get("sub_kategori", "Umum")) or "Umum"
    kesulitan = sanitize_plain_text(item.get("kesulitan", "Sedang")).capitalize()
    if kesulitan not in ("Mudah", "Sedang", "Sulit"):
        kesulitan = "Sedang"

    raw_opsi = item.get("opsi_json") or []
    opsi_clean = []
    seen_texts = set()
    if isinstance(raw_opsi, list):
        for o in raw_opsi:
            oid = str(o.get("id", "")).strip().lower()
            otxt = sanitize_plain_text(o.get("text", ""))
            if oid in ("a", "b", "c", "d", "e") and otxt and otxt.lower() not in seen_texts:
                seen_texts.add(otxt.lower())
                opsi_clean.append({"id": oid, "text": otxt})

    if len(pertanyaan) < 15 or not pembahasan or not kategori:
        return False, "REJECTED_INCOMPLETE", item
    if len(opsi_clean) != 5:
        return False, "REJECTED_INVALID_OPTIONS", item

    gambar_url = (item.get("gambar_url") or "").strip() or None
    if gambar_url:
        lower_url = gambar_url.lower()
        is_safe_https = lower_url.startswith("https://")
        is_safe_svg = lower_url.startswith("data:image/svg+xml") and not re.search(
            r"<script|on\w+\s*=|javascript:|<foreignobject", lower_url
        )
        if not (is_safe_https or is_safe_svg):
            gambar_url = None
    if any(kw in pertanyaan.lower() for kw in VISUAL_KEYWORDS) and not gambar_url:
        return False, "REJECTED_MISSING_ASSET", item

    kunci = item.get("kunci_atau_bobot") or {}
    if kategori == "TKP":
        try:
            weights = sorted([int(kunci.get(k, 0)) for k in ("a", "b", "c", "d", "e")])
        except (TypeError, ValueError):
            weights = []
        if weights != [1, 2, 3, 4, 5]:
            return False, "CONFLICT_TKP_WEIGHTS", item
        kunci_clean = {k: int(kunci[k]) for k in ("a", "b", "c", "d", "e")}
    else:
        ans = str(kunci.get("kunci", "")).strip().lower()
        if ans not in ("a", "b", "c", "d", "e"):
            return False, "CONFLICT_MISSING_KEY", item
        kunci_clean = {"kunci": ans}

    quality_score = int(item.get("quality_score") or 80)
    if item.get("key_explanation_conflict"):
        status = "CONFLICT_KEY_EXPLANATION"
    elif quality_score < 70:
        status = "LOW_QUALITY"
    else:
        status = "PENDING"

    cleaned_item = {
        "status": status,
        "tahap": tahap,
        "kategori": kategori,
        "sub_kategori": sub_kategori,
        "kesulitan": kesulitan,
        "tahun_edisi": int(item.get("tahun_edisi") or 2026),
        "target_instansi": sanitize_plain_text(item.get("target_instansi", "")) or "",
        "pertanyaan": pertanyaan,
        "gambar_url": gambar_url or "",
        "opsi_json": opsi_clean,
        "kunci_atau_bobot": kunci_clean,
        "pembahasan": pembahasan,
        "quality_score": quality_score,
    }
    return True, status, cleaned_item


def check_duplicates(new_items: list[dict], existing_questions: list[dict]) -> list[dict]:
    """Deduplikasi 2 lapis: SHA-256 identik + TF-IDF Cosine Similarity >= 0.80 (terhadap Supabase & antar-batch baru)."""
    existing_hashes = {q["hash_teks"] for q in existing_questions if q.get("hash_teks")}

    # Pastikan indeks corpus selalu 1:1 dengan ID soal (mencegah bug IndexError / salah ID)
    corpus_refs: list[tuple[str, str]] = []
    for q in existing_questions:
        norm = normalize_for_dedup(q.get("pertanyaan") or "")
        if norm:
            corpus_refs.append((str(q.get("id", "live")), norm))

    # 1. Filter SHA-256 identik terlebih dahulu
    unique_new: list[dict] = []
    for item in new_items:
        h = compute_sha256(item["pertanyaan"])
        if h in existing_hashes:
            continue
        item["hash_teks"] = h
        item["similar_to_id"] = ""
        existing_hashes.add(h)
        unique_new.append(item)

    if not unique_new:
        return []

    # 2. Gabungkan corpus existing + batch baru untuk deteksi near-duplicate baik lintas-DB maupun intra-batch
    new_norms = [normalize_for_dedup(it["pertanyaan"]) for it in unique_new]
    all_docs = [text for _, text in corpus_refs] + new_norms
    n_existing = len(corpus_refs)

    try:
        vectorizer = TfidfVectorizer()
        tfidf_matrix = vectorizer.fit_transform(all_docs)
    except ValueError:
        return unique_new

    for i, item in enumerate(unique_new):
        row_idx = n_existing + i
        if row_idx == 0:
            continue
        # Bandingkan terhadap seluruh soal existing + soal baru yang sudah diproses sebelumnya di batch ini
        sims = cosine_similarity(tfidf_matrix[row_idx : row_idx + 1], tfidf_matrix[:row_idx])[0]
        max_idx = int(sims.argmax())
        max_sim = float(sims[max_idx])
        if max_sim >= 0.80:
            ref_id = corpus_refs[max_idx][0] if max_idx < n_existing else f"batch#{max_idx - n_existing + 1}"
            if item["status"] == "PENDING":
                item["status"] = "DUPLICATE_SUSPECT"
            item["similar_to_id"] = f"{ref_id} ({max_sim:.0%})"

    return unique_new


def format_with_gemini_batches(raw_text: str) -> list[dict]:
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        print("[WARN] GEMINI_API_KEY tidak tersedia; melewati ekstraksi AI.")
        return []

    from google import genai

    client = genai.Client(api_key=api_key)
    chunks = [raw_text[i : i + 9000] for i in range(0, min(len(raw_text), 27000), 9000)]
    all_parsed: list[dict] = []

    for chunk in chunks:
        prompt = (
            "Kamu adalah kurator soal CAT BKN CPNS profesional. Ekstrak seluruh soal pilihan ganda CPNS yang lengkap "
            "dari teks berikut ke dalam JSON array murni.\n"
            "Aturan ketat setiap objek JSON:\n"
            "- tahap: 'SKD' atau 'SKB'\n"
            "- kategori: 'TWK', 'TIU', 'TKP' (untuk SKD), atau nama jabatan seperti 'Pranata Komputer'/'Analis Kebijakan'/'Auditor' (untuk SKB)\n"
            "- sub_kategori: topik spesifik soal\n"
            "- kesulitan: 'Mudah' | 'Sedang' | 'Sulit'\n"
            "- tahun_edisi: angka tahun (default 2026)\n"
            "- target_instansi: kosong '' jika umum, atau nama instansi spesifik jika soal khusus instansi tertentu\n"
            "- pertanyaan: teks soal bersih tanpa nomor urut\n"
            "- opsi_json: array tepat 5 objek [{'id':'a','text':'...'}, ..., {'id':'e','text':'...'}]\n"
            "- kunci_atau_bobot: {'kunci':'b'} untuk TWK/TIU/SKB, atau bobot unik 1..5 {'a':5,'b':3,'c':4,'d':1,'e':2} untuk TKP\n"
            "- pembahasan: penjelasan logis dan ringkas\n"
            "- quality_score: skor kualitas 0-100 berdasarkan kelengkapan & kejelasan soal\n"
            "- key_explanation_conflict: true jika kesimpulan pembahasan bertentangan dengan kunci jawaban, selain itu false\n"
            "Balas HANYA JSON array valid tanpa markdown tambahan.\n\nTEKS SUMBER:\n" + chunk
        )

        for attempt in range(3):
            try:
                resp = client.models.generate_content(model="gemini-2.5-flash", contents=prompt)
                cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", (resp.text or "").strip())
                parsed = json.loads(cleaned)
                if isinstance(parsed, list):
                    all_parsed.extend(parsed)
                break
            except Exception as exc:
                wait_sec = 5 * (attempt + 1)
                print(f"[WARN] Gemini batch gagal (percobaan {attempt + 1}/3): {exc}. Menunggu {wait_sec}d...")
                time.sleep(wait_sec)

        time.sleep(3)

    return all_parsed


def push_to_google_sheets(items: list[dict]) -> None:
    if not items:
        print("[INFO] Tidak ada soal baru untuk dikirim ke Staging_Review.")
        return

    sa_json = os.getenv("GOOGLE_SERVICE_ACCOUNT_JSON")
    sheet_id = os.getenv("GOOGLE_SHEET_ID")
    if not sa_json or not sheet_id:
        print("[WARN] GOOGLE_SERVICE_ACCOUNT_JSON / GOOGLE_SHEET_ID belum diset; lewati upload Sheets.")
        return

    import gspread
    from google.oauth2.service_account import Credentials

    creds = Credentials.from_service_account_info(
        json.loads(sa_json),
        scopes=["https://www.googleapis.com/auth/spreadsheets"],
    )
    ws = gspread.authorize(creds).open_by_key(sheet_id).worksheet("Staging_Review")
    rows = [
        [
            it.get("status", "PENDING"),
            it.get("hash_teks", ""),
            it.get("tahap", "SKD"),
            it.get("kategori", ""),
            it.get("sub_kategori", "Umum"),
            it.get("kesulitan", "Sedang"),
            it.get("tahun_edisi", 2026),
            it.get("target_instansi", ""),
            it.get("pertanyaan", ""),
            it.get("gambar_url", ""),
            json.dumps(it.get("opsi_json", []), ensure_ascii=False),
            json.dumps(it.get("kunci_atau_bobot", {}), ensure_ascii=False),
            it.get("pembahasan", ""),
            it.get("quality_score", 80),
            it.get("similar_to_id", ""),
            "",
        ]
        for it in items
    ]
    ws.append_rows(rows, value_input_option="RAW")
    print(f"[OK] {len(rows)} soal berhasil ditulis ke Google Sheets Staging_Review.")


def main() -> None:
    parser = argparse.ArgumentParser(description="AmbisinASN Daily Question Crawler & Cleaner")
    parser.add_argument("--dry-run", action="store_true", help="Simpan hasil ke dry_run_output.json tanpa upload ke Sheets")
    parser.add_argument("--replay-from", type=str, default=None, help="Proses ulang file teks mentah dari folder snapshot tanpa crawl ke internet")
    args = parser.parse_args()

    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    snapshot_dir = RAW_CACHE_DIR / today_str
    raw_documents: list[str] = []

    if args.replay_from:
        replay_dir = Path(args.replay_from)
        for txt_file in sorted(replay_dir.glob("*.txt")):
            raw_documents.append(txt_file.read_text(encoding="utf-8"))
        print(f"[REPLAY] Memuat {len(raw_documents)} dokumen mentah dari {replay_dir}")
    else:
        sources = load_json(SOURCES_FILE, [])
        logs = load_json(CRAWL_LOGS_FILE, {})
        for src in sources:
            if not src.get("enabled"):
                continue
            text = fetch_incremental(src, logs, snapshot_dir)
            if text:
                raw_documents.append(text)
            time.sleep(2)
        save_json(CRAWL_LOGS_FILE, logs)

    validated_items: list[dict] = []
    for raw_text in raw_documents:
        extracted = format_with_gemini_batches(raw_text)
        for raw_item in extracted:
            ok, _status, clean_item = sanitize_and_validate_item(raw_item)
            if ok:
                validated_items.append(clean_item)

    # Gabungkan acuan deduplikasi dari 2 sumber: Bank Soal Live Supabase + Antrean Staging_Review (Strict Append-Only)
    existing_questions = fetch_existing_from_supabase() + fetch_existing_from_staging_sheet()
    final_items = check_duplicates(validated_items, existing_questions)

    if args.dry_run:
        save_json(DRY_RUN_OUTPUT, final_items)
        print(f"[DRY-RUN] {len(final_items)} soal valid tersimpan di {DRY_RUN_OUTPUT}")
    else:
        push_to_google_sheets(final_items)


if __name__ == "__main__":
    main()
