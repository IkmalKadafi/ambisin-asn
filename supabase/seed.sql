-- ============================================================================
-- AMBISINASN - Comprehensive Seed Data (Formasi Rules, Packages, SKD & SKB)
-- Termasuk Soal TIU Figural berbasis SVG Data URI & SKB Spesifik Instansi
-- ============================================================================

INSERT INTO public.exam_packages (id, judul, deskripsi, tahap, durasi_menit, total_soal, tahun_edisi, is_published)
VALUES
(
    '11111111-1111-1111-1111-111111111111',
    'Tryout Simulasi SKD CPNS 2026 - Paket Perdana',
    'Paket simulasi terpadu mencakup seluruh sub-kisi TWK, TIU (Verbal, Numerik, Figural), dan TKP sesuai standar CAT BKN.',
    'SKD',
    30,
    18,
    2026,
    TRUE
)
ON CONFLICT (id) DO UPDATE SET
    judul = EXCLUDED.judul,
    deskripsi = EXCLUDED.deskripsi,
    durasi_menit = EXCLUDED.durasi_menit,
    total_soal = EXCLUDED.total_soal,
    is_published = TRUE;

-- ============================================================================
-- Rule Knowledge Base Formasi (Jabatan + Instansi -> Skema Belajar & Rumpun SKB)
-- ============================================================================
INSERT INTO public.formasi_rules (jabatan, instansi_scope, rumpun_skb, jumlah_soal_skb, ada_skb_tambahan, bobot_cat_persen, catatan_skema)
VALUES
(
    'Pranata Komputer', 'PUSAT', 'Pranata Komputer', 80, TRUE, 50,
    'Jabatan teknis/hitungan (80 soal SKB CAT, 90 menit). Instansi Pusat: SKB CAT min 50% + SKB Tambahan (Praktik Kerja/Wawancara) maks 50%.'
),
(
    'Pranata Komputer', 'DAERAH', 'Pranata Komputer', 80, FALSE, 100,
    'Jabatan teknis/hitungan (80 soal SKB CAT, 90 menit). Instansi Daerah umumnya 100% SKB CAT BKN (atau CAT min 60% jika ada tes tambahan).'
),
(
    'Analis Kebijakan', 'PUSAT', 'Analis Kebijakan', 100, TRUE, 50,
    'Jabatan non-hitungan (100 soal SKB CAT, 90 menit). Instansi Pusat: SKB CAT min 50% + Wawancara/Psikotes maks 50%.'
),
(
    'Analis Kebijakan', 'DAERAH', 'Analis Kebijakan', 100, FALSE, 100,
    'Jabatan non-hitungan (100 soal SKB CAT, 90 menit). Instansi Daerah umumnya 100% SKB CAT BKN.'
),
(
    'Auditor', 'PUSAT', 'Auditor', 80, TRUE, 60,
    'Jabatan hitungan & audit sektor publik (80 soal SKB CAT, 90 menit). Instansi Pusat (BPKP/Inspektorat/Kemenkeu): SKB CAT 60% + Psikotes/Wawancara 40%.'
),
(
    'Auditor', 'DAERAH', 'Auditor', 80, FALSE, 100,
    'Jabatan hitungan & audit sektor publik (80 soal SKB CAT, 90 menit). Inspektorat Daerah umumnya 100% SKB CAT BKN.'
),
(
    'Tenaga Kesehatan', 'ALL', 'Tenaga Kesehatan', 100, FALSE, 100,
    'Jabatan non-hitungan (100 soal SKB CAT, 90 menit). Fokus regulasi kesehatan nasional, keselamatan pasien, dan kasus klinis.'
),
(
    'Guru / Pendidik', 'ALL', 'Guru / Pendidik', 100, TRUE, 60,
    'Jabatan non-hitungan (100 soal SKB CAT, 90 menit). Mencakup kompetensi pedagogik, kurikulum nasional, dan evaluasi pembelajaran.'
),
(
    'Analis Hukum', 'ALL', 'Analis Hukum', 100, TRUE, 50,
    'Jabatan non-hitungan (100 soal SKB CAT, 90 menit). Mencakup tata urutan peraturan perundang-undangan, hukum administrasi negara, dan legal drafting.'
)
ON CONFLICT (jabatan, instansi_scope) DO UPDATE SET
    rumpun_skb = EXCLUDED.rumpun_skb,
    jumlah_soal_skb = EXCLUDED.jumlah_soal_skb,
    ada_skb_tambahan = EXCLUDED.ada_skb_tambahan,
    bobot_cat_persen = EXCLUDED.bobot_cat_persen,
    catatan_skema = EXCLUDED.catatan_skema;

