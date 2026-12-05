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

// 5. Verifikasi sinkronisasi file SQL, GAS, dan Crawler
for (const rel of [
  'supabase/schema.sql',
  'supabase/seed.sql',
  'gas/SyncToSupabase.gs',
  'crawler/main.py',
  '.github/workflows/daily_crawl.yml'
]) {
  const full = path.join(rootDir, rel);
  assert.ok(fs.existsSync(full) && fs.statSync(full).size > 200, `File ${rel} wajib ada dan terisi lengkap`);
}

console.log(`✅ Semua pengujian lulus! (${questions.length} soal terverifikasi, ${rules.length} rule formasi, PG KepmenPANRB 674/2026 akurat).`);
