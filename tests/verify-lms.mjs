import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// 1. Setup sandbox minimal untuk memuat demo-bank.js & app.js
const sandbox = {
  window: {
    APP_CONFIG: { SUPABASE_URL: '', SUPABASE_ANON_KEY: '' },
    addEventListener: () => {}
  },
  document: {
    createElement: () => ({ textContent: '', innerHTML: '' }),
    getElementById: () => null,
    querySelectorAll: () => [],
    activeElement: null
  },
  localStorage: {
    _store: {},
    getItem(k) { return this._store[k] ?? null; },
    setItem(k, v) { this._store[k] = String(v); },
    removeItem(k) { delete this._store[k]; }
  },
  console,
  setTimeout,
  clearInterval,
  setInterval
};
sandbox.window.window = sandbox.window;

vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(rootDir, 'frontend/demo-bank.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(rootDir, 'frontend/app.js'), 'utf8') + '\n;window.__App = App;', sandbox);

const questions = sandbox.window.DEMO_QUESTIONS;
const rules = sandbox.window.FORMASI_RULES_LOCAL;
const App = sandbox.window.__App;

// 2. Verifikasi kelengkapan & integritas seluruh soal di demo-bank.js
assert.ok(questions.length >= 28, `Harus ada minimal 28 soal seed, ditemukan: ${questions.length}`);
const ids = new Set();

for (const q of questions) {
  assert.ok(!ids.has(q.id), `Duplikat ID soal: ${q.id}`);
  ids.add(q.id);
  assert.equal(q.opsi_json.length, 5, `Soal ${q.id} harus punya tepat 5 opsi A-E`);
  assert.ok(q.pertanyaan.length >= 15, `Pertanyaan ${q.id} terlalu pendek`);
  assert.ok(q._demo_pembahasan.length >= 15, `Pembahasan ${q.id} kosong`);

  if (q.kategori === 'TKP') {
    const weights = ['a', 'b', 'c', 'd', 'e'].map(k => q._demo_kunci[k]).sort();
    assert.deepEqual(weights, [1, 2, 3, 4, 5], `Bobot TKP ${q.id} harus unik 1..5`);
  } else {
    assert.ok(['a', 'b', 'c', 'd', 'e'].includes(q._demo_kunci.kunci), `Kunci ${q.id} tidak valid`);
  }
}

// Pastikan soal TIU Figural memiliki SVG gambar_url
const figural = questions.find(q => q.sub_kategori === 'Figural Serial');
assert.ok(figural && figural.gambar_url?.startsWith('data:image/svg+xml'), 'Soal TIU Figural wajib punya SVG Data URI');

// 3. Verifikasi evaluasi Passing Grade KepmenPANRB 674/2026
assert.equal(App.evaluatePassingGrade(65, 80, 166, 'Umum'), true, 'Umum tepat batas PG harus Lolos');
assert.equal(App.evaluatePassingGrade(60, 120, 200, 'Umum'), false, 'Umum TWK < 65 harus Gagal walau total tinggi');
assert.equal(App.evaluatePassingGrade(50, 85, 180, 'Cumlaude'), true, 'Cumlaude total 315 (>=311) & TIU 85 harus Lolos walau TWK 50');
assert.equal(App.evaluatePassingGrade(100, 80, 180, 'Cumlaude'), false, 'Cumlaude TIU 80 (<85) harus Gagal');
assert.equal(App.evaluatePassingGrade(60, 60, 166, 'Disabilitas'), true, 'Disabilitas total 286 & TIU 60 harus Lolos');
assert.equal(App.evaluatePassingGrade(60, 60, 166, 'Putra/Putri Papua'), true, 'Papua total 286 & TIU 60 harus Lolos');

// 4. Verifikasi Rule Knowledge Formasi & Durasi Afirmasi Netra
const rulePrakomPusat = App.resolveFormasiRule('Pranata Komputer', 'Kementerian Komdigi', 'PUSAT', false);
assert.equal(rulePrakomPusat.jumlah_soal_skb, 80);
assert.equal(rulePrakomPusat.ada_skb_tambahan, true);
assert.equal(rulePrakomPusat.durasi_skd_menit, 100);

const ruleNetra = App.resolveFormasiRule('Analis Kebijakan', 'Pemprov DKI', 'DAERAH', true);
assert.equal(ruleNetra.jumlah_soal_skb, 100);
assert.equal(ruleNetra.ada_skb_tambahan, false);
assert.equal(ruleNetra.durasi_skd_menit, 130);
assert.equal(ruleNetra.durasi_skb_menit, 120);

// 5. Verifikasi keamanan XSS (escapeHtml & sanitizeImageUrl)
const xssPayload = `"'><script>alert(1)</script>`;
const escaped = App.escapeHtml(xssPayload);
assert.ok(!escaped.includes('"') && !escaped.includes("'") && !escaped.includes('<'), 'escapeHtml wajib meng-escape kutip dan tag HTML');

assert.equal(App.sanitizeImageUrl('https://lh3.googleusercontent.com/d/abc'), 'https://lh3.googleusercontent.com/d/abc');
assert.equal(App.sanitizeImageUrl('javascript:alert(1)'), '', 'javascript: URL wajib diblokir');
assert.equal(App.sanitizeImageUrl('http://insecure.example.com/a.png'), '', 'http:// non-TLS wajib diblokir');
assert.equal(App.sanitizeImageUrl('data:image/svg+xml;utf8,<svg onload=alert(1)></svg>'), '', 'SVG berisi onload wajib diblokir');
assert.equal(App.sanitizeImageUrl('data:image/svg+xml;utf8,<svg><script>alert(1)</script></svg>'), '', 'SVG berisi script wajib diblokir');
assert.ok(App.sanitizeImageUrl(figural.gambar_url).startsWith('data:image/svg+xml'), 'SVG figural bersih harus lolos');

// 6. Verifikasi proteksi keamanan di SQL Schema, GAS (Strict Append-Only), & Crawler (2-Source Dedup)
const schemaSql = fs.readFileSync(path.join(rootDir, 'supabase/schema.sql'), 'utf8');
assert.ok(schemaSql.includes('REVOKE ALL ON public.questions FROM anon, authenticated'), 'questions wajib di-REVOKE dari anon/authenticated');
assert.ok(schemaSql.includes('v_seen_ids'), 'submit_exam wajib memproteksi duplikat question_id');
assert.ok(schemaSql.includes('TO authenticated'), 'question_reports INSERT wajib dibatasi ke authenticated');
assert.ok(schemaSql.includes('get_question_groups') && schemaSql.includes('get_study_questions'), 'RPC katalog kelompok & soal belum dikerjakan wajib ada');

const gasCode = fs.readFileSync(path.join(rootDir, 'gas/SyncToSupabase.gs'), 'utf8');
assert.ok(gasCode.includes('resolution=ignore-duplicates'), 'GAS sync wajib strict append-only (ignore-duplicates)');
assert.ok(!gasCode.includes('resolution=merge-duplicates'), 'GAS sync tidak boleh me-replace soal lama');

const crawlerCode = fs.readFileSync(path.join(rootDir, 'crawler/main.py'), 'utf8');
assert.ok(crawlerCode.includes('fetch_existing_from_staging_sheet'), 'Crawler wajib cek redundansi ke Staging_Review sekaligus Supabase');

// 6b. Verifikasi urutan otomatis Study Plan SKD (seragam) & SKB (adaptif formasi)
const skdOrdered = App.orderGroupsByStudyPlan('SKD', [
  { kategori: 'TKP', sub_kategori: 'TIK', total_soal: 1 },
  { kategori: 'TIU', sub_kategori: 'Deret Angka', total_soal: 1 },
  { kategori: 'TWK', sub_kategori: 'Pilar Negara', total_soal: 2 }
]);
assert.deepEqual(Array.from(skdOrdered.map(x => x.sub_kategori)), ['Pilar Negara', 'Deret Angka', 'TIK'], 'Study Plan SKD wajib terurut TWK -> TIU -> TKP');

App.profile = { jabatan: 'Pranata Komputer', rumpun_skb: 'Pranata Komputer', instansi: 'Kementerian Komdigi' };
const skbOrdered = App.orderGroupsByStudyPlan('SKB', [
  { kategori: 'Pranata Komputer', sub_kategori: 'Keamanan Informasi & SPBE', total_soal: 1 },
  { kategori: 'Pranata Komputer', sub_kategori: 'Jaringan & Infrastruktur', total_soal: 1 },
  { kategori: 'Pranata Komputer', sub_kategori: 'Basis Data & SQL', total_soal: 1 }
]);
assert.deepEqual(
  Array.from(skbOrdered.map(x => x.sub_kategori)),
  ['Jaringan & Infrastruktur', 'Basis Data & SQL', 'Keamanan Informasi & SPBE'],
  'Study Plan SKB wajib terurut Fondasi -> Inti -> Spesifik Instansi sesuai formasi'
);

for (const rel of [
  'wrangler.jsonc',
  'supabase/schema.sql',
  'supabase/seed.sql',
  'gas/SyncToSupabase.gs',
  'crawler/main.py',
  '.github/workflows/daily_crawl.yml'
]) {
  const full = path.join(rootDir, rel);
  assert.ok(fs.existsSync(full) && fs.statSync(full).size > 200, `File ${rel} wajib ada dan terisi lengkap`);
}

// 10. Verifikasi High-Volume Gap-Driven Crawler + 9 GDrive Folders + Pusat Info CASN + Sanctuary UI
const sourcesJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'crawler', 'sources.json'), 'utf8'));
const enabledSources = sourcesJson.filter(s => s.enabled);
assert.ok(enabledSources.length >= 14, `Harus ada minimal 14 sumber aktif (9 GDrive + portal web), ditemukan ${enabledSources.length}`);
const gdriveSources = enabledSources.filter(s => s.type === 'gdrive_folder');
assert.strictEqual(gdriveSources.length, 9, `Wajib ada tepat 9 sumber gdrive_folder aktif, ditemukan ${gdriveSources.length}`);
const totalHarvestCap = enabledSources.reduce((acc, s) => acc + (s.max_new_articles_per_run || s.max_new_pdfs_per_run || 0), 0);
assert.ok(totalHarvestCap >= 45, `Kapasitas tarikan mentah per run harus >= 45 dokumen, sekarang ${totalHarvestCap}`);
for (const s of enabledSources) {
  assert.ok(s.priority_tag, `Sumber ${s.name} wajib punya priority_tag untuk Gap-Driven Crawler`);
  if (s.type === 'tag_index') assert.ok(s.exclude_pattern, `Sumber tag_index ${s.name} wajib punya exclude_pattern anti-berita`);
  if (s.type === 'gdrive_folder') assert.ok(s.folder_id, `Sumber gdrive_folder ${s.name} wajib punya folder_id`);
}