-- ============================================================================
-- Bank Soal SKD (TWK, TIU termasuk Figural SVG, TKP)
-- ============================================================================
INSERT INTO public.questions (
    hash_teks, tahap, kategori, sub_kategori, kesulitan, tahun_edisi, package_id, target_instansi,
    pertanyaan, gambar_url, opsi_json, kunci_atau_bobot_json, pembahasan
) VALUES
-- TWK (6 Soal)
(
    'seed_twk_001', 'SKD', 'TWK', 'Pilar Negara', 'Sedang', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Pasal 1 ayat (2) UUD NRI Tahun 1945 hasil amandemen menegaskan bahwa kedaulatan berada di tangan rakyat dan dilaksanakan menurut...',
    NULL,
    '[{"id":"a","text":"Ketetapan MPR"},{"id":"b","text":"Undang-Undang Dasar"},{"id":"c","text":"Keputusan Presiden"},{"id":"d","text":"Undang-Undang Organik"},{"id":"e","text":"Peraturan Pemerintah"}]'::jsonb,
    '{"kunci":"b"}'::jsonb,
    'Berdasarkan Pasal 1 ayat (2) UUD NRI Tahun 1945 pasca-amandemen ketiga: "Kedaulatan berada di tangan rakyat dan dilaksanakan menurut Undang-Undang Dasar."'
),
(
    'seed_twk_002', 'SKD', 'TWK', 'Integritas', 'Mudah', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Seorang pejabat pengadaan menolak pemberian parsel hari raya dari rekanan yang sedang mengikuti lelang proyek di instansinya. Sikap ini mencerminkan nilai integritas inti berupa...',
    NULL,
    '[{"id":"a","text":"Peduli"},{"id":"b","text":"Kerja keras"},{"id":"c","text":"Jujur dan anti-gratifikasi"},{"id":"d","text":"Sederhana"},{"id":"e","text":"Mandiri"}]'::jsonb,
    '{"kunci":"c"}'::jsonb,
    'Menolak pemberian dari pihak yang memiliki konflik kepentingan (vendor tender) merupakan wujud nyata kejujuran dan kepatuhan pada aturan anti-gratifikasi.'
),
(
    'seed_twk_003', 'SKD', 'TWK', 'Nasionalisme', 'Sedang', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Semangat nasionalisme Indonesia yang inklusif dan menghargai keberagaman suku, agama, serta ras tanpa merendahkan bangsa lain dikenal sebagai prinsip...',
    NULL,
    '[{"id":"a","text":"Chauvinisme"},{"id":"b","text":"Etnosentrisme"},{"id":"c","text":"Nasionalisme humanis-religius"},{"id":"d","text":"Primordialisme"},{"id":"e","text":"Eksklusivisme"}]'::jsonb,
    '{"kunci":"c"}'::jsonb,
    'Nasionalisme Indonesia berlandaskan Pancasila (humanis-religius dan terbuka), berbeda dari chauvinisme yang mengagung-agungkan bangsa sendiri sambil merendahkan bangsa lain.'
),
(
    'seed_twk_004', 'SKD', 'TWK', 'Bela Negara', 'Sedang', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Berdasarkan UU Nomor 23 Tahun 2019 tentang Pengelolaan Sumber Daya Nasional untuk Pertahanan Negara, keikutsertaan warga negara dalam usaha bela negara salah satunya diselenggarakan melalui...',
    NULL,
    '[{"id":"a","text":"Wajib militer penuh bagi seluruh lulusan perguruan tinggi"},{"id":"b","text":"Pengabdian sesuai profesi"},{"id":"c","text":"Pembentukan milisi sipil di setiap desa"},{"id":"d","text":"Pengambilalihan wewenang aparat penegak hukum"},{"id":"e","text":"Penolakan kerja sama internasional"}]'::jsonb,
    '{"kunci":"b"}'::jsonb,
    'Pasal 6 ayat (2) UU 23/2019 menyebutkan bela negara dilaksanakan melalui pendidikan kewarganegaraan, pelatihan dasar kemiliteran secara wajib, pengabdian sebagai prajurit TNI, dan pengabdian sesuai profesi.'
),
(
    'seed_twk_005', 'SKD', 'TWK', 'Bahasa Indonesia', 'Mudah', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Manakah kalimat di bawah ini yang menggunakan penulisan kata baku sesuai Ejaan Bahasa Indonesia yang Disempurnakan (EYD V) dan KBBI?',
    NULL,
    '[{"id":"a","text":"Apotik tersebut menyediakan obat generik berkualitas."},{"id":"b","text":"Pemerintah menganalisa resiko inflasi akhir tahun."},{"id":"c","text":"Jadwal praktik dokter spesialis telah diperbarui secara daring."},{"id":"d","text":"Atlit nasional berhasil meraih medali emas di kejuaraan dunia."},{"id":"e","text":"Kwalitas pelayanan publik harus ditingkatkan secara konsisten."}]'::jsonb,
    '{"kunci":"c"}'::jsonb,
    'Kata baku yang tepat menurut KBBI adalah: apotek (bukan apotik), menganalisis & risiko (bukan menganalisa & resiko), atlet (bukan atlit), kualitas (bukan kwalitas), serta jadwal & praktik.'
),
(
    'seed_twk_006', 'SKD', 'TWK', 'Pilar Negara', 'Sulit', 2025, '11111111-1111-1111-1111-111111111111', NULL,
    'Kebijakan pemerintah memberikan subsidi silang layanan kesehatan bagi masyarakat kurang mampu melalui PBI Jaminan Kesehatan merupakan pengamalan nyata Pancasila terutama sila ke...',
    NULL,
    '[{"id":"a","text":"Pertama"},{"id":"b","text":"Kedua"},{"id":"c","text":"Ketiga"},{"id":"d","text":"Keempat"},{"id":"e","text":"Kelima"}]'::jsonb,
    '{"kunci":"e"}'::jsonb,
    'Jaminan sosial dan pemerataan akses layanan dasar oleh negara demi kesejahteraan umum merupakan wujud keadilan distributif pada Sila ke-5: Keadilan Sosial bagi Seluruh Rakyat Indonesia.'
),

