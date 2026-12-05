# AmbisinASN — CPNS Mastery LMS

Platform LMS latihan soal dan simulasi CAT BKN CPNS (SKD & SKB) berbasis arsitektur **100% Free Tier** yang cepat, aman dari kebocoran kunci jawaban, dan memiliki kurasi bank soal harian otomatis.

---

## Arsitektur Sistem
1. **Frontend LMS (`frontend/` — Cloudflare Pages):**
   - SPA ringan tanpa *build step* berat (HTML + Tailwind CSS + Vanilla ES6).
   - Mendukung **Mode Demo Lokal** (28 soal SKD & SKB termasuk TIU Figural SVG) maupun **Live Cloud** (Supabase Auth Google + RPC).
   - State pengerjaan ujian disimpan di `localStorage` (`0ms` transisi antar-soal, tahan *refresh*), lengkap dengan pintasan keyboard (`A`–`E`, `R`, `←`/`→`).
2. **Backend & Database (`supabase/` — Supabase PostgreSQL + Auth + RLS):**
   - Tabel `questions` diproteksi ketat oleh RLS (tidak bisa di-*SELECT* langsung oleh browser).
   - Pengambilan soal wajib melalui RPC `get_exam_questions` (tanpa kunci & pembahasan), sedangkan penilaian dilakukan di server melalui RPC `submit_exam`.
   - Mendukung aturan **Passing Grade dinamis KepmenPANRB No. 674 Tahun 2026** (`Umum`, `Cumlaude`, `Disabilitas`, `Putra/Putri Papua`) dan afirmasi waktu **Disabilitas Sensorik Netra** (`130 menit` SKD / `120 menit` SKB).
   - **Rule Knowledge Formasi (`formasi_rules`):** Menyesuaikan skema belajar, proporsi SKB CAT vs Non-CAT (`Instansi Pusat` vs `Daerah`), jumlah soal SKB (`80` vs `100`), serta bank soal SKB setiap kali user mengganti jabatan/instansi.
3. **Admin Review CMS (`gas/SyncToSupabase.gs` — Google Sheets + Apps Script):**
   - Kurasi hasil *crawling* di tab `Staging_Review` layaknya spreadsheet biasa, validasi otomatis, *upsert* ke Supabase saat berstatus `APPROVED`, serta penarikan laporan soal user (`Question_Reports`).
4. **Daily Crawler & Deduplicator (`crawler/` & `.github/workflows/daily_crawl.yml`):**
   - *Incremental crawl* hemat kuota (`ETag`, `Last-Modified`, `Content SHA-256`, auto-pause 3x gagal).
   - Sanitasi anti-XSS, *Quality Gate* otomatis, deduplikasi 2 lapis (`SHA-256` + `TF-IDF Cosine Similarity ≥ 80%`) terhadap bank soal *live* Supabase, *AI Batch Formatter* (Gemini Free Tier), serta mode `--dry-run` & `--replay-from`.

---

## Panduan Menjalankan & Deploy

### 1. Coba Lokal & Jalankan Verifikasi Otomatis
```powershell
# Cek integritas bank soal, rumus PG KepmenPANRB 674/2026, & kalkulator 40:60
node tests/verify-lms.mjs

# Jalankan web app secara lokal
npx serve frontend
```

### 2. Setup Supabase (Database & Google Login)
1. Buat project baru (Free Tier) di [Supabase](https://supabase.com).
2. Buka **SQL Editor**, jalankan seluruh isi `supabase/schema.sql`, lalu jalankan `supabase/seed.sql`.
3. Buka **Authentication → Providers → Google**, aktifkan login Google.
4. Salin `Project URL` dan `anon public key` ke dalam `frontend/config.js`.

### 3. Deploy Frontend ke Cloudflare Pages
1. Hubungkan repository `IkmalKadafi/ambisinasn` ke **Cloudflare Pages**.
2. Kosongkan *Build command*, dan isi **Build output directory** dengan `frontend`.
3. Setiap `git push` ke branch `main` akan otomatis ter-deploy.

### 4. Setup Admin Google Sheets + Apps Script
1. Buat Google Sheet baru → klik **Extensions → Apps Script** → tempel isi `gas/SyncToSupabase.gs`.
2. Di **Project Settings → Script Properties**, tambahkan:
   - `SUPABASE_URL`: URL project Supabase kamu.
   - `SUPABASE_SERVICE_ROLE_KEY`: kunci *service_role* Supabase (rahasia).
3. Muat ulang Google Sheets, klik menu **AmbisinASN Admin → 1. Setup Template Sheets**.

### 5. Aktifkan Daily Crawler di GitHub Actions
Tambahkan *Repository Secrets* berikut di **GitHub → Settings → Secrets and variables → Actions**:
- `GEMINI_API_KEY`
- `GOOGLE_SERVICE_ACCOUNT_JSON`
- `GOOGLE_SHEET_ID`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Lalu aktifkan sumber terbuka yang valid di `crawler/sources.json` (`"enabled": true`).