const crawlerPy = fs.readFileSync(path.join(rootDir, 'crawler', 'main.py'), 'utf8');
for (const fn of ['compute_gap_priority_map', 'discover_gdrive_folder_pdfs', 'fetch_pdf_incremental', 'SCAN_ONLY_PDF', 'looks_like_question_page', 'is_source_in_cooldown', 'official_doc']) {
  assert.ok(crawlerPy.includes(fn), `crawler/main.py wajib memuat ${fn}`);
}
const reqTxt = fs.readFileSync(path.join(rootDir, 'crawler', 'requirements.txt'), 'utf8');
assert.ok(reqTxt.includes('pypdf'), 'crawler/requirements.txt wajib menyertakan pypdf');

const schemaSql2 = fs.readFileSync(path.join(rootDir, 'supabase', 'schema.sql'), 'utf8');
assert.ok(schemaSql2.includes('check_question_redundancy'), 'schema.sql wajib punya RPC check_question_redundancy');
assert.ok(schemaSql2.includes('submit_user_questions_to_staging'), 'schema.sql wajib punya RPC submit_user_questions_to_staging');
assert.ok(schemaSql2.includes('REVOKE EXECUTE ON FUNCTION public.submit_user_questions_to_staging(JSONB) FROM anon'), 'submit_user_questions_to_staging wajib direvoke dari anon');
assert.ok(schemaSql2.includes('admin_check_status') && schemaSql2.includes('admin_list_staging') && schemaSql2.includes('admin_review_staging'), 'schema.sql wajib punya RPC panel kurasi admin');