-- TIU (6 Soal termasuk Figural SVG)
(
    'seed_tiu_001', 'SKD', 'TIU', 'Silogisme', 'Sedang', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Semua peserta SKD yang lolos passing grade dan masuk peringkat 3x formasi berhak mengikuti SKB. Budi lolos passing grade namun tidak masuk peringkat 3x formasi. Kesimpulan yang sah adalah...',
    NULL,
    '[{"id":"a","text":"Budi berhak mengikuti SKB"},{"id":"b","text":"Budi tidak berhak mengikuti SKB"},{"id":"c","text":"Budi mengikuti SKB cadangan"},{"id":"d","text":"Sebagian peserta seperti Budi lolos SKB"},{"id":"e","text":"Tidak dapat ditarik kesimpulan"}]'::jsonb,
    '{"kunci":"b"}'::jsonb,
    'Syarat kelulusan ke tahap SKB bersifat konjungtif (harus memenuhi PG DAN masuk 3x formasi). Karena salah satu syarat gagal, maka Budi tidak berhak mengikuti SKB.'
),
(
    'seed_tiu_002', 'SKD', 'TIU', 'Deret Angka', 'Mudah', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Tentukan angka selanjutnya pada deret berikut: 3, 7, 15, 31, 63, ...',
    NULL,
    '[{"id":"a","text":"95"},{"id":"b","text":"115"},{"id":"c","text":"127"},{"id":"d","text":"128"},{"id":"e","text":"131"}]'::jsonb,
    '{"kunci":"c"}'::jsonb,
    'Pola deret adalah Un = (2 × Un-1) + 1 atau selisih bertingkat +4, +8, +16, +32, +64. Maka suku berikutnya = 63 + 64 = 127.'
),
(
    'seed_tiu_003', 'SKD', 'TIU', 'Perbandingan Kuantitatif', 'Sedang', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Suatu proyek digitalisasi arsip dapat diselesaikan oleh 12 pegawai dalam waktu 20 hari. Jika proyek harus selesai dalam 15 hari, berapa tambahan pegawai yang diperlukan?',
    NULL,
    '[{"id":"a","text":"3 orang"},{"id":"b","text":"4 orang"},{"id":"c","text":"6 orang"},{"id":"d","text":"8 orang"},{"id":"e","text":"16 orang"}]'::jsonb,
    '{"kunci":"b"}'::jsonb,
    'Perbandingan berbalik nilai: Total beban kerja = 12 × 20 = 240 orang-hari. Untuk 15 hari dibutuhkan 240 / 15 = 16 orang. Maka tambahan pegawai = 16 - 12 = 4 orang.'
),
(
    'seed_tiu_004', 'SKD', 'TIU', 'Analogi Verbal', 'Mudah', 2025, '11111111-1111-1111-1111-111111111111', NULL,
    'KONSTITUSI : PREAMBUL = BUKU : ...',
    NULL,
    '[{"id":"a","text":"Halaman"},{"id":"b","text":"Kata Pengantar / Pendahuluan"},{"id":"c","text":"Daftar Pustaka"},{"id":"d","text":"Penerbit"},{"id":"e","text":"Bab Penutup"}]'::jsonb,
    '{"kunci":"b"}'::jsonb,
    'Preambul adalah bagian pembukaan/pendahuluan pada sebuah konstitusi, sebagaimana Kata Pengantar/Pendahuluan adalah bagian pembuka pada sebuah buku.'
),
(
    'seed_tiu_005', 'SKD', 'TIU', 'Penalaran Analitis', 'Sulit', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Lima peserta ujian (A, B, C, D, E) duduk berderet satu baris. A duduk tepat di sebelah kanan B. C duduk di salah satu ujung kursi. D duduk di antara A dan E. Jika C duduk di ujung paling kiri, siapakah yang duduk tepat di tengah?',
    NULL,
    '[{"id":"a","text":"A"},{"id":"b","text":"B"},{"id":"c","text":"C"},{"id":"d","text":"D"},{"id":"e","text":"E"}]'::jsonb,
    '{"kunci":"a"}'::jsonb,
    'C di posisi 1 (ujung kiri). Urutan yang memenuhi syarat "A tepat di kanan B" (B-A) dan "D di antara A dan E" (A-D-E) adalah: [1:C, 2:B, 3:A, 4:D, 5:E]. Maka yang duduk tepat di tengah (posisi 3) adalah A.'
),
(
    'seed_tiu_006', 'SKD', 'TIU', 'Figural Serial', 'Sedang', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Perhatikan gambar pola rotasi titik hitam pada kotak berikut! Tentukan posisi titik hitam pada kotak ke-4 (?) yang melanjutkan pola secara konsisten.',
    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="420" height="100" viewBox="0 0 420 100"><rect width="420" height="100" fill="%23f8fafc"/><g stroke="%23334155" stroke-width="2" fill="white"><rect x="20" y="15" width="70" height="70" rx="6"/><rect x="120" y="15" width="70" height="70" rx="6"/><rect x="220" y="15" width="70" height="70" rx="6"/><rect x="320" y="15" width="70" height="70" rx="6" stroke-dasharray="5,5"/></g><circle cx="35" cy="30" r="8" fill="%234f46e5"/><circle cx="175" cy="30" r="8" fill="%234f46e5"/><circle cx="275" cy="70" r="8" fill="%234f46e5"/><text x="347" y="58" font-family="sans-serif" font-size="26" font-weight="bold" fill="%2364748b">?</text></svg>',
    '[{"id":"a","text":"Sudut kiri atas"},{"id":"b","text":"Sudut kanan atas"},{"id":"c","text":"Sudut kanan bawah"},{"id":"d","text":"Sudut kiri bawah"},{"id":"e","text":"Tengah kotak"}]'::jsonb,
    '{"kunci":"d"}'::jsonb,
    'Titik biru bergerak searah jarum jam sebesar 90 derajat setiap langkah: Kotak 1 (kiri atas) -> Kotak 2 (kanan atas) -> Kotak 3 (kanan bawah) -> Kotak 4 (kiri bawah).'
),

