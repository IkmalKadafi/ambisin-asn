"""
AMBISINASN - High-Volume Gap-Driven Crawler, PDF Harvester, Cleaner & 3-Source Deduplicator
Fitur lengkap:
1. Gap-Driven Prioritization: baca jumlah soal aktif per kategori di Supabase, prioritaskan topik paling defisit (SKB / TWK / TIU / TKP)
2. Multi-Channel Harvester:
   - `tag_index` (multi-halaman dengan pagination + filter anti-berita `exclude_pattern` + auto-discovery link `.pdf`)
   - `article` (halaman latihan soal langsung)
   - `pdf_url` (ekstrak bank soal dari PDF publik via `pypdf` + auto-skip PDF hasil scan gambar)
   - `official_doc` (ekstrak PDF regulasi/modul resmi instansi -> generate soal HOTS tersitasi pasal)
3. High-Volume Harvest Budget (`MAX_DOCUMENTS_PER_RUN` default 28, `MAX_AI_CHUNKS_PER_RUN` default 70, `MAX_CHARS_PER_DOC` 60.000)
   agar setelah cleaning + Quality Gate + Dedup tetap menghasilkan puluhan hingga ratusan soal baru per eksekusi!
4. Pre-AI Question Density Check (lewati halaman berita tanpa soal sebelum memakai 1 token pun)
5. Source Yield Tracking & 7-Day Auto-Cooldown untuk sumber kering (3x berturut-turut yield 0)
6. Deduplikasi 2 Lapis (SHA-256 + TF-IDF Cosine >= 0.80) lintas 3 sumber + intra-batch + Strict Append-Only
"""

import argparse
import hashlib
import html
import io
import json
import os
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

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

MAX_DOCUMENTS_PER_RUN = int(os.getenv("MAX_DOCUMENTS_PER_RUN", "28"))
MAX_AI_CHUNKS_PER_RUN = int(os.getenv("MAX_AI_CHUNKS_PER_RUN", "70"))
MAX_CHARS_PER_DOC = int(os.getenv("MAX_CHARS_PER_DOC", "60000"))
CHUNK_SIZE = 12000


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
            query = f"select=id,hash_teks,pertanyaan,tahap,kategori&order=created_at.asc{extra_filter}"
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

        print(f"[OK] Menarik {len(all_rows)} baris dari Supabase `{table_name}` untuk deduplikasi & Gap Analyzer.")
        return all_rows
    except requests.RequestException as exc:
        print(f"[WARN] Gagal menarik `{table_name}` dari Supabase: {exc}")
        return all_rows


def compute_gap_priority_map(existing_live_rows: list[dict]) -> dict[str, int]:
    """Hitung jumlah soal aktif per bucket (SKB, TWK, TIU, TKP, SKD) untuk prioritas Gap-Driven."""
    counts = {"SKB": 0, "TWK": 0, "TIU": 0, "TKP": 0, "SKD": 0}
    for row in existing_live_rows:
        tahap = (row.get("tahap") or "").upper()
        kat = (row.get("kategori") or "").upper()
        if tahap == "SKB":
            counts["SKB"] += 1
        elif tahap == "SKD":
            counts["SKD"] += 1
            if kat in ("TWK", "TIU", "TKP"):
                counts[kat] += 1
    print(f"[GAP ANALYZER] Distribusi soal live saat ini: {counts} (prioritas dari jumlah terkecil).")
    return counts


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


def is_source_in_cooldown(source_name: str, logs: dict) -> bool:
    stats = logs.get("_source_stats", {}).get(source_name, {})
    cooldown_until = stats.get("cooldown_until")
    if not cooldown_until:
        return False
    try:
        dt = datetime.fromisoformat(cooldown_until)
        if dt > datetime.now(timezone.utc):
            print(f"[COOLDOWN] Melewati `{source_name}` hingga {cooldown_until} (3x yield 0 berturut-turut).")
            return True
    except ValueError:
        pass
    return False


