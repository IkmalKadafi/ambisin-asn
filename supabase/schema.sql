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


-- ============================================================================
-- 8. PG_TRGM + CEK REDUNDANSI INSTAN + USER UPLOAD KE QUESTION_STAGING
-- ============================================================================
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.normalize_question_text(p_text TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
SET search_path = public, extensions
AS $$
    SELECT trim(
        regexp_replace(
            regexp_replace(
                lower(regexp_replace(COALESCE(p_text, ''), '^\s*\d+[\.\)]\s*', '')),
                '[^a-z0-9\s]',
                ' ',
                'g'
            ),
            '\s+',
            ' ',
            'g'
        )
    );
$$;

CREATE INDEX IF NOT EXISTS idx_questions_pertanyaan_trgm
    ON public.questions USING gin (pertanyaan extensions.gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_staging_pertanyaan_trgm
    ON public.question_staging USING gin (pertanyaan extensions.gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.check_question_redundancy(p_texts TEXT[])
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_results JSONB := '[]'::JSONB;
    v_idx INT;
    v_raw TEXT;
    v_norm TEXT;
    v_hash TEXT;
    v_exists_live BOOLEAN;
    v_exists_staging BOOLEAN;
    v_sim_live REAL;
    v_sim_staging REAL;
    v_best_sim REAL;
    v_status TEXT;
    v_matched_in TEXT;
    v_seen_hashes TEXT[] := ARRAY[]::TEXT[];
    v_limit INT;
BEGIN
    IF p_texts IS NULL OR array_length(p_texts, 1) IS NULL THEN
        RETURN '[]'::JSONB;
    END IF;

    v_limit := LEAST(array_length(p_texts, 1), 100);

    FOR v_idx IN 1..v_limit LOOP
        v_raw := LEFT(COALESCE(p_texts[v_idx], ''), 1500);
        v_norm := public.normalize_question_text(v_raw);

        IF length(v_norm) < 12 THEN
            v_results := v_results || jsonb_build_object(
                'idx', v_idx - 1,
                'status', 'INVALID',
                'similarity', 0,
                'matched_in', NULL
            );
            CONTINUE;
        END IF;

        v_hash := encode(extensions.digest(convert_to(v_norm, 'UTF8'), 'sha256'), 'hex');

        IF v_hash = ANY(v_seen_hashes) THEN
            v_results := v_results || jsonb_build_object(
                'idx', v_idx - 1,
                'status', 'DUPLICATE',
                'similarity', 1.0,
                'matched_in', 'intra_batch'
            );
            CONTINUE;
        END IF;
        v_seen_hashes := array_append(v_seen_hashes, v_hash);

        SELECT EXISTS (SELECT 1 FROM public.questions WHERE hash_teks = v_hash) INTO v_exists_live;
        SELECT EXISTS (SELECT 1 FROM public.question_staging WHERE hash_teks = v_hash) INTO v_exists_staging;

        IF v_exists_live THEN
            v_status := 'DUPLICATE';
            v_best_sim := 1.0;
            v_matched_in := 'bank_soal';
        ELSIF v_exists_staging THEN
            v_status := 'DUPLICATE';
            v_best_sim := 1.0;
            v_matched_in := 'staging';
        ELSE
            SELECT COALESCE(MAX(extensions.similarity(public.normalize_question_text(q.pertanyaan), v_norm)), 0)
            INTO v_sim_live
            FROM public.questions q
            WHERE q.is_active = TRUE;

            SELECT COALESCE(MAX(extensions.similarity(public.normalize_question_text(s.pertanyaan), v_norm)), 0)
            INTO v_sim_staging
            FROM public.question_staging s;

            IF v_sim_live >= v_sim_staging THEN
                v_best_sim := ROUND(v_sim_live::numeric, 2)::real;
                v_matched_in := CASE WHEN v_sim_live >= 0.72 THEN 'bank_soal' ELSE NULL END;
            ELSE
                v_best_sim := ROUND(v_sim_staging::numeric, 2)::real;
                v_matched_in := CASE WHEN v_sim_staging >= 0.72 THEN 'staging' ELSE NULL END;
            END IF;

            IF v_best_sim >= 0.92 THEN
                v_status := 'DUPLICATE';
            ELSIF v_best_sim >= 0.72 THEN
                v_status := 'SIMILAR';
            ELSE
                v_status := 'NEW';
            END IF;
        END IF;

        v_results := v_results || jsonb_build_object(
            'idx', v_idx - 1,
            'status', v_status,
            'similarity', v_best_sim,
            'matched_in', v_matched_in
        );
    END LOOP;

    RETURN v_results;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_user_questions_to_staging(p_items JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_user_id UUID := auth.uid();
    v_daily_count INT;
    v_remaining INT;
    v_item JSONB;
    v_pertanyaan TEXT;
    v_pembahasan TEXT;
    v_tahap tahap_enum;
    v_kategori TEXT;
    v_sub_kategori TEXT;
    v_kesulitan kesulitan_enum;
    v_opsi JSONB;
    v_kunci JSONB;
    v_norm TEXT;
    v_hash TEXT;
    v_sim REAL;
    v_status TEXT;
    v_inserted INT := 0;
    v_skipped_dup INT := 0;
    v_skipped_invalid INT := 0;
    v_row_count INT;
    v_source_tag TEXT;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Login diperlukan untuk mengirim soal ke antrean kurasi staging.';
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION 'Format daftar soal tidak valid.';
    END IF;

    v_source_tag := 'user-upload:' || v_user_id::text;

    SELECT COUNT(*) INTO v_daily_count
    FROM public.question_staging
    WHERE source_url = v_source_tag
      AND created_at > NOW() - INTERVAL '24 hours';

    v_remaining := GREATEST(0, 300 - v_daily_count);
    IF v_remaining = 0 THEN
        RAISE EXCEPTION 'Batas harian tercapai (maksimal 300 soal per 24 jam per akun).';
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LIMIT v_remaining LOOP
        v_pertanyaan := trim(COALESCE(v_item->>'pertanyaan', ''));
        v_pembahasan := trim(COALESCE(v_item->>'pembahasan', ''));
        v_kategori := trim(COALESCE(v_item->>'kategori', 'TWK'));
        v_sub_kategori := COALESCE(NULLIF(trim(v_item->>'sub_kategori'), ''), 'Umum');
        v_opsi := v_item->'opsi_json';
        v_kunci := v_item->'kunci_atau_bobot_json';

        BEGIN
            v_tahap := UPPER(COALESCE(v_item->>'tahap', 'SKD'))::tahap_enum;
        EXCEPTION WHEN OTHERS THEN
            v_tahap := 'SKD';
        END;

        BEGIN
            v_kesulitan := INITCAP(COALESCE(v_item->>'kesulitan', 'Sedang'))::kesulitan_enum;
        EXCEPTION WHEN OTHERS THEN
            v_kesulitan := 'Sedang';
        END;

        IF length(v_pertanyaan) < 15
           OR length(v_pembahasan) < 5
           OR v_opsi IS NULL OR jsonb_typeof(v_opsi) <> 'array' OR jsonb_array_length(v_opsi) <> 5
           OR v_kunci IS NULL OR jsonb_typeof(v_kunci) <> 'object'
        THEN
            v_skipped_invalid := v_skipped_invalid + 1;
            CONTINUE;
        END IF;

        v_norm := public.normalize_question_text(v_pertanyaan);
        v_hash := encode(extensions.digest(convert_to(v_norm, 'UTF8'), 'sha256'), 'hex');

        IF EXISTS (SELECT 1 FROM public.questions WHERE hash_teks = v_hash)
           OR EXISTS (SELECT 1 FROM public.question_staging WHERE hash_teks = v_hash)
        THEN
            v_skipped_dup := v_skipped_dup + 1;
            CONTINUE;
        END IF;

        SELECT GREATEST(
            COALESCE((SELECT MAX(extensions.similarity(public.normalize_question_text(q.pertanyaan), v_norm)) FROM public.questions q WHERE q.is_active = TRUE), 0),
            COALESCE((SELECT MAX(extensions.similarity(public.normalize_question_text(s.pertanyaan), v_norm)) FROM public.question_staging s), 0)
        ) INTO v_sim;

        v_status := CASE WHEN v_sim >= 0.78 THEN 'DUPLICATE_SUSPECT' ELSE 'PENDING' END;

        INSERT INTO public.question_staging (
            status, hash_teks, tahap, kategori, sub_kategori, kesulitan,
            tahun_edisi, target_instansi, pertanyaan, opsi_json,
            kunci_atau_bobot_json, pembahasan, quality_score, similar_to_id, source_url
        )
        VALUES (
            v_status,
            v_hash,
            v_tahap,
            v_kategori,
            v_sub_kategori,
            v_kesulitan,
            COALESCE(NULLIF((v_item->>'tahun_edisi')::INT, 0), 2026),
            NULLIF(trim(COALESCE(v_item->>'target_instansi', '')), ''),
            v_pertanyaan,
            v_opsi,
            v_kunci,
            v_pembahasan,
            75,
            CASE WHEN v_sim >= 0.72 THEN 'sim:' || ROUND((v_sim * 100)::numeric, 0)::text || '%' ELSE NULL END,
            v_source_tag
        )
        ON CONFLICT (hash_teks) DO NOTHING;

        GET DIAGNOSTICS v_row_count = ROW_COUNT;
        IF v_row_count > 0 THEN
            v_inserted := v_inserted + 1;
        ELSE
            v_skipped_dup := v_skipped_dup + 1;
        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'inserted', v_inserted,
        'skipped_duplicate', v_skipped_dup,
        'skipped_invalid', v_skipped_invalid,
        'daily_remaining', GREATEST(0, v_remaining - v_inserted)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_question_redundancy(TEXT[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_user_questions_to_staging(JSONB) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.submit_user_questions_to_staging(JSONB) FROM anon;


-- ============================================================================
-- 7. ADMIN CURATION PANEL & CLOUD OCR TEMP STORAGE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.app_admins (
    email TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.app_admins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_admins FROM anon, authenticated;

INSERT INTO public.app_admins (email)
VALUES ('heirnedem@gmail.com')
ON CONFLICT (email) DO NOTHING;

CREATE OR REPLACE FUNCTION public.is_app_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_email TEXT;
BEGIN
    v_email := LOWER(COALESCE(auth.jwt() ->> 'email', ''));
    IF v_email = '' THEN
        RETURN FALSE;
    END IF;
    RETURN EXISTS (SELECT 1 FROM public.app_admins WHERE LOWER(email) = v_email);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_check_status()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN jsonb_build_object(
        'is_admin', public.is_app_admin(),
        'email', COALESCE(auth.jwt() ->> 'email', '')
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_staging(
    p_status TEXT DEFAULT 'PENDING',
    p_limit INT DEFAULT 50,
    p_offset INT DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_counts JSONB;
    v_items JSONB;
BEGIN
    IF NOT public.is_app_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: hanya akun admin yang dapat mengakses panel kurasi.';
    END IF;

    SELECT COALESCE(jsonb_object_agg(status, cnt), '{}'::jsonb)
    INTO v_counts
    FROM (
        SELECT status, COUNT(*)::int AS cnt
        FROM public.question_staging
        GROUP BY status
    ) t;

    SELECT COALESCE(jsonb_agg(row_to_json(x)), '[]'::jsonb)
    INTO v_items
    FROM (
        SELECT
            id, status, tahap, kategori, sub_kategori, kesulitan, tahun_edisi,
            target_instansi, pertanyaan, opsi_json, kunci_atau_bobot_json,
            pembahasan, quality_score, similar_to_id, source_url, created_at
        FROM public.question_staging
        WHERE (p_status IS NULL OR p_status = 'ALL' OR status = p_status)
        ORDER BY created_at DESC
        LIMIT LEAST(GREATEST(p_limit, 1), 200)
        OFFSET GREATEST(p_offset, 0)
    ) x;

    RETURN jsonb_build_object(
        'counts', v_counts,
        'items', v_items
    );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_review_staging(
    p_ids UUID[],
    p_action TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_affected INT := 0;
    v_pub JSONB := NULL;
BEGIN
    IF NOT public.is_app_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: hanya akun admin yang dapat melakukan kurasi.';
    END IF;

    IF p_action = 'APPROVE_AND_PUBLISH' THEN
        UPDATE public.question_staging
        SET status = 'APPROVED'
        WHERE id = ANY(p_ids) AND status <> 'SYNCED';
        GET DIAGNOSTICS v_affected = ROW_COUNT;
        v_pub := public.publish_approved_staging();
    ELSIF p_action = 'APPROVE_ALL_PENDING_AND_PUBLISH' THEN
        UPDATE public.question_staging
        SET status = 'APPROVED'
        WHERE status = 'PENDING';
        GET DIAGNOSTICS v_affected = ROW_COUNT;
        v_pub := public.publish_approved_staging();
    ELSIF p_action = 'REJECT' THEN
        UPDATE public.question_staging
        SET status = 'REJECTED'
        WHERE id = ANY(p_ids) AND status <> 'SYNCED';
        GET DIAGNOSTICS v_affected = ROW_COUNT;
    ELSIF p_action = 'DELETE' THEN
        DELETE FROM public.question_staging
        WHERE id = ANY(p_ids) AND status <> 'SYNCED';
        GET DIAGNOSTICS v_affected = ROW_COUNT;
    ELSE
        RAISE EXCEPTION 'Aksi kurasi tidak dikenal: %', p_action;
    END IF;

    RETURN jsonb_build_object(
        'action', p_action,
        'affected', v_affected,
        'publish_result', v_pub
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_check_status() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_check_status() FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_list_staging(TEXT, INT, INT) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_list_staging(TEXT, INT, INT) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_review_staging(UUID[], TEXT) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_review_staging(UUID[], TEXT) FROM anon;