-- TKP (6 Soal Lengkap Bobot 1-5)
(
    'seed_tkp_001', 'SKD', 'TKP', 'Pelayanan Publik', 'Sedang', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Saat jam istirahat baru dimulai, seorang warga lanjut usia datang terengah-engah karena salah jadwal dan sangat membutuhkan pengesahan dokumen hari itu juga. Sikap Anda...',
    NULL,
    '[{"id":"a","text":"Memintanya menunggu hingga jam istirahat selesai dengan sopan"},{"id":"b","text":"Menjelaskan bahwa loket sudah tutup dan memintanya datang besok"},{"id":"c","text":"Melayani keperluannya terlebih dahulu dengan ramah sebelum beristirahat"},{"id":"d","text":"Menyuruh rekan kerja yang belum makan untuk melayaninya"},{"id":"e","text":"Menerima berkasnya namun baru diproses sore hari"}]'::jsonb,
    '{"a":4,"b":2,"c":5,"d":3,"e":1}'::jsonb,
    'Aspek Pelayanan Publik menilai empati, responsivitas, dan orientasi pelayanan prima. Melayani warga lansia yang dalam kondisi mendesak terlebih dahulu dengan ramah mendapat poin tertinggi (5).'
),
(
    'seed_tkp_002', 'SKD', 'TKP', 'TIK', 'Mudah', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Instansi Anda baru saja menerapkan aplikasi persuratan elektronik baru, namun beberapa pegawai senior tampak kesulitan menggunakannya. Sebagai rekan kerja, Anda...',
    NULL,
    '[{"id":"a","text":"Membiarkan mereka belajar sendiri dari buku panduan"},{"id":"b","text":"Mengusulkan ke atasan agar sistem lama dipakai kembali"},{"id":"c","text":"Membantu mengajarkan langkah-langkahnya secara sabar dan membuatkan ringkasan praktis"},{"id":"d","text":"Mengerjakan seluruh tugas mereka agar cepat selesai"},{"id":"e","text":"Menyarankan mereka mengikuti kursus komputer di luar jam kerja"}]'::jsonb,
    '{"a":2,"b":1,"c":5,"d":3,"e":4}'::jsonb,
    'Aspek TIK & Jejaring Kerja mengutamakan adaptasi teknologi sekaligus kolaborasi membantu rekan kerja agar mandiri (poin 5), bukan mengambil alih tugas mereka terus-menerus.'
),
(
    'seed_tkp_003', 'SKD', 'TKP', 'Profesionalisme', 'Sedang', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Anda sedang menghadapi masalah keluarga yang cukup berat di rumah, sementara hari ini Anda harus memimpin rapat koordinasi lintas unit yang krusial. Sikap Anda...',
    NULL,
    '[{"id":"a","text":"Tetap memimpin rapat secara fokus dan profesional hingga tuntas, lalu menyelesaikan urusan keluarga setelahnya"},{"id":"b","text":"Membatalkan rapat secara mendadak tanpa pemberitahuan jelas"},{"id":"c","text":"Hadir di rapat namun melampiaskan emosi kepada peserta rapat"},{"id":"d","text":"Mendelegasikan rapat ke staf magang yang belum memahami materi"},{"id":"e","text":"Meminta penundaan rapat beberapa jam setelah berkoordinasi dengan pimpinan bila sangat darurat"}]'::jsonb,
    '{"a":5,"b":1,"c":2,"d":3,"e":4}'::jsonb,
    'Aspek Profesionalisme menilai kemampuan memisahkan urusan pribadi dari tanggung jawab kedinasan sehingga target organisasi tetap berjalan optimal (poin 5).'
),
(
    'seed_tkp_004', 'SKD', 'TKP', 'Jejaring Kerja', 'Sedang', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Tim Anda ditugaskan berkolaborasi dengan divisi lain yang terkenal kaku dan lambat merespons data. Agar proyek bersama selesai tepat waktu, langkah Anda...',
    NULL,
    '[{"id":"a","text":"Melaporkan kelambatan mereka langsung ke direktur utama sejak hari pertama"},{"id":"b","text":"Membangun komunikasi proaktif, menyepakati jadwal milestone bersama, dan menindaklanjuti secara berkala"},{"id":"c","text":"Mengerjakan bagian tim sendiri saja dan membiarkan bagian mereka kosong"},{"id":"d","text":"Menyindir mereka di grup percakapan kantor agar segera bergerak"},{"id":"e","text":"Menunggu sampai mereka menghubungi tim Anda lebih dulu"}]'::jsonb,
    '{"a":3,"b":5,"c":2,"d":1,"e":4}'::jsonb,
    'Aspek Jejaring Kerja menuntut komunikasi asertif, penyelarasan ekspektasi bersama (milestone), dan kolaborasi solutif tanpa memicu konflik (poin 5).'
),
(
    'seed_tkp_005', 'SKD', 'TKP', 'Sosial Budaya', 'Mudah', 2025, '11111111-1111-1111-1111-111111111111', NULL,
    'Anda ditempatkan bertugas di daerah terpencil yang memiliki adat kebiasaan masyarakat yang sangat berbeda dengan daerah asal Anda. Sikap Anda...',
    NULL,
    '[{"id":"a","text":"Mengajukan mutasi kembali ke kota asal secepat mungkin"},{"id":"b","text":"Hanya bergaul dengan sesama pegawai pendatang saja"},{"id":"c","text":"Mempelajari, menghormati adat setempat, dan berbaur aktif dengan masyarakat selama selaras dengan hukum nasional"},{"id":"d","text":"Meminta warga setempat mengikuti kebiasaan daerah asal Anda"},{"id":"e","text":"Bersikap acuh tak acuh yang penting pekerjaan kantor beres"}]'::jsonb,
    '{"a":1,"b":2,"c":5,"d":3,"e":4}'::jsonb,
    'Aspek Sosial Budaya menilai kepekaan kultural, kemampuan adaptasi ASN sebagai perekat bangsa, dan penghormatan terhadap kearifan lokal (poin 5).'
),
(
    'seed_tkp_006', 'SKD', 'TKP', 'Anti-Radikalisme', 'Sulit', 2026, '11111111-1111-1111-1111-111111111111', NULL,
    'Di grup media sosial alumni, seorang rekan membagikan tautan artikel provokatif yang mengajak menolak ideologi negara dan membenci kelompok tertentu. Tindakan Anda sebagai calon ASN...',
    NULL,
    '[{"id":"a","text":"Ikut menyebarkan tautan tersebut ke grup kantor agar ramai dibahas"},{"id":"b","text":"Tidak ikut menyebarkan, mengingatkan secara santun tentang pentingnya persatuan & cek fakta, serta melapor ke kanal resmi jika mengarah pada pelanggaran hukum"},{"id":"c","text":"Memaki rekan tersebut dengan kata-kata kasar di kolom grup"},{"id":"d","text":"Diam saja namun menyukai unggahan tersebut"},{"id":"e","text":"Keluar dari grup tanpa peduli dampaknya"}]'::jsonb,
    '{"a":1,"b":5,"c":3,"d":2,"e":4}'::jsonb,
    'Aspek Anti-Radikalisme menuntut keteguhan pada konsensus kebangsaan, literasi digital tidak menyebar provokasi, pendekatan dialogis yang bijak, dan pelaporan sesuai koridor hukum (poin 5).'
),

