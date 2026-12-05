-- ============================================================================
-- AMBISINASN (CPNS Mastery LMS) - Production Supabase Schema, RLS & RPCs
-- Mengacu pada KepmenPANRB No. 674 Tahun 2026 & Standar CAT BKN
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. ENUMS
DO $$ BEGIN
    CREATE TYPE tahap_enum AS ENUM ('SKD', 'SKB');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE kesulitan_enum AS ENUM ('Mudah', 'Sedang', 'Sulit');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE mode_ujian_enum AS ENUM ('SIMULASI', 'DRILL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. TABLES
CREATE TABLE IF NOT EXISTS public.exam_packages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    judul TEXT NOT NULL,
    deskripsi TEXT,
    tahap tahap_enum NOT NULL DEFAULT 'SKD',
    durasi_menit INT NOT NULL DEFAULT 100,
    total_soal INT NOT NULL DEFAULT 110,
    tahun_edisi INT NOT NULL DEFAULT 2026,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    hash_teks TEXT UNIQUE NOT NULL,
    tahap tahap_enum NOT NULL DEFAULT 'SKD',
    kategori TEXT NOT NULL,           -- 'TWK', 'TIU', 'TKP', atau rumpun jabatan SKB
    sub_kategori TEXT NOT NULL,       -- misal 'Silogisme', 'Pilar Negara', 'Figural Serial'
    kesulitan kesulitan_enum NOT NULL DEFAULT 'Sedang',
    tahun_edisi INT NOT NULL DEFAULT 2026,
    package_id UUID REFERENCES public.exam_packages(id) ON DELETE SET NULL,
    target_instansi TEXT,             -- NULL = berlaku umum untuk rumpun jabatan, atau nama instansi spesifik
    pertanyaan TEXT NOT NULL,
    gambar_url TEXT,                  -- URL gambar atau Data URI SVG untuk TIU Figural
    opsi_json JSONB NOT NULL,         -- [{"id":"a","text":"..."}, ..., {"id":"e","text":"..."}]
    kunci_atau_bobot_json JSONB NOT NULL, -- {"kunci":"b"} atau {"a":5,"b":3,"c":4,"d":1,"e":2}
    pembahasan TEXT NOT NULL,
    quality_score INT NOT NULL DEFAULT 85,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_questions_filter
    ON public.questions (tahap, kategori, sub_kategori, kesulitan, tahun_edisi)
    WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_questions_package
    ON public.questions (package_id)
    WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_questions_instansi
    ON public.questions (target_instansi)
    WHERE is_active = TRUE AND target_instansi IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.user_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    nama TEXT NOT NULL,
    jabatan TEXT NOT NULL DEFAULT 'Analis Kebijakan',
    instansi TEXT NOT NULL DEFAULT 'Kementerian / Lembaga Pusat',
    tipe_instansi TEXT NOT NULL DEFAULT 'PUSAT', -- 'PUSAT' | 'DAERAH'
    jenis_formasi TEXT NOT NULL DEFAULT 'Umum',  -- 'Umum' | 'Cumlaude' | 'Disabilitas' | 'Putra/Putri Papua'
    is_disabilitas_netra BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Rule Knowledge Base: pemetaan Jabatan + Instansi -> Rumpun & Skema SKB
CREATE TABLE IF NOT EXISTS public.formasi_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    jabatan TEXT NOT NULL,
    instansi_scope TEXT NOT NULL DEFAULT 'ALL', -- 'ALL', 'PUSAT', 'DAERAH', atau nama instansi spesifik
    rumpun_skb TEXT NOT NULL,                   -- dicocokkan dengan questions.kategori untuk tahap SKB
    jumlah_soal_skb INT NOT NULL DEFAULT 100,   -- 80 (dominan hitungan) atau 100 (non-hitungan)
    ada_skb_tambahan BOOLEAN NOT NULL DEFAULT FALSE,
    bobot_cat_persen INT NOT NULL DEFAULT 100,  -- Pusat min 50%, Daerah min 60%, Tanpa tambahan 100%
    catatan_skema TEXT NOT NULL,
    UNIQUE (jabatan, instansi_scope)
);