def update_source_yield_stats(source_name: str, new_valid_count: int, logs: dict) -> None:
    all_stats = logs.setdefault("_source_stats", {})
    st = all_stats.get(source_name, {"zero_streak": 0, "total_yield": 0, "runs": 0})
    st["runs"] = st.get("runs", 0) + 1
    st["total_yield"] = st.get("total_yield", 0) + new_valid_count
    st["last_yield"] = new_valid_count
    st["last_run_at"] = datetime.now(timezone.utc).isoformat()
    if new_valid_count == 0:
        st["zero_streak"] = st.get("zero_streak", 0) + 1
        if st["zero_streak"] >= 3:
            st["cooldown_until"] = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
            print(f"[COOLDOWN SET] `{source_name}` 3x berturut-turut yield=0 -> cooldown 7 hari.")
    else:
        st["zero_streak"] = 0
        st.pop("cooldown_until", None)
    all_stats[source_name] = st


def build_paginated_urls(source: dict) -> list[str]:
    base_url = source["url"].rstrip("/")
    max_pages = max(1, int(source.get("max_pages", 1)))
    page_param = source.get("page_param", "")
    urls = [source["url"]]
    if max_pages <= 1 or not page_param:
        return urls
    for page in range(2, max_pages + 1):
        suffix = page_param.replace("{page}", str(page)).replace("{offset10}", str((page - 1) * 10))
        if suffix.startswith("?"):
            urls.append(f"{base_url}{suffix}")
        elif suffix.startswith("/"):
            urls.append(f"{base_url}{suffix}")
        else:
            urls.append(f"{base_url}/{suffix}")
    return urls


def discover_article_urls(source: dict, logs: dict) -> list[str]:
    """Temukan banyak artikel latihan soal CPNS baru lintas multi-halaman tag/index."""
    link_re = re.compile(source["link_pattern"], re.IGNORECASE)
    kw_re = re.compile(source.get("keyword_pattern", "contoh-soal|latihan-soal"), re.IGNORECASE)
    exc_pat = source.get("exclude_pattern", "")
    exc_re = re.compile(exc_pat, re.IGNORECASE) if exc_pat else None
    max_new = int(source.get("max_new_articles_per_run", 5))

    candidates: list[str] = []
    seen = set()

    for page_url in build_paginated_urls(source):
        if len(candidates) >= max_new:
            break
        try:
            resp = requests.get(page_url, headers={"User-Agent": USER_AGENT}, timeout=25)
            resp.raise_for_status()
        except requests.RequestException as exc:
            print(f"[WARN] Gagal fetch index {page_url}: {exc}")
            continue

        raw_links = re.findall(r'href=["\']([^"\']+)["\']', resp.text, flags=re.IGNORECASE)
        for raw in raw_links:
            full_link = urljoin(page_url, raw).split("#")[0].split("?")[0]
            if full_link in seen:
                continue
            if not link_re.fullmatch(full_link):
                continue
            if not kw_re.search(full_link):
                continue
            if exc_re and exc_re.search(full_link):
                continue
            seen.add(full_link)
            entry = logs.get(full_link, {})
            if entry.get("last_success_at") or entry.get("status") == "PAUSED":
                continue
            candidates.append(full_link)
            if len(candidates) >= max_new:
                break
        time.sleep(1)

    print(f"[DISCOVER] {source['name']}: ditemukan {len(candidates)} artikel soal baru untuk diproses.")
    return candidates


def looks_like_question_page(text: str) -> bool:
    """Pre-AI filter ringan: pastikan halaman benar-benar memuat butir soal pilihan ganda, bukan sekadar berita."""
    if len(text) < 400:
        return False
    lower = text.lower()
    option_hits = len(re.findall(r"(?:^|\n)\s*[a-eA-E][\.\)]\s+\S", text))
    numbered_hits = len(re.findall(r"(?:^|\n)\s*\d{1,2}[\.\)]\s+\S", text))
    answer_hits = len(re.findall(r"\b(?:jawaban|kunci jawaban|pembahasan)\b", lower))
    return (option_hits >= 5) or (numbered_hits >= 4 and answer_hits >= 2)


def extract_pdf_links_from_html(html_text: str, base_url: str) -> list[str]:
    links = re.findall(r'href=["\']([^"\']+\.pdf(?:\?[^"\']*)?)["\']', html_text, flags=re.IGNORECASE)
    found = []
    seen = set()
    for l in links:
        full = urljoin(base_url, l).split("#")[0]
        if full.startswith("https://") and full not in seen:
            seen.add(full)
            found.append(full)
    return found[:3]