-- ============================================================================
-- Bank Soal SKB (Disesuaikan per Rumpun Jabatan & Instansi Spesifik)
-- ============================================================================
(
    'seed_skb_prakom_001', 'SKB', 'Pranata Komputer', 'Basis Data & SQL', 'Sedang', 2026, NULL, NULL,
    'Pada perancangan basis data relasional, proses menghilangkan ketergantungan transitif antar-atribut non-kunci disebut normalisasi tahap...',
    NULL,
    '[{"id":"a","text":"1NF (First Normal Form)"},{"id":"b","text":"2NF (Second Normal Form)"},{"id":"c","text":"3NF (Third Normal Form)"},{"id":"d","text":"BCNF"},{"id":"e","text":"4NF"}]'::jsonb,
    '{"kunci":"c"}'::jsonb,
    '3NF (Third Normal Form) mensyaratkan tabel sudah berada dalam 2NF dan tidak memiliki ketergantungan transitif antar-atribut non-kunci.'
),
(
    'seed_skb_prakom_002', 'SKB', 'Pranata Komputer', 'Keamanan Informasi & SPBE', 'Sedang', 2026, NULL, 'Kementerian Komdigi',
    'Dalam kerangka Sistem Pemerintahan Berbasis Elektronik (SPBE) yang dikoordinasikan bersama Kementerian Komdigi, keamanan informasi menjamin kerahasiaan, keutuhan, dan...',
    NULL,
    '[{"id":"a","text":"Ketersediaan (Availability)"},{"id":"b","text":"Kecepatan akses bebas tanpa autentikasi"},{"id":"c","text":"Keterbukaan seluruh basis data rahasia"},{"id":"d","text":"Penghapusan enkripsi"},{"id":"e","text":"Desentralisasi tanpa standar"}]'::jsonb,
    '{"kunci":"a"}'::jsonb,
    'Tiga pilar keamanan informasi (CIA Triad) dalam tata kelola SPBE adalah Confidentiality (kerahasiaan), Integrity (keutuhan), dan Availability (ketersediaan).'
),
(
    'seed_skb_prakom_003', 'SKB', 'Pranata Komputer', 'Jaringan & Infrastruktur', 'Mudah', 2026, NULL, NULL,
    'Pada model referensi OSI 7 Layer, perangkat Router bekerja terutama pada lapisan...',
    NULL,
    '[{"id":"a","text":"Physical Layer"},{"id":"b","text":"Data Link Layer"},{"id":"c","text":"Network Layer"},{"id":"d","text":"Transport Layer"},{"id":"e","text":"Application Layer"}]'::jsonb,
    '{"kunci":"c"}'::jsonb,
    'Router menentukan jalur pengiriman paket berdasarkan alamat logis (IP Address) yang berada pada lapisan ke-3 yaitu Network Layer.'
),
(
    'seed_skb_analis_001', 'SKB', 'Analis Kebijakan', 'Siklus Kebijakan Publik', 'Sedang', 2026, NULL, NULL,
    'Tahap dalam siklus kebijakan publik yang bertujuan menilai apakah suatu kebijakan mencapai sasaran dan memberikan dampak sesuai harapan disebut...',
    NULL,
    '[{"id":"a","text":"Agenda Setting"},{"id":"b","text":"Formulasi Kebijakan"},{"id":"c","text":"Legitimasi Kebijakan"},{"id":"d","text":"Implementasi Kebijakan"},{"id":"e","text":"Evaluasi Kebijakan"}]'::jsonb,
    '{"kunci":"e"}'::jsonb,
    'Evaluasi kebijakan menilai efektivitas, efisiensi, kecukupan, dan dampak kebijakan setelah diimplementasikan.'
),
(
    'seed_skb_analis_002', 'SKB', 'Analis Kebijakan', 'Instrumen Policy Brief', 'Mudah', 2026, NULL, NULL,
    'Dokumen ringkas dan padat berbasis bukti riset yang ditujukan kepada pengambil keputusan untuk menawarkan opsi solusi atas masalah publik disebut...',
    NULL,
    '[{"id":"a","text":"Nota Dinas Rutin"},{"id":"b","text":"Policy Brief"},{"id":"c","text":"Berita Acara Pemeriksaan"},{"id":"d","text":"Laporan Pertanggungjawaban Keuangan"},{"id":"e","text":"Skripsi Akademik"}]'::jsonb,
    '{"kunci":"b"}'::jsonb,
    'Policy Brief adalah instrumen komunikasi utama Analis Kebijakan untuk menyajikan analisis masalah dan rekomendasi kebijakan secara ringkas kepada pimpinan.'
),
(
    'seed_skb_auditor_001', 'SKB', 'Auditor', 'Audit Sektor Publik', 'Sedang', 2026, NULL, NULL,
    'Jenis audit yang berfokus pada penilaian aspek ekonomi, efisiensi, dan efektivitas (3E) atas pelaksanaan program pemerintah adalah...',
    NULL,
    '[{"id":"a","text":"Audit Laporan Keuangan"},{"id":"b","text":"Audit Kinerja"},{"id":"c","text":"Audit Kepatuhan Murni"},{"id":"d","text":"Audit Stock Opname"},{"id":"e","text":"Review Kas Kecil"}]'::jsonb,
    '{"kunci":"b"}'::jsonb,
    'Audit Kinerja (Performance Audit) menilai apakah program pemerintah dikelola secara ekonomis, efisien, dan efektif (3E).'
),
(
    'seed_skb_auditor_002', 'SKB', 'Auditor', 'Keuangan Negara', 'Sulit', 2026, NULL, 'Kementerian Keuangan',
    'Berdasarkan UU Nomor 17 Tahun 2003 tentang Keuangan Negara, kekuasaan pengelolaan keuangan negara dipegang oleh Presiden dan dikuasakan kepada Menteri Keuangan selaku...',
    NULL,
    '[{"id":"a","text":"Pengguna Anggaran Kementerian"},{"id":"b","text":"Pengelola Fiskal dan Wakil Pemerintah dalam kepemilikan kekayaan negara yang dipisahkan (BUN)"},{"id":"c","text":"Ketua Badan Pemeriksa Keuangan"},{"id":"d","text":"Kepala Pemerintahan Daerah"},{"id":"e","text":"Otoritas Moneter Independen"}]'::jsonb,
    '{"kunci":"b"}'::jsonb,
    'Pasal 6 ayat (2) huruf a UU 17/2003 menyatakan kekuasaan keuangan negara dikuasakan kepada Menteri Keuangan selaku pengelola fiskal (Bendahara Umum Negara/BUN).'
),
(
    'seed_skb_nakes_001', 'SKB', 'Tenaga Kesehatan', 'Keselamatan Pasien', 'Mudah', 2026, NULL, NULL,
    'Langkah pertama dalam enam Sasaran Keselamatan Pasien (SKP) di fasilitas pelayanan kesehatan adalah...',
    NULL,
    '[{"id":"a","text":"Pemberian obat dosis tinggi langsung"},{"id":"b","text":"Mengidentifikasi pasien dengan benar"},{"id":"c","text":"Mengurangi jam kunjungan keluarga"},{"id":"d","text":"Menunda operasi elektif"},{"id":"e","text":"Mengganti rekam medis ke kertas"}]'::jsonb,
    '{"kunci":"b"}'::jsonb,
    'Sasaran Keselamatan Pasien (SKP 1) adalah mengidentifikasi pasien dengan benar (minimal menggunakan dua identitas seperti nama lengkap dan tanggal lahir/nomor RM).'
),
(
    'seed_skb_guru_001', 'SKB', 'Guru / Pendidik', 'Asesmen Pembelajaran', 'Sedang', 2026, NULL, NULL,
    'Asesmen yang dilakukan di awal pembelajaran untuk memetakan kesiapan, minat, dan kebutuhan belajar murid tanpa digunakan sebagai penentu nilai rapor disebut...',
    NULL,
    '[{"id":"a","text":"Asesmen Sumatif Akhir Tahun"},{"id":"b","text":"Asesmen Diagnostik / Formatif Awal"},{"id":"c","text":"Ujian Kelulusan Nasional"},{"id":"d","text":"Penilaian Akreditasi Sekolah"},{"id":"e","text":"Uji Kompetensi Guru"}]'::jsonb,
    '{"kunci":"b"}'::jsonb,
    'Asesmen diagnostik (formatif awal) memetakan profil dan kesiapan awal peserta didik agar guru dapat merancang pembelajaran terdiferensiasi.'
),
(
    'seed_skb_hukum_001', 'SKB', 'Analis Hukum', 'Tata Urutan Perundang-undangan', 'Sedang', 2026, NULL, NULL,
    'Berdasarkan Pasal 7 ayat (1) UU Nomor 12 Tahun 2011 sebagaimana telah diubah, peraturan perundang-undangan yang kedudukannya tepat berada di bawah Undang-Undang/Perppu adalah...',
    NULL,
    '[{"id":"a","text":"Ketetapan MPR"},{"id":"b","text":"Peraturan Presiden"},{"id":"c","text":"Peraturan Pemerintah"},{"id":"d","text":"Peraturan Daerah Provinsi"},{"id":"e","text":"Peraturan Menteri"}]'::jsonb,
    '{"kunci":"c"}'::jsonb,
    'Hierarki peraturan perundang-undangan RI: (1) UUD 1945, (2) Tap MPR, (3) UU/Perppu, (4) Peraturan Pemerintah (PP), (5) Peraturan Presiden (Perpres), (6) Perda Provinsi, (7) Perda Kab/Kota.'
)
ON CONFLICT (hash_teks) DO UPDATE SET
    pertanyaan = EXCLUDED.pertanyaan,
    gambar_url = EXCLUDED.gambar_url,
    opsi_json = EXCLUDED.opsi_json,
    kunci_atau_bobot_json = EXCLUDED.kunci_atau_bobot_json,
    pembahasan = EXCLUDED.pembahasan;