const edgeFnPath = path.join(rootDir, 'supabase', 'functions', 'cloud-ocr-import', 'index.ts');
assert.ok(fs.existsSync(edgeFnPath) && fs.statSync(edgeFnPath).size > 1000, 'Edge Function cloud-ocr-import/index.ts wajib ada');

// Verifikasi Pusat Info CASN 2026 & Visual Design System
const infoHubSrc = fs.readFileSync(path.join(rootDir, 'frontend', 'info-hub.js'), 'utf8');
const infoCtx = { window: {} };
vm.createContext(infoCtx);
vm.runInContext(infoHubSrc, infoCtx);
const hub = infoCtx.window.CASN_INFO_HUB;
assert.ok(hub && hub.formasiDocs.length >= 12, 'CASN_INFO_HUB wajib memiliki minimal 12 dokumen formasi 2026');
assert.ok(hub.jadwal2026.length >= 15, 'CASN_INFO_HUB wajib memuat jadwal resmi BKN 2026/2027');
assert.strictEqual(hub.koleksiRepositori.length, 9, 'CASN_INFO_HUB wajib memuat 9 repositori Google Drive');

const bgAsset = path.join(rootDir, 'frontend', 'assets', 'bg-atmosphere.jpg');
assert.ok(fs.existsSync(bgAsset) && fs.statSync(bgAsset).size > 50000, 'Gambar background kustom bg-atmosphere.jpg wajib ada (>50KB)');

