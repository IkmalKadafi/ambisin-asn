/**
 * ============================================================================
 * AMBISINASN - Google Apps Script Admin CMS & Sync (Google Sheets <-> Supabase)
 * ============================================================================
 * Cara Setup:
 * 1. Buka Google Sheets -> Extensions -> Apps Script -> Paste kode ini.
 * 2. Buka Project Settings (ikon roda gigi) -> Script Properties -> Tambahkan:
 *    - SUPABASE_URL: https://xxxx.supabase.co
 *    - SUPABASE_SERVICE_ROLE_KEY: eyJhbGci... (Gunakan service_role key, JANGAN anon key!)
 * 3. Refresh Google Sheets, akan muncul menu "AmbisinASN Admin".
 */

const SHEET_STAGING = 'Staging_Review';
const SHEET_ARCHIVE = 'Archive_Synced';
const SHEET_REPORTS = 'Question_Reports';

const HEADERS = [
  'status',            // A: PENDING | LOW_QUALITY | DUPLICATE_SUSPECT | CONFLICT_KEY_EXPLANATION | APPROVED | REJECTED | SYNCED | ERROR
  'hash_teks',         // B
  'tahap',             // C: SKD | SKB
  'kategori',          // D: TWK | TIU | TKP | <Rumpun Jabatan SKB>
  'sub_kategori',      // E
  'kesulitan',         // F: Mudah | Sedang | Sulit
  'tahun_edisi',       // G: 2026
  'target_instansi',   // H: kosong (umum) atau nama instansi spesifik (misal Kementerian Keuangan)
  'pertanyaan',        // I
  'gambar_url',        // J
  'opsi_json',         // K: [{"id":"a","text":"..."}, ...]
  'kunci_atau_bobot',  // L: {"kunci":"b"} atau {"a":5,"b":3,"c":4,"d":1,"e":2}
  'pembahasan',        // M
  'quality_score',     // N: 0-100
  'similar_to_id',     // O: catatan kemiripan TF-IDF
  'sync_note'          // P: waktu sync / pesan error
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('AmbisinASN Admin')
    .addItem('1. Setup Template Sheets', 'setupSheets')
    .addItem('2. Sync APPROVED ke Supabase', 'syncApprovedToSupabase')
    .addItem('3. Tarik Laporan Soal User (OPEN)', 'pullQuestionReports')
    .addItem('4. Arsipkan Baris SYNCED', 'archiveSyncedRows')
    .addToUi();
}

function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  [SHEET_STAGING, SHEET_ARCHIVE].forEach((name) => {
    let sheet = ss.getSheetByName(name);
    if (!sheet) sheet = ss.insertSheet(name);
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(HEADERS);
      sheet.getRange(1, 1, 1, HEADERS.length)
        .setFontWeight('bold')
        .setBackground('#1e293b')
        .setFontColor('#ffffff');
      sheet.setFrozenRows(1);
    }
  });

  let reportSheet = ss.getSheetByName(SHEET_REPORTS);
  if (!reportSheet) reportSheet = ss.insertSheet(SHEET_REPORTS);
  if (reportSheet.getLastRow() === 0) {
    const repHeaders = ['report_id', 'question_id', 'pelapor_nama', 'alasan', 'status', 'created_at'];
    reportSheet.appendRow(repHeaders);
    reportSheet.getRange(1, 1, 1, repHeaders.length)
      .setFontWeight('bold')
      .setBackground('#7f1d1d')
      .setFontColor('#ffffff');
    reportSheet.setFrozenRows(1);
  }

  SpreadsheetApp.getUi().alert('Seluruh tab Admin CMS berhasil disiapkan!');
}

function getSupabaseCreds_() {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('SUPABASE_URL');
  const key = props.getProperty('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) {
    SpreadsheetApp.getUi().alert('SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY belum diisi di Script Properties!');
    return null;
  }
  return { url: url.replace(/\/$/, ''), key };
}