def _list_gdrive_embedded_entries(folder_id: str) -> list[dict]:
    embed_url = f"https://drive.google.com/embeddedfolderview?id={folder_id}#list"
    try:
        resp = requests.get(embed_url, headers={"User-Agent": USER_AGENT}, timeout=20)
        resp.raise_for_status()
    except requests.RequestException as exc:
        print(f"[WARN GDRIVE] Gagal membuka folder {folder_id}: {exc}")
        return []

    entries = []
    pattern = re.compile(
        r'<div class="flip-entry" id="entry-([^"]+)"[\s\S]*?<a href="([^"]+)"[\s\S]*?<div class="flip-entry-title">([^<]+)</div>',
        re.IGNORECASE,
    )
    for m in pattern.finditer(resp.text):
        fid = m.group(1).strip()
        href = html.unescape(m.group(2).strip())
        title = html.unescape(m.group(3).strip())
        entries.append({
            "id": fid,
            "name": title,
            "is_folder": "/folders/" in href,
        })
    return entries


def discover_gdrive_folder_pdfs(source: dict, logs: dict) -> list[str]:
    """Telusuri folder publik Google Drive (hingga kedalaman 2 subfolder) untuk menemukan PDF bank soal baru."""
    folder_id = source.get("folder_id") or ""
    if not folder_id:
        m = re.search(r"/folders/([a-zA-Z0-9_-]+)", source.get("url", ""))
        folder_id = m.group(1) if m else ""
    if not folder_id:
        return []

    max_new = int(source.get("max_new_pdfs_per_run", 4))
    exc_pat = source.get(
        "exclude_pattern",
        r"scanbook|formasi|jadwal|surat\s+lamaran|surat\s+pernyataan|tracker|panduan\s+pembuatan\s+akun",
    )
    exc_re = re.compile(exc_pat, re.IGNORECASE) if exc_pat else None

    queue: list[tuple[str, int]] = [(folder_id, 0)]
    visited_folders = set()
    candidates: list[str] = []

    while queue and len(candidates) < max_new:
        curr_fid, depth = queue.pop(0)
        if curr_fid in visited_folders:
            continue
        visited_folders.add(curr_fid)

        for item in _list_gdrive_embedded_entries(curr_fid):
            if item["is_folder"] and depth < 2:
                queue.append((item["id"], depth + 1))
                continue
            if not item["name"].lower().endswith(".pdf"):
                continue
            if exc_re and exc_re.search(item["name"]):
                continue
            dl_url = f"https://drive.usercontent.google.com/download?id={item['id']}&export=download&confirm=t"
            entry = logs.get(dl_url, {})
            if entry.get("last_success_at") or entry.get("status") == "PAUSED":
                continue
            candidates.append(dl_url)
            if len(candidates) >= max_new:
                break
        time.sleep(0.5)

    print(f"[GDRIVE DISCOVER] {source['name']}: ditemukan {len(candidates)} file PDF soal baru.")
    return candidates


