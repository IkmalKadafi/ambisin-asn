// ============================================================================
// AMBISINASN - Local Demo Bank & Formasi Rule Knowledge Base
// Sinkron 100% dengan supabase/seed.sql (28 Soal SKD+SKB & 9 Rule Formasi)
// ============================================================================

window.FORMASI_RULES_LOCAL = [
  {
    jabatan: 'Pranata Komputer',
    instansi_scope: 'PUSAT',
    rumpun_skb: 'Pranata Komputer',
    jumlah_soal_skb: 80,
    ada_skb_tambahan: true,
    bobot_cat_persen: 50,
    catatan_skema: 'Jabatan teknis/hitungan (80 soal SKB CAT, 90 menit). Instansi Pusat: SKB CAT min 50% + SKB Tambahan (Praktik Kerja/Wawancara) maks 50%.'
  },
  {
    jabatan: 'Pranata Komputer',
    instansi_scope: 'DAERAH',
    rumpun_skb: 'Pranata Komputer',
    jumlah_soal_skb: 80,
    ada_skb_tambahan: false,
    bobot_cat_persen: 100,
    catatan_skema: 'Jabatan teknis/hitungan (80 soal SKB CAT, 90 menit). Instansi Daerah umumnya 100% SKB CAT BKN (atau CAT min 60% jika ada tambahan).'
  },
  {
    jabatan: 'Analis Kebijakan',
    instansi_scope: 'PUSAT',
    rumpun_skb: 'Analis Kebijakan',
    jumlah_soal_skb: 100,
    ada_skb_tambahan: true,
    bobot_cat_persen: 50,
    catatan_skema: 'Jabatan non-hitungan (100 soal SKB CAT, 90 menit). Instansi Pusat: SKB CAT min 50% + Wawancara/Psikotes maks 50%.'
  },
  {
    jabatan: 'Analis Kebijakan',
    instansi_scope: 'DAERAH',
    rumpun_skb: 'Analis Kebijakan',
    jumlah_soal_skb: 100,
    ada_skb_tambahan: false,
    bobot_cat_persen: 100,
    catatan_skema: 'Jabatan non-hitungan (100 soal SKB CAT, 90 menit). Instansi Daerah umumnya 100% SKB CAT BKN.'
  },
  {
    jabatan: 'Auditor',
    instansi_scope: 'PUSAT',
    rumpun_skb: 'Auditor',
    jumlah_soal_skb: 80,
    ada_skb_tambahan: true,
    bobot_cat_persen: 60,
    catatan_skema: 'Jabatan hitungan & audit sektor publik (80 soal SKB CAT, 90 menit). Instansi Pusat: SKB CAT 60% + Psikotes/Wawancara 40%.'
  },
  {
    jabatan: 'Auditor',
    instansi_scope: 'DAERAH',
    rumpun_skb: 'Auditor',
    jumlah_soal_skb: 80,
    ada_skb_tambahan: false,
    bobot_cat_persen: 100,
    catatan_skema: 'Jabatan hitungan & audit sektor publik (80 soal SKB CAT, 90 menit). Inspektorat Daerah umumnya 100% SKB CAT BKN.'
  },
  {
    jabatan: 'Tenaga Kesehatan',
    instansi_scope: 'ALL',
    rumpun_skb: 'Tenaga Kesehatan',
    jumlah_soal_skb: 100,
    ada_skb_tambahan: false,
    bobot_cat_persen: 100,
    catatan_skema: 'Jabatan non-hitungan (100 soal SKB CAT, 90 menit). Fokus regulasi kesehatan nasional, keselamatan pasien, dan kasus klinis.'
  },
  {
    jabatan: 'Guru / Pendidik',
    instansi_scope: 'ALL',
    rumpun_skb: 'Guru / Pendidik',
    jumlah_soal_skb: 100,
    ada_skb_tambahan: true,
    bobot_cat_persen: 60,
    catatan_skema: 'Jabatan non-hitungan (100 soal SKB CAT, 90 menit). Mencakup kompetensi pedagogik, kurikulum nasional, dan asesmen pembelajaran.'
  },
  {
    jabatan: 'Analis Hukum',
    instansi_scope: 'ALL',
    rumpun_skb: 'Analis Hukum',
    jumlah_soal_skb: 100,
    ada_skb_tambahan: true,
    bobot_cat_persen: 50,
    catatan_skema: 'Jabatan non-hitungan (100 soal SKB CAT, 90 menit). Mencakup hierarki perundang-undangan, hukum administrasi negara, dan legal drafting.'
  }
];