function syncApprovedToSupabase() {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(15000)) {
    SpreadsheetApp.getUi().alert('Proses sync lain sedang berjalan. Coba lagi beberapa detik.');
    return;
  }

  try {
    const creds = getSupabaseCreds_();
    if (!creds) return;

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_STAGING);
    if (!sheet || sheet.getLastRow() < 2) {
      SpreadsheetApp.getUi().alert('Tidak ada baris data di Staging_Review.');
      return;
    }

    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS.length).getValues();
    const payloads = [];
    const rowNumbers = [];
    const seenHashes = {};

    rows.forEach((row, idx) => {
      const status = String(row[0] || '').trim().toUpperCase();
      if (status !== 'APPROVED') return;

      const rNum = idx + 2;
      const check = validateRow_(row);
      if (!check.valid) {
        sheet.getRange(rNum, 1).setValue('ERROR');
        sheet.getRange(rNum, 16).setValue(check.error);
        return;
      }

      // Cegah duplikat hash_teks di dalam batch yang sama (mencegah error PostgREST ON CONFLICT 500)
      if (seenHashes[check.payload.hash_teks]) {
        sheet.getRange(rNum, 1).setValue('ERROR');
        sheet.getRange(rNum, 16).setValue('Duplikat hash_teks di dalam batch Staging_Review yang sama.');
        return;
      }

      seenHashes[check.payload.hash_teks] = true;
      payloads.push(check.payload);
      rowNumbers.push(rNum);
    });

    if (payloads.length === 0) {
      SpreadsheetApp.getUi().alert('Tidak ada baris APPROVED yang lolos validasi.');
      return;
    }

    const endpoint = `${creds.url}/rest/v1/questions?on_conflict=hash_teks`;
    const batchSize = 100;
    let totalSynced = 0;
    let totalFailed = 0;

    for (let i = 0; i < payloads.length; i += batchSize) {
      const chunkPayloads = payloads.slice(i, i + batchSize);
      const chunkRows = rowNumbers.slice(i, i + batchSize);

      const resp = UrlFetchApp.fetch(endpoint, {
        method: 'post',
        contentType: 'application/json',
        headers: {
          apikey: creds.key,
          Authorization: `Bearer ${creds.key}`,
          // STRICT APPEND-ONLY: tambah soal baru tanpa pernah menimpa (replace) soal lama di database
          Prefer: 'resolution=ignore-duplicates,return=minimal'
        },
        payload: JSON.stringify(chunkPayloads),
        muteHttpExceptions: true
      });

      const code = resp.getResponseCode();
      if (code >= 200 && code < 300) {
        const ts = new Date().toISOString();
        chunkRows.forEach((r) => {
          sheet.getRange(r, 1).setValue('SYNCED');
          sheet.getRange(r, 16).setValue(`Synced ${ts}`);
        });
        totalSynced += chunkPayloads.length;
      } else {
        const msg = resp.getContentText().slice(0, 220);
        chunkRows.forEach((r) => {
          sheet.getRange(r, 1).setValue('ERROR');
          sheet.getRange(r, 16).setValue(`HTTP ${code}: ${msg}`);
        });
        totalFailed += chunkPayloads.length;
      }
    }

    SpreadsheetApp.getUi().alert(`Selesai! Berhasil sync: ${totalSynced} soal | Gagal: ${totalFailed} soal.`);
  } finally {
    lock.releaseLock();
  }
}