const indexHtml = fs.readFileSync(path.join(rootDir, 'frontend', 'index.html'), 'utf8');
assert.ok(!indexHtml.includes('family=Inter'), 'Font mainstream Inter dilarang digunakan di index.html');
assert.ok(indexHtml.includes('Plus+Jakarta+Sans') && indexHtml.includes('Instrument+Serif'), 'Wajib memakai Plus Jakarta Sans & Instrument Serif');
assert.ok(indexHtml.includes('bg-atmosphere.jpg') && indexHtml.includes('bezel-shell') && indexHtml.includes('data-nav="info"'), 'Wajib memuat custom background, bezel-shell, dan tab Pusat Info');
assert.ok(indexHtml.includes('nav-admin-btn') && indexHtml.includes('nav-admin-mobile-btn'), 'index.html wajib memuat tombol navigasi Panel Kurasi Admin (hidden by default)');

const appJsSrc = fs.readFileSync(path.join(rootDir, 'frontend', 'app.js'), 'utf8');
for (const sym of ['openImportModal', 'cancelCloudOcr', 'processCloudOcrRange', 'processNextCloudBatch', 'mapCloudItemsToImportFormat', 'cloud-ocr-import', 'ocr-temp-uploads', 'checkAdminStatus', 'renderAdminCuration', 'loadAdminStaging', 'adminRunAction', 'parseRawQuestionsInput', 'runRedundancyCheck', 'submitCheckedImportQuestions', 'renderInfoHub', 'openDrivePreviewModal', 'loadBankInventoryStats', 'quickFilterBank']) {
  assert.ok(appJsSrc.includes(sym), `frontend/app.js wajib memuat ${sym}`);
}
assert.ok(!appJsSrc.includes('ensureTesseractLoaded') && !appJsSrc.includes('ensurePdfJsLoaded'), 'frontend/app.js tidak boleh lagi memuat mesin PDF/OCR lokal di perangkat user');

console.log(`✅ Semua pengujian lulus! (${questions.length} demo soal, ${enabledSources.length} sumber crawler aktif [9 GDrive + web, cap ${totalHarvestCap}/run], ${hub.formasiDocs.length} dokumen Formasi 2026, Custom Sanctuary UI aktif).`);