window.DEMO_QUESTIONS = [
  // ================= TWK (6 Soal) =================
  {
    id: 'demo-twk-1', tahap: 'SKD', kategori: 'TWK', sub_kategori: 'Pilar Negara', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Pasal 1 ayat (2) UUD NRI Tahun 1945 hasil amandemen menegaskan bahwa kedaulatan berada di tangan rakyat dan dilaksanakan menurut...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Ketetapan MPR' },
      { id: 'b', text: 'Undang-Undang Dasar' },
      { id: 'c', text: 'Keputusan Presiden' },
      { id: 'd', text: 'Undang-Undang Organik' },
      { id: 'e', text: 'Peraturan Pemerintah' }
    ],
    _demo_kunci: { kunci: 'b' },
    _demo_pembahasan: 'Berdasarkan Pasal 1 ayat (2) UUD NRI Tahun 1945 pasca-amandemen ketiga: "Kedaulatan berada di tangan rakyat dan dilaksanakan menurut Undang-Undang Dasar."'
  },
  {
    id: 'demo-twk-2', tahap: 'SKD', kategori: 'TWK', sub_kategori: 'Integritas', kesulitan: 'Mudah', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Seorang pejabat pengadaan menolak pemberian parsel hari raya dari rekanan yang sedang mengikuti lelang proyek di instansinya. Sikap ini mencerminkan nilai integritas inti berupa...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Peduli' },
      { id: 'b', text: 'Kerja keras' },
      { id: 'c', text: 'Jujur dan anti-gratifikasi' },
      { id: 'd', text: 'Sederhana' },
      { id: 'e', text: 'Mandiri' }
    ],
    _demo_kunci: { kunci: 'c' },
    _demo_pembahasan: 'Menolak pemberian dari pihak yang memiliki konflik kepentingan (vendor tender) merupakan wujud nyata kejujuran dan kepatuhan anti-gratifikasi.'
  },
  {
    id: 'demo-twk-3', tahap: 'SKD', kategori: 'TWK', sub_kategori: 'Nasionalisme', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Semangat nasionalisme Indonesia yang inklusif dan menghargai keberagaman suku, agama, serta ras tanpa merendahkan bangsa lain dikenal sebagai prinsip...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Chauvinisme' },
      { id: 'b', text: 'Etnosentrisme' },
      { id: 'c', text: 'Nasionalisme humanis-religius' },
      { id: 'd', text: 'Primordialisme' },
      { id: 'e', text: 'Eksklusivisme' }
    ],
    _demo_kunci: { kunci: 'c' },
    _demo_pembahasan: 'Nasionalisme Indonesia berlandaskan Pancasila (humanis-religius dan terbuka), berbeda dari chauvinisme yang merendahkan bangsa lain.'
  },
  {
    id: 'demo-twk-4', tahap: 'SKD', kategori: 'TWK', sub_kategori: 'Bela Negara', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Berdasarkan UU Nomor 23 Tahun 2019 tentang Pengelolaan Sumber Daya Nasional untuk Pertahanan Negara, keikutsertaan warga negara dalam usaha bela negara salah satunya diselenggarakan melalui...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Wajib militer penuh bagi seluruh lulusan perguruan tinggi' },
      { id: 'b', text: 'Pengabdian sesuai profesi' },
      { id: 'c', text: 'Pembentukan milisi sipil di setiap desa' },
      { id: 'd', text: 'Pengambilalihan wewenang aparat penegak hukum' },
      { id: 'e', text: 'Penolakan kerja sama internasional' }
    ],
    _demo_kunci: { kunci: 'b' },
    _demo_pembahasan: 'Pasal 6 ayat (2) UU 23/2019 menyebutkan bela negara dilaksanakan melalui pendidikan kewarganegaraan, pelatihan dasar kemiliteran secara wajib, pengabdian sebagai prajurit TNI, dan pengabdian sesuai profesi.'
  },
  {
    id: 'demo-twk-5', tahap: 'SKD', kategori: 'TWK', sub_kategori: 'Bahasa Indonesia', kesulitan: 'Mudah', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Manakah kalimat di bawah ini yang menggunakan penulisan kata baku sesuai EYD V dan KBBI?',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Apotik tersebut menyediakan obat generik berkualitas.' },
      { id: 'b', text: 'Pemerintah menganalisa resiko inflasi akhir tahun.' },
      { id: 'c', text: 'Jadwal praktik dokter spesialis telah diperbarui secara daring.' },
      { id: 'd', text: 'Atlit nasional berhasil meraih medali emas di kejuaraan dunia.' },
      { id: 'e', text: 'Kwalitas pelayanan publik harus ditingkatkan secara konsisten.' }
    ],
    _demo_kunci: { kunci: 'c' },
    _demo_pembahasan: 'Kata baku menurut KBBI: apotek, menganalisis, risiko, atlet, kualitas, jadwal, dan praktik.'
  },
  {
    id: 'demo-twk-6', tahap: 'SKD', kategori: 'TWK', sub_kategori: 'Pilar Negara', kesulitan: 'Sulit', tahun_edisi: 2025, target_instansi: null,
    pertanyaan: 'Kebijakan pemerintah memberikan subsidi silang layanan kesehatan bagi masyarakat kurang mampu melalui PBI Jaminan Kesehatan merupakan pengamalan nyata Pancasila terutama sila ke...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Pertama' },
      { id: 'b', text: 'Kedua' },
      { id: 'c', text: 'Ketiga' },
      { id: 'd', text: 'Keempat' },
      { id: 'e', text: 'Kelima' }
    ],
    _demo_kunci: { kunci: 'e' },
    _demo_pembahasan: 'Pemerataan akses jaminan sosial bagi warga kurang mampu merupakan wujud keadilan distributif pada Sila ke-5: Keadilan Sosial bagi Seluruh Rakyat Indonesia.'
  },

  // ================= TIU (6 Soal termasuk SVG Figural) =================
  {
    id: 'demo-tiu-1', tahap: 'SKD', kategori: 'TIU', sub_kategori: 'Silogisme', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Semua peserta SKD yang lolos passing grade dan masuk peringkat 3x formasi berhak mengikuti SKB. Budi lolos passing grade namun tidak masuk peringkat 3x formasi. Kesimpulan yang sah adalah...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Budi berhak mengikuti SKB' },
      { id: 'b', text: 'Budi tidak berhak mengikuti SKB' },
      { id: 'c', text: 'Budi mengikuti SKB cadangan' },
      { id: 'd', text: 'Sebagian peserta seperti Budi lolos SKB' },
      { id: 'e', text: 'Tidak dapat ditarik kesimpulan' }
    ],
    _demo_kunci: { kunci: 'b' },
    _demo_pembahasan: 'Syarat mengikuti SKB bersifat konjungtif (DAN). Karena salah satu syarat gagal dipenuhi, Budi tidak berhak mengikuti SKB.'
  },
  {
    id: 'demo-tiu-2', tahap: 'SKD', kategori: 'TIU', sub_kategori: 'Deret Angka', kesulitan: 'Mudah', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Tentukan angka selanjutnya pada deret berikut: 3, 7, 15, 31, 63, ...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: '95' },
      { id: 'b', text: '115' },
      { id: 'c', text: '127' },
      { id: 'd', text: '128' },
      { id: 'e', text: '131' }
    ],
    _demo_kunci: { kunci: 'c' },
    _demo_pembahasan: 'Pola deret adalah (angka sebelumnya × 2) + 1 atau selisih +4, +8, +16, +32, +64. Maka 63 + 64 = 127.'
  },
  {
    id: 'demo-tiu-3', tahap: 'SKD', kategori: 'TIU', sub_kategori: 'Perbandingan Kuantitatif', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Suatu proyek digitalisasi arsip dapat diselesaikan oleh 12 pegawai dalam waktu 20 hari. Jika proyek harus selesai dalam 15 hari, berapa tambahan pegawai yang diperlukan?',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: '3 orang' },
      { id: 'b', text: '4 orang' },
      { id: 'c', text: '6 orang' },
      { id: 'd', text: '8 orang' },
      { id: 'e', text: '16 orang' }
    ],
    _demo_kunci: { kunci: 'b' },
    _demo_pembahasan: 'Perbandingan berbalik nilai: Beban kerja = 12 × 20 = 240 orang-hari. Untuk 15 hari dibutuhkan 240 / 15 = 16 orang. Tambahan pegawai = 16 - 12 = 4 orang.'
  },
  {
    id: 'demo-tiu-4', tahap: 'SKD', kategori: 'TIU', sub_kategori: 'Analogi Verbal', kesulitan: 'Mudah', tahun_edisi: 2025, target_instansi: null,
    pertanyaan: 'KONSTITUSI : PREAMBUL = BUKU : ...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Halaman' },
      { id: 'b', text: 'Kata Pengantar / Pendahuluan' },
      { id: 'c', text: 'Daftar Pustaka' },
      { id: 'd', text: 'Penerbit' },
      { id: 'e', text: 'Bab Penutup' }
    ],
    _demo_kunci: { kunci: 'b' },
    _demo_pembahasan: 'Preambul adalah bagian pembukaan pada konstitusi, sebagaimana Kata Pengantar/Pendahuluan adalah bagian pembuka pada sebuah buku.'
  },
  {
    id: 'demo-tiu-5', tahap: 'SKD', kategori: 'TIU', sub_kategori: 'Penalaran Analitis', kesulitan: 'Sulit', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Lima peserta ujian (A, B, C, D, E) duduk berderet satu baris. A duduk tepat di sebelah kanan B. C duduk di salah satu ujung kursi. D duduk di antara A dan E. Jika C duduk di ujung paling kiri, siapakah yang duduk tepat di tengah?',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'A' },
      { id: 'b', text: 'B' },
      { id: 'c', text: 'C' },
      { id: 'd', text: 'D' },
      { id: 'e', text: 'E' }
    ],
    _demo_kunci: { kunci: 'a' },
    _demo_pembahasan: 'Urutan dari kiri ke kanan: [1:C, 2:B, 3:A, 4:D, 5:E]. Yang duduk tepat di tengah (kursi ke-3) adalah A.'
  },
  {
    id: 'demo-tiu-6', tahap: 'SKD', kategori: 'TIU', sub_kategori: 'Figural Serial', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Perhatikan gambar pola rotasi titik biru pada kotak berikut! Tentukan posisi titik biru pada kotak ke-4 (?) yang melanjutkan pola secara konsisten.',
    gambar_url: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="420" height="100" viewBox="0 0 420 100"><rect width="420" height="100" rx="10" fill="%23f8fafc"/><g stroke="%23334155" stroke-width="2" fill="white"><rect x="20" y="15" width="70" height="70" rx="6"/><rect x="120" y="15" width="70" height="70" rx="6"/><rect x="220" y="15" width="70" height="70" rx="6"/><rect x="320" y="15" width="70" height="70" rx="6" stroke-dasharray="5,5"/></g><circle cx="35" cy="30" r="8" fill="%234f46e5"/><circle cx="175" cy="30" r="8" fill="%234f46e5"/><circle cx="275" cy="70" r="8" fill="%234f46e5"/><text x="347" y="58" font-family="sans-serif" font-size="26" font-weight="bold" fill="%2364748b">?</text></svg>',
    opsi_json: [
      { id: 'a', text: 'Sudut kiri atas' },
      { id: 'b', text: 'Sudut kanan atas' },
      { id: 'c', text: 'Sudut kanan bawah' },
      { id: 'd', text: 'Sudut kiri bawah' },
      { id: 'e', text: 'Tengah kotak' }
    ],
    _demo_kunci: { kunci: 'd' },
    _demo_pembahasan: 'Titik bergerak searah jarum jam sebesar 90 derajat setiap langkah: kiri atas -> kanan atas -> kanan bawah -> kiri bawah.'
  },

  // ================= TKP (6 Soal Lengkap Bobot 1-5) =================
  {
    id: 'demo-tkp-1', tahap: 'SKD', kategori: 'TKP', sub_kategori: 'Pelayanan Publik', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Saat jam istirahat baru dimulai, seorang warga lanjut usia datang terengah-engah karena salah jadwal dan sangat membutuhkan pengesahan dokumen hari itu juga. Sikap Anda...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Memintanya menunggu hingga jam istirahat selesai dengan sopan' },
      { id: 'b', text: 'Menjelaskan bahwa loket sudah tutup dan memintanya datang besok' },
      { id: 'c', text: 'Melayani keperluannya terlebih dahulu dengan ramah sebelum beristirahat' },
      { id: 'd', text: 'Menyuruh rekan kerja yang belum makan untuk melayaninya' },
      { id: 'e', text: 'Menerima berkasnya namun baru diproses sore hari' }
    ],
    _demo_kunci: { a: 4, b: 2, c: 5, d: 3, e: 1 },
    _demo_pembahasan: 'Aspek Pelayanan Publik menilai empati dan orientasi pelayanan prima. Melayani warga lansia yang mendesak terlebih dahulu dengan ramah mendapat poin 5.'
  },
  {
    id: 'demo-tkp-2', tahap: 'SKD', kategori: 'TKP', sub_kategori: 'TIK', kesulitan: 'Mudah', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Instansi Anda baru saja menerapkan aplikasi persuratan elektronik baru, namun beberapa pegawai senior tampak kesulitan menggunakannya. Sebagai rekan kerja, Anda...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Membiarkan mereka belajar sendiri dari buku panduan' },
      { id: 'b', text: 'Mengusulkan ke atasan agar sistem lama dipakai kembali' },
      { id: 'c', text: 'Membantu mengajarkan langkah-langkahnya secara sabar dan membuatkan ringkasan praktis' },
      { id: 'd', text: 'Mengerjakan seluruh tugas mereka agar cepat selesai' },
      { id: 'e', text: 'Menyarankan mereka mengikuti kursus komputer di luar jam kerja' }
    ],
    _demo_kunci: { a: 2, b: 1, c: 5, d: 3, e: 4 },
    _demo_pembahasan: 'Aspek TIK & Jejaring Kerja mengutamakan adaptasi teknologi sekaligus memberdayakan rekan kerja agar mandiri (poin 5).'
  },
  {
    id: 'demo-tkp-3', tahap: 'SKD', kategori: 'TKP', sub_kategori: 'Profesionalisme', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Anda sedang menghadapi masalah keluarga yang cukup berat di rumah, sementara hari ini Anda harus memimpin rapat koordinasi lintas unit yang krusial. Sikap Anda...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Tetap memimpin rapat secara fokus dan profesional hingga tuntas, lalu menyelesaikan urusan keluarga setelahnya' },
      { id: 'b', text: 'Membatalkan rapat secara mendadak tanpa pemberitahuan jelas' },
      { id: 'c', text: 'Hadir di rapat namun melampiaskan emosi kepada peserta rapat' },
      { id: 'd', text: 'Mendelegasikan rapat ke staf magang yang belum memahami materi' },
      { id: 'e', text: 'Meminta penundaan rapat beberapa jam setelah berkoordinasi dengan pimpinan bila sangat darurat' }
    ],
    _demo_kunci: { a: 5, b: 1, c: 2, d: 3, e: 4 },
    _demo_pembahasan: 'Aspek Profesionalisme menilai kemampuan menjaga fokus dan tanggung jawab kedinasan di tengah tekanan pribadi (poin 5).'
  },
  {
    id: 'demo-tkp-4', tahap: 'SKD', kategori: 'TKP', sub_kategori: 'Jejaring Kerja', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Tim Anda ditugaskan berkolaborasi dengan divisi lain yang terkenal kaku dan lambat merespons data. Agar proyek bersama selesai tepat waktu, langkah Anda...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Melaporkan kelambatan mereka langsung ke direktur utama sejak hari pertama' },
      { id: 'b', text: 'Membangun komunikasi proaktif, menyepakati jadwal milestone bersama, dan menindaklanjuti secara berkala' },
      { id: 'c', text: 'Mengerjakan bagian tim sendiri saja dan membiarkan bagian mereka kosong' },
      { id: 'd', text: 'Menyindir mereka di grup percakapan kantor agar segera bergerak' },
      { id: 'e', text: 'Menunggu sampai mereka menghubungi tim Anda lebih dulu' }
    ],
    _demo_kunci: { a: 3, b: 5, c: 2, d: 1, e: 4 },
    _demo_pembahasan: 'Aspek Jejaring Kerja menuntut komunikasi proaktif dan kesepakatan milestone kolaboratif tanpa memicu konflik (poin 5).'
  },
  {
    id: 'demo-tkp-5', tahap: 'SKD', kategori: 'TKP', sub_kategori: 'Sosial Budaya', kesulitan: 'Mudah', tahun_edisi: 2025, target_instansi: null,
    pertanyaan: 'Anda ditempatkan bertugas di daerah terpencil yang memiliki adat kebiasaan masyarakat yang sangat berbeda dengan daerah asal Anda. Sikap Anda...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Mengajukan mutasi kembali ke kota asal secepat mungkin' },
      { id: 'b', text: 'Hanya bergaul dengan sesama pegawai pendatang saja' },
      { id: 'c', text: 'Mempelajari, menghormati adat setempat, dan berbaur aktif dengan masyarakat selama selaras dengan hukum nasional' },
      { id: 'd', text: 'Meminta warga setempat mengikuti kebiasaan daerah asal Anda' },
      { id: 'e', text: 'Bersikap acuh tak acuh yang penting pekerjaan kantor beres' }
    ],
    _demo_kunci: { a: 1, b: 2, c: 5, d: 3, e: 4 },
    _demo_pembahasan: 'Aspek Sosial Budaya menilai kepekaan kultural, adaptasi ASN sebagai perekat bangsa, dan penghormatan terhadap kearifan lokal (poin 5).'
  },
  {
    id: 'demo-tkp-6', tahap: 'SKD', kategori: 'TKP', sub_kategori: 'Anti-Radikalisme', kesulitan: 'Sulit', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Di grup media sosial alumni, seorang rekan membagikan tautan artikel provokatif yang mengajak menolak ideologi negara dan membenci kelompok tertentu. Tindakan Anda sebagai calon ASN...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Ikut menyebarkan tautan tersebut ke grup kantor agar ramai dibahas' },
      { id: 'b', text: 'Tidak ikut menyebarkan, mengingatkan secara santun tentang pentingnya persatuan & cek fakta, serta melapor ke kanal resmi jika melanggar hukum' },
      { id: 'c', text: 'Memaki rekan tersebut dengan kata-kata kasar di kolom grup' },
      { id: 'd', text: 'Diam saja namun menyukai unggahan tersebut' },
      { id: 'e', text: 'Keluar dari grup tanpa peduli dampaknya' }
    ],
    _demo_kunci: { a: 1, b: 5, c: 3, d: 2, e: 4 },
    _demo_pembahasan: 'Aspek Anti-Radikalisme menuntut keteguhan pada konsensus kebangsaan, tidak menyebar provokasi, edukasi santun, dan pelaporan sesuai hukum (poin 5).'
  },

  // ================= SKB (10 Soal Lintas Jabatan & Instansi) =================
  {
    id: 'demo-skb-prakom-1', tahap: 'SKB', kategori: 'Pranata Komputer', sub_kategori: 'Basis Data & SQL', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Pada perancangan basis data relasional, proses menghilangkan ketergantungan transitif antar-atribut non-kunci disebut normalisasi tahap...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: '1NF (First Normal Form)' },
      { id: 'b', text: '2NF (Second Normal Form)' },
      { id: 'c', text: '3NF (Third Normal Form)' },
      { id: 'd', text: 'BCNF' },
      { id: 'e', text: '4NF' }
    ],
    _demo_kunci: { kunci: 'c' },
    _demo_pembahasan: '3NF mensyaratkan tabel berada dalam 2NF dan tidak memiliki ketergantungan transitif antar-atribut non-kunci.'
  },
  {
    id: 'demo-skb-prakom-2', tahap: 'SKB', kategori: 'Pranata Komputer', sub_kategori: 'Keamanan Informasi & SPBE', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: 'Kementerian Komdigi',
    pertanyaan: 'Dalam kerangka Sistem Pemerintahan Berbasis Elektronik (SPBE) yang dikoordinasikan bersama Kementerian Komdigi, keamanan informasi menjamin kerahasiaan, keutuhan, dan...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Ketersediaan (Availability)' },
      { id: 'b', text: 'Kecepatan akses bebas tanpa autentikasi' },
      { id: 'c', text: 'Keterbukaan seluruh basis data rahasia' },
      { id: 'd', text: 'Penghapusan enkripsi' },
      { id: 'e', text: 'Desentralisasi tanpa standar' }
    ],
    _demo_kunci: { kunci: 'a' },
    _demo_pembahasan: 'Tiga pilar keamanan informasi (CIA Triad) dalam standar SPBE adalah Confidentiality, Integrity, dan Availability.'
  },
  {
    id: 'demo-skb-prakom-3', tahap: 'SKB', kategori: 'Pranata Komputer', sub_kategori: 'Jaringan & Infrastruktur', kesulitan: 'Mudah', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Pada model referensi OSI 7 Layer, perangkat Router bekerja terutama pada lapisan...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Physical Layer' },
      { id: 'b', text: 'Data Link Layer' },
      { id: 'c', text: 'Network Layer' },
      { id: 'd', text: 'Transport Layer' },
      { id: 'e', text: 'Application Layer' }
    ],
    _demo_kunci: { kunci: 'c' },
    _demo_pembahasan: 'Router menentukan rute paket berdasarkan IP Address pada lapisan ke-3 yaitu Network Layer.'
  },
  {
    id: 'demo-skb-analis-1', tahap: 'SKB', kategori: 'Analis Kebijakan', sub_kategori: 'Siklus Kebijakan Publik', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Tahap dalam siklus kebijakan publik yang bertujuan menilai apakah suatu kebijakan mencapai sasaran dan memberikan dampak sesuai harapan disebut...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Agenda Setting' },
      { id: 'b', text: 'Formulasi Kebijakan' },
      { id: 'c', text: 'Legitimasi Kebijakan' },
      { id: 'd', text: 'Implementasi Kebijakan' },
      { id: 'e', text: 'Evaluasi Kebijakan' }
    ],
    _demo_kunci: { kunci: 'e' },
    _demo_pembahasan: 'Evaluasi kebijakan menilai efektivitas, efisiensi, kecukupan, dan dampak kebijakan setelah diimplementasikan.'
  },
  {
    id: 'demo-skb-analis-2', tahap: 'SKB', kategori: 'Analis Kebijakan', sub_kategori: 'Instrumen Policy Brief', kesulitan: 'Mudah', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Dokumen ringkas berbasis bukti riset yang ditujukan kepada pengambil keputusan untuk menawarkan opsi solusi atas masalah publik disebut...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Nota Dinas Rutin' },
      { id: 'b', text: 'Policy Brief' },
      { id: 'c', text: 'Berita Acara Pemeriksaan' },
      { id: 'd', text: 'Laporan Kas Keuangan' },
      { id: 'e', text: 'Skripsi Akademik' }
    ],
    _demo_kunci: { kunci: 'b' },
    _demo_pembahasan: 'Policy Brief menyajikan analisis masalah dan rekomendasi kebijakan secara ringkas kepada pembuat keputusan.'
  },
  {
    id: 'demo-skb-auditor-1', tahap: 'SKB', kategori: 'Auditor', sub_kategori: 'Audit Sektor Publik', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Jenis audit yang berfokus pada penilaian aspek ekonomi, efisiensi, dan efektivitas (3E) atas pelaksanaan program pemerintah adalah...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Audit Laporan Keuangan' },
      { id: 'b', text: 'Audit Kinerja' },
      { id: 'c', text: 'Audit Kepatuhan Murni' },
      { id: 'd', text: 'Audit Stock Opname' },
      { id: 'e', text: 'Review Kas Kecil' }
    ],
    _demo_kunci: { kunci: 'b' },
    _demo_pembahasan: 'Audit Kinerja (Performance Audit) menilai apakah program pemerintah dikelola secara ekonomis, efisien, dan efektif (3E).'
  },
  {
    id: 'demo-skb-auditor-2', tahap: 'SKB', kategori: 'Auditor', sub_kategori: 'Keuangan Negara', kesulitan: 'Sulit', tahun_edisi: 2026, target_instansi: 'Kementerian Keuangan',
    pertanyaan: 'Berdasarkan UU Nomor 17 Tahun 2003 tentang Keuangan Negara, kekuasaan pengelolaan keuangan negara dikuasakan Presiden kepada Menteri Keuangan selaku...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Pengguna Anggaran Kementerian' },
      { id: 'b', text: 'Pengelola Fiskal dan Bendahara Umum Negara (BUN)' },
      { id: 'c', text: 'Ketua Badan Pemeriksa Keuangan' },
      { id: 'd', text: 'Kepala Pemerintahan Daerah' },
      { id: 'e', text: 'Otoritas Moneter Independen' }
    ],
    _demo_kunci: { kunci: 'b' },
    _demo_pembahasan: 'Pasal 6 ayat (2) huruf a UU 17/2003 menyatakan Menteri Keuangan bertindak selaku pengelola fiskal (Bendahara Umum Negara/BUN).'
  },
  {
    id: 'demo-skb-nakes-1', tahap: 'SKB', kategori: 'Tenaga Kesehatan', sub_kategori: 'Keselamatan Pasien', kesulitan: 'Mudah', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Langkah pertama dalam enam Sasaran Keselamatan Pasien (SKP) di fasilitas pelayanan kesehatan adalah...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Pemberian obat dosis tinggi langsung' },
      { id: 'b', text: 'Mengidentifikasi pasien dengan benar' },
      { id: 'c', text: 'Mengurangi jam kunjungan keluarga' },
      { id: 'd', text: 'Menunda operasi elektif' },
      { id: 'e', text: 'Mengganti rekam medis ke kertas' }
    ],
    _demo_kunci: { kunci: 'b' },
    _demo_pembahasan: 'SKP 1 adalah mengidentifikasi pasien dengan benar menggunakan minimal dua penanda identitas.'
  },
  {
    id: 'demo-skb-guru-1', tahap: 'SKB', kategori: 'Guru / Pendidik', sub_kategori: 'Asesmen Pembelajaran', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Asesmen yang dilakukan di awal pembelajaran untuk memetakan kesiapan, minat, dan kebutuhan belajar murid tanpa digunakan sebagai penentu nilai rapor disebut...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Asesmen Sumatif Akhir Tahun' },
      { id: 'b', text: 'Asesmen Diagnostik / Formatif Awal' },
      { id: 'c', text: 'Ujian Kelulusan Nasional' },
      { id: 'd', text: 'Penilaian Akreditasi Sekolah' },
      { id: 'e', text: 'Uji Kompetensi Guru' }
    ],
    _demo_kunci: { kunci: 'b' },
    _demo_pembahasan: 'Asesmen diagnostik (formatif awal) memetakan kesiapan peserta didik untuk merancang pembelajaran terdiferensiasi.'
  },
  {
    id: 'demo-skb-hukum-1', tahap: 'SKB', kategori: 'Analis Hukum', sub_kategori: 'Tata Urutan Perundang-undangan', kesulitan: 'Sedang', tahun_edisi: 2026, target_instansi: null,
    pertanyaan: 'Berdasarkan Pasal 7 ayat (1) UU Nomor 12 Tahun 2011, peraturan perundang-undangan yang kedudukannya tepat berada di bawah Undang-Undang/Perppu adalah...',
    gambar_url: null,
    opsi_json: [
      { id: 'a', text: 'Ketetapan MPR' },
      { id: 'b', text: 'Peraturan Presiden' },
      { id: 'c', text: 'Peraturan Pemerintah' },
      { id: 'd', text: 'Peraturan Daerah Provinsi' },
      { id: 'e', text: 'Peraturan Menteri' }
    ],
    _demo_kunci: { kunci: 'c' },
    _demo_pembahasan: 'Hierarki UU 12/2011: UUD 1945 -> Tap MPR -> UU/Perppu -> Peraturan Pemerintah (PP) -> Peraturan Presiden -> Perda Provinsi -> Perda Kab/Kota.'
  }
];
