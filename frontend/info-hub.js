/**
 * AMBISINASN — Pusat Informasi, Formasi, Syarat & Dokumen Resmi CASN 2026/2027
 * Disusun & dikelompokkan langsung dari dokumen resmi pada 9 repositori Google Drive.
 */

window.CASN_INFO_HUB = {
  meta: {
    nomorSuratBkn: '7758/B-KS.04.01/SD/K/2026',
    tanggalSuratBkn: '24 November 2026',
    kepmenFormasi: 'KepmenPANRB Nomor 613 Tahun 2026',
    suratMenpan: 'B/1553/M.SM.01.00/2026',
    kepmenPg: 'KepmenPANRB Nomor 674 Tahun 2026'
  },

  jadwal2026: [
    { no: 1, tahap: 'Pengumuman Seleksi CPNS', tanggal: '25 Nov – 09 Des 2026', fase: 'Pendaftaran', highlight: true },
    { no: 2, tahap: 'Pendaftaran Seleksi (Portal SSCASN)', tanggal: '27 Nov – 21 Des 2026', fase: 'Pendaftaran', highlight: true },
    { no: 3, tahap: 'Seleksi Administrasi Berkas', tanggal: '27 Nov 2026 – 04 Jan 2027', fase: 'Administrasi', highlight: true },
    { no: 4, tahap: 'Pengumuman Hasil Seleksi Administrasi', tanggal: '05 – 08 Jan 2027', fase: 'Administrasi' },
    { no: 5, tahap: 'Masa Sanggah & Jawab Sanggah Administrasi', tanggal: '09 – 13 Jan 2027', fase: 'Administrasi' },
    { no: 6, tahap: 'Pengumuman Pasca Masa Sanggah', tanggal: '14 – 16 Jan 2027', fase: 'Administrasi' },
    { no: 7, tahap: 'Pemetaan & Penjadwalan Titik Lokasi SKD', tanggal: '17 – 26 Jan 2027', fase: 'SKD CAT' },
    { no: 8, tahap: 'Pengumuman Daftar Peserta, Waktu & Tempat SKD', tanggal: '27 Jan – 01 Feb 2027', fase: 'SKD CAT' },
    { no: 9, tahap: 'Pelaksanaan Ujian SKD CPNS (CAT BKN)', tanggal: '02 – 21 Feb 2027', fase: 'SKD CAT', major: true },
    { no: 10, tahap: 'Pengolahan Nilai & Pengumuman Hasil SKD', tanggal: '17 Feb – 07 Mar 2027', fase: 'SKD CAT' },
    { no: 11, tahap: 'Pemilihan Titik Lokasi & Penjadwalan SKB CAT', tanggal: '16 – 29 Mar 2027', fase: 'SKB' },
    { no: 12, tahap: 'Pelaksanaan SKB CPNS dengan CAT BKN', tanggal: '30 Mar – 06 Apr 2027', fase: 'SKB', major: true },
    { no: 13, tahap: 'Pelaksanaan SKB Tambahan Non-CAT Instansi', tanggal: '03 – 12 Apr 2027', fase: 'SKB' },
    { no: 14, tahap: 'Integrasi Nilai SKD (40%) & SKB (60%)', tanggal: '13 – 17 Apr 2027', fase: 'Kelulusan' },
    { no: 15, tahap: 'Pengumuman Hasil Akhir Kelulusan CPNS', tanggal: '15 – 20 Apr 2027', fase: 'Kelulusan', major: true },
    { no: 16, tahap: 'Masa Sanggah Akhir & Pengumuman Pasca Sanggah', tanggal: '21 Apr – 02 Mei 2027', fase: 'Kelulusan' },
    { no: 17, tahap: 'Pengisian DRH & Usul Penetapan NIP CPNS', tanggal: '03 – 22 Mei 2027', fase: 'Pemberkasan NIP' }
  ],

  instansiPrioritas2026: [
    'Kementerian Keuangan', 'Badan Pemeriksa Keuangan (BPK)', 'BPKP', 'Kejaksaan Agung',
    'Mahkamah Agung', 'Kementerian Kesehatan', 'Kemendiktisaintek', 'Kemendikdasmen',
    'Badan Siber dan Sandi Negara (BSSN)', 'Kementerian Hukum', 'Kementerian HAM',
    'Kementerian Imigrasi & Pemasyarakatan', 'Badan Pusat Statistik (BPS)', 'Badan Gizi Nasional',
    'Kementerian Agama', 'Kementerian Pertanian', 'Kementerian Kehutanan', 'Kementerian Koperasi',
    'KKP', 'Kementerian Luar Negeri', 'Kemenpora', 'Kemendukbangga', 'BIN', 'Polri'
  ],

  formasiDocs: [
    { instansi: 'Kementerian Keuangan (Kemenkeu)', kategori: 'Fiskal & Keuangan Negara', fileId: '1gVHkKa4erQdQixbvgo8t6OcFmx_EQiJZ', badge: 'Formasi 2026' },
    { instansi: 'Badan Pemeriksa Keuangan (BPK RI)', kategori: 'Pemeriksa & Audit Negara', fileId: '1o21Qs8cjiHcolSlindLWdE6IPsGVLTjc', badge: 'Formasi 2026' },
    { instansi: 'BPKP — Pengumuman Formasi Utama', kategori: 'Pengawasan Keuangan & Pembangunan', fileId: '1oCE-8hBwFIwB_a8qS6Qbn69tKnhumekg', badge: 'Formasi 2026' },
    { instansi: 'BPKP — Rincian Jabatan & Kualifikasi Pendidikan', kategori: 'Matriks Kualifikasi S1/D4/D3', fileId: '1AEvhWepDlt0OAxuCPxXqjJ9ZwIbNXC94', badge: 'Kualifikasi' },
    { instansi: 'BPKP — Rincian Alokasi Unit Penempatan', kategori: 'Peta Penempatan Pusat & Perwakilan', fileId: '1ECyOeajTsVuW7K2V9Dpfe2DU0A9pw5nM', badge: 'Penempatan' },
    { instansi: 'Badan Siber dan Sandi Negara (BSSN)', kategori: 'Keamanan Siber & Sandi', fileId: '11ZyGYRxzjXzE7NiMwWD7tz-qJxOkKb8j', badge: 'Formasi 2026' },
    { instansi: 'Kejaksaan Agung Republik Indonesia', kategori: 'Penegakan Hukum & Kejaksaan', fileId: '1El8PCz3YX6yxEne1CDMsUp3qEcSzXzyF', badge: 'Formasi 2026' },
    { instansi: 'Kementerian Kesehatan (Kemenkes)', kategori: 'Tenaga Kesehatan & Medis PHTC', fileId: '1S8xm4Cl6mndjhimju_nBLkwAgT9sk11m', badge: 'Formasi 2026' },
    { instansi: 'Kementerian Hukum (Kemenkum)', kategori: 'Analis Hukum & Regulasi', fileId: '1C-XuRsGqKj7y2uSKJIM43FWo4KTB4Sc9', badge: 'Formasi 2026' },
    { instansi: 'Kementerian Hak Asasi Manusia (KemenHAM)', kategori: 'Pelayanan & Pemajuan HAM', fileId: '1nLBl-XtEjbkF59t6wrGkhS0GXC6v_5Z2', badge: 'Formasi 2026' },
    { instansi: 'Kementerian Koperasi (Kemenkop)', kategori: 'Ekonomi Kerakyatan & Koperasi', fileId: '1qNspTV5PAnNp09DcKBjPWfDi42RCqO94', badge: 'Formasi 2026' },
    { instansi: 'Kepolisian Negara RI (Penerimaan CPNS Polri)', kategori: 'ASN Teknis Lingkungan Polri', fileId: '1ftErEBhhDYYJc1fu_0-jZ7Ov4kHTCo8B', badge: 'Formasi 2026' },
    { instansi: 'Jadwal Resmi Seleksi CPNS TA 2026 (Surat BKN)', kategori: '27 Tahapan Nasional BKN', fileId: '1gyBHR21OIoG2hZ6zVeAl-0CCdxk1TEEG', badge: 'Surat Dinas BKN' },
    { instansi: 'Kebijakan Kebutuhan ASN TA 2026 (Surat MenPANRB)', kategori: 'Prinsip Zero Growth & Prioritas PHTC', fileId: '1G-7RmNPVmdc4NSmRdH-TZ1CqGdjhncz1', badge: 'Surat MenPANRB' }
  ],

  alurSscasn: [
    {
      step: '01',
      title: 'Pembuatan Akun & Cek Identitas Dukcapil',
      desc: 'Akses daftar-sscasn.bkn.go.id, siapkan NIK, Nomor KK, nama lengkap, tempat/tanggal lahir sesuai KTP, email aktif, dan nomor HP.'
    },
    {
      step: '02',
      title: 'Swafoto Liveness Detection & Aktivasi MFA',
      desc: 'Sistem SSCASN v1.1 mewajibkan verifikasi wajah langsung (Liveness Detection) serta aktivasi Multi-Factor Authentication (MFA) saat login.'
    },
    {
      step: '03',
      title: 'Pengisian Biodata & Kualifikasi Pendidikan',
      desc: 'Pastikan akreditasi kampus/prodi saat tanggal kelulusan sesuai ijazah, serta gelar depan/belakang diketik akurat tanpa singkatan liar.'
    },
    {
      step: '04',
      title: 'Pemilihan 1 Formasi & Unggah Dokumen e-Meterai',
      desc: 'Pelamar hanya boleh memilih 1 instansi dan 1 jabatan dalam 1 periode seleksi. Bubuhkan e-Meterai Rp10.000 resmi di sebelah kiri tanda tangan tanpa menimpa teks.'
    },
    {
      step: '05',
      title: 'Resume Akhir & Cetak Kartu Pendaftaran',
      desc: 'Periksa ulang seluruh pratinjau PDF sebelum klik Akhiri Proses Pendaftaran. Setelah diakhiri, data terkunci permanen.'
    }
  ],

  syaratDanDokumen: [
    {
      judul: 'Buku Panduan Resmi Pembuatan Akun & Pendaftaran SSCASN BKN (38 Hal)',
      jenis: 'Panduan Resmi BKN v1.1',
      fileId: '1xEztWlvWBBF4T6Kam9Lwc5g4ll6X0RAq',
      ext: 'PDF'
    },
    {
      judul: 'Buku Petunjuk Pendaftaran Seleksi CPNS Lengkap',
      jenis: 'Pedoman Teknis Pelamar',
      fileId: '1i_x5rHwyY7CgwQ9CtnZ-2Di95BMsAzij',
      ext: 'PDF'
    },
    {
      judul: 'Template Surat Lamaran Pelamar CPNS (Contoh Resmi Kejaksaan RI)',
      jenis: 'Template Dokumen Word',
      fileId: '1MbcxK4jJiooDD2R4sUGi9CXQj_jW0QHu',
      ext: 'DOC'
    },
    {
      judul: 'Template Surat Pernyataan Diri Pendaftar CPNS',
      jenis: 'Template Dokumen Word',
      fileId: '1IGvQoApNOxTzrtqFX3A6xdb8QqCR7WV8',
      ext: 'DOC'
    },
    {
      judul: 'Template Surat Pernyataan 5 Poin Lampiran Peraturan BKN',
      jenis: 'Template Wajib BKN',
      fileId: '1qIPC6JEJJGlfpyFz55yxHTTi8Qc9XXV-',
      ext: 'DOC'
    },
    {
      judul: 'Materi Pokok Resmi Soal SKB dengan CAT BKN (Surat MenPANRB 5457)',
      jenis: 'Kisi-Kisi SKB Per Jabatan',
      fileId: '1Ta8M3WvsZkUTKVaJTjabwuVRKKRCJZPm',
      ext: 'PDF'
    },
    {
      judul: 'Kisi-Kisi Resmi SKD CPNS KemenPANRB (TWK, TIU, TKP)',
      jenis: 'Regulasi Ambang Batas',
      fileId: '1cw2KIPf1myvyFNf0Nvzd8DtlVAiw8d3b',
      ext: 'PDF'
    },
    {
      judul: 'Booklet Core Values ASN BerAKHLAK (Rujukan Utama TKP & Wawancara SKB)',
      jenis: 'Modul Nilai Dasar ASN',
      fileId: '1MwmYtwwu7pm6QuZGVMDW-thTuhed_ivp',
      ext: 'PDF'
    },
    {
      judul: 'Bahan Sosialisasi Resmi 4 Pilar MPR RI (Pancasila, UUD 1945, NKRI, Bhinneka)',
      jenis: 'Rujukan Induk TWK',
      fileId: '10pjZyA2RSg8xC0bNAXMtpIqfrKNWn9Pt',
      ext: 'PDF'
    },
    {
      judul: 'Cheat Sheet TWK & TKP + Tracker Nilai TryOut SKD Gratis',
      jenis: 'Spreadsheet Evaluasi Mandiri',
      fileId: '1pNlg4-thYF8OugAx9x7oaMGJT4oWUC2X',
      ext: 'XLSX'
    }
  ],

  koleksiRepositori: [
    { nama: 'Repositori 01 — Kumpulan E-Book & Paket Bongkar CPNS', folderId: '1mK4x6Xl8f2ITdbfiUmVeizyf10n1ut11', isi: 'E-Book CPNS 1 & 2, Panduan Kemenkes, Paket Bongkar' },
    { nama: 'Repositori 02 — Bank Modul TWK, TIU, TKP & Subfolder SKB', folderId: '13zSAg5own5wGj0B4lidF3-9emOdg5cKe', isi: 'SKB Kehakiman, Perhubungan, Pertanahan, Nakes, Pertanian' },
    { nama: 'Repositori 03 — Amunisi SKD & 10 Paket Simulasi Lengkap', folderId: '18moUJITS1hexPiDap5YZccfQX7f2-mXD', isi: 'Simulasi 1–10 (110 Soal + Pembahasan), Master SKD' },
    { nama: 'Repositori 04 — Sukses CPNS 2026 & Kisi-Kisi', folderId: '1itq1qh1PomkPjqnWi09Az7ptHyIK3G_q', isi: 'Bank Soal ASN, Buku Jitu, Materi TWK HOTS' },
    { nama: 'Repositori 05 — Spesialis TIU & Asesmen Diagnostik 4 Tahap', folderId: '1akhqFjGi4GHfdA2UtgXc0DHLHeKltFoE', isi: 'Infografis Rumus Cepat, Diagnostik TIU' },
    { nama: 'Repositori 06 — Catatan Terstruktur & Regulasi Pendaftaran', folderId: '1AAPslxn-n8seA3yCAVDRC7IslYLiMRqm', isi: 'Catatan TWK/TIU/TKP, FR SKD, Kabar ASN 2026' },
    { nama: 'Repositori 07 — Kumpulan Latihan TIU & Tracker Skor', folderId: '12FkV5MVSzUqaZaKfFGYO6YJU9a07fS8c', isi: '8 Part Latsol TIU, Pecahan Istimewa, Tracker TO' },
    { nama: 'Repositori 08 — Asupan Otak FR, Cheat Sheet & SKB Pokok', folderId: '1LsN4hKBuXWV32nT0DirMWP2713tP8qYH', isi: 'FR Terkini, Cheat Sheet TWK/TKP, Materi Pokok SKB 5457' },
    { nama: 'Repositori 09 — Rincian Formasi 2026, SSCASN & Berkas Lamaran', folderId: '1gAbl4vxWP8E1P_48JNvBlKQJ9mVoKKwh', isi: '12 PDF Formasi Instansi 2026, Panduan SSCASN, Surat Lamaran' }
  ]
};