function validateRow_(row) {
  const hashTeks = String(row[1] || '').trim();
  const tahap = String(row[2] || 'SKD').trim().toUpperCase();
  const kategori = String(row[3] || '').trim();
  const subKategori = String(row[4] || 'Umum').trim();
  const kesulitan = String(row[5] || 'Sedang').trim();
  const tahunEdisi = parseInt(row[6], 10) || 2026;
  const targetInstansi = String(row[7] || '').trim() || null;
  const pertanyaan = String(row[8] || '').trim();
  const gambarUrl = String(row[9] || '').trim() || null;
  const pembahasan = String(row[12] || '').trim();
  const qualityScore = parseInt(row[13], 10) || 85;

  if (!hashTeks || !kategori || !pertanyaan || !pembahasan) {
    return { valid: false, error: 'Kolom wajib (hash_teks/kategori/pertanyaan/pembahasan) kosong.' };
  }
  if (!['SKD', 'SKB'].includes(tahap)) {
    return { valid: false, error: 'Kolom tahap harus bernilai SKD atau SKB.' };
  }
  if (!['Mudah', 'Sedang', 'Sulit'].includes(kesulitan)) {
    return { valid: false, error: 'Kolom kesulitan harus bernilai Mudah, Sedang, atau Sulit.' };
  }
  if (gambarUrl) {
    const lowerUrl = gambarUrl.toLowerCase();
    const isSafeHttps = lowerUrl.startsWith('https://');
    const isSafeSvg = lowerUrl.startsWith('data:image/svg+xml') && !/<script|on\w+\s*=|javascript:|<foreignobject/i.test(lowerUrl);
    if (!isSafeHttps && !isSafeSvg) {
      return { valid: false, error: 'gambar_url tidak aman (wajib https:// atau SVG tanpa script).' };
    }
  }

  let opsiJson, kunciJson;
  try {
    opsiJson = JSON.parse(row[10]);
    kunciJson = JSON.parse(row[11]);
  } catch (_err) {
    return { valid: false, error: 'opsi_json atau kunci_atau_bobot bukan JSON valid.' };
  }

  if (!Array.isArray(opsiJson) || opsiJson.length !== 5) {
    return { valid: false, error: 'opsi_json wajib memiliki tepat 5 opsi (a-e).' };
  }

  const normKat = tahap === 'SKD' ? kategori.toUpperCase() : kategori;
  if (normKat === 'TKP') {
    const weights = ['a', 'b', 'c', 'd', 'e'].map((k) => Number(kunciJson[k])).sort();
    if (JSON.stringify(weights) !== JSON.stringify([1, 2, 3, 4, 5])) {
      return { valid: false, error: 'Bobot TKP harus berisi angka unik 1, 2, 3, 4, 5.' };
    }
  } else if (!['a', 'b', 'c', 'd', 'e'].includes(String(kunciJson.kunci || '').toLowerCase())) {
    return { valid: false, error: 'kunci_atau_bobot harus memiliki {"kunci":"a".."e"}.' };
  }

  return {
    valid: true,
    payload: {
      hash_teks: hashTeks,
      tahap: tahap,
      kategori: normKat,
      sub_kategori: subKategori,
      kesulitan: kesulitan,
      tahun_edisi: tahunEdisi,
      target_instansi: targetInstansi,
      pertanyaan: pertanyaan,
      gambar_url: gambarUrl,
      opsi_json: opsiJson,
      kunci_atau_bobot_json: kunciJson,
      pembahasan: pembahasan,
      quality_score: qualityScore,
      is_active: true
    }
  };
}

function pullQuestionReports() {
  const creds = getSupabaseCreds_();
  if (!creds) return;

  const endpoint = `${creds.url}/rest/v1/question_reports?status=eq.OPEN&order=created_at.desc&limit=100`;
  const resp = UrlFetchApp.fetch(endpoint, {
    method: 'get',
    headers: {
      apikey: creds.key,
      Authorization: `Bearer ${creds.key}`
    },
    muteHttpExceptions: true
  });

  if (resp.getResponseCode() !== 200) {
    SpreadsheetApp.getUi().alert('Gagal menarik laporan: ' + resp.getContentText());
    return;
  }

  const data = JSON.parse(resp.getContentText());
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_REPORTS);
  if (!sheet) {
    setupSheets();
    sheet = ss.getSheetByName(SHEET_REPORTS);
  }

  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, 6).clearContent();
  }

  if (data.length > 0) {
    const rows = data.map((r) => [
      r.id,
      r.question_id,
      r.pelapor_nama || r.user_id || 'Anonim',
      r.alasan,
      r.status,
      r.created_at
    ]);
    sheet.getRange(2, 1, rows.length, 6).setValues(rows);
  }
  SpreadsheetApp.getUi().alert(`Ditemukan ${data.length} laporan soal berstatus OPEN.`);
}

function archiveSyncedRows() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const staging = ss.getSheetByName(SHEET_STAGING);
  const archive = ss.getSheetByName(SHEET_ARCHIVE);
  if (!staging || !archive || staging.getLastRow() < 2) return;

  const data = staging.getDataRange().getValues();
  const keep = [data[0]];
  let moved = 0;

  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).trim().toUpperCase() === 'SYNCED') {
      archive.appendRow(data[i]);
      moved++;
    } else {
      keep.push(data[i]);
    }
  }

  staging.clearContents();
  staging.getRange(1, 1, keep.length, keep[0].length).setValues(keep);
  SpreadsheetApp.getUi().alert(`${moved} baris SYNCED dipindahkan ke ${SHEET_ARCHIVE}.`);
}