def fetch_pdf_incremental(
    pdf_url: str,
    frequency: str,
    logs: dict,
    snapshot_dir: Path,
    max_pages: int = 25,
) -> str | None:
    """Unduh PDF publik, cek text-layer (auto-skip PDF scan gambar), dan ekstrak teks bersih."""
    entry = logs.get(pdf_url, {"consecutive_failures": 0})
    if entry.get("status") == "PAUSED":
        return None
    if frequency == "ONCE" and entry.get("last_success_at"):
        return None

    try:
        from pypdf import PdfReader
    except ImportError:
        print("[WARN] pypdf belum terpasang; melewati PDF.")
        return None

    try:
        resp = requests.get(pdf_url, headers={"User-Agent": USER_AGENT}, timeout=35)
        resp.raise_for_status()
        content_type = (resp.headers.get("Content-Type") or "").lower()
        if "pdf" not in content_type and not resp.content[:5].startswith(b"%PDF-"):
            print(f"[SKIP PDF] {pdf_url} bukan file PDF valid ({content_type}).")
            return None
        if len(resp.content) > 15 * 1024 * 1024:
            print(f"[SKIP PDF] {pdf_url} terlalu besar (>15MB).")
            return None

        reader = PdfReader(io.BytesIO(resp.content))
        total_pages = min(len(reader.pages), max_pages)
        sample_text = ""
        pages_text: list[str] = []
        for idx in range(total_pages):
            ptxt = (reader.pages[idx].extract_text() or "").strip()
            if idx < 5:
                sample_text += ptxt
            if ptxt:
                pages_text.append(f"--- HALAMAN {idx + 1} ---\n{ptxt}")

        if len(re.sub(r"\s+", "", sample_text)) < 250:
            print(f"[SKIP SCAN PDF] {pdf_url} terdeteksi PDF hasil scan gambar (teks < 250 karakter). Hemat kuota AI!")
            logs[pdf_url] = {
                "status": "PAUSED",
                "last_error": "SCAN_ONLY_PDF",
                "last_success_at": datetime.now(timezone.utc).isoformat(),
            }
            return None

        main_text = "\n\n".join(pages_text)
        content_hash = hashlib.sha256(main_text.encode("utf-8")).hexdigest()
        if entry.get("content_hash") == content_hash:
            return None

        slug = hashlib.md5(pdf_url.encode("utf-8")).hexdigest()[:12]
        snapshot_dir.mkdir(parents=True, exist_ok=True)
        (snapshot_dir / f"pdf_{slug}.txt").write_text(f"SOURCE_URL: {pdf_url}\n\n{main_text[:80000]}", encoding="utf-8")

        logs[pdf_url] = {
            "content_hash": content_hash,
            "consecutive_failures": 0,
            "status": "ACTIVE",
            "last_success_at": datetime.now(timezone.utc).isoformat(),
        }
        print(f"[FETCH PDF] {pdf_url} -> {total_pages} halaman, {len(main_text)} karakter teks bersih.")
        return main_text
    except Exception as exc:
        failures = entry.get("consecutive_failures", 0) + 1
        entry["consecutive_failures"] = failures
        entry["last_error"] = str(exc)
        if failures >= 3:
            entry["status"] = "PAUSED"
        logs[pdf_url] = entry
        print(f"[ERROR PDF] Gagal proses {pdf_url}: {exc}")
        return None


def fetch_incremental(
    url: str,
    frequency: str,
    logs: dict,
    snapshot_dir: Path,
    auto_discover_pdfs: bool = False,
) -> tuple[str | None, list[str]]:
    entry = logs.get(url, {"consecutive_failures": 0})

    if entry.get("status") == "PAUSED":
        print(f"[SKIP] {url} berstatus PAUSED (3x gagal berturut-turut).")
        return None, []

    if frequency == "ONCE" and entry.get("last_success_at"):
        print(f"[SKIP] {url} sudah pernah sukses di-crawl (ONCE).")
        return None, []

    headers = {"User-Agent": USER_AGENT}
    if entry.get("etag"):
        headers["If-None-Match"] = entry["etag"]
    if entry.get("last_modified"):
        headers["If-Modified-Since"] = entry["last_modified"]

    # Muat seluruh halaman artikel sekaligus untuk portal berita ber-halaman
    fetch_url = url
    if "kompas.com" in url and "page=all" not in url:
        fetch_url = f"{url}?page=all"
    elif "detik.com" in url and "single=1" not in url:
        fetch_url = f"{url}?single=1"
    elif "suara.com" in url and "page=all" not in url:
        fetch_url = f"{url}?page=all"

    try:
        resp = requests.get(fetch_url, headers=headers, timeout=25)
        if resp.status_code == 304:
            print(f"[SKIP 304] {url} belum berubah.")
            return None, []
        resp.raise_for_status()
    except requests.RequestException as exc:
        failures = entry.get("consecutive_failures", 0) + 1
        entry["consecutive_failures"] = failures
        entry["last_error"] = str(exc)
        if failures >= 3:
            entry["status"] = "PAUSED"
        logs[url] = entry
        print(f"[ERROR] Gagal fetch {fetch_url} ({failures}/3): {exc}")
        return None, []

    discovered_pdfs = extract_pdf_links_from_html(resp.text, url) if auto_discover_pdfs else []

    soup = BeautifulSoup(resp.text, "html.parser")
    # Prioritaskan kontainer isi artikel utama (Katadata, Kompas, Detik, Suara, generic)
    article_node = (
        soup.select_one(".detail-body")
        or soup.select_one(".read__content")
        or soup.select_one(".detail__body-text")
        or soup.select_one(".detail-content")
        or soup.select_one(".main-content")
        or soup.select_one("article")
        or soup.select_one("main")
        or soup
    )
    for tag in article_node(["script", "style", "nav", "footer", "header", "aside", "noscript", "form", "iframe"]):
        tag.decompose()
    main_text = article_node.get_text(separator="\n", strip=True)
    print(f"[FETCH] {url} -> {len(main_text)} karakter konten artikel bersih.")

    if not looks_like_question_page(main_text):
        print(f"[SKIP NON-SOAL] {url} tidak terdeteksi memuat paket soal pilihan ganda (hemat kuota AI!).")
        logs[url] = {
            "status": "ACTIVE",
            "last_error": "SKIPPED_NON_QUESTION_PAGE",
            "last_success_at": datetime.now(timezone.utc).isoformat(),
        }
        return None, discovered_pdfs

    content_hash = hashlib.sha256(main_text.encode("utf-8")).hexdigest()
    if entry.get("content_hash") == content_hash:
        print(f"[SKIP HASH] Konten utama {url} tidak berubah.")
        return None, discovered_pdfs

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
    return main_text, discovered_pdfs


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


