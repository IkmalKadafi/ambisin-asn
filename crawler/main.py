"""
AMBISINASN - Daily Crawler, Discovery, Sanitizer, Quality Gate & 3-Source Deduplicator
Fitur lengkap:
1. Auto-Discovery (`type: "tag_index"`) + Direct Article (`type: "article"`)
2. Incremental Crawl (`crawl_logs.json` via ETag / Last-Modified / Content SHA-256 + Auto-Pause 3x gagal)
3. Raw Text Snapshot (`raw_cache/`) & `--replay-from` untuk debug tanpa crawl ulang
4. Sanitasi HTML anti-XSS & Automated Quality Gate (5 opsi unik, cek missing gambar, bobot TKP 1-5, konflik kunci-pembahasan)
5. Deduplikasi 2 Lapis (SHA-256 + TF-IDF Cosine >= 0.80) terhadap 3 SUMBER sekaligus:
   - Supabase `public.questions` (Bank Soal Live)
   - Supabase `public.question_staging` (Antrean Review Cloud)
   - Google Sheets `Staging_Review` (Antrean Review Spreadsheet)
   + Intra-batch dedup!
6. Strict Append-Only Output ke Supabase `question_staging` (ignore-duplicates) & Google Sheets `Staging_Review`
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

USER_AGENT = "Mozilla/5.0 (compatible; AmbisinASN-EduBot/1.0)"
VISUAL_KEYWORDS = (
    "gambar di bawah",
    "gambar di atas",
    "perhatikan gambar",
    "tabel berikut",
    "diagram berikut",
    "pola gambar",
)


def sanitize_plain_text(value: str) -> str:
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


def fetch_supabase_table_for_dedup(table_name: str, extra_filter: str = "") -> list[dict]:
    """Tarik seluruh baris dari tabel Supabase menggunakan Range pagination (bebas limit 1000 baris)."""
    supa_url = os.getenv("SUPABASE_URL", "").rstrip("/")
    supa_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    if not supa_url or not supa_key:
        return []

    all_rows: list[dict] = []
    page_size = 1000
    offset = 0

    try:
        while offset < 50000:
            query = f"select=id,hash_teks,pertanyaan&order=created_at.asc{extra_filter}"
            resp = requests.get(
                f"{supa_url}/rest/v1/{table_name}?{query}",
                headers={
                    "apikey": supa_key,
                    "Authorization": f"Bearer {supa_key}",
                    "Range": f"{offset}-{offset + page_size - 1}",
                },
                timeout=20,
            )
            if resp.status_code == 416:
                break
            resp.raise_for_status()
            batch = resp.json()
            if not isinstance(batch, list) or not batch:
                break
            all_rows.extend(batch)
            if len(batch) < page_size:
                break
            offset += page_size

        print(f"[OK] Menarik {len(all_rows)} baris dari Supabase `{table_name}` untuk deduplikasi.")
        return all_rows
    except requests.RequestException as exc:
        print(f"[WARN] Gagal menarik `{table_name}` dari Supabase: {exc}")
        return all_rows


def fetch_existing_from_supabase() -> list[dict]:
    return (
        fetch_supabase_table_for_dedup("questions", "&is_active=eq.true")
        + fetch_supabase_table_for_dedup("question_staging")
    )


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
                    "id": f"sheet_row_{idx}",
                    "hash_teks": r[1].strip() if len(r) > 1 else "",
                    "pertanyaan": r[8].strip(),
                })
        print(f"[OK] Menarik {len(items)} soal dari Google Sheets `Staging_Review` untuk deduplikasi.")
        return items
    except Exception as exc:
        print(f"[WARN] Gagal menarik Staging_Review: {exc}")
        return []


def discover_article_urls(source: dict, logs: dict) -> list[str]:
    """Temukan artikel soal CPNS baru dari halaman tag/index terbuka yang belum pernah di-crawl."""
    index_url = source["url"]
    link_re = re.compile(source["link_pattern"], re.IGNORECASE)
    kw_re = re.compile(source.get("keyword_pattern", "soal"), re.IGNORECASE)
    max_new = int(source.get("max_new_articles_per_run", 3))

    try:
        resp = requests.get(index_url, headers={"User-Agent": USER_AGENT}, timeout=25)
        resp.raise_for_status()
    except requests.RequestException as exc:
        print(f"[ERROR] Gagal fetch index {index_url}: {exc}")
        return []

    raw_links = re.findall(r'href=["\'](https?://[^"\']+)["\']', resp.text, flags=re.IGNORECASE)
    candidates: list[str] = []
    seen = set()
    for link in raw_links:
        clean_link = link.split("#")[0].split("?")[0]
        if clean_link in seen:
            continue
        if link_re.fullmatch(clean_link) and kw_re.search(clean_link):
            seen.add(clean_link)
            entry = logs.get(clean_link, {})
            if entry.get("last_success_at") or entry.get("status") == "PAUSED":
                continue
            candidates.append(clean_link)
            if len(candidates) >= max_new:
                break

    print(f"[DISCOVER] {source['name']}: ditemukan {len(candidates)} artikel baru untuk diproses.")
    return candidates


def fetch_incremental(url: str, frequency: str, logs: dict, snapshot_dir: Path) -> str | None:
    entry = logs.get(url, {"consecutive_failures": 0})

    if entry.get("status") == "PAUSED":
        print(f"[SKIP] {url} berstatus PAUSED (3x gagal berturut-turut).")
        return None

    if frequency == "ONCE" and entry.get("last_success_at"):
        print(f"[SKIP] {url} sudah pernah sukses di-crawl (ONCE).")
        return None

    headers = {"User-Agent": USER_AGENT}
    if entry.get("etag"):
        headers["If-None-Match"] = entry["etag"]
    if entry.get("last_modified"):
        headers["If-Modified-Since"] = entry["last_modified"]

    # Muat seluruh halaman artikel sekaligus untuk portal berita ber-halaman (Kompas ?page=all, Detik ?single=1)
    fetch_url = url
    if "kompas.com" in url and "page=all" not in url:
        fetch_url = f"{url}?page=all"
    elif "detik.com" in url and "single=1" not in url:
        fetch_url = f"{url}?single=1"

    try:
        resp = requests.get(fetch_url, headers=headers, timeout=25)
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
        print(f"[ERROR] Gagal fetch {fetch_url} ({failures}/3): {exc}")
        return None

    soup = BeautifulSoup(resp.text, "html.parser")
    # Prioritaskan kontainer isi artikel utama agar tidak terpotong menu navigasi/sidebar (misal Kompas .read__content)
    article_node = (
        soup.select_one(".read__content")
        or soup.select_one(".detail__body-text")
        or soup.select_one("article")
        or soup.select_one("main")
        or soup
    )
    for tag in article_node(["script", "style", "nav", "footer", "header", "aside", "noscript", "form", "iframe"]):
        tag.decompose()
    main_text = article_node.get_text(separator="\n", strip=True)
    print(f"[FETCH] {url} -> {len(main_text)} karakter konten artikel bersih.")

    content_hash = hashlib.sha256(main_text.encode("utf-8")).hexdigest()
    if entry.get("content_hash") == content_hash:
        print(f"[SKIP HASH] Konten utama {url} tidak berubah.")
        return None

    slug = hashlib.md5(url.encode("utf-8")).hexdigest()[:12]
    snapshot_dir.mkdir(parents=True, exist_ok=True)
    (snapshot_dir / f"{slug}.txt").write_text(f"SOURCE_URL: {url}\n\n{main_text}", encoding="utf-8")

    logs[url] = {
        "etag": resp.headers.get("ETag"),
        "last_modified": resp.headers.get("Last-Modified"),
        "content_hash": content_hash,
        "consecutive_failures": 0,
        "status": "ACTIVE",
        "last_success_at": datetime.now(timezone.utc).isoformat(),
    }
    return main_text


def sanitize_and_validate_item(item: dict, source_url: str = "") -> tuple[bool, str, dict]:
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
        "source_url": source_url,
    }
    return True, status, cleaned_item


def check_duplicates(new_items: list[dict], existing_questions: list[dict]) -> list[dict]:
    """Deduplikasi 2 lapis: SHA-256 identik + TF-IDF Cosine >= 0.80 (lintas 3 sumber & intra-batch)."""
    existing_hashes = {q["hash_teks"] for q in existing_questions if q.get("hash_teks")}
    corpus_refs: list[tuple[str, str]] = []
    for q in existing_questions:
        norm = normalize_for_dedup(q.get("pertanyaan") or "")
        if norm:
            corpus_refs.append((str(q.get("id", "live")), norm))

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
        sims = cosine_similarity(tfidf_matrix[row_idx : row_idx + 1], tfidf_matrix[:row_idx])[0]
        max_idx = int(sims.argmax())
        max_sim = float(sims[max_idx])
        if max_sim >= 0.80:
            ref_id = corpus_refs[max_idx][0] if max_idx < n_existing else f"batch#{max_idx - n_existing + 1}"
            if item["status"] == "PENDING":
                item["status"] = "DUPLICATE_SUSPECT"
            item["similar_to_id"] = f"{ref_id} ({max_sim:.0%})"

    return unique_new


def format_with_gemini_batches(raw_text: str) -> tuple[list[dict], bool]:
    """Ekstrak soal via Gemini API (model utama gemini-3.5-flash-lite + fallback otomatis). Mengembalikan (items, api_ok)."""
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        print("[WARN] GEMINI_API_KEY tidak tersedia; melewati ekstraksi AI.")
        return [], False

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    env_model = (os.getenv("GEMINI_MODEL") or "").strip()
    candidate_models = [m for m in [env_model, "gemini-3.5-flash-lite", "gemini-2.5-flash-lite", "gemini-2.0-flash"] if m]
    active_model = candidate_models[0]

    chunks = [raw_text[i : i + 12000] for i in range(0, min(len(raw_text), 36000), 12000)]
    all_parsed: list[dict] = []
    any_success = False

    for idx, chunk in enumerate(chunks, start=1):
        prompt = (
            "Kamu adalah kurator soal CAT BKN CPNS profesional. Ekstrak seluruh soal pilihan ganda CPNS yang lengkap "
            "dari teks artikel berikut ke dalam JSON array murni.\n"
            "Aturan ketat setiap objek JSON:\n"
            "- tahap: 'SKD' atau 'SKB'\n"
            "- kategori: 'TWK', 'TIU', 'TKP' (untuk SKD), atau nama jabatan ('Pranata Komputer'|'Analis Kebijakan'|'Auditor'|'Tenaga Kesehatan'|'Guru / Pendidik'|'Analis Hukum') untuk SKB\n"
            "- sub_kategori: gunakan nama standar bila cocok (TWK: 'Pilar Negara'|'Nasionalisme'|'Bela Negara'|'Integritas'|'Bahasa Indonesia'; TIU: 'Analogi Verbal'|'Silogisme'|'Penalaran Analitis'|'Deret Angka'|'Perbandingan Kuantitatif'|'Figural Serial'; TKP: 'Pelayanan Publik'|'Profesionalisme'|'Jejaring Kerja'|'TIK'|'Sosial Budaya'|'Anti-Radikalisme')\n"
            "- kesulitan: 'Mudah' | 'Sedang' | 'Sulit'\n"
            "- tahun_edisi: angka tahun (default 2026)\n"
            "- target_instansi: kosong '' jika umum, atau nama instansi spesifik jika khusus instansi tertentu\n"
            "- pertanyaan: teks soal bersih tanpa nomor urut\n"
            "- opsi_json: array tepat 5 objek [{'id':'a','text':'...'}, ..., {'id':'e','text':'...'}]\n"
            "- kunci_atau_bobot: {'kunci':'b'} untuk TWK/TIU/SKB, atau bobot unik 1..5 {'a':5,'b':3,'c':4,'d':1,'e':2} untuk TKP\n"
            "- pembahasan: penjelasan logis dan ringkas (jika artikel hanya menulis kunci tanpa pembahasan panjang, buatkan pembahasan akademis yang jelas dan akurat)\n"
            "- quality_score: skor kualitas 0-100\n"
            "- key_explanation_conflict: boolean (true jika kunci bertentangan dengan pembahasan)\n"
            "Jika tidak ada soal valid di teks, balas [].\n\nTEKS ARTIKEL:\n"
            + chunk
        )

        chunk_done = False
        for model_name in candidate_models[candidate_models.index(active_model) :]:
            for attempt in range(3):
                try:
                    resp = client.models.generate_content(
                        model=model_name,
                        contents=prompt,
                        config=types.GenerateContentConfig(response_mime_type="application/json"),
                    )
                    active_model = model_name
                    cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", (resp.text or "").strip())
                    parsed = json.loads(cleaned)
                    if isinstance(parsed, list):
                        print(f"[AI:{model_name}] Chunk {idx}/{len(chunks)} mengekstrak {len(parsed)} kandidat soal.")
                        all_parsed.extend(parsed)
                    any_success = True
                    chunk_done = True
                    break
                except Exception as exc:
                    err_str = str(exc)
                    if "404" in err_str or "NOT_FOUND" in err_str:
                        print(f"[WARN] Model {model_name} tidak tersedia (404), beralih ke model fallback...")
                        break
                    wait_sec = 6 * (attempt + 1)
                    print(f"[WARN] Gemini ({model_name}) chunk {idx} gagal ({attempt + 1}/3): {exc}. Menunggu {wait_sec}d...")
                    time.sleep(wait_sec)
            if chunk_done:
                break

        time.sleep(3)

    return all_parsed, any_success


def push_to_supabase_staging(items: list[dict]) -> None:
    """Strict Append-Only ke tabel Supabase `question_staging` (resolution=ignore-duplicates)."""
    if not items:
        return

    supa_url = os.getenv("SUPABASE_URL", "").rstrip("/")
    supa_key = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
    if not supa_url or not supa_key:
        print("[INFO] SUPABASE_URL/SERVICE_ROLE_KEY tidak diset; lewati upload ke Supabase question_staging.")
        return

    payloads = [
        {
            "status": it.get("status", "PENDING"),
            "hash_teks": it["hash_teks"],
            "tahap": it.get("tahap", "SKD"),
            "kategori": it.get("kategori", ""),
            "sub_kategori": it.get("sub_kategori", "Umum"),
            "kesulitan": it.get("kesulitan", "Sedang"),
            "tahun_edisi": int(it.get("tahun_edisi", 2026)),
            "target_instansi": it.get("target_instansi") or None,
            "pertanyaan": it["pertanyaan"],
            "gambar_url": it.get("gambar_url") or None,
            "opsi_json": it["opsi_json"],
            "kunci_atau_bobot_json": it["kunci_atau_bobot"],
            "pembahasan": it["pembahasan"],
            "quality_score": int(it.get("quality_score", 80)),
            "similar_to_id": it.get("similar_to_id") or None,
            "source_url": it.get("source_url") or None,
        }
        for it in items
    ]

    try:
        resp = requests.post(
            f"{supa_url}/rest/v1/question_staging?on_conflict=hash_teks",
            headers={
                "apikey": supa_key,
                "Authorization": f"Bearer {supa_key}",
                "Content-Type": "application/json",
                "Prefer": "resolution=ignore-duplicates,return=minimal",
            },
            json=payloads,
            timeout=25,
        )
        resp.raise_for_status()
        print(f"[OK] {len(payloads)} soal baru masuk ke Supabase `question_staging` (Strict Append-Only).")
    except requests.RequestException as exc:
        print(f"[ERROR] Gagal menulis ke Supabase question_staging: {exc}")


def push_to_google_sheets(items: list[dict]) -> None:
    if not items:
        return

    sa_json = os.getenv("GOOGLE_SERVICE_ACCOUNT_JSON")
    sheet_id = os.getenv("GOOGLE_SHEET_ID")
    if not sa_json or not sheet_id:
        print("[INFO] Google Sheets belum dikonfigurasi; menggunakan Supabase `question_staging` sebagai panel review.")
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
            it.get("source_url", ""),
        ]
        for it in items
    ]
    ws.append_rows(rows, value_input_option="RAW")
    print(f"[OK] {len(rows)} soal juga dikirim ke Google Sheets `Staging_Review`.")


def main() -> None:
    parser = argparse.ArgumentParser(description="AmbisinASN Daily Question Crawler & Cleaner")
    parser.add_argument("--dry-run", action="store_true", help="Simpan hasil ke dry_run_output.json tanpa upload")
    parser.add_argument("--replay-from", type=str, default=None, help="Proses ulang file teks mentah dari snapshot")
    args = parser.parse_args()

    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    snapshot_dir = RAW_CACHE_DIR / today_str
    raw_documents: list[tuple[str, str]] = []

    logs = load_json(CRAWL_LOGS_FILE, {}) if not args.replay_from else {}
    if args.replay_from:
        replay_dir = Path(args.replay_from)
        for txt_file in sorted(replay_dir.glob("*.txt")):
            raw_documents.append((str(txt_file), txt_file.read_text(encoding="utf-8")))
        print(f"[REPLAY] Memuat {len(raw_documents)} dokumen mentah dari {replay_dir}")
    else:
        sources = load_json(SOURCES_FILE, [])
        for src in sources:
            if not src.get("enabled"):
                continue

            if src.get("type") == "tag_index":
                discovered = discover_article_urls(src, logs)
                for art_url in discovered:
                    text = fetch_incremental(art_url, "ONCE", logs, snapshot_dir)
                    if text:
                        raw_documents.append((art_url, text))
                    time.sleep(2)
            else:
                art_url = src["url"]
                text = fetch_incremental(art_url, src.get("frequency", "DAILY"), logs, snapshot_dir)
                if text:
                    raw_documents.append((art_url, text))
                time.sleep(2)

    validated_items: list[dict] = []
    rejected_stats: dict[str, int] = {}
    for src_url, raw_text in raw_documents:
        extracted, ai_ok = format_with_gemini_batches(raw_text)
        # Jika AI gagal total (misal 404/429), batalkan penandaan selesai di crawl_logs agar dicoba ulang besok
        if not ai_ok and not args.replay_from and src_url in logs:
            logs.pop(src_url, None)
            continue
        for raw_item in extracted:
            ok, reason, clean_item = sanitize_and_validate_item(raw_item, source_url=src_url)
            if ok:
                validated_items.append(clean_item)
            else:
                rejected_stats[reason] = rejected_stats.get(reason, 0) + 1

    if not args.replay_from:
        save_json(CRAWL_LOGS_FILE, logs)
    if rejected_stats:
        print(f"[QUALITY GATE] Ringkasan ditolak: {rejected_stats}")

    existing_questions = fetch_existing_from_supabase() + fetch_existing_from_staging_sheet()
    final_items = check_duplicates(validated_items, existing_questions)
    print(f"[SUMMARY] Total dokumen diproses: {len(raw_documents)} | Soal baru lolos Quality Gate & Dedup: {len(final_items)}")

    if args.dry_run:
        save_json(DRY_RUN_OUTPUT, final_items)
        print(f"[DRY-RUN] {len(final_items)} soal valid tersimpan di {DRY_RUN_OUTPUT}")
    else:
        push_to_supabase_staging(final_items)
        push_to_google_sheets(final_items)


if __name__ == "__main__":
    main()