CREATE TABLE IF NOT EXISTS public.exam_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    package_id UUID REFERENCES public.exam_packages(id) ON DELETE SET NULL,
    mode mode_ujian_enum NOT NULL DEFAULT 'SIMULASI',
    tahap tahap_enum NOT NULL DEFAULT 'SKD',
    jenis_formasi_saat_ujian TEXT NOT NULL DEFAULT 'Umum',
    skor_twk INT NOT NULL DEFAULT 0,
    skor_tiu INT NOT NULL DEFAULT 0,
    skor_tkp INT NOT NULL DEFAULT 0,
    skor_skb INT NOT NULL DEFAULT 0,
    skor_total INT NOT NULL DEFAULT 0,
    lolos_pg BOOLEAN NOT NULL DEFAULT FALSE,
    durasi_detik INT NOT NULL DEFAULT 0,
    jumlah_soal INT NOT NULL DEFAULT 0,
    detail_jawaban_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exam_sessions_user
    ON public.exam_sessions (user_id, completed_at DESC);

CREATE TABLE IF NOT EXISTS public.user_question_history (
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
    kategori TEXT NOT NULL DEFAULT 'TWK',
    is_correct BOOLEAN NOT NULL DEFAULT FALSE,
    skor_diperoleh INT NOT NULL DEFAULT 0,
    attempt_count INT NOT NULL DEFAULT 1,
    last_attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, question_id)
);

CREATE TABLE IF NOT EXISTS public.question_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    pelapor_nama TEXT,
    alasan TEXT NOT NULL CHECK (char_length(trim(alasan)) BETWEEN 5 AND 500),
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. ROW LEVEL SECURITY (RLS)
ALTER TABLE public.exam_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.formasi_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_question_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read published packages" ON public.exam_packages;
CREATE POLICY "Public read published packages"
    ON public.exam_packages FOR SELECT
    USING (is_published = TRUE);

DROP POLICY IF EXISTS "Public read formasi rules" ON public.formasi_rules;
CREATE POLICY "Public read formasi rules"
    ON public.formasi_rules FOR SELECT
    USING (TRUE);

-- PENTING: Cabut seluruh hak akses langsung ke `public.questions` untuk anon & authenticated.
-- Seluruh pengambilan soal wajib melalui RPC `get_exam_questions` agar kunci & pembahasan tidak pernah bocor.
REVOKE ALL ON public.questions FROM anon, authenticated;

DROP POLICY IF EXISTS "Users manage own profile" ON public.user_profiles;
CREATE POLICY "Users manage own profile"
    ON public.user_profiles FOR ALL
    USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Users read own exam sessions" ON public.exam_sessions;
CREATE POLICY "Users read own exam sessions"
    ON public.exam_sessions FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users read own question history" ON public.user_question_history;
CREATE POLICY "Users read own question history"
    ON public.user_question_history FOR SELECT
    USING (auth.uid() = user_id);

-- Anti-spam: hanya user terautentikasi yang bisa membuat laporan soal
DROP POLICY IF EXISTS "Users insert own question reports" ON public.question_reports;
CREATE POLICY "Users insert own question reports"
    ON public.question_reports FOR INSERT
    TO authenticated
    WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 4. RPC FUNCTIONS (SECURITY DEFINER)
-- ============================================================================