def build_extraction_prompt(chunk: str, mode: str = "extract", meta: dict | None = None) -> str:
    meta = meta or {}
    if mode == "official_doc":
        target_tahap = meta.get("target_tahap", "SKB")
        target_kat = meta.get("target_kategori", "Analis Kebijakan")
        target_instansi = meta.get("target_instansi", "")
        return (
            "Kamu adalah penyusun soal CAT BKN CPNS profesional. Berdasarkan HANYA teks dokumen resmi/regulasi/modul "
            "pemerintah di bawah ini, buat 5 hingga 8 soal pilihan ganda HOTS orisinal berstandar CAT BKN dalam format JSON array murni.\n"
            "Aturan ketat:\n"
            f"- tahap: '{target_tahap}'\n"
            f"- kategori: '{target_kat}'\n"
            f"- target_instansi: '{target_instansi}'\n"
            "- sub_kategori: topik spesifik sesuai isi pasal/bab dokumen\n"
            "- kesulitan: 'Mudah' | 'Sedang' | 'Sulit'\n"
            "- tahun_edisi: 2026\n"
            "- pertanyaan: studi kasus atau uji pemahaman akurat berdasarkan teks dokumen (JANGAN mengarang nomor pasal di luar teks!)\n"
            "- opsi_json: array tepat 5 objek [{'id':'a','text':'...'}, ..., {'id':'e','text':'...'}], semua opsi unik dan masuk akal\n"
            "- kunci_atau_bobot: {'kunci':'b'} (1 jawaban pasti benar sesuai teks dokumen)\n"
            "- pembahasan: WAJIB mencantumkan rujukan pasal/bab/kutipan langsung dari teks dokumen sumber\n"
            "- quality_score: 80-95\n"
            "- key_explanation_conflict: false\n"
            "Jika teks hanya daftar isi/sampul/tidak cukup materi, balas [].\n\nTEKS DOKUMEN RESMI:\n"
            + chunk
        )

    return (
        "Kamu adalah kurator soal CAT BKN CPNS profesional. Ekstrak SELURUH soal pilihan ganda CPNS yang lengkap "
        "dari teks artikel/PDF berikut ke dalam JSON array murni. Jangan lewatkan soal yang valid!\n"
        "Aturan ketat setiap objek JSON:\n"
        "- tahap: 'SKD' atau 'SKB'\n"
        "- kategori: 'TWK', 'TIU', 'TKP' (untuk SKD), atau nama jabatan ('Pranata Komputer'|'Analis Kebijakan'|'Auditor'|'Tenaga Kesehatan'|'Guru / Pendidik'|'Analis Hukum') untuk SKB\n"
        "- sub_kategori: gunakan nama standar bila cocok (TWK: 'Pilar Negara'|'Nasionalisme'|'Bela Negara'|'Integritas'|'Bahasa Indonesia'; TIU: 'Analogi Verbal'|'Silogisme'|'Penalaran Analitis'|'Deret Angka'|'Perbandingan Kuantitatif'|'Figural Serial'; TKP: 'Pelayanan Publik'|'Profesionalisme'|'Jejaring Kerja'|'TIK'|'Sosial Budaya'|'Anti-Radikalisme')\n"
        "- kesulitan: 'Mudah' | 'Sedang' | 'Sulit'\n"
        "- tahun_edisi: angka tahun (default 2026)\n"
        "- target_instansi: kosong '' jika umum, atau nama instansi spesifik jika khusus instansi tertentu\n"
        "- pertanyaan: teks soal bersih tanpa nomor urut\n"
        "- opsi_json: array tepat 5 objek [{'id':'a','text':'...'}, ..., {'id':'e','text':'...'}. Jika artikel hanya punya 4 opsi A-D, JANGAN masukkan soal tersebut]\n"
        "- kunci_atau_bobot: {'kunci':'b'} untuk TWK/TIU/SKB, atau bobot unik 1..5 {'a':5,'b':3,'c':4,'d':1,'e':2} untuk TKP\n"
        "- pembahasan: penjelasan logis dan ringkas (jika artikel hanya menulis kunci tanpa pembahasan panjang, buatkan pembahasan akademis yang akurat)\n"
        "- quality_score: skor kualitas 0-100\n"
        "- key_explanation_conflict: boolean (true jika kunci bertentangan dengan pembahasan)\n"
        "Jika tidak ada soal valid di teks, balas [].\n\nTEKS SUMBER:\n"
        + chunk
    )


def format_with_gemini_batches(
    raw_text: str,
    remaining_chunk_budget: int,
    mode: str = "extract",
    meta: dict | None = None,
) -> tuple[list[dict], bool, int]:
    """Ekstrak soal via Gemini API (model utama gemini-3.5-flash-lite + fallback otomatis). Return (items, api_ok, chunks_used)."""
    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        print("[WARN] GEMINI_API_KEY tidak tersedia; melewati ekstraksi AI.")
        return [], False, 0
    if remaining_chunk_budget <= 0:
        return [], False, 0

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key)
    env_model = (os.getenv("GEMINI_MODEL") or "").strip()
    candidate_models = [m for m in [env_model, "gemini-3.5-flash-lite", "gemini-2.5-flash-lite", "gemini-2.0-flash"] if m]
    active_model = candidate_models[0]

    max_len = min(len(raw_text), MAX_CHARS_PER_DOC)
    chunks = [raw_text[i : i + CHUNK_SIZE] for i in range(0, max_len, CHUNK_SIZE)][:remaining_chunk_budget]
    all_parsed: list[dict] = []
    any_success = False
    chunks_used = 0

    for idx, chunk in enumerate(chunks, start=1):
        prompt = build_extraction_prompt(chunk, mode=mode, meta=meta)
        chunks_used += 1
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
                    wait_sec = 8 * (attempt + 1) if "429" in err_str else 5 * (attempt + 1)
                    print(f"[WARN] Gemini ({model_name}) chunk {idx} gagal ({attempt + 1}/3): {exc}. Menunggu {wait_sec}d...")
                    time.sleep(wait_sec)
            if chunk_done:
                break

        time.sleep(2.5)

    return all_parsed, any_success, chunks_used