-- 4A. Ambil soal TANPA kunci & pembahasan (mendukung filter status pengerjaan & instansi SKB)
CREATE OR REPLACE FUNCTION public.get_exam_questions(
    p_tahap tahap_enum DEFAULT NULL,
    p_kategori TEXT DEFAULT NULL,
    p_sub_kategori TEXT DEFAULT NULL,
    p_kesulitan kesulitan_enum DEFAULT NULL,
    p_tahun INT DEFAULT NULL,
    p_package_id UUID DEFAULT NULL,
    p_status_filter TEXT DEFAULT 'ALL', -- 'ALL' | 'UNANSWERED' | 'WRONG'
    p_limit INT DEFAULT 20,
    p_instansi TEXT DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    tahap tahap_enum,
    kategori TEXT,
    sub_kategori TEXT,
    kesulitan kesulitan_enum,
    tahun_edisi INT,
    target_instansi TEXT,
    pertanyaan TEXT,
    gambar_url TEXT,
    opsi_json JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
BEGIN
    RETURN QUERY
    SELECT
        q.id,
        q.tahap,
        q.kategori,
        q.sub_kategori,
        q.kesulitan,
        q.tahun_edisi,
        q.target_instansi,
        q.pertanyaan,
        q.gambar_url,
        q.opsi_json
    FROM public.questions q
    WHERE q.is_active = TRUE
      AND (p_tahap IS NULL OR q.tahap = p_tahap)
      AND (p_kategori IS NULL OR q.kategori = p_kategori)
      AND (p_sub_kategori IS NULL OR q.sub_kategori = p_sub_kategori)
      AND (p_kesulitan IS NULL OR q.kesulitan = p_kesulitan)
      AND (p_tahun IS NULL OR q.tahun_edisi = p_tahun)
      AND (p_package_id IS NULL OR q.package_id = p_package_id)
      AND (p_instansi IS NULL OR q.target_instansi IS NULL OR LOWER(q.target_instansi) = LOWER(p_instansi))
      AND (
          p_status_filter = 'ALL'
          OR v_user_id IS NULL
          OR (
              p_status_filter = 'UNANSWERED'
              AND NOT EXISTS (
                  SELECT 1 FROM public.user_question_history h
                  WHERE h.user_id = v_user_id AND h.question_id = q.id
              )
          )
          OR (
              p_status_filter = 'WRONG'
              AND EXISTS (
                  SELECT 1 FROM public.user_question_history h
                  WHERE h.user_id = v_user_id AND h.question_id = q.id AND h.is_correct = FALSE
              )
          )
      )
    ORDER BY
        CASE WHEN q.tahap = 'SKD' THEN
            CASE q.kategori WHEN 'TWK' THEN 1 WHEN 'TIU' THEN 2 WHEN 'TKP' THEN 3 ELSE 4 END
        ELSE 1 END,
        RANDOM()
    LIMIT LEAST(GREATEST(p_limit, 1), 150);
END;
$$;

-- 4B. Upsert profil user & kembalikan rule knowledge formasi aktif
CREATE OR REPLACE FUNCTION public.upsert_user_profile(
    p_nama TEXT,
    p_jabatan TEXT,
    p_instansi TEXT,
    p_tipe_instansi TEXT,
    p_jenis_formasi TEXT,
    p_is_disabilitas_netra BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_rule RECORD;
    v_durasi_skd INT := CASE WHEN p_is_disabilitas_netra THEN 130 ELSE 100 END;
    v_durasi_skb INT := CASE WHEN p_is_disabilitas_netra THEN 120 ELSE 90 END;
BEGIN
    IF v_user_id IS NOT NULL THEN
        INSERT INTO public.user_profiles (
            id, nama, jabatan, instansi, tipe_instansi, jenis_formasi, is_disabilitas_netra, updated_at
        )
        VALUES (
            v_user_id, p_nama, p_jabatan, p_instansi, p_tipe_instansi, p_jenis_formasi, p_is_disabilitas_netra, NOW()
        )
        ON CONFLICT (id) DO UPDATE SET
            nama = EXCLUDED.nama,
            jabatan = EXCLUDED.jabatan,
            instansi = EXCLUDED.instansi,
            tipe_instansi = EXCLUDED.tipe_instansi,
            jenis_formasi = EXCLUDED.jenis_formasi,
            is_disabilitas_netra = EXCLUDED.is_disabilitas_netra,
            updated_at = NOW();
    END IF;

    SELECT * INTO v_rule
    FROM public.formasi_rules
    WHERE jabatan = p_jabatan
      AND (LOWER(instansi_scope) = LOWER(p_instansi) OR instansi_scope IN (p_tipe_instansi, 'ALL'))
    ORDER BY CASE
        WHEN LOWER(instansi_scope) = LOWER(p_instansi) THEN 1
        WHEN instansi_scope = p_tipe_instansi THEN 2
        ELSE 3
    END
    LIMIT 1;

    RETURN jsonb_build_object(
        'nama', p_nama,
        'jabatan', p_jabatan,
        'instansi', p_instansi,
        'tipe_instansi', p_tipe_instansi,
        'jenis_formasi', p_jenis_formasi,
        'is_disabilitas_netra', p_is_disabilitas_netra,
        'durasi_skd_menit', v_durasi_skd,
        'durasi_skb_menit', v_durasi_skb,
        'rumpun_skb', COALESCE(v_rule.rumpun_skb, p_jabatan),
        'jumlah_soal_skb', COALESCE(v_rule.jumlah_soal_skb, 100),
        'ada_skb_tambahan', COALESCE(v_rule.ada_skb_tambahan, p_tipe_instansi = 'PUSAT'),
        'bobot_cat_persen', COALESCE(v_rule.bobot_cat_persen, CASE WHEN p_tipe_instansi = 'PUSAT' THEN 50 ELSE 60 END),
        'catatan_skema', COALESCE(v_rule.catatan_skema, 'SKB CAT BKN sesuai rumpun jabatan & instansi.')
    );
END;
$$;

-- 4C. Submit jawaban, hitung skor di server, evaluasi Passing Grade dinamis, simpan riwayat
-- Dilengkapi proteksi anti-exploit: deduplikasi question_id, batas 150 soal, validasi UUID, dan anti-spoofing jenis_formasi
CREATE OR REPLACE FUNCTION public.submit_exam(
    p_mode mode_ujian_enum,
    p_package_id UUID,
    p_durasi_detik INT,
    p_answers JSONB, -- [{"question_id": "...", "selected_id": "a"}, ...]
    p_jenis_formasi TEXT DEFAULT NULL,
    p_tahap tahap_enum DEFAULT 'SKD'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_jenis_formasi TEXT := COALESCE(NULLIF(trim(p_jenis_formasi), ''), 'Umum');
    v_durasi INT := GREATEST(COALESCE(p_durasi_detik, 0), 0);
    v_item RECORD;
    v_q RECORD;
    v_q_uuid UUID;
    v_seen_ids UUID[] := ARRAY[]::UUID[];
    v_selected TEXT;
    v_skor INT;
    v_is_correct BOOLEAN;
    v_twk INT := 0;
    v_tiu INT := 0;
    v_tkp INT := 0;
    v_skb INT := 0;
    v_total_skd INT := 0;
    v_total INT := 0;
    v_count INT := 0;
    v_lolos BOOLEAN := FALSE;
    v_results JSONB := '[]'::jsonb;
    v_session_id UUID;
BEGIN
    IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'array' THEN
        RAISE EXCEPTION 'p_answers harus berupa JSON array yang valid.';
    END IF;

    IF jsonb_array_length(p_answers) > 150 THEN
        RAISE EXCEPTION 'Jumlah jawaban melebihi batas maksimum (150 soal per sesi).';
    END IF;

    -- Anti-spoofing: jika user sudah login dan punya profil di server, gunakan jenis_formasi dari DB
    IF v_user_id IS NOT NULL THEN
        SELECT COALESCE(jenis_formasi, v_jenis_formasi) INTO v_jenis_formasi
        FROM public.user_profiles WHERE id = v_user_id;
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_answers)
    LOOP
        -- Validasi format UUID secara aman tanpa membatalkan seluruh transaksi
        BEGIN
            v_q_uuid := (v_item.value->>'question_id')::UUID;
        EXCEPTION WHEN invalid_text_representation THEN
            CONTINUE;
        END;

        -- Anti-exploit: tolak duplikat question_id dalam 1 sesi agar skor tidak bisa digandakan
        IF v_q_uuid IS NULL OR v_q_uuid = ANY(v_seen_ids) THEN
            CONTINUE;
        END IF;

        SELECT * INTO v_q
        FROM public.questions
        WHERE id = v_q_uuid AND is_active = TRUE AND tahap = p_tahap;

        IF NOT FOUND THEN
            CONTINUE;
        END IF;

        v_seen_ids := array_append(v_seen_ids, v_q.id);
        v_count := v_count + 1;
        v_selected := LOWER(NULLIF(trim(v_item.value->>'selected_id'), ''));
        IF v_selected NOT IN ('a', 'b', 'c', 'd', 'e') THEN
            v_selected := NULL;
        END IF;

        v_skor := 0;
        v_is_correct := FALSE;

        IF v_q.kategori = 'TKP' THEN
            IF v_selected IS NOT NULL AND (v_q.kunci_atau_bobot_json ? v_selected) THEN
                v_skor := LEAST(GREATEST((v_q.kunci_atau_bobot_json->>v_selected)::INT, 0), 5);
                v_is_correct := (v_skor >= 4);
            END IF;
            v_tkp := v_tkp + v_skor;
        ELSE
            IF v_selected IS NOT NULL AND v_selected = LOWER(v_q.kunci_atau_bobot_json->>'kunci') THEN
                v_skor := 5;
                v_is_correct := TRUE;
            END IF;

            IF v_q.kategori = 'TWK' THEN v_twk := v_twk + v_skor;
            ELSIF v_q.kategori = 'TIU' THEN v_tiu := v_tiu + v_skor;
            ELSE v_skb := v_skb + v_skor;
            END IF;
        END IF;

        IF v_user_id IS NOT NULL THEN
            INSERT INTO public.user_question_history (
                user_id, question_id, kategori, is_correct, skor_diperoleh, attempt_count, last_attempted_at
            )
            VALUES (v_user_id, v_q.id, v_q.kategori, v_is_correct, v_skor, 1, NOW())
            ON CONFLICT (user_id, question_id)
            DO UPDATE SET
                is_correct = EXCLUDED.is_correct,
                skor_diperoleh = EXCLUDED.skor_diperoleh,
                attempt_count = public.user_question_history.attempt_count + 1,
                last_attempted_at = NOW();
        END IF;

        v_results := v_results || jsonb_build_object(
            'question_id', v_q.id,
            'tahap', v_q.tahap,
            'kategori', v_q.kategori,
            'sub_kategori', v_q.sub_kategori,
            'selected_id', v_selected,
            'skor', v_skor,
            'is_correct', v_is_correct,
            'kunci_atau_bobot', v_q.kunci_atau_bobot_json,
            'pembahasan', v_q.pembahasan
        );
    END LOOP;

    v_total_skd := v_twk + v_tiu + v_tkp;
    v_total := v_total_skd + v_skb;

    -- Evaluasi Passing Grade SKD sesuai KepmenPANRB No. 674 Tahun 2026
    IF p_tahap = 'SKB' THEN
        v_lolos := (v_count > 0 AND v_skb >= (v_count * 5 * 0.7));
    ELSIF v_jenis_formasi = 'Cumlaude' THEN
        v_lolos := (v_total_skd >= 311 AND v_tiu >= 85);
    ELSIF v_jenis_formasi IN ('Disabilitas', 'Putra/Putri Papua') THEN
        v_lolos := (v_total_skd >= 286 AND v_tiu >= 60);
    ELSE
        v_lolos := (v_twk >= 65 AND v_tiu >= 80 AND v_tkp >= 166);
    END IF;

    IF v_user_id IS NOT NULL AND p_mode = 'SIMULASI' AND v_count > 0 THEN
        INSERT INTO public.exam_sessions (
            user_id, package_id, mode, tahap, jenis_formasi_saat_ujian,
            skor_twk, skor_tiu, skor_tkp, skor_skb, skor_total,
            lolos_pg, durasi_detik, jumlah_soal, detail_jawaban_json
        )
        VALUES (
            v_user_id, p_package_id, p_mode, p_tahap, v_jenis_formasi,
            v_twk, v_tiu, v_tkp, v_skb, v_total,
            v_lolos, v_durasi, v_count, v_results
        )
        RETURNING id INTO v_session_id;
    END IF;

    RETURN jsonb_build_object(
        'session_id', v_session_id,
        'tahap', p_tahap,
        'jenis_formasi', v_jenis_formasi,
        'skor_twk', v_twk,
        'skor_tiu', v_tiu,
        'skor_tkp', v_tkp,
        'skor_skb', v_skb,
        'skor_total', v_total,
        'jumlah_soal', v_count,
        'durasi_detik', v_durasi,
        'lolos_pg', v_lolos,
        'results', v_results
    );
END;
$$;

-- 4E. Ambil daftar sub_kategori dinamis dari bank soal aktif (untuk filter Mode Belajar di Live Cloud)
CREATE OR REPLACE FUNCTION public.get_question_subcategories(
    p_tahap tahap_enum DEFAULT 'SKD',
    p_kategori TEXT DEFAULT NULL
)
RETURNS TABLE (sub_kategori TEXT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT DISTINCT q.sub_kategori
    FROM public.questions q
    WHERE q.is_active = TRUE
      AND q.tahap = p_tahap
      AND (p_kategori IS NULL OR q.kategori = p_kategori)
    ORDER BY q.sub_kategori ASC;
$$;

-- 4D. Ambil ringkasan analitik dashboard lengkap (Rata-rata TKP, Tren Tryout, Weakness Detector)
CREATE OR REPLACE FUNCTION public.get_user_dashboard()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_total_attempted INT := 0;
    v_total_correct INT := 0;
    v_avg_tkp NUMERIC(4,2) := 0;
    v_best_skd INT := 0;
    v_best_skb INT := 0;
    v_sessions JSONB;
    v_weak_topics JSONB;
BEGIN
    IF v_user_id IS NULL THEN
        RETURN jsonb_build_object('authenticated', FALSE);
    END IF;

    SELECT
        COUNT(*),
        COUNT(*) FILTER (WHERE is_correct),
        COALESCE(ROUND(AVG(skor_diperoleh) FILTER (WHERE kategori = 'TKP'), 2), 0)
    INTO v_total_attempted, v_total_correct, v_avg_tkp
    FROM public.user_question_history
    WHERE user_id = v_user_id;

    SELECT
        COALESCE(MAX(skor_twk + skor_tiu + skor_tkp) FILTER (WHERE tahap = 'SKD'), 0),
        COALESCE(MAX(skor_skb) FILTER (WHERE tahap = 'SKB'), 0)
    INTO v_best_skd, v_best_skb
    FROM public.exam_sessions
    WHERE user_id = v_user_id;

    SELECT COALESCE(jsonb_agg(s ORDER BY s.completed_at DESC), '[]'::jsonb)
    INTO v_sessions
    FROM (
        SELECT id, mode, tahap, jenis_formasi_saat_ujian, skor_twk, skor_tiu, skor_tkp, skor_skb,
               skor_total, lolos_pg, durasi_detik, jumlah_soal, completed_at
        FROM public.exam_sessions
        WHERE user_id = v_user_id
        ORDER BY completed_at DESC
        LIMIT 12
    ) s;

    SELECT COALESCE(jsonb_agg(w), '[]'::jsonb)
    INTO v_weak_topics
    FROM (
        SELECT
            q.tahap,
            q.kategori,
            q.sub_kategori,
            COUNT(*) AS total_soal,
            ROUND((COUNT(*) FILTER (WHERE h.is_correct))::NUMERIC / COUNT(*) * 100, 1) AS akurasi_persen
        FROM public.user_question_history h
        JOIN public.questions q ON q.id = h.question_id
        WHERE h.user_id = v_user_id
        GROUP BY q.tahap, q.kategori, q.sub_kategori
        HAVING COUNT(*) >= 1
        ORDER BY akurasi_persen ASC, total_soal DESC
        LIMIT 5
    ) w;

    RETURN jsonb_build_object(
        'authenticated', TRUE,
        'total_attempted', v_total_attempted,
        'total_correct', v_total_correct,
        'avg_tkp_score', v_avg_tkp,
        'best_skd_score', v_best_skd,
        'best_skb_score', v_best_skb,
        'recent_sessions', v_sessions,
        'weak_topics', v_weak_topics
    );
END;
$$;

-- Batasi RPC khusus profil & dashboard pribadi hanya untuk user yang sudah login
REVOKE EXECUTE ON FUNCTION public.get_user_dashboard() FROM anon;
REVOKE EXECUTE ON FUNCTION public.upsert_user_profile(TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM anon;

-- 4F. Ambil soal untuk Mode Belajar dengan dukungan p_exclude_ids (tamu) & badge soal baru (7 hari terakhir)
CREATE OR REPLACE FUNCTION public.get_study_questions(
    p_tahap tahap_enum DEFAULT NULL,
    p_kategori TEXT DEFAULT NULL,
    p_sub_kategori TEXT DEFAULT NULL,
    p_kesulitan kesulitan_enum DEFAULT NULL,
    p_tahun INT DEFAULT NULL,
    p_package_id UUID DEFAULT NULL,
    p_status_filter TEXT DEFAULT 'UNANSWERED',
    p_limit INT DEFAULT 20,
    p_instansi TEXT DEFAULT NULL,
    p_exclude_ids UUID[] DEFAULT NULL
)
RETURNS TABLE (
    id UUID,
    tahap tahap_enum,
    kategori TEXT,
    sub_kategori TEXT,
    kesulitan kesulitan_enum,
    tahun_edisi INT,
    target_instansi TEXT,
    pertanyaan TEXT,
    gambar_url TEXT,
    opsi_json JSONB,
    is_new BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
BEGIN
    RETURN QUERY
    SELECT
        q.id, q.tahap, q.kategori, q.sub_kategori, q.kesulitan,
        q.tahun_edisi, q.target_instansi, q.pertanyaan, q.gambar_url, q.opsi_json,
        (q.created_at >= NOW() - INTERVAL '7 days') AS is_new
    FROM public.questions q
    WHERE q.is_active = TRUE
      AND (p_tahap IS NULL OR q.tahap = p_tahap)
      AND (p_kategori IS NULL OR q.kategori = p_kategori)
      AND (p_sub_kategori IS NULL OR q.sub_kategori = p_sub_kategori)
      AND (p_kesulitan IS NULL OR q.kesulitan = p_kesulitan)
      AND (p_tahun IS NULL OR q.tahun_edisi = p_tahun)
      AND (p_package_id IS NULL OR q.package_id = p_package_id)
      AND (p_instansi IS NULL OR q.target_instansi IS NULL OR LOWER(q.target_instansi) = LOWER(p_instansi))
      AND (
          p_status_filter = 'ALL'
          OR (
              p_status_filter = 'UNANSWERED'
              AND (p_exclude_ids IS NULL OR NOT (q.id = ANY(p_exclude_ids)))
              AND (
                  v_user_id IS NULL
                  OR NOT EXISTS (
                      SELECT 1 FROM public.user_question_history h
                      WHERE h.user_id = v_user_id AND h.question_id = q.id
                  )
              )
          )
          OR (
              p_status_filter = 'WRONG'
              AND (
                  (v_user_id IS NOT NULL AND EXISTS (
                      SELECT 1 FROM public.user_question_history h
                      WHERE h.user_id = v_user_id AND h.question_id = q.id AND h.is_correct = FALSE
                  ))
                  OR (v_user_id IS NULL AND p_exclude_ids IS NOT NULL AND q.id = ANY(p_exclude_ids))
              )
          )
      )
    ORDER BY
        CASE WHEN q.tahap = 'SKD' THEN
            CASE q.kategori WHEN 'TWK' THEN 1 WHEN 'TIU' THEN 2 WHEN 'TKP' THEN 3 ELSE 4 END
        ELSE 1 END,
        (q.created_at >= NOW() - INTERVAL '7 days') DESC,
        q.created_at DESC,
        RANDOM()
    LIMIT LEAST(GREATEST(p_limit, 1), 150);
END;
$$;

-- 4G. Ambil katalog bank soal terkelompok per kategori + sub_kategori (beserta jumlah belum dikerjakan & soal baru)
CREATE OR REPLACE FUNCTION public.get_question_groups(
    p_tahap tahap_enum DEFAULT 'SKD',
    p_kategori TEXT DEFAULT NULL,
    p_kesulitan kesulitan_enum DEFAULT NULL,
    p_tahun INT DEFAULT NULL,
    p_instansi TEXT DEFAULT NULL,
    p_exclude_ids UUID[] DEFAULT NULL
)
RETURNS TABLE (
    tahap tahap_enum,
    kategori TEXT,
    sub_kategori TEXT,
    total_soal BIGINT,
    unanswered_count BIGINT,
    new_unanswered_count BIGINT,
    wrong_count BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID := auth.uid();
BEGIN
    RETURN QUERY
    WITH scoped AS (
        SELECT
            q.id,
            q.tahap,
            q.kategori,
            q.sub_kategori,
            (q.created_at >= NOW() - INTERVAL '7 days') AS is_new,
            CASE
                WHEN v_user_id IS NOT NULL THEN EXISTS (
                    SELECT 1 FROM public.user_question_history h
                    WHERE h.user_id = v_user_id AND h.question_id = q.id
                )
                WHEN p_exclude_ids IS NOT NULL THEN (q.id = ANY(p_exclude_ids))
                ELSE FALSE
            END AS is_done,
            CASE
                WHEN v_user_id IS NOT NULL THEN EXISTS (
                    SELECT 1 FROM public.user_question_history h
                    WHERE h.user_id = v_user_id AND h.question_id = q.id AND h.is_correct = FALSE
                )
                ELSE FALSE
            END AS is_wrong
        FROM public.questions q
        WHERE q.is_active = TRUE
          AND (p_tahap IS NULL OR q.tahap = p_tahap)
          AND (p_kategori IS NULL OR q.kategori = p_kategori)
          AND (p_kesulitan IS NULL OR q.kesulitan = p_kesulitan)
          AND (p_tahun IS NULL OR q.tahun_edisi = p_tahun)
          AND (p_instansi IS NULL OR q.target_instansi IS NULL OR LOWER(q.target_instansi) = LOWER(p_instansi))
    )
    SELECT
        s.tahap,
        s.kategori,
        s.sub_kategori,
        COUNT(*) AS total_soal,
        COUNT(*) FILTER (WHERE NOT s.is_done) AS unanswered_count,
        COUNT(*) FILTER (WHERE NOT s.is_done AND s.is_new) AS new_unanswered_count,
        COUNT(*) FILTER (WHERE s.is_wrong) AS wrong_count
    FROM scoped s
    GROUP BY s.tahap, s.kategori, s.sub_kategori
    ORDER BY
        CASE WHEN s.tahap = 'SKD' THEN
            CASE s.kategori WHEN 'TWK' THEN 1 WHEN 'TIU' THEN 2 WHEN 'TKP' THEN 3 ELSE 4 END
        ELSE 1 END,
        s.kategori ASC,
        s.sub_kategori ASC;
END;
$$;

-- 5. CLOUD STAGING TABLE & STRICT APPEND-ONLY PUBLISHER
CREATE TABLE IF NOT EXISTS public.question_staging (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'LOW_QUALITY', 'DUPLICATE_SUSPECT', 'CONFLICT_KEY_EXPLANATION', 'APPROVED', 'REJECTED', 'SYNCED')),
    hash_teks TEXT UNIQUE NOT NULL,
    tahap tahap_enum NOT NULL DEFAULT 'SKD',
    kategori TEXT NOT NULL,
    sub_kategori TEXT NOT NULL DEFAULT 'Umum',
    kesulitan kesulitan_enum NOT NULL DEFAULT 'Sedang',
    tahun_edisi INT NOT NULL DEFAULT 2026,
    target_instansi TEXT,
    pertanyaan TEXT NOT NULL,
    gambar_url TEXT,
    opsi_json JSONB NOT NULL,
    kunci_atau_bobot_json JSONB NOT NULL,
    pembahasan TEXT NOT NULL,
    quality_score INT NOT NULL DEFAULT 80,
    similar_to_id TEXT,
    source_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    synced_at TIMESTAMPTZ
);

ALTER TABLE public.question_staging ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.question_staging FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.publish_approved_staging()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_inserted INT := 0;
BEGIN
    WITH approved AS (
        SELECT * FROM public.question_staging WHERE status = 'APPROVED'
    ),
    ins AS (
        INSERT INTO public.questions (
            hash_teks, tahap, kategori, sub_kategori, kesulitan, tahun_edisi,
            target_instansi, pertanyaan, gambar_url, opsi_json,
            kunci_atau_bobot_json, pembahasan, quality_score, is_active
        )
        SELECT
            a.hash_teks, a.tahap, a.kategori, a.sub_kategori, a.kesulitan, a.tahun_edisi,
            NULLIF(trim(a.target_instansi), ''), a.pertanyaan, NULLIF(trim(a.gambar_url), ''),
            a.opsi_json, a.kunci_atau_bobot_json, a.pembahasan, a.quality_score, TRUE
        FROM approved a
        ON CONFLICT (hash_teks) DO NOTHING
        RETURNING hash_teks
    )
    SELECT COUNT(*) INTO v_inserted FROM ins;

    UPDATE public.question_staging
    SET status = 'SYNCED', synced_at = NOW()
    WHERE status = 'APPROVED';

    RETURN jsonb_build_object('published_new_questions', v_inserted, 'synced_at', NOW());
END;
$$;

REVOKE EXECUTE ON FUNCTION public.publish_approved_staging() FROM PUBLIC, anon, authenticated;