def push_to_supabase_staging(items: list[dict]) -> None:
    """Strict Append-Only ke tabel Supabase `question_staging` per batch 100 baris (resolution=ignore-duplicates)."""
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
            "kunci_atau_bobot_json": it.get("kunci_atau_bobot") or it.get("kunci_atau_bobot_json"),
            "pembahasan": it["pembahasan"],
            "quality_score": int(it.get("quality_score", 80)),
            "similar_to_id": it.get("similar_to_id") or None,
            "source_url": it.get("source_url") or None,
        }
        for it in items
    ]

    total_sent = 0
    for start in range(0, len(payloads), 100):
        chunk = payloads[start : start + 100]
        try:
            resp = requests.post(
                f"{supa_url}/rest/v1/question_staging?on_conflict=hash_teks",
                headers={
                    "apikey": supa_key,
                    "Authorization": f"Bearer {supa_key}",
                    "Content-Type": "application/json",
                    "Prefer": "resolution=ignore-duplicates,return=minimal",
                },
                json=chunk,
                timeout=30,
            )
            resp.raise_for_status()
            total_sent += len(chunk)
        except requests.RequestException as exc:
            print(f"[ERROR] Gagal menulis batch {start}-{start + len(chunk)} ke Supabase question_staging: {exc}")

    print(f"[OK] {total_sent}/{len(payloads)} soal baru masuk ke Supabase `question_staging` (Strict Append-Only).")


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
    parser = argparse.ArgumentParser(description="AmbisinASN High-Volume Gap-Driven Crawler & PDF Harvester")
    parser.add_argument("--dry-run", action="store_true", help="Simpan hasil ke dry_run_output.json tanpa upload")
    parser.add_argument("--replay-from", type=str, default=None, help="Proses ulang file teks mentah dari snapshot")
    args = parser.parse_args()

    # Tarik existing live & staging di awal agar Gap Analyzer bisa mengurutkan prioritas sumber!
    live_rows = fetch_supabase_table_for_dedup("questions", "&is_active=eq.true")
    staging_rows = fetch_supabase_table_for_dedup("question_staging")
    sheet_rows = fetch_existing_from_staging_sheet()
    existing_questions = live_rows + staging_rows + sheet_rows
    gap_counts = compute_gap_priority_map(live_rows)

    # Flush pre-extracted GDrive queue (`crawler/gdrive_seed_queue.json`) with 0 Gemini tokens (Strict Append-Only)
    gdrive_queue_file = BASE_DIR / "gdrive_seed_queue.json"
    if gdrive_queue_file.exists() and not args.dry_run and not args.replay_from:
        queued_items = load_json(gdrive_queue_file, [])
        if isinstance(queued_items, list) and queued_items:
            if os.getenv("SUPABASE_URL") and os.getenv("SUPABASE_SERVICE_ROLE_KEY"):
                print(f"[GDRIVE QUEUE] Memproses {len(queued_items)} soal pra-ekstrak dari gdrive_seed_queue.json (0 token AI)...")
                deduped_queue = check_duplicates(queued_items, existing_questions)
                if deduped_queue:
                    push_to_supabase_staging(deduped_queue)
                    existing_questions.extend(deduped_queue)
                save_json(gdrive_queue_file, [])
            else:
                print("[GDRIVE QUEUE] SUPABASE_URL/SERVICE_ROLE_KEY belum diset; queue dipertahankan.")

    today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    snapshot_dir = RAW_CACHE_DIR / today_str
    # Tuple: (source_name, doc_url, raw_text, ai_mode, ai_meta)
    raw_documents: list[tuple[str, str, str, str, dict]] = []

    logs = load_json(CRAWL_LOGS_FILE, {}) if not args.replay_from else {}
    if args.replay_from:
        replay_dir = Path(args.replay_from)
        for txt_file in sorted(replay_dir.glob("*.txt")):
            raw_documents.append(("replay", str(txt_file), txt_file.read_text(encoding="utf-8"), "extract", {}))
        print(f"[REPLAY] Memuat {len(raw_documents)} dokumen mentah dari {replay_dir}")
    else:
        sources = [s for s in load_json(SOURCES_FILE, []) if s.get("enabled")]
        # Urutkan sumber berdasarkan kategori paling sedikit jumlah soalnya (Gap-Driven!)
        sources.sort(key=lambda s: gap_counts.get((s.get("priority_tag") or "SKD").upper(), 9999))
        print("[PRIORITY ORDER] Urutan crawl hari ini:", [f"{s['name']} ({s.get('priority_tag', 'SKD')})" for s in sources])

        for src in sources:
            if len(raw_documents) >= MAX_DOCUMENTS_PER_RUN:
                print(f"[BUDGET] Batas dokumen per eksekusi tercapai ({MAX_DOCUMENTS_PER_RUN} dokumen).")
                break

            src_name = src["name"]
            if is_source_in_cooldown(src_name, logs):
                continue

            src_type = src.get("type", "article")
            if src_type == "tag_index":
                discovered = discover_article_urls(src, logs)
                for art_url in discovered:
                    if len(raw_documents) >= MAX_DOCUMENTS_PER_RUN:
                        break
                    text, pdf_links = fetch_incremental(
                        art_url,
                        "ONCE",
                        logs,
                        snapshot_dir,
                        auto_discover_pdfs=bool(src.get("auto_discover_pdfs")),
                    )
                    if text:
                        raw_documents.append((src_name, art_url, text, "extract", {}))
                    for pdf_link in pdf_links:
                        if len(raw_documents) >= MAX_DOCUMENTS_PER_RUN:
                            break
                        pdf_text = fetch_pdf_incremental(pdf_link, "ONCE", logs, snapshot_dir, max_pages=20)
                        if pdf_text:
                            raw_documents.append((src_name, pdf_link, pdf_text, "extract", {}))
                    time.sleep(1.5)

            elif src_type == "gdrive_folder":
                pdf_urls = discover_gdrive_folder_pdfs(src, logs)
                for p_url in pdf_urls:
                    if len(raw_documents) >= MAX_DOCUMENTS_PER_RUN:
                        break
                    pdf_text = fetch_pdf_incremental(
                        p_url,
                        "ONCE",
                        logs,
                        snapshot_dir,
                        max_pages=int(src.get("max_pages_pdf", 22)),
                    )
                    if pdf_text:
                        raw_documents.append((src_name, p_url, pdf_text, "extract", src))
                    time.sleep(1.5)

            elif src_type in ("pdf_url", "official_doc"):
                pdf_text = fetch_pdf_incremental(
                    src["url"],
                    src.get("frequency", "ONCE"),
                    logs,
                    snapshot_dir,
                    max_pages=int(src.get("max_pages_pdf", 25)),
                )
                if pdf_text:
                    ai_mode = "official_doc" if src_type == "official_doc" else "extract"
                    raw_documents.append((src_name, src["url"], pdf_text, ai_mode, src))
                time.sleep(1.5)

            else:
                art_url = src["url"]
                text, pdf_links = fetch_incremental(
                    art_url,
                    src.get("frequency", "DAILY"),
                    logs,
                    snapshot_dir,
                    auto_discover_pdfs=bool(src.get("auto_discover_pdfs")),
                )
                if text:
                    raw_documents.append((src_name, art_url, text, "extract", {}))
                for pdf_link in pdf_links:
                    if len(raw_documents) >= MAX_DOCUMENTS_PER_RUN:
                        break
                    pdf_text = fetch_pdf_incremental(pdf_link, "ONCE", logs, snapshot_dir, max_pages=20)
                    if pdf_text:
                        raw_documents.append((src_name, pdf_link, pdf_text, "extract", {}))
                time.sleep(1.5)

    validated_items: list[dict] = []
    rejected_stats: dict[str, int] = {}
    yield_per_source: dict[str, int] = {}
    remaining_chunks = MAX_AI_CHUNKS_PER_RUN

    for src_name, src_url, raw_text, ai_mode, ai_meta in raw_documents:
        if remaining_chunks <= 0:
            print(f"[AI BUDGET] Batas {MAX_AI_CHUNKS_PER_RUN} AI chunks tercapai; sisa dokumen akan diambil di run berikutnya.")
            if not args.replay_from and src_url in logs:
                logs.pop(src_url, None)
            continue

        extracted, ai_ok, used = format_with_gemini_batches(
            raw_text,
            remaining_chunk_budget=remaining_chunks,
            mode=ai_mode,
            meta=ai_meta,
        )
        remaining_chunks -= used

        if not ai_ok and not args.replay_from and src_url in logs:
            logs.pop(src_url, None)
            continue

        doc_valid = 0
        for raw_item in extracted:
            ok, reason, clean_item = sanitize_and_validate_item(raw_item, source_url=src_url)
            if ok:
                validated_items.append(clean_item)
                doc_valid += 1
            else:
                rejected_stats[reason] = rejected_stats.get(reason, 0) + 1
        yield_per_source[src_name] = yield_per_source.get(src_name, 0) + doc_valid

    if not args.replay_from:
        for src_name, cnt in yield_per_source.items():
            update_source_yield_stats(src_name, cnt, logs)
        save_json(CRAWL_LOGS_FILE, logs)

    if rejected_stats:
        print(f"[QUALITY GATE] Ringkasan ditolak: {rejected_stats}")

    final_items = check_duplicates(validated_items, existing_questions)
    print(
        f"[SUMMARY] Dokumen diproses: {len(raw_documents)} | AI chunks terpakai: {MAX_AI_CHUNKS_PER_RUN - remaining_chunks}/{MAX_AI_CHUNKS_PER_RUN} "
        f"| Lolos Quality Gate: {len(validated_items)} | Lolos Dedup (Baru -> Staging): {len(final_items)}"
    )

    if args.dry_run:
        save_json(DRY_RUN_OUTPUT, final_items)
        print(f"[DRY-RUN] {len(final_items)} soal valid tersimpan di {DRY_RUN_OUTPUT}")
    else:
        push_to_supabase_staging(final_items)
        push_to_google_sheets(final_items)


if __name__ == "__main__":
    main()
