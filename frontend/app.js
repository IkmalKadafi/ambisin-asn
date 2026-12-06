// ============================================================================
// AMBISINASN - Production Frontend LMS Engine
// Mengimplementasikan seluruh spesifikasi PRD:
// - Profil & Formasi Rule Knowledge Dinamis (deteksi perubahan formasi per nama)
// - Passing Grade Dinamis (KepmenPANRB 674/2026: Umum, Cumlaude, Disabilitas, Papua)
// - Durasi Khusus Disabilitas Sensorik Netra (130m SKD / 120m SKB)
// - Mode Belajar 6 Filter (Tahap, Kategori, Sub-Kategori, Kesulitan, Tahun, Status)
// - Mode Simulasi CAT BKN (Keyboard Shortcut A-E/R/Panah, Auto-Save, Pace Monitor)
// - Dashboard Analitik (Rata-rata TKP 1-5, SVG Trend Chart, Weakness Detector, Kalkulator 40:60)
// ============================================================================

const App = {
  supabase: null,
  user: null,
  profile: null,
  isAdmin: false,
  isDemo: true,
  currentView: 'dashboard',
  _keyHandlerBound: false,
  adminState: {
    status: 'PENDING',
    offset: 0,
    limit: 30,
    selectedIds: new Set(),
    items: [],
    counts: {}
  },

  exam: {
    active: false,
    packageId: null,
    tahap: 'SKD',
    questions: [],
    answers: {},
    doubtful: {},
    currentIndex: 0,
    remainingSec: 0,
    timerId: null,
    startedAt: null,
    result: null
  },

  async init() {
    const cfg = window.APP_CONFIG || {};
    if (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase) {
      this.supabase = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
      this.isDemo = false;
      const badge = document.getElementById('mode-badge');
      if (badge) {
        badge.textContent = 'Live Cloud';
        badge.className = 'hidden sm:inline-flex text-[10px] uppercase tracking-[0.16em] font-bold px-2.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-300/30 whitespace-nowrap';
      }

      const { data: { session } } = await this.supabase.auth.getSession();
      this.user = session?.user || null;
      if (this.user) {
        await this.syncCloudProfile();
        await this.checkAdminStatus();
      } else {
        this.updateAdminNavVisibility(false);
      }

      this.supabase.auth.onAuthStateChange(async (_event, session) => {
        this.user = session?.user || null;
        if (this.user) {
          await this.syncCloudProfile();
          await this.checkAdminStatus();
        } else {
          this.isAdmin = false;
          this.updateAdminNavVisibility(false);
          if (this.currentView === 'admin') this.navigate('dashboard');
        }
        this.renderAuth();
        if (this.currentView === 'dashboard') this.renderDashboard();
      });
    }

    this.bindKeyboardShortcuts();
    if (!this.profile) this.loadProfile();
    this.renderAuth();
    this.navigate('dashboard');

    if (!this.profile) {
      this.openProfileModal(true);
    }
  },

  async checkAdminStatus() {
    if (!this.supabase || !this.user) {
      this.isAdmin = false;
      this.updateAdminNavVisibility(false);
      return false;
    }
    try {
      const { data, error } = await this.supabase.rpc('admin_check_status');
      this.isAdmin = !error && Boolean(data?.is_admin);
    } catch (_) {
      this.isAdmin = false;
    }
    this.updateAdminNavVisibility(this.isAdmin);
    return this.isAdmin;
  },

  updateAdminNavVisibility(visible) {
    const deskBtn = document.getElementById('nav-admin-btn');
    const mobBtn = document.getElementById('nav-admin-mobile-btn');
    if (deskBtn) {
      deskBtn.classList.toggle('hidden', !visible);
      deskBtn.classList.toggle('flex', Boolean(visible));
    }
    if (mobBtn) {
      mobBtn.classList.toggle('hidden', !visible);
    }
  },

  async syncCloudProfile() {
    if (!this.supabase || !this.user) return;
    const { data, error } = await this.supabase
      .from('user_profiles')
      .select('*')
      .eq('id', this.user.id)
      .maybeSingle();

    if (!error && data) {
      const rule = this.resolveFormasiRule(data.jabatan, data.instansi, data.tipe_instansi, !!data.is_disabilitas_netra);
      this.profile = {
        ...data,
        rumpun_skb: rule.rumpun_skb,
        jumlah_soal_skb: rule.jumlah_soal_skb,
        ada_skb_tambahan: rule.ada_skb_tambahan,
        bobot_cat_persen: rule.bobot_cat_persen,
        durasi_skd_menit: rule.durasi_skd_menit,
        durasi_skb_menit: rule.durasi_skb_menit,
        catatan_skema: rule.catatan_skema
      };
      localStorage.setItem('cpns_user_profile', JSON.stringify(this.profile));
    }
  },

  escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  sanitizeImageUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (/^https:\/\//i.test(trimmed)) return trimmed;
    if (/^data:image\/svg\+xml/i.test(trimmed)) {
      const lower = decodeURIComponent(trimmed).toLowerCase();
      if (/<script|on\w+\s*=|javascript:|<foreignobject/i.test(lower)) return '';
      return trimmed;
    }
    return '';
  },

  toast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const colors = {
      info: 'bg-slate-900 text-white',
      success: 'bg-emerald-600 text-white',
      warn: 'bg-amber-500 text-slate-950'
    };
    const el = document.createElement('div');
    el.className = `fade-in px-4 py-3 rounded-xl shadow-lg text-xs font-semibold ${colors[type] || colors.info}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3800);
  },

  bindKeyboardShortcuts() {
    if (this._keyHandlerBound) return;
    this._keyHandlerBound = true;
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeMobileMenu();
        document.getElementById('drive-preview-modal')?.remove();
        document.getElementById('import-modal')?.remove();
        document.getElementById('auth-modal')?.remove();
      }
      if (!this.exam.active || this.currentView !== 'cat') return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      const key = e.key.toLowerCase();
      const currQ = this.exam.questions[this.exam.currentIndex];
      if (!currQ) return;

      if (['a', 'b', 'c', 'd', 'e'].includes(key)) {
        e.preventDefault();
        this.selectCatAnswer(currQ.id, key);
      } else if (key === 'r') {
        e.preventDefault();
        this.toggleDoubtful(currQ.id);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.jumpCat(this.exam.currentIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.jumpCat(this.exam.currentIndex - 1);
      }
    });
  },

  // ==========================================================================
  // PROFIL & RULE KNOWLEDGE ENGINE (JABATAN + INSTANSI + JALUR FORMASI)
  // ==========================================================================
  resolveFormasiRule(jabatan, instansi, tipeInstansi, isNetra = false) {
    const rules = window.FORMASI_RULES_LOCAL || [];
    const normInst = (instansi || '').trim().toLowerCase();

    const match =
      rules.find(r => r.jabatan === jabatan && r.instansi_scope.toLowerCase() === normInst) ||
      rules.find(r => r.jabatan === jabatan && r.instansi_scope === tipeInstansi) ||
      rules.find(r => r.jabatan === jabatan && r.instansi_scope === 'ALL');

    const durasiSkd = isNetra ? 130 : 100;
    const durasiSkb = isNetra ? 120 : 90;

    if (match) {
      return {
        ...match,
        durasi_skd_menit: durasiSkd,
        durasi_skb_menit: durasiSkb
      };
    }

    return {
      rumpun_skb: jabatan,
      jumlah_soal_skb: 100,
      ada_skb_tambahan: tipeInstansi === 'PUSAT',
      bobot_cat_persen: tipeInstansi === 'PUSAT' ? 50 : 60,
      durasi_skd_menit: durasiSkd,
      durasi_skb_menit: durasiSkb,
      catatan_skema: `SKB CAT BKN rumpun ${jabatan} (${tipeInstansi === 'PUSAT' ? 'Instansi Pusat: CAT min 50% + Non-CAT maks 50%' : 'Instansi Daerah: CAT min 60% + Non-CAT maks 40%'}).`
    };
  },

  getPassingGradeConfig(jenisFormasi = 'Umum') {
    if (jenisFormasi === 'Cumlaude') {
      return {
        mode: 'KUMULATIF_TIU',
        minTotal: 311,
        minTiu: 85,
        label: 'Cumlaude/Diaspora: Kumulatif ≥ 311 & TIU ≥ 85'
      };
    }
    if (jenisFormasi === 'Disabilitas' || jenisFormasi === 'Putra/Putri Papua') {
      return {
        mode: 'KUMULATIF_TIU',
        minTotal: 286,
        minTiu: 60,
        label: `${jenisFormasi}: Kumulatif ≥ 286 & TIU ≥ 60`
      };
    }
    return {
      mode: 'PER_SUBTES',
      minTwk: 65,
      minTiu: 80,
      minTkp: 166,
      minTotal: 311,
      label: 'Umum: TWK ≥ 65 | TIU ≥ 80 | TKP ≥ 166 (Total ≥ 311)'
    };
  },

  evaluatePassingGrade(twk, tiu, tkp, jenisFormasi = 'Umum') {
    const cfg = this.getPassingGradeConfig(jenisFormasi);
    const total = twk + tiu + tkp;
    if (cfg.mode === 'KUMULATIF_TIU') {
      return total >= cfg.minTotal && tiu >= cfg.minTiu;
    }
    return twk >= cfg.minTwk && tiu >= cfg.minTiu && tkp >= cfg.minTkp;
  },

  loadProfile() {
    try {
      const raw = localStorage.getItem('cpns_user_profile');
      if (raw) this.profile = JSON.parse(raw);
    } catch (_e) {
      this.profile = null;
    }
  },

  openProfileModal(isFirstTime = false) {
    const p = this.profile || {
      nama: '',
      jabatan: 'Pranata Komputer',
      instansi: 'Kementerian Komdigi',
      tipe_instansi: 'PUSAT',
      jenis_formasi: 'Umum',
      is_disabilitas_netra: false
    };

    document.getElementById('profile-modal')?.remove();

    const modal = document.createElement('div');
    modal.id = 'profile-modal';
    modal.className = 'fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="fade-in bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 class="text-lg font-extrabold text-slate-900">${isFirstTime ? 'Selamat Datang! Atur Profil & Formasi' : 'Profil & Target Formasi CPNS'}</h2>
            <p class="text-xs text-slate-500 mt-1">
              Masuk dengan nama sama namun mengganti Jabatan/Instansi akan otomatis memperbarui Skema Belajar, Passing Grade, & Bank Soal SKB kamu.
            </p>
          </div>
        </div>

        <form onsubmit="App.saveProfile(event)" class="space-y-3.5 mt-4">
          <div>
            <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
            <input id="p-nama" type="text" required value="${this.escapeHtml(p.nama)}" placeholder="Contoh: Ikmal Kadafi"
              class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Jabatan / Rumpun Formasi</label>
              <select id="p-jabatan" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500">
                ${['Pranata Komputer', 'Analis Kebijakan', 'Auditor', 'Tenaga Kesehatan', 'Guru / Pendidik', 'Analis Hukum'].map(j =>
                  `<option value="${j}" ${p.jabatan === j ? 'selected' : ''}>${j}</option>`
                ).join('')}
              </select>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Tipe Instansi</label>
              <select id="p-tipe" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500">
                <option value="PUSAT" ${p.tipe_instansi === 'PUSAT' ? 'selected' : ''}>Instansi Pusat (Kementerian/Lembaga)</option>
                <option value="DAERAH" ${p.tipe_instansi === 'DAERAH' ? 'selected' : ''}>Instansi Daerah (Pemprov/Pemkab/Pemkot)</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Nama Instansi Tujuan</label>
              <input id="p-instansi" list="instansi-list" type="text" required value="${this.escapeHtml(p.instansi)}"
                placeholder="Ketik atau pilih instansi..."
                class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
              <datalist id="instansi-list">
                <option value="Kementerian Komdigi"></option>
                <option value="Kementerian Keuangan"></option>
                <option value="Badan Kepegawaian Negara (BKN)"></option>
                <option value="Bappenas"></option>
                <option value="Pemprov DKI Jakarta"></option>
                <option value="Inspektorat Daerah"></option>
              </datalist>
            </div>
            <div>
              <label class="block text-xs font-semibold text-slate-700 mb-1">Jalur Seleksi Formasi</label>
              <select id="p-jenis" class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500">
                <option value="Umum" ${p.jenis_formasi === 'Umum' ? 'selected' : ''}>Kebutuhan Umum</option>
                <option value="Cumlaude" ${p.jenis_formasi === 'Cumlaude' ? 'selected' : ''}>Putra/Putri Lulusan Terbaik (Cumlaude)</option>
                <option value="Disabilitas" ${p.jenis_formasi === 'Disabilitas' ? 'selected' : ''}>Penyandang Disabilitas</option>
                <option value="Putra/Putri Papua" ${p.jenis_formasi === 'Putra/Putri Papua' ? 'selected' : ''}>Putra/Putri Papua</option>
              </select>
            </div>
          </div>

          <label class="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input id="p-netra" type="checkbox" ${p.is_disabilitas_netra ? 'checked' : ''} class="rounded text-indigo-600" />
            <span class="text-xs text-slate-700">
              <strong>Afirmasi Durasi Disabilitas Sensorik Netra</strong> (Waktu ujian SKD menjadi 130 menit & SKB 120 menit)
            </span>
          </label>

          <div class="flex justify-end gap-2 pt-2">
            ${!isFirstTime ? `<button type="button" onclick="document.getElementById('profile-modal').remove()" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50">Batal</button>` : ''}
            <button type="submit" class="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 shadow-sm">
              Simpan & Terapkan Skema Belajar
            </button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);
  },

  async saveProfile(e) {
    e.preventDefault();
    const nama = document.getElementById('p-nama').value.trim();
    const jabatan = document.getElementById('p-jabatan').value;
    const tipeInstansi = document.getElementById('p-tipe').value;
    const instansi = document.getElementById('p-instansi').value.trim();
    const jenisFormasi = document.getElementById('p-jenis').value;
    const isNetra = !!document.getElementById('p-netra').checked;

    const prev = this.profile;
    const isSameUserFormasiChanged = prev &&
      prev.nama.toLowerCase() === nama.toLowerCase() &&
      (prev.jabatan !== jabatan || prev.instansi !== instansi || prev.jenis_formasi !== jenisFormasi || prev.tipe_instansi !== tipeInstansi);

    let resolved = this.resolveFormasiRule(jabatan, instansi, tipeInstansi, isNetra);

    if (!this.isDemo && this.user) {
      const { data, error } = await this.supabase.rpc('upsert_user_profile', {
        p_nama: nama,
        p_jabatan: jabatan,
        p_instansi: instansi,
        p_tipe_instansi: tipeInstansi,
        p_jenis_formasi: jenisFormasi,
        p_is_disabilitas_netra: isNetra
      });
      if (!error && data) resolved = { ...resolved, ...data };
    }

    this.profile = {
      nama,
      jabatan,
      instansi,
      tipe_instansi: tipeInstansi,
      jenis_formasi: jenisFormasi,
      is_disabilitas_netra: isNetra,
      rumpun_skb: resolved.rumpun_skb,
      jumlah_soal_skb: resolved.jumlah_soal_skb,
      ada_skb_tambahan: resolved.ada_skb_tambahan,
      bobot_cat_persen: resolved.bobot_cat_persen,
      durasi_skd_menit: resolved.durasi_skd_menit || (isNetra ? 130 : 100),
      durasi_skb_menit: resolved.durasi_skb_menit || (isNetra ? 120 : 90),
      catatan_skema: resolved.catatan_skema,
      updated_at: new Date().toISOString()
    };

    // Simpan juga di registry multi-profil lokal berdasarkan nama lengkap
    const registry = JSON.parse(localStorage.getItem('cpns_profile_registry') || '{}');
    registry[nama.toLowerCase()] = this.profile;
    localStorage.setItem('cpns_profile_registry', JSON.stringify(registry));
    localStorage.setItem('cpns_user_profile', JSON.stringify(this.profile));

    document.getElementById('profile-modal')?.remove();
    this.renderAuth();
    this.navigate(this.currentView);

    if (isSameUserFormasiChanged) {
      this.toast(`Formasi ${nama} diperbarui ke ${jabatan} (${instansi}). Skema & soal SKB otomatis disesuaikan!`, 'success');
    } else {
      this.toast(`Profil belajar aktif: ${nama} — ${jabatan}`, 'info');
    }
  },

  renderAuth() {
    const area = document.getElementById('auth-area');
    if (!area) return;

    const profileBtn = this.profile
      ? `<button onclick="App.openProfileModal(false)" title="Klik untuk ganti formasi/instansi"
          class="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 ring-1 ring-white/15 text-xs font-semibold text-stone-100 max-w-[170px] truncate">
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"></span>
          <span class="truncate">${this.escapeHtml(this.profile.nama)}</span>
         </button>`
      : `<button onclick="App.openProfileModal(true)" class="hidden sm:inline-flex px-3 py-1.5 rounded-full bg-amber-300/20 ring-1 ring-amber-300/35 text-xs font-semibold text-amber-200 hover:bg-amber-300/30 whitespace-nowrap">
          Atur Formasi
         </button>`;

    if (this.isDemo) {
      area.innerHTML = profileBtn;
      return;
    }

    if (this.user) {
      area.innerHTML = `
        ${profileBtn}
        <button onclick="App.logout()" class="px-3 py-1.5 rounded-full bg-white/10 ring-1 ring-white/15 text-xs font-semibold text-stone-200 hover:bg-white/20 whitespace-nowrap">
          Keluar
        </button>
      `;
    } else {
      area.innerHTML = `
        ${profileBtn}
        <button onclick="App.openAuthModal()" class="group pl-3.5 pr-1.5 py-1 rounded-full bg-amber-200 text-stone-950 text-xs font-bold hover:bg-amber-100 flex items-center gap-1.5 shadow-sm whitespace-nowrap">
          <span>Masuk</span>
          <span class="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-stone-950/15 flex items-center justify-center text-[10px] sm:text-[11px] group-hover:translate-x-0.5 group-hover:-translate-y-[1px] transition-transform">&nearr;</span>
        </button>
      `;
    }
  },

  toggleMobileMenu() {
    const overlay = document.getElementById('mobile-nav-overlay');
    const btn = document.getElementById('mobile-menu-toggle');
    if (!overlay || !btn) return;
    const isOpen = !overlay.classList.contains('hidden');
    if (isOpen) {
      this.closeMobileMenu();
    } else {
      overlay.classList.remove('hidden');
      overlay.classList.add('flex');
      document.body.classList.add('menu-open');
      btn.setAttribute('aria-expanded', 'true');
    }
  },

  closeMobileMenu() {
    const overlay = document.getElementById('mobile-nav-overlay');
    const btn = document.getElementById('mobile-menu-toggle');
    if (overlay) {
      overlay.classList.add('hidden');
      overlay.classList.remove('flex');
    }
    document.body.classList.remove('menu-open');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  },

  observeReveals() {
    const els = document.querySelectorAll('.reveal-on-scroll');
    if (!els.length) return;
    if (!('IntersectionObserver' in window)) {
      els.forEach(el => el.classList.add('is-visible'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.06 });
    els.forEach(el => io.observe(el));
  },

  openAuthModal() {
    document.getElementById('auth-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'auth-modal';
    modal.className = 'fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="fade-in bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200">
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-lg font-extrabold text-slate-900">Masuk ke AmbisinASN</h2>
          <button onclick="document.getElementById('auth-modal').remove()" class="text-slate-400 hover:text-slate-700 text-lg font-bold">&times;</button>
        </div>
        <p class="text-xs text-slate-500 mb-4">Simpan progres latihan, riwayat simulasi CAT, dan profil formasimu secara permanen di cloud.</p>

        <button onclick="App.loginGoogle()" class="w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-bold text-slate-800 flex items-center justify-center gap-2 shadow-sm">
          <span>Lanjutkan dengan Google</span>
        </button>

        <div class="my-4 flex items-center gap-2 text-[11px] text-slate-400">
          <div class="flex-1 h-px bg-slate-200"></div>
          <span>ATAU EMAIL</span>
          <div class="flex-1 h-px bg-slate-200"></div>
        </div>

        <form onsubmit="App.handleEmailAuth(event)" class="space-y-3">
          <input id="auth-email" type="email" required placeholder="nama@email.com"
            class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          <input id="auth-pass" type="password" required minlength="6" placeholder="Password (minimal 6 karakter)"
            class="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          <div class="grid grid-cols-2 gap-2 pt-1">
            <button type="submit" data-mode="login" onclick="this.form.dataset.mode='login'"
              class="py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">
              Masuk
            </button>
            <button type="submit" data-mode="signup" onclick="this.form.dataset.mode='signup'"
              class="py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800">
              Daftar Baru
            </button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);
  },

  async handleEmailAuth(e) {
    e.preventDefault();
    if (!this.supabase) return;
    const mode = e.target.dataset.mode || 'login';
    const email = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-pass').value;

    const { error } = mode === 'signup'
      ? await this.supabase.auth.signUp({ email, password })
      : await this.supabase.auth.signInWithPassword({ email, password });

    if (error) {
      this.toast(error.message, 'warn');
      return;
    }
    document.getElementById('auth-modal')?.remove();
    this.toast(mode === 'signup' ? 'Pendaftaran berhasil! Cek email jika perlu konfirmasi.' : 'Berhasil masuk ke akun cloud!', 'success');
  },

  async loginGoogle() {
    if (!this.supabase) return;
    const { error } = await this.supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin }
    });
    if (error) this.toast('Login Google gagal: ' + error.message, 'warn');
  },

  async logout() {
    if (!this.supabase) return;
    await this.supabase.auth.signOut();
    this.toast('Berhasil keluar dari akun.', 'info');
  },

  navigate(view) {
    if (this.exam.active && view !== 'cat') {
      if (!confirm('Simulasi CAT sedang berjalan. Yakin ingin keluar dari ujian?')) return;
      this.stopTimer();
      this.exam.active = false;
    }
    this.currentView = view;

    document.querySelectorAll('.nav-btn').forEach((btn) => {
      const active = btn.dataset.nav === view;
      const isInfo = btn.dataset.nav === 'info';
      const isAdminBtn = btn.dataset.nav === 'admin';
      const hiddenCls = isAdminBtn && !this.isAdmin ? ' hidden' : (isAdminBtn || isInfo ? ' flex' : '');
      btn.className = active
        ? `nav-btn${hiddenCls} whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-bold bg-amber-200 text-stone-950 shadow-sm items-center gap-1.5`
        : isAdminBtn
          ? `nav-btn${hiddenCls} whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-semibold text-emerald-300 hover:text-white items-center gap-1.5`
          : isInfo
            ? `nav-btn${hiddenCls} whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-semibold text-amber-200 hover:text-white items-center gap-1.5`
            : 'nav-btn whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-semibold text-stone-300 hover:text-white';
    });

    document.querySelectorAll('[data-nav-m]').forEach((btn) => {
      const active = btn.dataset.navM === view;
      const isAdminBtn = btn.dataset.navM === 'admin';
      const hiddenCls = isAdminBtn && !this.isAdmin ? 'hidden ' : '';
      btn.className = active
        ? `${hiddenCls}w-full text-left py-3 px-5 rounded-2xl text-2xl font-editorial italic bg-amber-200/15 text-amber-200 ring-1 ring-amber-200/25`
        : `${hiddenCls}w-full text-left py-3 px-5 rounded-2xl text-2xl font-editorial italic ${isAdminBtn ? 'text-emerald-300' : 'text-stone-200'} hover:bg-white/10`;
    });

    if (view === 'dashboard') this.renderDashboard();
    else if (view === 'learn' || view === 'drill') this.renderLearnSelector();
    else if (view === 'bank') this.renderBankSoal();
    else if (view === 'cat') this.renderCatLobby();
    else if (view === 'info') this.renderInfoHub();
    else if (view === 'admin') this.renderAdminCuration();
  },

  // ==========================================================================
  // 1. DASHBOARD, TREND CHART SVG, WEAKNESS DETECTOR & KALKULATOR 40:60
  // ==========================================================================
  getLocalAnalytics() {
    const qHist = JSON.parse(localStorage.getItem('cpns_demo_q_history') || '{}');
    const sessions = JSON.parse(localStorage.getItem('cpns_demo_sessions') || '[]');
    const entries = Object.values(qHist);

    const totalAttempted = entries.length;
    const totalCorrect = entries.filter(e => e.is_correct).length;
    const tkpEntries = entries.filter(e => e.kategori === 'TKP');
    const avgTkp = tkpEntries.length > 0
      ? (tkpEntries.reduce((acc, c) => acc + (c.skor || 0), 0) / tkpEntries.length).toFixed(2)
      : '0.00';

    // Hitung akurasi per sub-kategori untuk Weakness Detector
    const topicMap = {};
    entries.forEach((e) => {
      const key = `${e.tahap}|${e.kategori}|${e.sub_kategori}`;
      if (!topicMap[key]) {
        topicMap[key] = { tahap: e.tahap || 'SKD', kategori: e.kategori, sub_kategori: e.sub_kategori, total_soal: 0, correct: 0 };
      }
      topicMap[key].total_soal += 1;
      if (e.is_correct) topicMap[key].correct += 1;
    });

    const weakTopics = Object.values(topicMap)
      .map(t => ({ ...t, akurasi_persen: Math.round((t.correct / t.total_soal) * 100) }))
      .sort((a, b) => a.akurasi_persen - b.akurasi_persen || b.total_soal - a.total_soal)
      .slice(0, 5);

    const skdSessions = sessions.filter(s => s.tahap !== 'SKB');
    const skbSessions = sessions.filter(s => s.tahap === 'SKB');
    const bestSkd = skdSessions.length > 0 ? Math.max(...skdSessions.map(s => s.skor_total)) : 400;
    const bestSkb = skbSessions.length > 0 ? Math.max(...skbSessions.map(s => s.skor_skb || s.skor_total)) : 320;

    return {
      total_attempted: totalAttempted,
      total_correct: totalCorrect,
      avg_tkp_score: avgTkp,
      best_skd_score: bestSkd,
      best_skb_score: bestSkb,
      recent_sessions: sessions,
      weak_topics: weakTopics
    };
  },

  buildTrendChartSvg(sessions, pgThreshold = 311) {
    const skdList = (sessions || []).filter(s => (s.tahap || 'SKD') === 'SKD').slice(0, 8).reverse();
    if (skdList.length === 0) {
      return `<div class="h-40 flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
        Selesaikan minimal 1 Simulasi CAT SKD untuk melihat grafik tren skor.
      </div>`;
    }

    const w = 480, h = 150, padX = 36, padY = 20;
    const maxY = 550;
    const stepX = skdList.length > 1 ? (w - padX * 2) / (skdList.length - 1) : 0;
    const toY = (val) => padY + (1 - Math.min(Math.max(val, 0), maxY) / maxY) * (h - padY * 2);
    const pgY = toY(pgThreshold);

    const pts = skdList.map((s, i) => ({
      x: skdList.length === 1 ? w / 2 : padX + i * stepX,
      y: toY(s.skor_total),
      val: s.skor_total,
      lolos: s.lolos_pg
    }));

    const polyline = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

    return `
      <svg viewBox="0 0 ${w} ${h}" class="w-full h-40 overflow-visible">
        <line x1="${padX}" y1="${pgY.toFixed(1)}" x2="${w - padX}" y2="${pgY.toFixed(1)}" stroke="#f43f5e" stroke-dasharray="4,4" stroke-width="1.5" />
        <text x="${w - padX}" y="${(pgY - 5).toFixed(1)}" text-anchor="end" class="text-[10px] fill-rose-600 font-semibold">Batas PG (${pgThreshold})</text>
        ${pts.length > 1 ? `<polyline fill="none" stroke="#185C43" stroke-width="2.5" points="${polyline}" />` : ''}
        ${pts.map((p, idx) => `
          <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5" fill="${p.lolos ? '#15803D' : '#B7791F'}" stroke="#FAF7F2" stroke-width="1.5" />
          <text x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle" class="text-[10px] fill-slate-700 font-bold">${p.val}</text>
          <text x="${p.x.toFixed(1)}" y="${h - 3}" text-anchor="middle" class="text-[9px] fill-slate-400">#${idx + 1}</text>
        `).join('')}
      </svg>
    `;
  },

  async renderDashboard() {
    const root = document.getElementById('app-root');
    root.innerHTML = `<div class="text-sm text-slate-500 py-10 text-center">Memuat dashboard analitik...</div>`;

    let stats = this.getLocalAnalytics();
    if (!this.isDemo && this.user) {
      const { data, error } = await this.supabase.rpc('get_user_dashboard');
      if (!error && data?.authenticated) {
        stats = {
          ...stats,
          ...data,
          best_skd_score: data.best_skd_score || 400,
          best_skb_score: data.best_skb_score || 320
        };
      }
    }

    const accuracy = stats.total_attempted > 0
      ? Math.round((stats.total_correct / stats.total_attempted) * 100)
      : 0;

    const pgCfg = this.getPassingGradeConfig(this.profile?.jenis_formasi || 'Umum');
    const maxSkbScore = (this.profile?.jumlah_soal_skb || 100) * 5;

    root.innerHTML = `
      <div class="fade-in space-y-8">
        <!-- Double-Bezel Architectural Hero Banner -->
        <div class="bezel-shell">
          <div class="rounded-[calc(2rem-0.42rem)] bg-stone-950/85 ring-1 ring-amber-200/15 p-7 sm:p-10 text-stone-100 relative overflow-hidden">
            <div class="relative z-10 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-8">
              <div class="max-w-2xl space-y-3">
                <span class="inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-[10px] uppercase tracking-[0.22em] font-semibold bg-amber-300/15 text-amber-200 ring-1 ring-amber-300/25">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                  Ruang Kendali Persiapan CASN 2026/2027
                </span>
                <h1 class="text-3xl sm:text-5xl font-extrabold tracking-tight text-stone-50 leading-[1.08]">
                  Selamat berlatih, <span class="font-editorial italic font-normal text-amber-200">${this.escapeHtml(this.profile?.nama || 'Pejuang NIP')}.</span>
                </h1>
                <p class="text-xs sm:text-sm text-stone-300 leading-relaxed font-mono">${this.escapeHtml(pgCfg.label)}</p>
              </div>

              <!-- Button-in-Button Island CTAs -->
              <div class="flex flex-wrap items-center gap-3">
                <button onclick="App.navigate('info')" class="group pl-5 pr-2 py-2 rounded-full bg-white/10 hover:bg-white/15 ring-1 ring-amber-200/25 text-xs font-semibold text-amber-200 flex items-center gap-3">
                  <span>Formasi &amp; Jadwal 2026</span>
                  <span class="w-7 h-7 rounded-full bg-amber-300/20 flex items-center justify-center text-amber-200 group-hover:translate-x-0.5 group-hover:-translate-y-[1px] transition-transform">&nearr;</span>
                </button>
                <button onclick="App.navigate('learn')" class="group pl-5 pr-2 py-2 rounded-full bg-white/10 hover:bg-white/15 ring-1 ring-white/15 text-xs font-semibold text-stone-100 flex items-center gap-3">
                  <span>Study Plan</span>
                  <span class="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-stone-200 group-hover:translate-x-0.5 group-hover:-translate-y-[1px] transition-transform">&rarr;</span>
                </button>
                <button onclick="App.navigate('cat')" class="group pl-6 pr-2 py-2 rounded-full bg-amber-200 hover:bg-amber-100 text-stone-950 text-xs font-extrabold flex items-center gap-3 shadow-lg">
                  <span>Mulai Simulasi CAT</span>
                  <span class="w-7 h-7 rounded-full bg-stone-950 text-amber-200 flex items-center justify-center group-hover:translate-x-0.5 group-hover:-translate-y-[1px] transition-transform">&nearr;</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Kartu Rule Knowledge Formasi Aktif (Double-Bezel Warm Alabaster) -->
        ${this.profile ? `
          <div class="bezel-shell">
            <div class="bezel-core p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
              <div class="space-y-2">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="rounded-full px-3 py-0.5 text-[10px] font-bold uppercase tracking-[0.18em] bg-indigo-900 text-amber-200">Skema Aktif</span>
                  <span class="text-xs font-extrabold px-3 py-0.5 rounded-full bg-indigo-100 text-indigo-900">
                    ${this.escapeHtml(this.profile.jabatan)}
                  </span>
                  <span class="text-xs font-semibold px-3 py-0.5 rounded-full bg-slate-100 text-slate-800">
                    ${this.escapeHtml(this.profile.instansi)} (${this.escapeHtml(this.profile.tipe_instansi)})
                  </span>
                  <span class="text-xs font-semibold px-3 py-0.5 rounded-full bg-amber-100 text-amber-900">
                    Jalur ${this.escapeHtml(this.profile.jenis_formasi)}${this.profile.is_disabilitas_netra ? ' • Netra (130m)' : ''}
                  </span>
                </div>
                <p class="text-xs text-slate-600 leading-relaxed">${this.escapeHtml(this.profile.catatan_skema)}</p>
              </div>
              <div class="flex flex-wrap shrink-0 gap-2.5">
                <button onclick="App.openProfileModal(false)" class="px-4 py-2 rounded-full border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                  Ubah Target Formasi
                </button>
                <button onclick="App.startSkbDrill()" class="group pl-4 pr-1.5 py-1.5 rounded-full bg-indigo-700 text-xs font-bold text-white hover:bg-indigo-800 flex items-center gap-2">
                  <span>Latih SKB ${this.escapeHtml(this.profile.jabatan)}</span>
                  <span class="w-6 h-6 rounded-full bg-white/15 flex items-center justify-center group-hover:translate-x-0.5 transition-transform">&rarr;</span>
                </button>
              </div>
            </div>
          </div>
        ` : ''}

        <!-- Asymmetrical Bento KPI Row -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
          <div class="lg:col-span-3 bg-white p-6 rounded-[1.6rem] border border-slate-200">
            <div class="text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em]">Butir Soal Tuntas</div>
            <div class="text-4xl font-editorial italic text-slate-900 mt-2">${stats.total_attempted}</div>
          </div>
          <div class="lg:col-span-2 bg-white p-6 rounded-[1.6rem] border border-slate-200">
            <div class="text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em]">Tepat / Optimal</div>
            <div class="text-4xl font-editorial italic text-emerald-700 mt-2">${stats.total_correct}</div>
          </div>
          <div class="lg:col-span-3 bg-white p-6 rounded-[1.6rem] border border-slate-200">
            <div class="text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em]">Rasio Ketepatan</div>
            <div class="text-4xl font-editorial italic text-indigo-700 mt-2">${accuracy}%</div>
          </div>
          <div class="lg:col-span-4 bg-white p-6 rounded-[1.6rem] border border-slate-200 flex items-end justify-between">
            <div>
              <div class="text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em]">Indeks TKP (Skala 1–5)</div>
              <div class="text-4xl font-editorial italic text-amber-800 mt-2">${Number(stats.avg_tkp_score || 0).toFixed(2)}</div>
            </div>
            <span class="text-[11px] font-mono px-2.5 py-1 rounded-full bg-amber-100 text-amber-900">Target &ge; 4.00</span>
          </div>
        </div>

        <!-- Asymmetrical Bento: Grafik Tren Skor (7 cols) + Weakness Detector (5 cols) -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div class="lg:col-span-7 bg-white p-6 sm:p-7 rounded-[1.75rem] border border-slate-200">
            <div class="flex items-center justify-between mb-3">
              <h2 class="font-bold text-slate-900">Grafik Tren Skor Simulasi SKD</h2>
              <span class="text-xs font-mono text-slate-500">Maks 550</span>
            </div>
            ${this.buildTrendChartSvg(stats.recent_sessions, pgCfg.minTotal)}
          </div>

          <div class="lg:col-span-5 bg-white p-6 sm:p-7 rounded-[1.75rem] border border-slate-200">
            <h2 class="font-bold text-slate-900 mb-3">Weakness Detector (Topik Terlemah)</h2>
            ${stats.weak_topics.length === 0
              ? `<p class="text-sm text-slate-500">Belum ada riwayat pengerjaan. Kerjakan soal di Mode Belajar atau Simulasi CAT untuk mendeteksi kelemahanmu.</p>`
              : `<div class="space-y-2.5">
                  ${stats.weak_topics.map(t => `
                    <div class="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div>
                        <span class="text-[11px] font-bold px-2 py-0.5 rounded bg-indigo-100 text-indigo-700">${this.escapeHtml(t.kategori)}</span>
                        <span class="text-sm font-semibold text-slate-800 ml-1.5">${this.escapeHtml(t.sub_kategori)}</span>
                        <div class="text-xs text-slate-500 mt-0.5">${t.total_soal} soal &bull; Akurasi ${t.akurasi_persen}%</div>
                      </div>
                      <button
                        data-tahap="${this.escapeHtml(t.tahap || 'SKD')}"
                        data-kategori="${this.escapeHtml(t.kategori)}"
                        data-sub="${this.escapeHtml(t.sub_kategori)}"
                        onclick="App.startQuickDrill(this.dataset.tahap, this.dataset.kategori, this.dataset.sub)"
                        class="px-3 py-1.5 rounded-lg bg-white border border-indigo-200 text-xs font-bold text-indigo-600 hover:bg-indigo-50">
                        Latih Topik Ini
                      </button>
                    </div>
                  `).join('')}
                </div>`
            }
          </div>
        </div>

        <!-- Kalkulator Integrasi Nilai Akhir (40% SKD + 60% SKB) & Riwayat -->
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div class="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200">
            <h2 class="font-bold text-slate-900">Kalkulator Integrasi Nilai Akhir CPNS (40% SKD + 60% SKB)</h2>
            <p class="text-xs text-slate-500 mt-1 mb-4">
              Mengikuti aturan penggabungan nilai nasional: <strong>SKD (40%) + SKB (60%)</strong>. Ingat: peserta juga wajib masuk kuota <strong>3× jumlah formasi</strong> untuk lanjut ke tahap SKB.
            </p>
            <div class="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">Skor SKD (0–550)</label>
                <input id="calc-skd" type="number" min="0" max="550" value="${stats.best_skd_score}" oninput="App.calcIntegrasi()"
                  class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">SKB CAT (0–${maxSkbScore})</label>
                <input id="calc-skb-cat" type="number" min="0" max="${maxSkbScore}" value="${Math.min(stats.best_skb_score, maxSkbScore)}" oninput="App.calcIntegrasi()"
                  class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-semibold text-slate-600 mb-1">SKB Non-CAT (0–100)</label>
                <input id="calc-skb-non" type="number" min="0" max="100" value="80" ${this.profile?.ada_skb_tambahan ? '' : 'disabled'} oninput="App.calcIntegrasi()"
                  class="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm disabled:bg-slate-100 disabled:text-slate-400" />
              </div>
              <div class="p-3 rounded-xl bg-indigo-600 text-white text-center shadow-sm">
                <div class="text-[10px] font-bold uppercase tracking-wider opacity-90">Nilai Akhir (0–100)</div>
                <div id="calc-result" class="text-2xl font-extrabold">-</div>
              </div>
            </div>
            <div id="calc-detail" class="text-xs text-slate-500 mt-3"></div>
          </div>

          <!-- Riwayat Sesi Terakhir -->
          <div class="bg-white p-6 rounded-2xl border border-slate-200">
            <h2 class="font-bold text-slate-900 mb-3">Riwayat Simulasi Terakhir</h2>
            ${stats.recent_sessions.length === 0
              ? `<p class="text-sm text-slate-500">Belum ada sesi simulasi selesai.</p>`
              : `<div class="space-y-2.5 max-h-52 overflow-y-auto pr-1">
                  ${stats.recent_sessions.slice(0, 6).map(s => `
                    <div class="flex items-center justify-between p-3 rounded-xl border border-slate-100 bg-slate-50 text-xs">
                      <div>
                        <div class="font-bold text-slate-800">${this.escapeHtml(s.tahap || 'SKD')} &bull; Skor ${s.skor_total}</div>
                        <div class="text-slate-500 mt-0.5">
                          ${(s.tahap || 'SKD') === 'SKB'
                            ? `SKB CAT: ${s.skor_skb || s.skor_total}`
                            : `TWK ${s.skor_twk} | TIU ${s.skor_tiu} | TKP ${s.skor_tkp}`}
                        </div>
                      </div>
                      <span class="font-bold px-2 py-1 rounded-full ${s.lolos_pg ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}">
                        ${s.lolos_pg ? 'Lolos' : 'Belum'}
                      </span>
                    </div>
                  `).join('')}
                </div>`
            }
          </div>
        </div>
      </div>
    `;

    this.calcIntegrasi();
  },

  calcIntegrasi() {
    const skdRaw = Math.max(0, Number(document.getElementById('calc-skd')?.value || 0));
    const skbCatRaw = Math.max(0, Number(document.getElementById('calc-skb-cat')?.value || 0));
    const skbNonRaw = Math.max(0, Number(document.getElementById('calc-skb-non')?.value || 0));

    const maxSkb = (this.profile?.jumlah_soal_skb || 100) * 5;
    const hasTambahan = !!this.profile?.ada_skb_tambahan;
    const bobotCat = hasTambahan ? ((this.profile?.bobot_cat_persen || 50) / 100) : 1.0;
    const bobotNon = 1.0 - bobotCat;

    const skd100 = Math.min((skdRaw / 550) * 100, 100);
    const skbCat100 = Math.min((skbCatRaw / maxSkb) * 100, 100);
    const skb100 = hasTambahan ? (skbCat100 * bobotCat + Math.min(skbNonRaw, 100) * bobotNon) : skbCat100;
    const finalScore = (skd100 * 0.4) + (skb100 * 0.6);

    const resEl = document.getElementById('calc-result');
    const detEl = document.getElementById('calc-detail');
    if (resEl) resEl.textContent = finalScore.toFixed(2);
    if (detEl) {
      detEl.textContent = `Rincian: Kontribusi SKD 40% = ${(skd100 * 0.4).toFixed(2)} | Kontribusi SKB 60% = ${(skb100 * 0.6).toFixed(2)} (Proporsi CAT ${Math.round(bobotCat * 100)}%${hasTambahan ? ` + Non-CAT ${Math.round(bobotNon * 100)}%` : ''})`;
    }
  },

  // ==========================================================================
  // 2. MODE BELAJAR — BANK SOAL PER KELOMPOK (DEFAULT: BELUM DIKERJAKAN / BARU)
  // ==========================================================================
  getLocalAnsweredUuidList() {
    const qHist = JSON.parse(localStorage.getItem('cpns_demo_q_history') || '{}');
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return Object.keys(qHist).filter(id => uuidRe.test(id));
  },

  getLocalWrongUuidList() {
    const qHist = JSON.parse(localStorage.getItem('cpns_demo_q_history') || '{}');
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return Object.entries(qHist)
      .filter(([id, v]) => uuidRe.test(id) && !v.is_correct)
      .map(([id]) => id);
  },

  // ==========================================================================
  // 2A. MODE BELAJAR — PILIH JALUR (SKD / SKB) -> STUDY PLAN TERURUT OTOMATIS
  // ==========================================================================
  STUDY_PLAN_SKD: [
    // Fase 1: Fondasi Wawasan Kebangsaan (TWK) — urutan sama untuk semua user
    { step: 1, fase: 'Fase 1 • Fondasi TWK', kategori: 'TWK', sub_kategori: 'Pilar Negara' },
    { step: 2, fase: 'Fase 1 • Fondasi TWK', kategori: 'TWK', sub_kategori: 'Nasionalisme' },
    { step: 3, fase: 'Fase 1 • Fondasi TWK', kategori: 'TWK', sub_kategori: 'Bela Negara' },
    { step: 4, fase: 'Fase 1 • Fondasi TWK', kategori: 'TWK', sub_kategori: 'Integritas' },
    { step: 5, fase: 'Fase 1 • Fondasi TWK', kategori: 'TWK', sub_kategori: 'Bahasa Indonesia' },
    // Fase 2: Logika & Numerik Inti (TIU)
    { step: 6, fase: 'Fase 2 • Logika & Hitungan TIU', kategori: 'TIU', sub_kategori: 'Analogi Verbal' },
    { step: 7, fase: 'Fase 2 • Logika & Hitungan TIU', kategori: 'TIU', sub_kategori: 'Silogisme' },
    { step: 8, fase: 'Fase 2 • Logika & Hitungan TIU', kategori: 'TIU', sub_kategori: 'Penalaran Analitis' },
    { step: 9, fase: 'Fase 2 • Logika & Hitungan TIU', kategori: 'TIU', sub_kategori: 'Deret Angka' },
    { step: 10, fase: 'Fase 2 • Logika & Hitungan TIU', kategori: 'TIU', sub_kategori: 'Perbandingan Kuantitatif' },
    { step: 11, fase: 'Fase 2 • Logika & Hitungan TIU', kategori: 'TIU', sub_kategori: 'Figural Serial' },
    // Fase 3: Penguasaan Bobot Maksimal (TKP)
    { step: 12, fase: 'Fase 3 • Skor Maksimal TKP', kategori: 'TKP', sub_kategori: 'Pelayanan Publik' },
    { step: 13, fase: 'Fase 3 • Skor Maksimal TKP', kategori: 'TKP', sub_kategori: 'Profesionalisme' },
    { step: 14, fase: 'Fase 3 • Skor Maksimal TKP', kategori: 'TKP', sub_kategori: 'Jejaring Kerja' },
    { step: 15, fase: 'Fase 3 • Skor Maksimal TKP', kategori: 'TKP', sub_kategori: 'TIK' },
    { step: 16, fase: 'Fase 3 • Skor Maksimal TKP', kategori: 'TKP', sub_kategori: 'Sosial Budaya' },
    { step: 17, fase: 'Fase 3 • Skor Maksimal TKP', kategori: 'TKP', sub_kategori: 'Anti-Radikalisme' }
  ],

  STUDY_PLAN_SKB_MAP: {
    'Pranata Komputer': [
      { step: 1, fase: 'Fondasi Teknis', sub_kategori: 'Jaringan & Infrastruktur' },
      { step: 2, fase: 'Kompetensi Inti', sub_kategori: 'Basis Data & SQL' },
      { step: 3, fase: 'Spesifik Instansi / SPBE', sub_kategori: 'Keamanan Informasi & SPBE' }
    ],
    'Analis Kebijakan': [
      { step: 1, fase: 'Fondasi Kebijakan', sub_kategori: 'Siklus Kebijakan Publik' },
      { step: 2, fase: 'Terapan Formasi', sub_kategori: 'Instrumen Policy Brief' }
    ],
    'Auditor': [
      { step: 1, fase: 'Fondasi Audit', sub_kategori: 'Audit Sektor Publik' },
      { step: 2, fase: 'Spesifik Instansi', sub_kategori: 'Keuangan Negara' }
    ],
    'Tenaga Kesehatan': [
      { step: 1, fase: 'Fondasi Klinis', sub_kategori: 'Keselamatan Pasien' }
    ],
    'Guru / Pendidik': [
      { step: 1, fase: 'Kompetensi Pedagogik', sub_kategori: 'Asesmen Pembelajaran' }
    ],
    'Analis Hukum': [
      { step: 1, fase: 'Fondasi Regulasi', sub_kategori: 'Tata Urutan Perundang-undangan' }
    ]
  },

  async fetchGroupsData(tahap, kategori = null) {
    const targetInstansi = (tahap === 'SKB' && this.profile) ? this.profile.instansi : null;
    const resolvedKat = (tahap === 'SKB' && !kategori && this.profile?.rumpun_skb) ? this.profile.rumpun_skb : kategori;

    if (this.isDemo) {
      const qHist = JSON.parse(localStorage.getItem('cpns_demo_q_history') || '{}');
      const map = {};
      (window.DEMO_QUESTIONS || []).forEach((q) => {
        if (q.tahap !== tahap) return;
        if (resolvedKat && q.kategori !== resolvedKat) return;
        if (targetInstansi && q.target_instansi && q.target_instansi.toLowerCase() !== targetInstansi.toLowerCase()) return;
        const key = `${q.kategori}|${q.sub_kategori}`;
        if (!map[key]) {
          map[key] = { tahap: q.tahap, kategori: q.kategori, sub_kategori: q.sub_kategori, total_soal: 0, unanswered_count: 0, new_unanswered_count: 0, wrong_count: 0 };
        }
        map[key].total_soal++;
        const h = qHist[q.id];
        if (!h) {
          map[key].unanswered_count++;
          map[key].new_unanswered_count++;
        } else if (!h.is_correct) {
          map[key].wrong_count++;
        }
      });
      return Object.values(map);
    }

    const excludeIds = this.user ? null : this.getLocalAnsweredUuidList();
    const { data, error } = await this.supabase.rpc('get_question_groups', {
      p_tahap: tahap,
      p_kategori: resolvedKat,
      p_kesulitan: null,
      p_tahun: null,
      p_instansi: targetInstansi,
      p_exclude_ids: (excludeIds && excludeIds.length > 0) ? excludeIds : null
    });

    if (error || !Array.isArray(data)) return [];
    const qHist = !this.user ? JSON.parse(localStorage.getItem('cpns_demo_q_history') || '{}') : {};
    return data.map(g => {
      let wrongCount = Number(g.wrong_count || 0);
      if (!this.user) {
        wrongCount = Object.values(qHist).filter(v => v.kategori === g.kategori && v.sub_kategori === g.sub_kategori && !v.is_correct).length;
      }
      return { ...g, wrong_count: wrongCount };
    });
  },

  orderGroupsByStudyPlan(tahap, groups) {
    if (tahap === 'SKD') {
      const plan = this.STUDY_PLAN_SKD;
      const ordered = [];
      const used = new Set();

      plan.forEach((p) => {
        const idx = groups.findIndex(g => g.kategori === p.kategori && g.sub_kategori === p.sub_kategori);
        if (idx >= 0) {
          used.add(idx);
          ordered.push({ ...groups[idx], plan_step: p.step, plan_fase: p.fase });
        }
      });

      let extraStep = ordered.length + 1;
      groups.forEach((g, idx) => {
        if (!used.has(idx)) {
          ordered.push({ ...g, plan_step: extraStep++, plan_fase: `Materi Tambahan • ${g.kategori}` });
        }
      });
      return ordered;
    }

    // SKB: urutan otomatis menyesuaikan Jabatan & Instansi formasi user
    const jabatan = this.profile?.rumpun_skb || this.profile?.jabatan || 'Pranata Komputer';
    const skbPlan = this.STUDY_PLAN_SKB_MAP[jabatan] || [];
    const ordered = [];
    const used = new Set();

    skbPlan.forEach((p) => {
      const idx = groups.findIndex(g => g.sub_kategori === p.sub_kategori);
      if (idx >= 0) {
        used.add(idx);
        ordered.push({ ...groups[idx], plan_step: p.step, plan_fase: p.fase });
      }
    });

    let extraStep = ordered.length + 1;
    groups.forEach((g, idx) => {
      if (!used.has(idx)) {
        ordered.push({ ...g, plan_step: extraStep++, plan_fase: `Materi Formasi • ${jabatan}` });
      }
    });
    return ordered;
  },

  async renderLearnSelector() {
    const root = document.getElementById('app-root');
    root.innerHTML = `<div class="text-sm text-slate-500 py-10 text-center">Menyiapkan rencana belajar otomatis...</div>`;

    const [skdGroups, skbGroups] = await Promise.all([
      this.fetchGroupsData('SKD'),
      this.fetchGroupsData('SKB')
    ]);

    const summarize = (list) => {
      const total = list.reduce((s, d) => s + Number(d.total_soal || 0), 0);
      const unans = list.reduce((s, d) => s + Number(d.unanswered_count || 0), 0);
      const fresh = list.reduce((s, d) => s + Number(d.new_unanswered_count || 0), 0);
      const done = Math.max(0, total - unans);
      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
      return { total, unans, fresh, done, pct, modules: list.length };
    };

    const skd = summarize(skdGroups);
    const skb = summarize(skbGroups);
    const jabatan = this.profile?.jabatan || 'Pranata Komputer';
    const instansi = this.profile?.instansi || 'Instansi Tujuan';

    root.innerHTML = `
      <div class="fade-in space-y-6">
        <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <h1 class="text-xl font-extrabold text-slate-900">Mode Belajar Terstruktur (Study Plan)</h1>
          <p class="text-sm text-slate-500 mt-1">
            Pilih jalur belajarmu terlebih dahulu. Urutan materi <strong>SKD</strong> disusun seragam mengikuti kurikulum terbaik nasional, sedangkan urutan <strong>SKB</strong> otomatis menyesuaikan formasi <strong>${this.escapeHtml(jabatan)}</strong> kamu.
          </p>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <!-- Jalur 1: SKD -->
          <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm hover:border-indigo-400 transition flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-extrabold px-3 py-1 rounded-full bg-indigo-100 text-indigo-800">KURIKULUM STANDAR</span>
                ${skd.fresh > 0 ? `<span class="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">+${skd.fresh} Soal Baru</span>` : ''}
              </div>
              <h2 class="text-xl font-extrabold text-slate-900 mt-4">Study Plan SKD (TWK • TIU • TKP)</h2>
              <p class="text-xs text-slate-500 mt-1.5 leading-relaxed">
                ${skd.modules} modul terurut mulai dari Fondasi TWK, Logika & Hitungan TIU (termasuk Figural), hingga Skor Maksimal TKP.
              </p>

              <div class="mt-5 p-4 rounded-xl bg-slate-50 border border-slate-100">
                <div class="flex justify-between text-xs font-bold text-slate-700 mb-1.5">
                  <span>Progres SKD: ${skd.done}/${skd.total} soal</span>
                  <span class="text-indigo-700">${skd.pct}% Selesai</span>
                </div>
                <div class="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                  <div class="h-full bg-indigo-600 rounded-full transition-all" style="width:${skd.pct}%"></div>
                </div>
                <div class="text-[11px] text-slate-500 mt-2">${skd.unans} soal belum dikerjakan siap dipelajari.</div>
              </div>
            </div>

            <button onclick="App.renderStudyPlan('SKD')" class="mt-5 w-full py-3 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 shadow-sm">
              Masuk Study Plan SKD &rarr;
            </button>
          </div>

          <!-- Jalur 2: SKB Sesuai Formasi -->
          <div class="bg-gradient-to-br from-slate-900 to-indigo-950 text-white p-6 rounded-2xl border border-slate-800 shadow-sm flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-extrabold px-3 py-1 rounded-full bg-indigo-500/30 border border-indigo-400/40 text-indigo-200">ADAPTIF FORMASI</span>
                ${skb.fresh > 0 ? `<span class="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">+${skb.fresh} Soal Baru</span>` : ''}
              </div>
              <h2 class="text-xl font-extrabold mt-4">Study Plan SKB: ${this.escapeHtml(jabatan)}</h2>
              <p class="text-xs text-slate-300 mt-1.5 leading-relaxed">
                Urutan belajar khusus rumpun <strong>${this.escapeHtml(jabatan)}</strong> & instansi <strong>${this.escapeHtml(instansi)}</strong> (${skb.modules} modul terurut dari fondasi ke regulasi instansi).
              </p>

              <div class="mt-5 p-4 rounded-xl bg-white/10 border border-white/10">
                <div class="flex justify-between text-xs font-bold mb-1.5">
                  <span>Progres SKB: ${skb.done}/${skb.total} soal</span>
                  <span class="text-emerald-300">${skb.pct}% Selesai</span>
                </div>
                <div class="w-full h-2.5 bg-white/15 rounded-full overflow-hidden">
                  <div class="h-full bg-emerald-400 rounded-full transition-all" style="width:${skb.pct}%"></div>
                </div>
                <div class="text-[11px] text-slate-300 mt-2">${skb.unans} soal belum dikerjakan siap dipelajari.</div>
              </div>
            </div>

            <div class="mt-5 flex gap-2">
              <button onclick="App.renderStudyPlan('SKB')" class="flex-1 py-3 rounded-xl bg-white text-slate-950 text-sm font-extrabold hover:bg-indigo-50">
                Masuk Study Plan SKB &rarr;
              </button>
              <button onclick="App.openProfileModal(false)" class="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white">
                Ganti Formasi
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  async renderStudyPlan(tahap = 'SKD') {
    const root = document.getElementById('app-root');
    root.innerHTML = `<div class="text-sm text-slate-500 py-10 text-center">Menyusun urutan Study Plan ${this.escapeHtml(tahap)}...</div>`;

    const rawGroups = await this.fetchGroupsData(tahap);
    const ordered = this.orderGroupsByStudyPlan(tahap, rawGroups);

    const totalAll = ordered.reduce((s, d) => s + Number(d.total_soal || 0), 0);
    const unansAll = ordered.reduce((s, d) => s + Number(d.unanswered_count || 0), 0);
    const doneAll = Math.max(0, totalAll - unansAll);
    const pctAll = totalAll > 0 ? Math.round((doneAll / totalAll) * 100) : 0;

    // Cari modul pertama yang belum tuntas sebagai rekomendasi "Lanjutkan Belajar"
    const nextModule = ordered.find(d => Number(d.unanswered_count || 0) > 0);

    // Kelompokkan per Fase agar tampil seperti roadmap belajar
    const byFase = {};
    ordered.forEach((item) => {
      if (!byFase[item.plan_fase]) byFase[item.plan_fase] = [];
      byFase[item.plan_fase].push(item);
    });

    const titleText = tahap === 'SKB'
      ? `Study Plan SKB: ${this.profile?.jabatan || 'Formasi'} (${this.profile?.instansi || ''})`
      : 'Study Plan SKD Nasional (Urutan Terstruktur)';

    root.innerHTML = `
      <div class="fade-in space-y-6">
        <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <button onclick="App.renderLearnSelector()" class="text-xs font-bold text-indigo-600 hover:underline mb-2 inline-block">
            &larr; Ganti Jalur Belajar (SKD / SKB)
          </button>
          <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h1 class="text-xl font-extrabold text-slate-900">${this.escapeHtml(titleText)}</h1>
              <p class="text-xs text-slate-500 mt-1">
                Total ${totalAll} soal tersedia &bull; <strong>${pctAll}% selesai (${doneAll}/${totalAll})</strong> &bull; Sisa ${unansAll} soal belum dikerjakan.
              </p>
            </div>
            ${nextModule ? `
              <button
                data-t="${this.escapeHtml(nextModule.tahap)}"
                data-k="${this.escapeHtml(nextModule.kategori)}"
                data-s="${this.escapeHtml(nextModule.sub_kategori)}"
                onclick="App.openDeck(this.dataset.t, this.dataset.k, this.dataset.s, 'UNANSWERED')"
                class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-extrabold hover:bg-indigo-700 shadow-sm shrink-0">
                Lanjutkan Langkah ${nextModule.plan_step}: ${this.escapeHtml(nextModule.sub_kategori)} &rarr;
              </button>
            ` : `<span class="px-4 py-2 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-extrabold">Semua Modul Tuntas 100%!</span>`}
          </div>

          <div class="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden mt-4">
            <div class="h-full ${pctAll === 100 ? 'bg-emerald-500' : 'bg-indigo-600'} rounded-full transition-all" style="width:${pctAll}%"></div>
          </div>
        </div>

        <div id="drill-container">
          ${ordered.length === 0
            ? `<div class="bg-white p-8 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">Belum ada modul soal tersedia untuk jalur ini.</div>`
            : Object.entries(byFase).map(([fase, items]) => `
                <section class="mb-7">
                  <h2 class="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-stone-950/80 ring-1 ring-amber-200/25 text-amber-200 text-[11px] font-extrabold uppercase tracking-[0.18em] mb-3.5">${this.escapeHtml(fase)}</h2>
                  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    ${items.map(d => {
                      const total = Number(d.total_soal || 0);
                      const unans = Number(d.unanswered_count || 0);
                      const fresh = Number(d.new_unanswered_count || 0);
                      const wrong = Number(d.wrong_count || 0);
                      const done = Math.max(0, total - unans);
                      const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                      const isRecommended = nextModule && nextModule.plan_step === d.plan_step;

                      return `
                        <div class="bg-white p-5 rounded-2xl border ${isRecommended ? 'border-indigo-500 ring-2 ring-indigo-100' : 'border-slate-200'} shadow-sm flex flex-col justify-between">
                          <div>
                            <div class="flex items-start justify-between gap-2">
                              <div>
                                <span class="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600">Langkah ${d.plan_step} &bull; ${this.escapeHtml(d.kategori)}</span>
                                <h3 class="font-bold text-slate-900 text-sm mt-0.5">${this.escapeHtml(d.sub_kategori)}</h3>
                              </div>
                              ${fresh > 0
                                ? `<span class="shrink-0 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">+${fresh} BARU</span>`
                                : (unans === 0 ? `<span class="shrink-0 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">100%</span>` : '')}
                            </div>

                            <div class="mt-3">
                              <div class="flex justify-between text-[11px] font-semibold text-slate-500 mb-1">
                                <span>Tersedia ${total} soal (${done} selesai)</span>
                                <span class="text-slate-800 font-bold">${pct}%</span>
                              </div>
                              <div class="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div class="h-full ${pct === 100 ? 'bg-emerald-500' : 'bg-indigo-600'} rounded-full" style="width:${pct}%"></div>
                              </div>
                            </div>
                          </div>

                          <div class="mt-4 flex flex-wrap gap-2">
                            <button
                              data-t="${this.escapeHtml(d.tahap)}"
                              data-k="${this.escapeHtml(d.kategori)}"
                              data-s="${this.escapeHtml(d.sub_kategori)}"
                              onclick="App.openDeck(this.dataset.t, this.dataset.k, this.dataset.s, 'UNANSWERED')"
                              class="flex-1 py-2 px-3 rounded-xl text-xs font-bold transition ${unans > 0 ? 'bg-indigo-600 text-white hover:bg-indigo-700' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}">
                              ${unans > 0 ? `Kerjakan Baru (${unans})` : 'Cek Update Baru'}
                            </button>
                            ${wrong > 0 ? `
                              <button
                                data-t="${this.escapeHtml(d.tahap)}"
                                data-k="${this.escapeHtml(d.kategori)}"
                                data-s="${this.escapeHtml(d.sub_kategori)}"
                                onclick="App.openDeck(this.dataset.t, this.dataset.k, this.dataset.s, 'WRONG')"
                                class="py-2 px-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-100">
                                Salah (${wrong})
                              </button>
                            ` : ''}
                          </div>
                        </div>
                      `;
                    }).join('')}
                  </div>
                </section>
              `).join('')
          }
        </div>
      </div>
    `;
  },

  startQuickDrill(tahap, kategori, subKategori) {
    this.navigate('learn');
    setTimeout(async () => {
      await this.renderStudyPlan(tahap || 'SKD');
      this.openDeck(tahap || 'SKD', kategori, subKategori, 'UNANSWERED');
    }, 40);
  },

  startSkbDrill() {
    this.navigate('learn');
    setTimeout(() => this.renderStudyPlan('SKB'), 40);
  },

  async openDeck(tahap, kategori, subKategori, statusFilter = 'UNANSWERED') {
    const container = document.getElementById('drill-container') || document.getElementById('app-root');
    if (!container) return;
    container.innerHTML = `<div class="text-sm text-slate-500 text-center py-8">Memuat soal modul ${this.escapeHtml(subKategori)}...</div>`;

    const targetInstansi = (tahap === 'SKB' && this.profile) ? this.profile.instansi : null;
    const questions = await this.fetchStudyQuestions({
      tahap,
      kategori,
      subKategori,
      kesulitan: null,
      tahun: null,
      statusFilter,
      targetInstansi,
      limit: 20
    });

    const modeBadge = statusFilter === 'UNANSWERED'
      ? 'Hanya Soal Baru / Belum Dikerjakan'
      : statusFilter === 'WRONG'
        ? 'Ulangi Soal Pernah Salah'
        : 'Seluruh Soal di Modul Ini';

    const headerHtml = `
      <div class="bg-slate-900 text-white p-5 rounded-2xl mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <button onclick="App.renderStudyPlan('${this.escapeHtml(tahap)}')" class="text-xs font-semibold text-indigo-300 hover:text-white mb-1 inline-block">
            &larr; Kembali ke Study Plan ${this.escapeHtml(tahap)}
          </button>
          <h2 class="text-lg font-extrabold">${this.escapeHtml(kategori)} — ${this.escapeHtml(subKategori)}</h2>
          <p class="text-xs text-slate-300 mt-0.5">${this.escapeHtml(modeBadge)} &bull; ${questions.length} soal ditampilkan</p>
        </div>
        <div class="flex gap-2">
          <button data-t="${this.escapeHtml(tahap)}" data-k="${this.escapeHtml(kategori)}" data-s="${this.escapeHtml(subKategori)}"
            onclick="App.openDeck(this.dataset.t, this.dataset.k, this.dataset.s, 'UNANSWERED')"
            class="px-3 py-1.5 rounded-lg text-xs font-bold ${statusFilter === 'UNANSWERED' ? 'bg-indigo-500 text-white' : 'bg-slate-800 text-slate-300'}">
            Belum Dikerjakan
          </button>
          <button data-t="${this.escapeHtml(tahap)}" data-k="${this.escapeHtml(kategori)}" data-s="${this.escapeHtml(subKategori)}"
            onclick="App.openDeck(this.dataset.t, this.dataset.k, this.dataset.s, 'ALL')"
            class="px-3 py-1.5 rounded-lg text-xs font-bold ${statusFilter === 'ALL' ? 'bg-indigo-500 text-white' : 'bg-slate-800 text-slate-300'}">
            Review Semua
          </button>
        </div>
      </div>
    `;

    if (questions.length === 0) {
      container.innerHTML = headerHtml + `
        <div class="bg-white p-10 rounded-2xl border border-slate-200 text-center space-y-3">
          <div class="text-2xl">&#10004;</div>
          <p class="text-base font-extrabold text-slate-900">
            ${statusFilter === 'UNANSWERED' ? 'Semua soal pada modul ini sudah tuntas kamu kerjakan!' : 'Tidak ada soal pada filter ini.'}
          </p>
          <p class="text-xs text-slate-500 max-w-md mx-auto">
            Saat crawler harian menambahkan soal baru ke modul ini, soal tersebut otomatis muncul di sini dengan label <strong>BARU</strong>.
          </p>
          <div class="flex justify-center gap-2 pt-2">
            <button onclick="App.renderStudyPlan('${this.escapeHtml(tahap)}')" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">
              &larr; Lanjut ke Modul Berikutnya
            </button>
            <button data-t="${this.escapeHtml(tahap)}" data-k="${this.escapeHtml(kategori)}" data-s="${this.escapeHtml(subKategori)}"
              onclick="App.openDeck(this.dataset.t, this.dataset.k, this.dataset.s, 'ALL')"
              class="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50">
              Review Semua Soal
            </button>
          </div>
        </div>
      `;
      return;
    }

    container.innerHTML = headerHtml + this.renderQuestionCardsHtml(questions);
    this._drillCache = Object.fromEntries(questions.map(q => [q.id, q]));
  },

  // ==========================================================================
  // 2B. BANK SOAL — EKSPLORASI BEBAS & 6 FILTER LENGKAP
  // ==========================================================================
  renderBankSoal() {
    const root = document.getElementById('app-root');
    root.innerHTML = `
      <div class="fade-in space-y-6">
        <!-- Live Status Jumlah Soal Saat Ini -->
        <div id="bank-stats-bar" class="bezel-shell">
          <div class="rounded-[calc(2rem-0.42rem)] bg-stone-950/85 ring-1 ring-amber-200/15 p-5 sm:p-6 text-stone-100">
            <div class="flex items-center gap-2 text-xs text-stone-300 font-mono">
              <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>Memuat status jumlah soal aktif saat ini...</span>
            </div>
          </div>
        </div>

        <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h1 class="text-xl font-extrabold text-slate-900">Bank Soal Lengkap (Eksplorasi & Filter)</h1>
              <p class="text-xs text-slate-500 mt-0.5">
                Cari dan latih soal secara bebas berdasarkan tahap, kategori, sub-kategori, tingkat kesulitan, edisi tahun, dan status pengerjaan.
              </p>
            </div>
            <button onclick="App.openImportModal()" class="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shadow-sm flex items-center gap-1.5">
              <span>+ Upload PDF / OCR Scan &amp; Cek Redundansi</span>
            </button>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <select id="b-tahap" onchange="App.syncBankCategoryOptions()" class="px-3 py-2 rounded-xl border border-slate-200 text-sm">
              <option value="SKD" selected>Tahap: SKD</option>
              <option value="SKB">Tahap: SKB Formasi</option>
            </select>
            <select id="b-kategori" onchange="App.syncBankSubCategoryOptions()" class="px-3 py-2 rounded-xl border border-slate-200 text-sm"></select>
            <select id="b-subkategori" class="px-3 py-2 rounded-xl border border-slate-200 text-sm">
              <option value="">Semua Sub-Kategori</option>
            </select>
            <select id="b-kesulitan" class="px-3 py-2 rounded-xl border border-slate-200 text-sm">
              <option value="">Semua Kesulitan</option>
              <option value="Mudah">Mudah</option>
              <option value="Sedang">Sedang</option>
              <option value="Sulit">Sulit</option>
            </select>
            <select id="b-tahun" class="px-3 py-2 rounded-xl border border-slate-200 text-sm">
              <option value="">Semua Edisi</option>
              <option value="2026">Edisi 2026</option>
              <option value="2025">Edisi 2025</option>
            </select>
            <select id="b-status" class="px-3 py-2 rounded-xl border border-slate-200 text-sm">
              <option value="ALL" selected>Semua Soal</option>
              <option value="UNANSWERED">Belum Dikerjakan</option>
              <option value="WRONG">Pernah Salah</option>
            </select>
          </div>

          <div class="mt-3 flex justify-end">
            <button onclick="App.loadBankQuestions()" class="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">
              Terapkan Filter & Tampilkan Soal
            </button>
          </div>
        </div>

        <div id="bank-container"></div>
      </div>
    `;
    this.syncBankCategoryOptions();
    this.loadBankInventoryStats().then(() => this.loadBankQuestions());
  },

  async loadBankInventoryStats() {
    const bar = document.getElementById('bank-stats-bar');
    if (!bar) return;

    let groups = [];
    if (this.isDemo) {
      const qHist = JSON.parse(localStorage.getItem('cpns_demo_q_history') || '{}');
      const map = {};
      (window.DEMO_QUESTIONS || []).forEach((q) => {
        const key = `${q.tahap}|${q.kategori}|${q.sub_kategori}`;
        if (!map[key]) {
          map[key] = { tahap: q.tahap, kategori: q.kategori, sub_kategori: q.sub_kategori, total_soal: 0, unanswered_count: 0, new_unanswered_count: 0 };
        }
        map[key].total_soal++;
        if (!qHist[q.id]) {
          map[key].unanswered_count++;
          map[key].new_unanswered_count++;
        }
      });
      groups = Object.values(map);
    } else if (this.supabase) {
      const excludeIds = this.user ? null : this.getLocalAnsweredUuidList();
      const { data, error } = await this.supabase.rpc('get_question_groups', {
        p_tahap: null,
        p_kategori: null,
        p_kesulitan: null,
        p_tahun: null,
        p_instansi: null,
        p_exclude_ids: (excludeIds && excludeIds.length > 0) ? excludeIds : null
      });
      if (!error && Array.isArray(data)) groups = data;
    }

    this._bankGroupsSnapshot = groups;

    const totalAll = groups.reduce((s, g) => s + Number(g.total_soal || 0), 0);
    const totalUnans = groups.reduce((s, g) => s + Number(g.unanswered_count || 0), 0);
    const totalDone = Math.max(0, totalAll - totalUnans);
    const totalNew = groups.reduce((s, g) => s + Number(g.new_unanswered_count || 0), 0);

    const sumBy = (pred) => groups.filter(pred).reduce((s, g) => s + Number(g.total_soal || 0), 0);
    const twkTotal = sumBy(g => g.tahap === 'SKD' && g.kategori === 'TWK');
    const tiuTotal = sumBy(g => g.tahap === 'SKD' && g.kategori === 'TIU');
    const tkpTotal = sumBy(g => g.tahap === 'SKD' && g.kategori === 'TKP');
    const skbTotal = sumBy(g => g.tahap === 'SKB');
    const skbRumpunCount = new Set(groups.filter(g => g.tahap === 'SKB').map(g => g.kategori)).size;
    const subCount = groups.length;

    const fmt = (n) => Number(n || 0).toLocaleString('id-ID');
    const modeLabel = this.isDemo ? 'MODE DEMO LOKAL' : 'LIVE SUPABASE • TERVERIFIKASI';

    bar.innerHTML = `
      <div class="rounded-[calc(2rem-0.42rem)] bg-stone-950/85 ring-1 ring-amber-200/15 p-5 sm:p-7 text-stone-100 space-y-5">
        <div class="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div class="space-y-1.5">
            <div class="flex flex-wrap items-center gap-2">
              <span class="inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/30">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                ${modeLabel}
              </span>
              ${totalNew > 0 ? `<span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold bg-amber-300/15 text-amber-200 ring-1 ring-amber-300/25 font-mono">+${fmt(totalNew)} Baru (7 Hari)</span>` : ''}
            </div>
            <div class="flex flex-wrap items-baseline gap-3">
              <span class="text-4xl sm:text-5xl font-editorial italic text-amber-200 leading-none">${fmt(totalAll)}</span>
              <span class="text-sm sm:text-base font-bold text-stone-100">Soal Aktif Siap Latih</span>
            </div>
            <p class="text-xs text-stone-300 font-mono">
              ${fmt(subCount)} sub-kategori &bull; Sudah kamu kerjakan: <strong class="text-emerald-300">${fmt(totalDone)}</strong> &bull; Tersisa: <strong class="text-amber-200">${fmt(totalUnans)}</strong>
            </p>
          </div>

          <button onclick="App.loadBankInventoryStats()" title="Segarkan jumlah soal terbaru" class="self-start md:self-auto px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 ring-1 ring-white/15 text-[11px] font-semibold text-stone-200 font-mono transition">
            &#8635; Segarkan Status
          </button>
        </div>

        <!-- Kartu Ringkas Per Kategori (Klik untuk Filter Cepat) -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button type="button" onclick="App.quickFilterBank('SKD', 'TWK')" class="text-left p-3.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/10 hover:ring-amber-200/35 transition">
            <div class="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.18em] text-stone-300">
              <span>SKD &bull; TWK</span>
              <span class="text-amber-300">&rarr;</span>
            </div>
            <div class="text-2xl font-editorial italic text-stone-50 mt-1">${fmt(twkTotal)} <span class="font-sans not-italic text-xs font-medium text-stone-300">soal</span></div>
            <div class="text-[11px] text-stone-400 mt-0.5">Wawasan Kebangsaan</div>
          </button>

          <button type="button" onclick="App.quickFilterBank('SKD', 'TIU')" class="text-left p-3.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/10 hover:ring-amber-200/35 transition">
            <div class="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.18em] text-stone-300">
              <span>SKD &bull; TIU</span>
              <span class="text-amber-300">&rarr;</span>
            </div>
            <div class="text-2xl font-editorial italic text-stone-50 mt-1">${fmt(tiuTotal)} <span class="font-sans not-italic text-xs font-medium text-stone-300">soal</span></div>
            <div class="text-[11px] text-stone-400 mt-0.5">Intelegensia Umum</div>
          </button>

          <button type="button" onclick="App.quickFilterBank('SKD', 'TKP')" class="text-left p-3.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/10 hover:ring-amber-200/35 transition">
            <div class="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.18em] text-stone-300">
              <span>SKD &bull; TKP</span>
              <span class="text-amber-300">&rarr;</span>
            </div>
            <div class="text-2xl font-editorial italic text-stone-50 mt-1">${fmt(tkpTotal)} <span class="font-sans not-italic text-xs font-medium text-stone-300">soal</span></div>
            <div class="text-[11px] text-stone-400 mt-0.5">Karakteristik Pribadi (1–5)</div>
          </button>

          <button type="button" onclick="App.quickFilterBank('SKB', '')" class="text-left p-3.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] ring-1 ring-white/10 hover:ring-amber-200/35 transition">
            <div class="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.18em] text-amber-200">
              <span>SKB &bull; ${skbRumpunCount} Rumpun</span>
              <span class="text-amber-300">&rarr;</span>
            </div>
            <div class="text-2xl font-editorial italic text-amber-200 mt-1">${fmt(skbTotal)} <span class="font-sans not-italic text-xs font-medium text-stone-300">soal</span></div>
            <div class="text-[11px] text-stone-400 mt-0.5">Kompetensi Bidang Formasi</div>
          </button>
        </div>
      </div>
    `;
  },

  async quickFilterBank(tahap, kategori) {
    const tahapEl = document.getElementById('b-tahap');
    if (tahapEl) tahapEl.value = tahap;
    this.syncBankCategoryOptions();
    const katEl = document.getElementById('b-kategori');
    if (katEl) katEl.value = kategori;
    await this.syncBankSubCategoryOptions();
    this.loadBankQuestions();
  },

  syncBankCategoryOptions() {
    const tahap = document.getElementById('b-tahap')?.value || 'SKD';
    const katEl = document.getElementById('b-kategori');
    if (!katEl) return;

    if (tahap === 'SKD') {
      katEl.innerHTML = `
        <option value="">Semua Kategori SKD</option>
        <option value="TWK">TWK</option>
        <option value="TIU">TIU</option>
        <option value="TKP">TKP</option>
      `;
    } else {
      const userRumpun = this.profile?.rumpun_skb || 'Pranata Komputer';
      const allRumpun = ['Pranata Komputer', 'Analis Kebijakan', 'Auditor', 'Tenaga Kesehatan', 'Guru / Pendidik', 'Analis Hukum'];
      katEl.innerHTML = `<option value="">Semua Rumpun SKB</option>` + allRumpun.map(r =>
        `<option value="${r}" ${r === userRumpun ? 'selected' : ''}>SKB: ${r}</option>`
      ).join('');
    }
    this.syncBankSubCategoryOptions();
  },

  async syncBankSubCategoryOptions() {
    const tahap = document.getElementById('b-tahap')?.value || 'SKD';
    const kategori = document.getElementById('b-kategori')?.value || '';
    const subEl = document.getElementById('b-subkategori');
    if (!subEl) return;

    let subs = [];
    if (!this.isDemo && this.supabase) {
      const { data, error } = await this.supabase.rpc('get_question_subcategories', {
        p_tahap: tahap,
        p_kategori: kategori || null
      });
      if (!error && Array.isArray(data)) subs = data.map(r => r.sub_kategori);
    }

    if (subs.length === 0) {
      subs = [...new Set(
        (window.DEMO_QUESTIONS || [])
          .filter(q => q.tahap === tahap && (!kategori || q.kategori === kategori))
          .map(q => q.sub_kategori)
      )];
    }

    subEl.innerHTML = `<option value="">Semua Sub-Kategori</option>` +
      subs.map(s => `<option value="${this.escapeHtml(s)}">${this.escapeHtml(s)}</option>`).join('');
  },

  async loadBankQuestions() {
    const container = document.getElementById('bank-container');
    if (!container) return;
    container.innerHTML = `<div class="text-sm text-slate-500 text-center py-8">Memuat bank soal...</div>`;

    const tahap = document.getElementById('b-tahap')?.value || null;
    const kategori = document.getElementById('b-kategori')?.value || null;
    const subKategori = document.getElementById('b-subkategori')?.value || null;
    const kesulitan = document.getElementById('b-kesulitan')?.value || null;
    const tahunVal = document.getElementById('b-tahun')?.value;
    const tahun = tahunVal ? parseInt(tahunVal, 10) : null;
    const statusFilter = document.getElementById('b-status')?.value || 'ALL';
    const targetInstansi = (tahap === 'SKB' && this.profile) ? this.profile.instansi : null;

    const questions = await this.fetchStudyQuestions({
      tahap,
      kategori,
      subKategori,
      kesulitan,
      tahun,
      statusFilter,
      targetInstansi,
      limit: 30
    });

    if (questions.length === 0) {
      container.innerHTML = `
        <div class="bg-white p-8 rounded-2xl border border-slate-200 text-center">
          <p class="text-sm font-semibold text-slate-700">Tidak ada soal yang cocok dengan filter tersebut.</p>
          <p class="text-xs text-slate-500 mt-1">Coba longgarkan filter Status atau Kesulitan.</p>
        </div>
      `;
      return;
    }

    const matchedPool = (this._bankGroupsSnapshot || [])
      .filter(g => (!tahap || g.tahap === tahap) && (!kategori || g.kategori === kategori) && (!subKategori || g.sub_kategori === subKategori))
      .reduce((s, g) => s + Number(g.total_soal || 0), 0);
    const statusPillText = (!kesulitan && !tahun && statusFilter === 'ALL' && matchedPool > questions.length)
      ? `Menampilkan ${questions.length} dari total ${matchedPool.toLocaleString('id-ID')} soal terverifikasi pada filter ini`
      : `Menampilkan ${questions.length} soal terverifikasi dari Bank Soal`;

    container.innerHTML = `<div class="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-stone-950/80 ring-1 ring-amber-200/25 text-amber-100 text-xs font-semibold mb-4">${statusPillText}</div>` +
      this.renderQuestionCardsHtml(questions);
    this._drillCache = Object.fromEntries(questions.map(q => [q.id, q]));
  },

  async fetchStudyQuestions({ tahap, kategori, subKategori, kesulitan, tahun, statusFilter, targetInstansi, limit = 20 }) {
    if (this.isDemo) {
      const qHist = JSON.parse(localStorage.getItem('cpns_demo_q_history') || '{}');
      return (window.DEMO_QUESTIONS || []).filter((q) => {
        if (tahap && q.tahap !== tahap) return false;
        if (kategori && q.kategori !== kategori) return false;
        if (subKategori && q.sub_kategori !== subKategori) return false;
        if (kesulitan && q.kesulitan !== kesulitan) return false;
        if (tahun && q.tahun_edisi !== tahun) return false;
        if (targetInstansi && q.target_instansi && q.target_instansi.toLowerCase() !== targetInstansi.toLowerCase()) return false;
        if (statusFilter === 'UNANSWERED' && qHist[q.id]) return false;
        if (statusFilter === 'WRONG' && (!qHist[q.id] || qHist[q.id].is_correct)) return false;
        return true;
      }).slice(0, limit).map(q => ({ ...q, is_new: true }));
    }

    const excludeIds = !this.user
      ? (statusFilter === 'WRONG' ? this.getLocalWrongUuidList() : this.getLocalAnsweredUuidList())
      : null;

    if (!this.user && statusFilter === 'WRONG' && (!excludeIds || excludeIds.length === 0)) {
      return [];
    }

    const { data, error } = await this.supabase.rpc('get_study_questions', {
      p_tahap: tahap,
      p_kategori: kategori,
      p_sub_kategori: subKategori,
      p_kesulitan: kesulitan,
      p_tahun: tahun,
      p_status_filter: statusFilter,
      p_instansi: targetInstansi,
      p_exclude_ids: (excludeIds && excludeIds.length > 0) ? excludeIds : null,
      p_limit: limit
    });
    return (!error && Array.isArray(data)) ? data : [];
  },

  renderQuestionCardsHtml(questions) {
    return questions.map((q, idx) => `
      <div class="bg-white p-6 rounded-2xl border border-slate-200 mb-4 shadow-sm" id="drill-card-${q.id}">
        <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-xs font-bold px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-700">${this.escapeHtml(q.kategori)}</span>
            ${q.is_new ? `<span class="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">BARU</span>` : ''}
            <span class="text-xs font-medium text-slate-500">${this.escapeHtml(q.sub_kategori)} &bull; ${this.escapeHtml(q.kesulitan)} &bull; ${q.tahun_edisi}</span>
            ${q.target_instansi ? `<span class="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-800">Khusus ${this.escapeHtml(q.target_instansi)}</span>` : ''}
          </div>
          <div class="flex items-center gap-3">
            <span class="text-xs text-slate-400">Soal #${idx + 1}</span>
            <button onclick="App.reportQuestion('${q.id}')" class="text-xs text-slate-400 hover:text-rose-600 underline">Lapor</button>
          </div>
        </div>

        <p class="text-slate-900 font-medium leading-relaxed mb-4">${this.escapeHtml(q.pertanyaan)}</p>
        ${this.sanitizeImageUrl(q.gambar_url) ? `<img src="${this.escapeHtml(this.sanitizeImageUrl(q.gambar_url))}" alt="Ilustrasi soal" class="max-h-60 rounded-xl border border-slate-200 mb-4 p-2 bg-slate-50" />` : ''}

        <div class="space-y-2">
          ${q.opsi_json.map((opt) => `
            <button onclick="App.answerDrill('${q.id}', '${opt.id}')"
              class="drill-opt-${q.id} w-full text-left px-4 py-2.5 rounded-xl border border-slate-200 text-sm hover:bg-slate-50 transition flex items-center justify-between gap-3"
              data-opt="${opt.id}">
              <div class="flex gap-3">
                <span class="font-bold uppercase text-slate-500">${this.escapeHtml(opt.id)}.</span>
                <span>${this.escapeHtml(opt.text)}</span>
              </div>
              <span class="drill-weight-${q.id}-${opt.id} hidden text-xs font-bold px-2 py-0.5 rounded"></span>
            </button>
          `).join('')}
        </div>

        <div id="drill-feedback-${q.id}" class="hidden mt-4 p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm"></div>
      </div>
    `).join('');
  },

  async answerDrill(questionId, selectedId) {
    const q = this._drillCache?.[questionId];
    if (!q) return;

    let res;
    if (this.isDemo) {
      const k = q._demo_kunci;
      const skor = q.kategori === 'TKP' ? Number(k[selectedId] || 0) : (k.kunci === selectedId ? 5 : 0);
      res = {
        skor,
        is_correct: q.kategori === 'TKP' ? skor >= 4 : skor === 5,
        kunci_atau_bobot: k,
        pembahasan: q._demo_pembahasan
      };
      this.recordLocalQuestionAttempt(q, res);
    } else {
      const { data } = await this.supabase.rpc('submit_exam', {
        p_mode: 'DRILL',
        p_package_id: null,
        p_durasi_detik: 0,
        p_answers: [{ question_id: questionId, selected_id: selectedId }],
        p_jenis_formasi: this.profile?.jenis_formasi || 'Umum',
        p_tahap: q.tahap || 'SKD'
      });
      res = data?.results?.[0];
      // Hybrid sync: jika tamu di Live Cloud belum login, catat progres & status selesai di localStorage
      if (res && !this.user) {
        this.recordLocalQuestionAttempt(q, res);
      }
    }

    if (!res) return;

    document.querySelectorAll(`.drill-opt-${questionId}`).forEach((btn) => {
      btn.disabled = true;
      const optId = btn.dataset.opt;
      const isSelected = optId === selectedId;
      const isBest = q.kategori === 'TKP'
        ? Number(res.kunci_atau_bobot[optId]) === 5
        : res.kunci_atau_bobot.kunci === optId;

      if (isBest) {
        btn.classList.add('border-emerald-500', 'bg-emerald-50', 'text-emerald-950');
      } else if (isSelected) {
        btn.classList.add('border-rose-400', 'bg-rose-50', 'text-rose-950');
      }

      if (q.kategori === 'TKP') {
        const wBadge = document.querySelector(`.drill-weight-${questionId}-${optId}`);
        if (wBadge) {
          const pts = res.kunci_atau_bobot[optId];
          wBadge.textContent = `Bobot ${pts}`;
          wBadge.className = `text-xs font-bold px-2 py-0.5 rounded shrink-0 ${pts === 5 ? 'bg-emerald-200 text-emerald-900' : 'bg-slate-200 text-slate-700'}`;
        }
      }
    });

    const fb = document.getElementById(`drill-feedback-${questionId}`);
    if (fb) {
      fb.classList.remove('hidden');
      fb.innerHTML = `
        <div class="font-bold ${res.is_correct ? 'text-emerald-700' : 'text-rose-700'} mb-1">
          Skor Diperoleh: +${res.skor} poin ${q.kategori === 'TKP' ? '(Skala TKP 1–5)' : ''}
        </div>
        <p class="text-slate-700 leading-relaxed">${this.escapeHtml(res.pembahasan)}</p>
      `;
    }
  },

  // ==========================================================================
  // 3. SIMULASI CAT BKN (SKD & SKB KHUSUS FORMASI)
  // ==========================================================================
  async renderCatLobby() {
    const root = document.getElementById('app-root');
    const durasiSkd = this.profile?.durasi_skd_menit || 100;
    const durasiSkb = this.profile?.durasi_skb_menit || 90;

    let packages = [
      {
        id: 'demo-pkg-skd',
        judul: 'Tryout Simulasi SKD CPNS 2026 — Paket Terpadu',
        deskripsi: 'Mencakup TWK, TIU (Verbal, Numerik, & Figural SVG), serta TKP berjenjang 1–5.',
        tahap: 'SKD',
        durasi_menit: this.isDemo ? 25 : durasiSkd,
        total_soal: this.isDemo ? 18 : 110
      }
    ];

    if (!this.isDemo) {
      const { data } = await this.supabase
        .from('exam_packages')
        .select('*')
        .eq('is_published', true)
        .order('created_at', { ascending: false });
      if (data && data.length > 0) packages = data;
    }

    root.innerHTML = `
      <div class="fade-in space-y-6">
        <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <h1 class="text-xl font-extrabold text-slate-900">Simulasi Ujian CAT BKN</h1>
          <p class="text-sm text-slate-500 mt-1">
            Mendukung pintasan keyboard: tekan <kbd class="px-1.5 py-0.5 rounded bg-slate-100 border text-xs font-bold">A</kbd>–<kbd class="px-1.5 py-0.5 rounded bg-slate-100 border text-xs font-bold">E</kbd> untuk memilih jawaban, <kbd class="px-1.5 py-0.5 rounded bg-slate-100 border text-xs font-bold">R</kbd> untuk Ragu-ragu, dan tombol panah <kbd class="px-1.5 py-0.5 rounded bg-slate-100 border text-xs font-bold">&larr;</kbd> <kbd class="px-1.5 py-0.5 rounded bg-slate-100 border text-xs font-bold">&rarr;</kbd> untuk berpindah soal.
          </p>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
          ${packages.map(pkg => {
            const effectiveDurasi = (pkg.tahap === 'SKD' && this.profile?.is_disabilitas_netra) ? 130 : pkg.durasi_menit;
            return `
              <div class="bg-white p-6 rounded-2xl border border-slate-200 flex flex-col justify-between shadow-sm">
                <div>
                  <span class="text-xs font-bold px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700">${this.escapeHtml(pkg.tahap)}</span>
                  <h3 class="font-extrabold text-lg text-slate-900 mt-3">${this.escapeHtml(pkg.judul)}</h3>
                  <p class="text-xs text-slate-500 mt-1 leading-relaxed">${this.escapeHtml(pkg.deskripsi || 'Paket simulasi sesuai kisi-kisi resmi BKN.')}</p>
                  <div class="text-xs font-semibold text-slate-700 mt-3">${pkg.total_soal} Soal &bull; Durasi ${effectiveDurasi} Menit</div>
                </div>
                <button onclick="App.startCatExam('${pkg.id}', ${effectiveDurasi}, '${pkg.tahap}')"
                  class="mt-5 w-full py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700">
                  Mulai Simulasi SKD
                </button>
              </div>
            `;
          }).join('')}

          <!-- Simulasi SKB Otomatis Sesuai Jabatan & Instansi -->
          ${this.profile ? `
            <div class="bg-gradient-to-br from-slate-900 to-indigo-950 text-white p-6 rounded-2xl border border-slate-800 flex flex-col justify-between shadow-sm">
              <div>
                <span class="text-xs font-bold px-2.5 py-1 rounded-full bg-indigo-500/30 border border-indigo-400/40 text-indigo-200">
                  SKB ADAPTIF FORMASI
                </span>
                <h3 class="font-extrabold text-lg mt-3">Simulasi SKB: ${this.escapeHtml(this.profile.jabatan)}</h3>
                <p class="text-xs text-slate-300 mt-1 leading-relaxed">
                  Menyusun soal SKB khusus rumpun <strong>${this.escapeHtml(this.profile.rumpun_skb)}</strong> dan regulasi <strong>${this.escapeHtml(this.profile.instansi)}</strong>.
                </p>
                <div class="text-xs font-semibold text-indigo-200 mt-3">
                  Target Standar ${this.profile.jumlah_soal_skb} Soal &bull; Durasi ${durasiSkb} Menit
                </div>
              </div>
              <button onclick="App.startCatExam('skb-formasi', ${durasiSkb}, 'SKB')"
                class="mt-5 w-full py-2.5 rounded-xl bg-white text-slate-950 text-sm font-extrabold hover:bg-indigo-50">
                Mulai Simulasi SKB Formasi
              </button>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  },

  async startCatExam(packageId, durasiMenit, tahap = 'SKD') {
    let questions = [];
    const targetInstansi = (tahap === 'SKB' && this.profile) ? this.profile.instansi : null;
    const rumpun = (tahap === 'SKB' && this.profile) ? this.profile.rumpun_skb : null;

    if (this.isDemo) {
      questions = (window.DEMO_QUESTIONS || []).filter((q) => {
        if (q.tahap !== tahap) return false;
        if (tahap === 'SKB' && rumpun && q.kategori !== rumpun) return false;
        if (targetInstansi && q.target_instansi && q.target_instansi.toLowerCase() !== targetInstansi.toLowerCase()) return false;
        return true;
      });
    } else {
      const { data, error } = await this.supabase.rpc('get_exam_questions', {
        p_tahap: tahap,
        p_kategori: rumpun,
        p_package_id: (packageId === 'demo-pkg-skd' || packageId === 'skb-formasi') ? null : packageId,
        p_instansi: targetInstansi,
        p_limit: tahap === 'SKB' ? (this.profile?.jumlah_soal_skb || 100) : 110
      });
      if (!error && data) questions = data;
    }

    if (questions.length === 0) {
      this.toast('Belum ada soal aktif untuk paket/formasi ini.', 'warn');
      return;
    }

    const stateKey = `cat_state_${packageId}_${tahap === 'SKB' ? (rumpun || 'skb') : 'skd'}`;
    const saved = JSON.parse(localStorage.getItem(stateKey) || 'null');
    const now = Date.now();
    const hasValidTimer = saved && typeof saved.endsAt === 'number' && saved.endsAt > now;
    const endsAt = hasValidTimer ? saved.endsAt : (now + durasiMenit * 60 * 1000);
    const startedAt = hasValidTimer && saved.startedAt ? saved.startedAt : now;
    const remainingSec = Math.max(1, Math.floor((endsAt - now) / 1000));

    this.exam = {
      active: true,
      packageId,
      stateKey,
      tahap,
      questions,
      answers: hasValidTimer ? (saved.answers || {}) : {},
      doubtful: hasValidTimer ? (saved.doubtful || {}) : {},
      currentIndex: 0,
      remainingSec,
      endsAt,
      startedAt,
      timerId: null,
      result: null
    };

    localStorage.setItem(stateKey, JSON.stringify({
      answers: this.exam.answers,
      doubtful: this.exam.doubtful,
      endsAt,
      startedAt
    }));

    this.startTimer();
    this.renderCatRunner();
  },

  startTimer() {
    this.stopTimer();
    this.exam.timerId = setInterval(() => {
      this.exam.remainingSec--;
      const timerEl = document.getElementById('cat-timer');
      if (timerEl) timerEl.textContent = this.formatTime(this.exam.remainingSec);
      if (this.exam.remainingSec <= 0) {
        this.stopTimer();
        this.submitCatExam(true);
      }
    }, 1000);
  },

  stopTimer() {
    if (this.exam.timerId) {
      clearInterval(this.exam.timerId);
      this.exam.timerId = null;
    }
  },

  formatTime(sec) {
    const h = Math.floor(Math.max(sec, 0) / 3600);
    const m = Math.floor((Math.max(sec, 0) % 3600) / 60);
    const s = Math.max(sec, 0) % 60;
    return h > 0
      ? `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  },

  renderCatRunner() {
    const root = document.getElementById('app-root');
    const q = this.exam.questions[this.exam.currentIndex];
    const selected = this.exam.answers[q.id];
    const isDoubtful = !!this.exam.doubtful[q.id];

    const totalCount = this.exam.questions.length;
    const answeredCount = this.exam.questions.filter(item => !!this.exam.answers[item.id]).length;
    const doubtCount = this.exam.questions.filter(item => !!this.exam.doubtful[item.id]).length;
    const emptyCount = totalCount - answeredCount;

    root.innerHTML = `
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <!-- Panel Soal -->
        <div class="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200 flex flex-col justify-between shadow-sm">
          <div>
            <div class="flex items-center justify-between border-b border-slate-100 pb-4 mb-5">
              <div class="flex items-center gap-2">
                <span class="text-xs font-bold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700">${this.escapeHtml(q.kategori)}</span>
                <span class="text-xs text-slate-500">${this.escapeHtml(q.sub_kategori)} &bull; Soal ${this.exam.currentIndex + 1}/${totalCount}</span>
              </div>
              <div id="cat-timer" class="font-mono font-extrabold text-base text-rose-600 bg-rose-50 border border-rose-200 px-3 py-1 rounded-xl">
                ${this.formatTime(this.exam.remainingSec)}
              </div>
            </div>

            <p class="text-slate-900 font-medium leading-relaxed mb-5">${this.escapeHtml(q.pertanyaan)}</p>
            ${this.sanitizeImageUrl(q.gambar_url) ? `<img src="${this.escapeHtml(this.sanitizeImageUrl(q.gambar_url))}" alt="Gambar soal" class="max-h-64 rounded-xl border border-slate-200 mb-5 p-2 bg-slate-50" />` : ''}

            <div class="space-y-2.5">
              ${q.opsi_json.map(opt => `
                <button onclick="App.selectCatAnswer('${q.id}', '${opt.id}')"
                  class="w-full text-left px-4 py-3 rounded-xl border text-sm transition flex gap-3 ${
                    selected === opt.id
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-950 font-semibold shadow-sm'
                      : 'border-slate-200 hover:bg-slate-50'
                  }">
                  <span class="font-bold uppercase text-indigo-700">${this.escapeHtml(opt.id)}.</span>
                  <span>${this.escapeHtml(opt.text)}</span>
                </button>
              `).join('')}
            </div>
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-6 mt-6 border-t border-slate-100">
            <div class="flex flex-wrap gap-2">
              <button onclick="App.jumpCat(${this.exam.currentIndex - 1})" ${this.exam.currentIndex === 0 ? 'disabled' : ''}
                class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold disabled:opacity-40">
                &larr; Sebelumnya
              </button>
              <button onclick="App.toggleDoubtful('${q.id}')"
                class="px-4 py-2 rounded-xl text-xs font-bold ${isDoubtful ? 'bg-amber-400 text-amber-950' : 'bg-amber-50 text-amber-800 border border-amber-200'}">
                ${isDoubtful ? 'Ditandai Ragu-ragu' : 'Ragu-ragu (R)'}
              </button>
              <button onclick="App.jumpCat(${this.exam.currentIndex + 1})" ${this.exam.currentIndex === totalCount - 1 ? 'disabled' : ''}
                class="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold disabled:opacity-40">
                Selanjutnya &rarr;
              </button>
            </div>

            <button onclick="App.submitCatExam(false)" class="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 shadow-sm">
              Selesai & Kumpulkan
            </button>
          </div>
        </div>

        <!-- Panel Navigasi Nomor -->
        <div class="bg-white p-5 rounded-2xl border border-slate-200 h-fit shadow-sm space-y-4">
          <h3 class="font-bold text-sm text-slate-900">Navigasi Nomor Soal</h3>
          <div class="grid grid-cols-3 gap-2 text-center text-[11px] font-semibold">
            <div class="p-2 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">Dijawab: ${answeredCount}</div>
            <div class="p-2 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">Ragu: ${doubtCount}</div>
            <div class="p-2 rounded-lg bg-slate-50 text-slate-600 border border-slate-200">Kosong: ${emptyCount}</div>
          </div>

          <div class="grid grid-cols-6 gap-2 max-h-80 overflow-y-auto p-0.5">
            ${this.exam.questions.map((item, idx) => {
              const answered = !!this.exam.answers[item.id];
              const doubt = !!this.exam.doubtful[item.id];
              const isCurr = idx === this.exam.currentIndex;
              let cls = 'bg-slate-100 text-slate-700 border-slate-200';
              if (doubt) cls = 'bg-amber-400 text-amber-950 border-amber-500';
              else if (answered) cls = 'bg-emerald-500 text-white border-emerald-600';
              return `
                <button onclick="App.jumpCat(${idx})"
                  class="h-9 rounded-lg border text-xs font-bold ${cls} ${isCurr ? 'ring-2 ring-indigo-600 ring-offset-1' : ''}">
                  ${idx + 1}
                </button>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  },

  persistCatState() {
    if (!this.exam.stateKey) return;
    localStorage.setItem(this.exam.stateKey, JSON.stringify({
      answers: this.exam.answers,
      doubtful: this.exam.doubtful,
      endsAt: this.exam.endsAt,
      startedAt: this.exam.startedAt
    }));
  },

  selectCatAnswer(questionId, optId) {
    this.exam.answers[questionId] = optId;
    this.persistCatState();
    this.renderCatRunner();
  },

  toggleDoubtful(questionId) {
    this.exam.doubtful[questionId] = !this.exam.doubtful[questionId];
    this.persistCatState();
    this.renderCatRunner();
  },

  jumpCat(idx) {
    if (idx < 0 || idx >= this.exam.questions.length) return;
    this.exam.currentIndex = idx;
    this.renderCatRunner();
  },

  async submitCatExam(auto = false) {
    if (!auto) {
      const unanswered = this.exam.questions.filter(q => !this.exam.answers[q.id]).length;
      const msg = unanswered > 0
        ? `Masih ada ${unanswered} soal yang belum dijawab (tidak ada pengurangan nilai untuk menebak!). Tetap kumpulkan sekarang?`
        : 'Kumpulkan seluruh jawaban dan lihat hasil evaluasi sekarang?';
      if (!confirm(msg)) return;
    }

    this.stopTimer();
    this.exam.active = false;

    const durasiDetik = Math.max(1, Math.round((Date.now() - this.exam.startedAt) / 1000));
    const payloadAnswers = this.exam.questions.map((q) => ({
      question_id: q.id,
      selected_id: this.exam.answers[q.id] || null
    }));

    let result;
    if (this.isDemo) {
      result = this.evaluateDemoExam(payloadAnswers);
      this.recordLocalSession(result, durasiDetik);
    } else {
      const { data, error } = await this.supabase.rpc('submit_exam', {
        p_mode: 'SIMULASI',
        p_package_id: (this.exam.packageId === 'demo-pkg-skd' || this.exam.packageId === 'skb-formasi') ? null : this.exam.packageId,
        p_durasi_detik: durasiDetik,
        p_answers: payloadAnswers,
        p_jenis_formasi: this.profile?.jenis_formasi || 'Umum',
        p_tahap: this.exam.tahap || 'SKD'
      });
      if (error) {
        this.toast('Gagal mengirim jawaban: ' + error.message, 'warn');
        return;
      }
      result = data;
      // Hybrid sync: jika tamu di Live Cloud belum login, simpan hasil simulasi & riwayat soal ke localStorage
      if (!this.user && result) {
        (result.results || []).forEach((r) => {
          const q = this.exam.questions.find(item => item.id === r.question_id);
          if (q) this.recordLocalQuestionAttempt(q, { skor: r.skor, is_correct: r.is_correct });
        });
        this.recordLocalSession(result, durasiDetik);
      }
    }

    result.durasi_detik = durasiDetik;
    result.total_soal = this.exam.questions.length;
    result.tahap = this.exam.tahap;
    this.exam.result = result;
    if (this.exam.stateKey) localStorage.removeItem(this.exam.stateKey);
    this.renderCatResult(result);
  },

  evaluateDemoExam(payloadAnswers) {
    let twk = 0, tiu = 0, tkp = 0, skb = 0;
    const results = payloadAnswers.map((ans) => {
      const q = this.exam.questions.find(item => item.id === ans.question_id);
      const k = q._demo_kunci;
      let skor = 0, is_correct = false;
      if (q.kategori === 'TKP') {
        skor = ans.selected_id ? Number(k[ans.selected_id] || 0) : 0;
        is_correct = skor >= 4;
        tkp += skor;
      } else {
        if (ans.selected_id && ans.selected_id === k.kunci) {
          skor = 5;
          is_correct = true;
        }
        if (q.kategori === 'TWK') twk += skor;
        else if (q.kategori === 'TIU') tiu += skor;
        else skb += skor;
      }
      this.recordLocalQuestionAttempt(q, { skor, is_correct });
      return {
        question_id: q.id,
        tahap: q.tahap,
        kategori: q.kategori,
        sub_kategori: q.sub_kategori,
        selected_id: ans.selected_id,
        skor,
        is_correct,
        kunci_atau_bobot: k,
        pembahasan: q._demo_pembahasan
      };
    });

    const jalur = this.profile?.jenis_formasi || 'Umum';
    const lolos = this.exam.tahap === 'SKB'
      ? skb >= (this.exam.questions.length * 5 * 0.7)
      : this.evaluatePassingGrade(twk, tiu, tkp, jalur);

    return {
      tahap: this.exam.tahap,
      skor_twk: twk,
      skor_tiu: tiu,
      skor_tkp: tkp,
      skor_skb: skb,
      skor_total: twk + tiu + tkp + skb,
      lolos_pg: lolos,
      results
    };
  },

  renderCatResult(result, filter = 'ALL') {
    const root = document.getElementById('app-root');
    const jalur = this.profile?.jenis_formasi || 'Umum';
    const pgCfg = this.getPassingGradeConfig(jalur);

    const totalSoal = result.total_soal || result.results.length || 1;
    const avgSec = Math.round((result.durasi_detik || 0) / totalSoal);
    const filtered = result.results.filter((r) => {
      if (filter === 'WRONG') return !r.is_correct && r.selected_id;
      if (filter === 'DOUBT') return !!this.exam.doubtful[r.question_id];
      if (filter === 'EMPTY') return !r.selected_id;
      return true;
    });

    root.innerHTML = `
      <div class="fade-in space-y-6">
        <div class="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 class="text-2xl font-extrabold text-slate-900">Evaluasi Simulasi CAT (${this.escapeHtml(result.tahap || 'SKD')})</h1>
              <p class="text-xs text-slate-500 mt-1">${result.tahap === 'SKB' ? 'Target Kompetitif SKB: ≥ 70% Skor Maksimal' : this.escapeHtml(pgCfg.label)}</p>
            </div>
            <span class="px-4 py-1.5 rounded-full text-xs font-extrabold ${result.lolos_pg ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">
              ${result.lolos_pg ? 'MEMENUHI AMBANG BATAS / TARGET' : 'BELUM MEMENUHI AMBANG BATAS'}
            </span>
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-6">
            ${result.tahap === 'SKB' ? `
              <div class="sm:col-span-3 p-4 rounded-xl bg-slate-50 border">
                <div class="text-xs font-semibold text-slate-500">SKOR SKB CAT (${this.escapeHtml(this.profile?.jabatan || '')})</div>
                <div class="text-2xl font-extrabold text-slate-900">${result.skor_skb} <span class="text-xs font-normal text-slate-500">/ ${totalSoal * 5}</span></div>
              </div>
            ` : `
              <div class="p-4 rounded-xl border ${pgCfg.minTwk && result.skor_twk < pgCfg.minTwk ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'}">
                <div class="text-xs font-semibold text-slate-500">TWK ${pgCfg.minTwk ? `(PG ${pgCfg.minTwk})` : ''}</div>
                <div class="text-2xl font-extrabold text-slate-900">${result.skor_twk}</div>
              </div>
              <div class="p-4 rounded-xl border ${result.skor_tiu < (pgCfg.minTiu || 80) ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'}">
                <div class="text-xs font-semibold text-slate-500">TIU (PG ${pgCfg.minTiu || 80})</div>
                <div class="text-2xl font-extrabold text-slate-900">${result.skor_tiu}</div>
              </div>
              <div class="p-4 rounded-xl border ${pgCfg.minTkp && result.skor_tkp < pgCfg.minTkp ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'}">
                <div class="text-xs font-semibold text-slate-500">TKP ${pgCfg.minTkp ? `(PG ${pgCfg.minTkp})` : ''}</div>
                <div class="text-2xl font-extrabold text-slate-900">${result.skor_tkp}</div>
              </div>
            `}
            <div class="p-4 rounded-xl border ${result.tahap !== 'SKB' && result.skor_total < pgCfg.minTotal ? 'bg-rose-50 border-rose-200' : 'bg-indigo-50 border-indigo-200'}">
              <div class="text-xs font-semibold ${result.tahap !== 'SKB' && result.skor_total < pgCfg.minTotal ? 'text-rose-700' : 'text-indigo-700'}">TOTAL SKOR ${result.tahap !== 'SKB' ? `(PG ${pgCfg.minTotal})` : ''}</div>
              <div class="text-2xl font-extrabold ${result.tahap !== 'SKB' && result.skor_total < pgCfg.minTotal ? 'text-rose-700' : 'text-indigo-700'}">${result.skor_total}</div>
            </div>
            <div class="p-4 rounded-xl ${avgSec <= 54 ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'} border">
              <div class="text-xs font-semibold text-slate-600">PACE (IDEAL ≤54d)</div>
              <div class="text-2xl font-extrabold text-slate-900">${avgSec}d/soal</div>
            </div>
          </div>
        </div>

        <!-- Review Pembahasan -->
        <div class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="font-bold text-lg text-slate-900">Review Kunci & Pembahasan (${filtered.length} soal)</h2>
            <div class="flex flex-wrap gap-2">
              <button onclick="App.renderCatResult(App.exam.result, 'ALL')" class="px-3 py-1.5 rounded-lg text-xs font-semibold ${filter === 'ALL' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'}">Semua</button>
              <button onclick="App.renderCatResult(App.exam.result, 'WRONG')" class="px-3 py-1.5 rounded-lg text-xs font-semibold ${filter === 'WRONG' ? 'bg-rose-600 text-white' : 'bg-white border border-slate-200'}">Kurang Tepat</button>
              <button onclick="App.renderCatResult(App.exam.result, 'DOUBT')" class="px-3 py-1.5 rounded-lg text-xs font-semibold ${filter === 'DOUBT' ? 'bg-amber-500 text-white' : 'bg-white border border-slate-200'}">Ragu-ragu</button>
              <button onclick="App.renderCatResult(App.exam.result, 'EMPTY')" class="px-3 py-1.5 rounded-lg text-xs font-semibold ${filter === 'EMPTY' ? 'bg-slate-600 text-white' : 'bg-white border border-slate-200'}">Kosong</button>
            </div>
          </div>

          ${filtered.map((r, idx) => {
            const q = this.exam.questions.find(item => item.id === r.question_id);
            const tkpBreakdown = r.kategori === 'TKP'
              ? Object.entries(r.kunci_atau_bobot || {}).map(([k, v]) => `${k.toUpperCase()}=${v}`).join(' | ')
              : '';
            return `
              <div class="bg-white p-6 rounded-2xl border border-slate-200">
                <div class="flex items-center justify-between mb-2">
                  <span class="text-xs font-bold px-2.5 py-0.5 rounded bg-slate-100">${idx + 1}. ${this.escapeHtml(r.kategori)} — ${this.escapeHtml(r.sub_kategori)}</span>
                  <div class="flex items-center gap-3">
                    <span class="text-xs font-bold ${r.is_correct ? 'text-emerald-600' : 'text-rose-600'}">Skor: +${r.skor}</span>
                    <button onclick="App.reportQuestion('${r.question_id}')" class="text-xs text-slate-400 hover:text-rose-600 underline">Lapor Soal</button>
                  </div>
                </div>
                <p class="text-sm font-medium text-slate-900 mb-3">${this.escapeHtml(q?.pertanyaan || '')}</p>
                <div class="text-xs text-slate-600 mb-3">
                  Jawaban Anda: <strong class="uppercase">${this.escapeHtml(r.selected_id || 'Kosong')}</strong>
                  ${r.kategori === 'TKP'
                    ? ` &bull; Bobot TKP: <strong class="text-indigo-700">${this.escapeHtml(tkpBreakdown)}</strong>`
                    : ` &bull; Kunci Resmi: <strong class="uppercase text-emerald-700">${this.escapeHtml(r.kunci_atau_bobot?.kunci)}</strong>`}
                </div>
                <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-100 text-sm text-slate-700 leading-relaxed">
                  <strong>Pembahasan:</strong> ${this.escapeHtml(r.pembahasan)}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  },

  async reportQuestion(questionId) {
    if (!this.isDemo && !this.user) {
      this.toast('Silakan Login Google terlebih dahulu untuk melaporkan soal bermasalah.', 'warn');
      return;
    }

    const alasan = prompt('Laporkan kendala pada soal ini (minimal 5 karakter, misal: typo, kunci keliru, gambar rusak):');
    if (!alasan || alasan.trim().length < 5) {
      if (alasan !== null) this.toast('Alasan laporan minimal 5 karakter.', 'warn');
      return;
    }

    if (!this.isDemo) {
      const { error } = await this.supabase.from('question_reports').insert({
        question_id: questionId,
        user_id: this.user.id,
        pelapor_nama: this.profile?.nama || this.user.email || 'User',
        alasan: alasan.trim().slice(0, 500)
      });
      if (error) {
        this.toast('Gagal mengirim laporan: ' + error.message, 'warn');
        return;
      }
    } else {
      const reports = JSON.parse(localStorage.getItem('cpns_demo_reports') || '[]');
      reports.push({ question_id: questionId, pelapor: this.profile?.nama || 'Tamu', alasan: alasan.trim().slice(0, 500), at: new Date().toISOString() });
      localStorage.setItem('cpns_demo_reports', JSON.stringify(reports));
    }
    this.toast('Laporan soal berhasil dikirim ke antrean review admin!', 'success');
  },

  // ==========================================================================
  // 5. IMPORT PDF & GAMBAR SOAL 100% CLOUD OCR (SUPABASE STORAGE + EDGE FUNCTION)
  //    Zero beban CPU/RAM lokal di perangkat user (HP maupun laptop)
  // ==========================================================================
  cancelCloudOcr() {
    this._cloudOcrCancelled = true;
    this.setImportOcrProgress(false);
    const statusEl = document.getElementById('imp-file-status');
    if (statusEl && statusEl.textContent.includes('Cloud')) {
      statusEl.textContent = 'Permintaan Cloud OCR dibatalkan. Kamu bisa ubah rentang halaman lalu proses ulang.';
    }
  },

  setImportOcrProgress(visible, pct = 0, label = '') {
    const wrap = document.getElementById('imp-ocr-progress-wrap');
    const bar = document.getElementById('imp-ocr-progress-bar');
    const lbl = document.getElementById('imp-ocr-progress-label');
    if (!wrap) return;
    if (!visible) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');
    if (bar) bar.style.width = `${Math.max(8, Math.min(100, Math.round(pct)))}%`;
    if (lbl && label) lbl.textContent = label;
  },

  closeImportModal() {
    this.cancelCloudOcr();
    this._cloudDoc = null;
    document.getElementById('import-modal')?.remove();
  },

  openImportModal() {
    this._importItems = [];
    this.cancelCloudOcr();
    this._cloudDoc = null;
    const existing = document.getElementById('import-modal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'import-modal';
    modal.className = 'fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto space-y-4">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold uppercase tracking-wider mb-1">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              100% Cloud Processing &bull; 0% Beban HP
            </div>
            <h2 class="text-lg font-extrabold text-slate-900">Import Buku PDF (Teks &amp; Scan OCR) / Gambar Soal via Cloud</h2>
            <p class="text-xs text-slate-500 mt-0.5">
              Upload, pembacaan PDF, dan OCR dijalankan <strong>sepenuhnya di server Cloud</strong> (Supabase Edge Function + Gemini Vision). Aman di HP, mendukung <strong>buku PDF tebal 100–500+ halaman</strong> per batch 25 halaman tanpa upload ulang, dan otomatis cek <strong>Baru vs Mirip vs Duplikat</strong>.
            </p>
          </div>
          <button onclick="App.closeImportModal()" class="text-slate-400 hover:text-slate-700 font-bold text-lg px-2">&times;</button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Default Tahap</label>
            <select id="imp-tahap" onchange="App.syncImportKategori()" class="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs bg-white">
              <option value="SKD">SKD</option>
              <option value="SKB">SKB</option>
            </select>
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Default Kategori / Jabatan</label>
            <select id="imp-kategori" class="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs bg-white">
              <option value="TWK">TWK</option>
              <option value="TIU">TIU</option>
              <option value="TKP">TKP</option>
            </select>
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-600 mb-1">Default Sub-Kategori</label>
            <input id="imp-subkat" type="text" value="Umum" placeholder="Misal: Pilar Negara / Silogisme" class="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs bg-white" />
          </div>
        </div>

        <div class="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200/80 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <label class="px-4 py-2 rounded-xl bg-indigo-700 text-white text-xs font-bold cursor-pointer hover:bg-indigo-800 shadow-sm inline-flex items-center gap-2">
              <span>Upload PDF / Foto Soal ke Cloud</span>
              <input id="imp-file" type="file" accept=".pdf,.json,.txt,image/png,image/jpeg,image/webp" onchange="App.handleImportFile(event)" class="hidden" />
            </label>
            <span class="text-[11px] font-semibold text-indigo-900">
              File sementara di Supabase otomatis dihapus setelah dibaca Cloud AI
            </span>
          </div>

          <!-- Kontrol Rentang Halaman Cloud untuk Buku Tebal (100–500+ hal) -->
          <div id="imp-pdf-range-bar" class="hidden p-3 rounded-xl bg-white border border-indigo-200 space-y-2">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span id="imp-pdf-meta-label" class="font-bold text-slate-800"></span>
              <label class="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                <input id="imp-append-mode" type="checkbox" class="rounded border-slate-300 text-indigo-600" />
                <span>Gabungkan ke hasil sebelumnya (Append)</span>
              </label>
            </div>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span class="text-slate-600 font-semibold">Batch Hal (maks 30/batch):</span>
              <input id="imp-page-start" type="number" min="1" max="2000" value="1" class="w-16 px-2 py-1 rounded-lg border border-slate-300 text-center font-mono text-xs" />
              <span class="text-slate-400">s/d</span>
              <input id="imp-page-end" type="number" min="1" max="2000" value="25" class="w-16 px-2 py-1 rounded-lg border border-slate-300 text-center font-mono text-xs" />
              <button type="button" onclick="App.processCloudOcrRange()" class="px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs">
                Proses Rentang Ini (Cloud)
              </button>
              <button id="imp-next-batch-btn" type="button" onclick="App.processNextCloudBatch()" class="px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-xs">
                Lanjut +25 Hal &rarr;
              </button>
            </div>
            <p class="text-[11px] text-slate-500">
              Dokumen tetap tersimpan di Cloud AI selama 48 jam. Setelah mengirim batch ini ke staging, cukup klik <strong>Lanjut +25 Hal</strong> — <strong>tanpa perlu upload ulang PDF!</strong>
            </p>
          </div>

          <div id="imp-file-status" class="text-xs text-slate-600">
            Mendukung <strong>.PDF hingga 50 MB</strong> (teks maupun scan foto — 100% Cloud OCR), <strong>.PNG/.JPG/.WEBP</strong>, <strong>.JSON</strong>, atau tempel teks langsung di bawah.
          </div>

          <div id="imp-ocr-progress-wrap" class="hidden space-y-1.5 pt-1">
            <div class="flex items-center justify-between gap-2 text-[11px] font-mono text-indigo-900">
              <span id="imp-ocr-progress-label">Memproses di Cloud...</span>
              <button type="button" onclick="App.cancelCloudOcr()" class="px-2.5 py-0.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-700 font-sans font-bold">
                Batal
              </button>
            </div>
            <div class="w-full h-2 bg-indigo-200/70 rounded-full overflow-hidden">
              <div id="imp-ocr-progress-bar" class="h-full bg-indigo-700 rounded-full transition-all duration-300 animate-pulse" style="width: 25%"></div>
            </div>
          </div>
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-700 mb-1">Hasil Ekstraksi Cloud (JSON / Teks Soal)</label>
          <textarea id="imp-raw-text" rows="7" placeholder="Hasil ekstraksi Cloud OCR akan muncul otomatis di sini (atau tempel teks/JSON soal secara manual)..." class="w-full p-3 rounded-xl border border-slate-200 text-xs font-mono focus:ring-2 focus:ring-indigo-500 focus:outline-none"></textarea>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2">
          <button onclick="App.runRedundancyCheck()" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700">
            1. Ekstrak &amp; Cek Redundansi ke Database
          </button>
          <button id="imp-submit-btn" onclick="App.submitCheckedImportQuestions()" disabled class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed">
            2. Kirim Soal Baru ke Antrean Staging
          </button>
        </div>

        <div id="imp-results" class="space-y-3"></div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  syncImportKategori() {
    const tahap = document.getElementById('imp-tahap')?.value || 'SKD';
    const sel = document.getElementById('imp-kategori');
    if (!sel) return;
    const opts = tahap === 'SKD'
      ? ['TWK', 'TIU', 'TKP']
      : ['Pranata Komputer', 'Analis Kebijakan', 'Auditor', 'Tenaga Kesehatan', 'Guru / Pendidik', 'Analis Hukum'];
    sel.innerHTML = opts.map(o => `<option value="${this.escapeHtml(o)}">${this.escapeHtml(o)}</option>`).join('');
  },

  mapCloudItemsToImportFormat(items = []) {
    return items.map((it) => {
      const kat = String(it.kategori || 'TWK').toUpperCase();
      const opts = [
        { id: 'a', text: String(it.opsi_a || '').trim() },
        { id: 'b', text: String(it.opsi_b || '').trim() },
        { id: 'c', text: String(it.opsi_c || '').trim() },
        { id: 'd', text: String(it.opsi_d || '').trim() },
        { id: 'e', text: String(it.opsi_e || '').trim() }
      ];
      let kunciObj;
      if (kat === 'TKP' && it.bobot_tkp && typeof it.bobot_tkp === 'object') {
        kunciObj = {
          a: Number(it.bobot_tkp.A ?? it.bobot_tkp.a ?? 1),
          b: Number(it.bobot_tkp.B ?? it.bobot_tkp.b ?? 2),
          c: Number(it.bobot_tkp.C ?? it.bobot_tkp.c ?? 3),
          d: Number(it.bobot_tkp.D ?? it.bobot_tkp.d ?? 4),
          e: Number(it.bobot_tkp.E ?? it.bobot_tkp.e ?? 5)
        };
      } else {
        kunciObj = { kunci: String(it.kunci_jawaban || 'a').toLowerCase().slice(0, 1) || 'a' };
      }
      return {
        tahap: String(it.tahap || (kat === 'SKB' ? 'SKB' : 'SKD')).toUpperCase(),
        kategori: kat,
        sub_kategori: String(it.sub_kategori || 'Umum').trim() || 'Umum',
        kesulitan: 'Sedang',
        tahun_edisi: 2026,
        target_instansi: '',
        pertanyaan: String(it.pertanyaan || '').trim(),
        opsi_json: opts,
        kunci_atau_bobot_json: kunciObj,
        pembahasan: String(it.pembahasan || 'Diekstrak otomatis via Cloud OCR.').trim()
      };
    });
  },

  async handleImportFile(event) {
    const file = event.target?.files?.[0];
    if (!file) return;
    const statusEl = document.getElementById('imp-file-status');
    const textEl = document.getElementById('imp-raw-text');
    const rangeBar = document.getElementById('imp-pdf-range-bar');
    if (!statusEl || !textEl) return;

    const nameLower = file.name.toLowerCase();
    if (nameLower.endsWith('.json') || nameLower.endsWith('.txt')) {
      if (rangeBar) rangeBar.classList.add('hidden');
      this._cloudDoc = null;
      textEl.value = await file.text();
      statusEl.textContent = `Berhasil memuat ${file.name} (${textEl.value.length.toLocaleString('id-ID')} karakter). Klik tombol Cek Redundansi.`;
      return;
    }

    const isPdf = nameLower.endsWith('.pdf') || file.type === 'application/pdf';
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(nameLower);
    if (!isPdf && !isImage) {
      statusEl.textContent = 'Format file tidak didukung. Gunakan PDF, PNG, JPG, WEBP, JSON, atau TXT.';
      this.toast('Format file tidak didukung.', 'warn');
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      statusEl.textContent = 'Ukuran file melebihi batas 50 MB untuk Cloud OCR.';
      this.toast('Ukuran file maksimal 50 MB.', 'warn');
      return;
    }

    if (this.isDemo || !this.supabase) {
      statusEl.textContent = 'Cloud OCR membutuhkan koneksi Supabase Live.';
      this.toast('Cloud OCR hanya aktif pada mode Live Cloud.', 'warn');
      return;
    }

    if (!this.user) {
      statusEl.textContent = 'Silakan login terlebih dahulu untuk menggunakan Cloud Upload & OCR.';
      this.toast('Login dulu untuk memakai Cloud OCR.', 'warn');
      this.openAuthModal();
      return;
    }

    const mimeType = isPdf
      ? 'application/pdf'
      : (file.type || (nameLower.endsWith('.png') ? 'image/png' : nameLower.endsWith('.webp') ? 'image/webp' : 'image/jpeg'));

    this._cloudOcrCancelled = false;
    this._cloudDoc = null;
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    const storagePath = `${this.user.id}/${Date.now()}-${safeName}`;

    this.setImportOcrProgress(true, 22, `Mengunggah ${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB) ke Cloud Temp Storage...`);
    statusEl.textContent = `Mengunggah ${file.name} ke Cloud... (0% beban CPU perangkat kamu)`;

    try {
      const { error: upErr } = await this.supabase.storage
        .from('ocr-temp-uploads')
        .upload(storagePath, file, {
          contentType: mimeType,
          upsert: false
        });

      if (this._cloudOcrCancelled) return;
      if (upErr) {
        throw new Error(`Upload ke Cloud Storage gagal: ${upErr.message}`);
      }

      const startEl = document.getElementById('imp-page-start');
      const endEl = document.getElementById('imp-page-end');
      if (startEl) startEl.value = 1;
      if (endEl) endEl.value = isPdf ? 25 : 1;

      await this.processCloudOcrRange(1, isPdf ? 25 : 1, {
        storagePath,
        mimeType,
        fileName: file.name
      });
    } catch (err) {
      this.setImportOcrProgress(false);
      statusEl.textContent = 'Gagal Cloud Upload/OCR: ' + err.message;
      this.toast('Gagal memproses di Cloud.', 'warn');
    }
  },

  updateNextCloudBatchButton() {
    const btn = document.getElementById('imp-next-batch-btn');
    const endEl = document.getElementById('imp-page-end');
    const doc = this._cloudDoc;
    if (!btn || !endEl || !doc) return;
    const curEnd = Number(endEl.value || 1);
    const estTotal = Number(doc.estimatedTotalPages || 0);
    if (estTotal > 0 && curEnd >= estTotal) {
      btn.disabled = true;
      btn.classList.add('opacity-40', 'cursor-not-allowed');
      btn.textContent = 'Sudah Halaman Terakhir';
    } else {
      const nextStart = curEnd + 1;
      const nextEnd = estTotal > 0 ? Math.min(estTotal, nextStart + 24) : nextStart + 24;
      btn.disabled = false;
      btn.classList.remove('opacity-40', 'cursor-not-allowed');
      btn.textContent = `Lanjut Hal. ${nextStart}–${nextEnd} →`;
    }
  },

  async processNextCloudBatch() {
    const doc = this._cloudDoc;
    const startEl = document.getElementById('imp-page-start');
    const endEl = document.getElementById('imp-page-end');
    if (!doc || !startEl || !endEl) return;
    const nextStart = Number(endEl.value || 0) + 1;
    const estTotal = Number(doc.estimatedTotalPages || 0);
    const nextEnd = estTotal > 0 ? Math.min(estTotal, nextStart + 24) : nextStart + 24;
    startEl.value = nextStart;
    endEl.value = nextEnd;
    await this.processCloudOcrRange(nextStart, nextEnd);
  },

  async processCloudOcrRange(optStart = null, optEnd = null, initialUpload = null) {
    const statusEl = document.getElementById('imp-file-status');
    const textEl = document.getElementById('imp-raw-text');
    const rangeBar = document.getElementById('imp-pdf-range-bar');
    const metaLbl = document.getElementById('imp-pdf-meta-label');
    const startEl = document.getElementById('imp-page-start');
    const endEl = document.getElementById('imp-page-end');
    const appendMode = Boolean(document.getElementById('imp-append-mode')?.checked);
    if (!statusEl || !textEl) return;

    const doc = this._cloudDoc;
    if (!initialUpload && !doc?.fileUri) {
      this.toast('Unggah file PDF atau gambar terlebih dahulu.', 'warn');
      return;
    }

    const mimeType = initialUpload?.mimeType || doc.mimeType;
    const fileName = initialUpload?.fileName || doc.fileName;
    const isPdf = mimeType === 'application/pdf';
    const pStart = isPdf ? Math.max(1, Number(optStart ?? startEl?.value ?? 1)) : 1;
    const pEnd = isPdf ? Math.max(pStart, Math.min(pStart + 29, Number(optEnd ?? endEl?.value ?? (pStart + 24)))) : 1;
    if (startEl) startEl.value = pStart;
    if (endEl) endEl.value = pEnd;

    this._cloudOcrCancelled = false;
    const labelScope = isPdf ? `Hal. ${pStart}–${pEnd}` : 'Gambar';
    this.setImportOcrProgress(true, 62, `Cloud AI sedang membaca & OCR ${labelScope} (${fileName})...`);
    statusEl.textContent = `Server Cloud sedang membaca & melakukan OCR untuk ${labelScope}... Mohon tunggu beberapa detik.`;

    try {
      const { data, error } = await this.supabase.functions.invoke('cloud-ocr-import', {
        body: {
          storage_path: initialUpload?.storagePath || undefined,
          file_uri: initialUpload ? undefined : doc.fileUri,
          mime_type: mimeType,
          file_name: fileName,
          page_start: pStart,
          page_end: pEnd,
          tahap: document.getElementById('imp-tahap')?.value || 'SKD',
          kategori: document.getElementById('imp-kategori')?.value || 'TWK',
          sub_kategori: (document.getElementById('imp-subkat')?.value || 'Umum').trim() || 'Umum'
        }
      });

      if (this._cloudOcrCancelled) return;
      this.setImportOcrProgress(false);

      if (error) {
        let detail = error.message || 'Gagal memanggil Cloud OCR Edge Function.';
        try {
          if (error.context && typeof error.context.json === 'function') {
            const errJson = await error.context.json();
            if (errJson?.error) detail = errJson.error;
          }
        } catch (_) { /* ignore */ }
        statusEl.innerHTML = `<span class="text-rose-700 font-semibold">${this.escapeHtml(detail)}</span>`;
        this.toast('Cloud OCR gagal: ' + detail, 'warn');
        return;
      }

      if (!data?.ok) {
        const msg = data?.error || 'Cloud OCR tidak mengembalikan hasil.';
        statusEl.innerHTML = `<span class="text-rose-700 font-semibold">${this.escapeHtml(msg)}</span>`;
        this.toast(msg, 'warn');
        return;
      }

      this._cloudDoc = {
        fileUri: data.file_uri,
        mimeType: data.mime_type || mimeType,
        fileName,
        estimatedTotalPages: Number(data.estimated_total_pages || 0)
      };

      if (isPdf && rangeBar) {
        rangeBar.classList.remove('hidden');
        if (metaLbl) {
          const estStr = this._cloudDoc.estimatedTotalPages > 0
            ? `~${this._cloudDoc.estimatedTotalPages} hal`
            : 'PDF Cloud Aktif';
          metaLbl.textContent = `${fileName} (${estStr} • Cloud AI Siap Lanjut Tanpa Upload Ulang)`;
        }
        this.updateNextCloudBatchButton();
      } else if (rangeBar) {
        rangeBar.classList.add('hidden');
      }

      const mapped = this.mapCloudItemsToImportFormat(data.items || []);
      if (mapped.length === 0) {
        statusEl.textContent = `Cloud OCR selesai (${labelScope}): 0 soal lengkap ditemukan.${data.notes ? ' Catatan: ' + data.notes : ''} Coba geser ke rentang halaman berikutnya.`;
        this.toast('Tidak ada soal lengkap di rentang halaman ini.', 'info');
        return;
      }

      let combined = mapped;
      if (appendMode && textEl.value.trim().startsWith('[')) {
        try {
          const prev = JSON.parse(textEl.value.trim());
          if (Array.isArray(prev)) combined = [...prev, ...mapped];
        } catch (_) { /* ignore */ }
      }

      textEl.value = JSON.stringify(combined, null, 2);
      statusEl.textContent = `Cloud OCR sukses (${labelScope}): ${mapped.length} soal terstruktur berhasil diekstrak!${data.notes ? ' (' + data.notes + ')' : ''}`;
      this.toast(`Cloud OCR selesai! ${mapped.length} soal diekstrak — otomatis memeriksa redundansi...`, 'success');
      await this.runRedundancyCheck();
    } catch (err) {
      this.setImportOcrProgress(false);
      statusEl.textContent = 'Gagal menjalankan Cloud OCR: ' + err.message;
      this.toast('Gagal Cloud OCR: ' + err.message, 'warn');
    }
  },

  parseRawQuestionsInput(raw, defaults) {
    const trimmed = (raw || '').trim();
    if (!trimmed) return [];

    // Mode 1: JSON array langsung
    if (trimmed.startsWith('[')) {
      try {
        const arr = JSON.parse(trimmed);
        if (Array.isArray(arr)) {
          return arr.filter(x => x && x.pertanyaan && Array.isArray(x.opsi_json) && x.opsi_json.length === 5).map(x => ({
            tahap: (x.tahap || defaults.tahap || 'SKD').toUpperCase(),
            kategori: x.kategori || defaults.kategori || 'TWK',
            sub_kategori: x.sub_kategori || defaults.sub_kategori || 'Umum',
            kesulitan: x.kesulitan || 'Sedang',
            tahun_edisi: Number(x.tahun_edisi) || 2026,
            target_instansi: x.target_instansi || '',
            pertanyaan: String(x.pertanyaan).trim(),
            opsi_json: x.opsi_json,
            kunci_atau_bobot_json: x.kunci_atau_bobot_json || x.kunci_atau_bobot || { kunci: 'a' },
            pembahasan: String(x.pembahasan || 'Pembahasan dari kontribusi dokumen.').trim()
          }));
        }
      } catch (_) { /* lanjut parser teks */ }
    }

    // Mode 2: Teks bernomor (1. ... A. ... B. ... C. ... D. ... E. ... Kunci: X Pembahasan: ...)
    const normalized = trimmed.replace(/\r\n/g, '\n').replace(/\s+(?=[A-Ea-e][\.\)]\s)/g, '\n');
    const blocks = normalized.split(/(?:^|\n)(?:Soal\s+)?\d{1,3}[\.\)]\s+/i).filter(b => b.trim().length > 25);
    const items = [];

    for (const block of blocks) {
      const optRegex = /(?:^|\n)\s*([A-Ea-e])[\.\)]\s+([\s\S]*?)(?=(?:\n\s*[A-Ea-e][\.\)]\s+|\n\s*(?:Kunci|Jawaban|Pembahasan)\b|$))/gi;
      const opts = [];
      let firstOptIndex = -1;
      let m;
      while ((m = optRegex.exec(block)) !== null) {
        if (firstOptIndex === -1) firstOptIndex = m.index;
        const oid = m[1].toLowerCase();
        const otxt = m[2].replace(/\s+/g, ' ').trim();
        if (otxt && !opts.some(o => o.id === oid)) {
          opts.push({ id: oid, text: otxt });
        }
      }
      if (firstOptIndex < 15 || opts.length !== 5) continue;

      const pertanyaan = block.slice(0, firstOptIndex).replace(/\s+/g, ' ').trim();
      const keyMatch = block.match(/(?:Kunci(?:\s+Jawaban)?|Jawab(?:an)?)\s*[:\-]?\s*([A-Ea-e])\b/i);
      const expMatch = block.match(/Pembahasan\s*[:\-]?\s*([\s\S]+)$/i);
      const kunciHuruf = keyMatch ? keyMatch[1].toLowerCase() : 'a';
      const pembahasan = expMatch
        ? expMatch[1].replace(/\s+/g, ' ').trim()
        : `Kunci jawaban: ${kunciHuruf.toUpperCase()} (perlu lengkapi pembahasan saat review staging).`;

      let kunciObj;
      if (defaults.kategori === 'TKP') {
        const rest = ['a', 'b', 'c', 'd', 'e'].filter(x => x !== kunciHuruf);
        kunciObj = { [kunciHuruf]: 5, [rest[0]]: 4, [rest[1]]: 3, [rest[2]]: 2, [rest[3]]: 1 };
      } else {
        kunciObj = { kunci: kunciHuruf };
      }

      items.push({
        tahap: defaults.tahap,
        kategori: defaults.kategori,
        sub_kategori: defaults.sub_kategori,
        kesulitan: 'Sedang',
        tahun_edisi: 2026,
        target_instansi: '',
        pertanyaan,
        opsi_json: opts,
        kunci_atau_bobot_json: kunciObj,
        pembahasan
      });
    }
    return items.slice(0, 500);
  },

  async runRedundancyCheck() {
    const raw = document.getElementById('imp-raw-text')?.value || '';
    const defaults = {
      tahap: document.getElementById('imp-tahap')?.value || 'SKD',
      kategori: document.getElementById('imp-kategori')?.value || 'TWK',
      sub_kategori: (document.getElementById('imp-subkat')?.value || 'Umum').trim() || 'Umum'
    };
    const resEl = document.getElementById('imp-results');
    const submitBtn = document.getElementById('imp-submit-btn');
    if (!resEl) return;

    const parsed = this.parseRawQuestionsInput(raw, defaults);
    if (parsed.length === 0) {
      resEl.innerHTML = `<div class="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
        Tidak ditemukan butir soal lengkap (5 opsi A–E). Pastikan format soal memiliki nomor urut dan opsi <code>A.</code> sampai <code>E.</code>, atau gunakan format JSON array.
      </div>`;
      if (submitBtn) submitBtn.disabled = true;
      return;
    }

    resEl.innerHTML = `<div class="text-xs text-slate-500 py-3">Memeriksa redundansi ${parsed.length} soal terhadap Bank Soal &amp; Staging...</div>`;

    let checks = [];
    if (!this.isDemo && this.supabase) {
      // Auto-chunk per 50 soal agar pengecekan buku 100–500 soal tidak pernah timeout di Postgres
      const chunkSize = 50;
      for (let start = 0; start < parsed.length; start += chunkSize) {
        const slice = parsed.slice(start, start + chunkSize);
        if (parsed.length > chunkSize) {
          resEl.innerHTML = `<div class="text-xs text-slate-500 py-3">Memeriksa redundansi batch ${Math.min(start + chunkSize, parsed.length)}/${parsed.length} soal...</div>`;
        }
        const { data, error } = await this.supabase.rpc('check_question_redundancy', {
          p_texts: slice.map(it => it.pertanyaan)
        });
        if (error) {
          resEl.innerHTML = `<div class="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">Gagal cek redundansi: ${this.escapeHtml(error.message)}</div>`;
          return;
        }
        if (Array.isArray(data)) {
          checks.push(...data.map(row => ({ ...row, idx: Number(row.idx) + start })));
        }
      }
    } else {
      // Fallback cek redundansi lokal di Mode Demo
      const existingNorms = (window.DEMO_QUESTIONS || []).map(q => q.pertanyaan.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim());
      checks = parsed.map((it, idx) => {
        const n = it.pertanyaan.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').trim();
        const isExact = existingNorms.includes(n);
        return { idx, status: isExact ? 'DUPLICATE' : 'NEW', similarity: isExact ? 1 : 0, matched_in: isExact ? 'bank_soal' : null };
      });
    }

    this._importItems = parsed.map((it, idx) => {
      const c = checks.find(x => x.idx === idx) || { status: 'NEW', similarity: 0, matched_in: null };
      return { ...it, _check: c, _selected: c.status === 'NEW' };
    });

    const nNew = this._importItems.filter(x => x._check.status === 'NEW').length;
    const nSim = this._importItems.filter(x => x._check.status === 'SIMILAR').length;
    const nDup = this._importItems.filter(x => x._check.status === 'DUPLICATE').length;

    if (submitBtn) submitBtn.disabled = nNew === 0;

    resEl.innerHTML = `
      <div class="flex flex-wrap gap-2 text-xs font-bold">
        <span class="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800">Baru (Unik): ${nNew}</span>
        <span class="px-3 py-1 rounded-full bg-amber-100 text-amber-800">Mirip / Potensi Redundan: ${nSim}</span>
        <span class="px-3 py-1 rounded-full bg-rose-100 text-rose-800">Duplikat Persis: ${nDup}</span>
      </div>
      <div class="space-y-2 max-h-60 overflow-y-auto pr-1">
        ${this._importItems.map((it, i) => {
          const st = it._check.status;
          const badge = st === 'NEW'
            ? `<span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold text-[10px]">BARU</span>`
            : st === 'SIMILAR'
              ? `<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">MIRIP ${Math.round((it._check.similarity || 0) * 100)}% (${this.escapeHtml(it._check.matched_in || 'db')})</span>`
              : `<span class="px-2 py-0.5 rounded bg-rose-100 text-rose-700 font-bold text-[10px]">DUPLIKAT (${this.escapeHtml(it._check.matched_in || 'db')})</span>`;
          return `
            <label class="flex items-start gap-2.5 p-2.5 rounded-xl border ${st === 'NEW' ? 'border-emerald-200 bg-emerald-50/30' : 'border-slate-200 bg-slate-50/60'} text-xs cursor-pointer">
              <input type="checkbox" data-imp-idx="${i}" ${it._selected ? 'checked' : ''} ${st === 'DUPLICATE' ? 'disabled' : ''} onchange="App.toggleImportItem(${i}, this.checked)" class="mt-0.5 rounded" />
              <div class="flex-1 min-w-0">
                <div class="flex flex-wrap items-center gap-1.5 mb-0.5">
                  ${badge}
                  <span class="text-[11px] font-semibold text-slate-500">${this.escapeHtml(it.tahap)} &bull; ${this.escapeHtml(it.kategori)}</span>
                </div>
                <p class="text-slate-800 line-clamp-2">${this.escapeHtml(it.pertanyaan)}</p>
              </div>
            </label>
          `;
        }).join('')}
      </div>
    `;
  },

  toggleImportItem(idx, checked) {
    if (this._importItems?.[idx]) {
      this._importItems[idx]._selected = checked;
    }
    const anyChecked = (this._importItems || []).some(x => x._selected);
    const submitBtn = document.getElementById('imp-submit-btn');
    if (submitBtn) submitBtn.disabled = !anyChecked;
  },

  async submitCheckedImportQuestions() {
    const selected = (this._importItems || []).filter(x => x._selected);
    if (selected.length === 0) {
      this.toast('Pilih minimal 1 soal baru untuk dikirim.', 'warn');
      return;
    }

    if (this.isDemo) {
      this.toast(`Mode Demo: ${selected.length} soal baru siap dikirim saat terhubung ke Supabase Live.`, 'info');
      return;
    }

    if (!this.user) {
      this.toast('Silakan login terlebih dahulu untuk mengirim soal ke antrean staging.', 'warn');
      this.openAuthModal();
      return;
    }

    const payload = selected.map(({ _check, _selected, ...clean }) => clean);
    const { data, error } = await this.supabase.rpc('submit_user_questions_to_staging', { p_items: payload });
    if (error) {
      this.toast('Gagal mengirim ke staging: ' + error.message, 'warn');
      return;
    }

    this.toast(
      `Sukses! ${data?.inserted || 0} soal baru masuk antrean review question_staging (duplikat dilewati: ${data?.skipped_duplicate || 0}, sisa kuota hari ini: ${data?.daily_remaining ?? '-'}).`,
      'success'
    );

    const curEnd = Number(document.getElementById('imp-page-end')?.value || 0);
    const hasMoreCloudPages = this._cloudDoc?.mimeType === 'application/pdf'
      && (!this._cloudDoc.estimatedTotalPages || curEnd < this._cloudDoc.estimatedTotalPages);

    if (hasMoreCloudPages || this.isAdmin) {
      const resEl = document.getElementById('imp-results');
      const submitBtn = document.getElementById('imp-submit-btn');
      if (submitBtn) submitBtn.disabled = true;
      this._importItems = [];
      if (resEl) {
        resEl.innerHTML = `<div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <span><strong>Batch terkirim (${data?.inserted || 0} soal baru masuk staging)!</strong></span>
          <div class="flex flex-wrap items-center gap-2">
            ${hasMoreCloudPages ? `
              <button type="button" onclick="App.processNextCloudBatch()" class="px-3 py-1.5 rounded-lg bg-amber-200 hover:bg-amber-300 text-stone-950 font-bold">
                Lanjut +25 Hal Berikutnya &rarr;
              </button>
            ` : ''}
            ${this.isAdmin ? `
              <button type="button" onclick="App.closeImportModal(); App.navigate('admin');" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold">
                Buka Panel Kurasi Admin &rarr;
              </button>
            ` : ''}
          </div>
        </div>`;
      }
    } else {
      this.closeImportModal();
    }
  },

  // ==========================================================================
  // 6. PUSAT INFORMASI, FORMASI, SYARAT & REPOSITORI DOKUMEN CASN 2026/2027
  // ==========================================================================
  _infoTab: 'all',
  _infoQuery: '',

  setInfoTab(tab) {
    this._infoTab = tab || 'all';
    this.renderInfoHub();
  },

  filterInfoHub(val) {
    this._infoQuery = (val || '').trim();
    this.renderInfoHub(true);
  },

  openDrivePreviewModal(fileId, title) {
    document.getElementById('drive-preview-modal')?.remove();
    const safeId = String(fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeId) return;

    const previewUrl = `https://drive.google.com/file/d/${safeId}/preview`;
    const openUrl = `https://drive.google.com/file/d/${safeId}/view`;

    const modal = document.createElement('div');
    modal.id = 'drive-preview-modal';
    modal.className = 'fixed inset-0 z-50 bg-stone-950/80 backdrop-blur-xl flex items-center justify-center p-4';
    modal.innerHTML = `
      <div class="bezel-shell w-full max-w-5xl">
        <div class="bezel-core overflow-hidden flex flex-col h-[86dvh]">
          <div class="px-6 py-4 bg-stone-950 text-stone-100 flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0">
              <span class="text-[10px] uppercase tracking-[0.2em] text-amber-300 font-semibold block">Pratinjau Dokumen Resmi</span>
              <h3 class="text-sm sm:text-base font-bold truncate">${this.escapeHtml(title)}</h3>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <a href="${this.escapeHtml(openUrl)}" target="_blank" rel="noopener noreferrer"
                class="px-4 py-1.5 rounded-full bg-amber-200 text-stone-950 text-xs font-extrabold hover:bg-amber-100">
                Buka / Unduh Asli &nearr;
              </a>
              <button type="button" aria-label="Tutup pratinjau" onclick="document.getElementById('drive-preview-modal')?.remove()"
                class="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-stone-200 flex items-center justify-center font-bold">
                &times;
              </button>
            </div>
          </div>
          <iframe src="${this.escapeHtml(previewUrl)}" title="${this.escapeHtml(title)}" class="w-full flex-1 bg-stone-900" allow="autoplay"></iframe>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  },

  renderInfoHub(preserveFocus = false) {
    const root = document.getElementById('app-root');
    const hub = window.CASN_INFO_HUB;
    if (!root || !hub) return;

    const q = (this._infoQuery || '').toLowerCase();
    const tab = this._infoTab || 'all';
    const match = (...fields) => !q || fields.some(f => String(f || '').toLowerCase().includes(q));

    const formasiList = hub.formasiDocs.filter(d => match(d.instansi, d.kategori, d.badge));
    const jadwalList = hub.jadwal2026.filter(j => match(j.tahap, j.tanggal, j.fase));
    const berkasList = hub.syaratDanDokumen.filter(s => match(s.judul, s.jenis, s.ext));
    const repoList = hub.koleksiRepositori.filter(r => match(r.nama, r.isi));

    const tabs = [
      { id: 'all', label: 'Semua Informasi' },
      { id: 'formasi', label: `Formasi 2026 (${formasiList.length})` },
      { id: 'jadwal', label: `Jadwal Resmi (${jadwalList.length})` },
      { id: 'syarat', label: `Alur SSCASN & Berkas (${berkasList.length})` },
      { id: 'perpustakaan', label: `9 Repositori E-Book (${repoList.length})` }
    ];

    root.innerHTML = `
      <div class="fade-in space-y-10">
        <!-- Editorial Split Hero Banner -->
        <div class="bezel-shell">
          <div class="rounded-[calc(2rem-0.42rem)] bg-stone-950/90 ring-1 ring-amber-200/15 p-7 sm:p-11 text-stone-100">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
              <div class="lg:col-span-7 space-y-4">
                <span class="inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-[10px] uppercase tracking-[0.22em] font-semibold bg-amber-300/15 text-amber-200 ring-1 ring-amber-300/25">
                  Arsip Terkurasi CASN 2026/2027 &bull; Non-Soal
                </span>
                <h1 class="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.06]">
                  Pusat Formasi, <span class="font-editorial italic font-normal text-amber-200">Regulasi,</span> &amp; Dokumen Pemberkasan.
                </h1>
                <p class="text-xs sm:text-sm text-stone-300 leading-relaxed max-w-2xl">
                  Seluruh informasi di luar butir soal latihan—mulai dari rincian formasi instansi pusat TA 2026, jadwal resmi 27 tahapan BKN, panduan pembuatan akun SSCASN (Liveness &amp; MFA), surat lamaran/pernyataan, hingga kisi-kisi resmi SKD/SKB—dikelompokkan rapi di satu ruang baca.
                </p>
              </div>

              <div class="lg:col-span-5 grid grid-cols-2 gap-3 text-xs">
                <div class="p-4 rounded-2xl bg-white/[0.06] ring-1 ring-white/10">
                  <div class="text-[10px] uppercase tracking-[0.18em] text-amber-300 font-mono">Dasar Jadwal</div>
                  <div class="font-bold text-stone-100 mt-1 font-mono text-[11px]">${this.escapeHtml(hub.meta.nomorSuratBkn)}</div>
                  <div class="text-[11px] text-stone-400 mt-0.5">${this.escapeHtml(hub.meta.tanggalSuratBkn)}</div>
                </div>
                <div class="p-4 rounded-2xl bg-white/[0.06] ring-1 ring-white/10">
                  <div class="text-[10px] uppercase tracking-[0.18em] text-emerald-300 font-mono">Penetapan Formasi</div>
                  <div class="font-bold text-stone-100 mt-1 text-[11px]">${this.escapeHtml(hub.meta.kepmenFormasi)}</div>
                  <div class="text-[11px] text-stone-400 mt-0.5">24 Instansi Prioritas PHTC</div>
                </div>
              </div>
            </div>

            <!-- Filter Pills & Instant Search -->
            <div class="mt-8 pt-6 border-t border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div class="flex flex-wrap gap-1.5">
                ${tabs.map(t => `
                  <button type="button" onclick="App.setInfoTab('${t.id}')"
                    class="px-4 py-1.5 rounded-full text-xs font-semibold ${tab === t.id ? 'bg-amber-200 text-stone-950 font-bold' : 'bg-white/10 text-stone-300 hover:bg-white/15 hover:text-white'}">
                    ${this.escapeHtml(t.label)}
                  </button>
                `).join('')}
              </div>
              <div class="w-full md:w-72">
                <input id="info-search-input" type="search" value="${this.escapeHtml(this._infoQuery)}"
                  oninput="App.filterInfoHub(this.value)"
                  placeholder="Cari instansi, surat, jadwal, kisi-kisi..."
                  class="w-full px-4 py-2 rounded-full bg-white/10 ring-1 ring-white/15 text-xs text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-amber-300" />
              </div>
            </div>
          </div>
        </div>

        <!-- 1. RINCIAN FORMASI INSTANSI PUSAT 2026 -->
        ${(tab === 'all' || tab === 'formasi') ? `
          <section class="space-y-4 reveal-on-scroll is-visible">
            <div class="bezel-shell">
              <div class="bezel-core p-6 sm:p-8 space-y-6">
                <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <span class="text-[10px] uppercase tracking-[0.2em] font-bold text-indigo-700">Kelompok 01 &bull; Alokasi Kebutuhan ASN</span>
                    <h2 class="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">Dokumen Formasi Resmi Instansi TA 2026</h2>
                  </div>
                  <span class="text-xs font-mono text-slate-500">Prinsip Zero Growth kecuali Pendidikan, Kesehatan &amp; PHTC</span>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  ${formasiList.map(f => `
                    <div class="p-5 rounded-2xl bg-slate-50/90 border border-slate-200/80 flex flex-col justify-between gap-4 hover:-translate-y-0.5 transition-transform">
                      <div class="space-y-2">
                        <div class="flex items-center justify-between gap-2">
                          <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-100 text-indigo-900">${this.escapeHtml(f.badge)}</span>
                          <span class="text-[10px] font-mono text-slate-400">PDF RESMI</span>
                        </div>
                        <h3 class="font-extrabold text-sm text-slate-900 leading-snug">${this.escapeHtml(f.instansi)}</h3>
                        <p class="text-xs text-slate-600">${this.escapeHtml(f.kategori)}</p>
                      </div>
                      <div class="flex items-center gap-2 pt-1">
                        <button type="button" data-fid="${this.escapeHtml(f.fileId)}" data-ftitle="${this.escapeHtml(f.instansi)}"
                          onclick="App.openDrivePreviewModal(this.dataset.fid, this.dataset.ftitle)"
                          class="flex-1 py-2 px-3 rounded-full bg-indigo-700 text-white text-xs font-bold hover:bg-indigo-800">
                          Baca Dokumen
                        </button>
                        <a href="https://drive.google.com/file/d/${this.escapeHtml(f.fileId)}/view" target="_blank" rel="noopener noreferrer"
                          class="py-2 px-3 rounded-full border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                          GDrive &nearr;
                        </a>
                      </div>
                    </div>
                  `).join('')}
                </div>

                <!-- Daftar 24 Instansi Prioritas Lampiran Surat BKN -->
                <div class="p-5 rounded-2xl bg-stone-900 text-stone-100 space-y-3">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="text-xs font-bold text-amber-200">24 Instansi Pusat Lampiran Surat Dinas BKN (${this.escapeHtml(hub.meta.nomorSuratBkn)})</span>
                    <span class="text-[11px] font-mono text-stone-400">24 November 2026</span>
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    ${hub.instansiPrioritas2026.map(ins => `
                      <span class="px-3 py-1 rounded-full bg-white/10 text-[11px] text-stone-200">${this.escapeHtml(ins)}</span>
                    `).join('')}
                  </div>
                </div>
              </div>
            </div>
          </section>
        ` : ''}

        <!-- 2. JADWAL RESMI SELEKSI CPNS 2026-2027 -->
        ${(tab === 'all' || tab === 'jadwal') ? `
          <section class="space-y-4 reveal-on-scroll is-visible">
            <div class="bezel-shell">
              <div class="bezel-core p-6 sm:p-8 space-y-5">
                <div class="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <span class="text-[10px] uppercase tracking-[0.2em] font-bold text-amber-800">Kelompok 02 &bull; Linimasa Resmi BKN</span>
                    <h2 class="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">Jadwal Pengadaan CPNS TA 2026 &ndash; 2027</h2>
                  </div>
                  <button type="button" onclick="App.openDrivePreviewModal('1gyBHR21OIoG2hZ6zVeAl-0CCdxk1TEEG', 'Jadwal Resmi Seleksi CPNS TA 2026 (Surat BKN)')"
                    class="px-4 py-2 rounded-full bg-amber-100 text-amber-950 text-xs font-bold hover:bg-amber-200">
                    Lihat Surat Asli BKN &nearr;
                  </button>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                  ${jadwalList.map(j => `
                    <div class="p-4 rounded-2xl border ${j.highlight ? 'bg-emerald-50/80 border-emerald-300' : j.major ? 'bg-amber-50/80 border-amber-300' : 'bg-slate-50/80 border-slate-200'} flex items-start justify-between gap-3">
                      <div class="flex items-start gap-3">
                        <span class="w-7 h-7 rounded-full ${j.highlight ? 'bg-emerald-700 text-white' : 'bg-slate-200 text-slate-800'} font-mono text-xs font-bold flex items-center justify-center shrink-0">
                          ${String(j.no).padStart(2, '0')}
                        </span>
                        <div>
                          <div class="flex flex-wrap items-center gap-1.5">
                            <span class="text-xs font-extrabold text-slate-900">${this.escapeHtml(j.tahap)}</span>
                            ${j.highlight ? `<span class="px-2 py-0.5 rounded-full bg-emerald-700 text-white text-[9px] font-bold uppercase tracking-wider">Aktif Des 2026</span>` : ''}
                          </div>
                          <div class="text-xs font-mono text-slate-600 mt-1">${this.escapeHtml(j.tanggal)}</div>
                        </div>
                      </div>
                      <span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 shrink-0">${this.escapeHtml(j.fase)}</span>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>
          </section>
        ` : ''}

        <!-- 3. ALUR PENDAFTARAN SSCASN, SYARAT, SURAT LAMARAN & KISI-KISI -->
        ${(tab === 'all' || tab === 'syarat') ? `
          <section class="space-y-4 reveal-on-scroll is-visible">
            <div class="bezel-shell">
              <div class="bezel-core p-6 sm:p-8 space-y-6">
                <div>
                  <span class="text-[10px] uppercase tracking-[0.2em] font-bold text-indigo-700">Kelompok 03 &bull; Administrasi, Syarat &amp; Kisi-Kisi</span>
                  <h2 class="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">Alur Akun SSCASN v1.1 (MFA &amp; Liveness) + Template Berkas</h2>
                </div>

                <!-- 5 Langkah SSCASN -->
                <div class="grid grid-cols-1 md:grid-cols-5 gap-3">
                  ${hub.alurSscasn.map(s => `
                    <div class="p-4 rounded-2xl bg-stone-900 text-stone-100 space-y-2">
                      <span class="font-editorial italic text-3xl text-amber-300 leading-none">${this.escapeHtml(s.step)}</span>
                      <h3 class="text-xs font-extrabold text-white leading-snug">${this.escapeHtml(s.title)}</h3>
                      <p class="text-[11px] text-stone-300 leading-relaxed">${this.escapeHtml(s.desc)}</p>
                    </div>
                  `).join('')}
                </div>

                <!-- Daftar Berkas, Surat Lamaran, Pernyataan & Kisi-kisi -->
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  ${berkasList.map(b => `
                    <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                      <div class="min-w-0 space-y-1">
                        <div class="flex items-center gap-2">
                          <span class="px-2 py-0.5 rounded bg-indigo-900 text-amber-200 font-mono text-[10px] font-bold">${this.escapeHtml(b.ext)}</span>
                          <span class="text-[11px] font-semibold text-slate-500">${this.escapeHtml(b.jenis)}</span>
                        </div>
                        <h4 class="text-xs sm:text-sm font-bold text-slate-900 leading-snug">${this.escapeHtml(b.judul)}</h4>
                      </div>
                      <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" data-fid="${this.escapeHtml(b.fileId)}" data-ftitle="${this.escapeHtml(b.judul)}"
                          onclick="App.openDrivePreviewModal(this.dataset.fid, this.dataset.ftitle)"
                          class="px-3.5 py-1.5 rounded-full bg-indigo-700 text-white text-xs font-bold hover:bg-indigo-800">
                          Pratinjau
                        </button>
                        <a href="https://drive.google.com/uc?export=download&id=${this.escapeHtml(b.fileId)}" target="_blank" rel="noopener noreferrer"
                          class="px-3 py-1.5 rounded-full border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                          Unduh
                        </a>
                      </div>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>
          </section>
        ` : ''}

        <!-- 4. PERPUSTAKAAN 9 REPOSITORI GOOGLE DRIVE LENGKAP -->
        ${(tab === 'all' || tab === 'perpustakaan') ? `
          <section class="space-y-4 reveal-on-scroll is-visible">
            <div class="bezel-shell">
              <div class="bezel-core p-6 sm:p-8 space-y-5">
                <div class="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <span class="text-[10px] uppercase tracking-[0.2em] font-bold text-amber-800">Kelompok 04 &bull; Arsip Referensi Lengkap</span>
                    <h2 class="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">9 Repositori E-Book, Modul &amp; FR Terintegrasi</h2>
                  </div>
                  <span class="text-xs text-slate-500">Terhubung otomatis ke mesin panen soal harian AmbisinASN</span>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                  ${repoList.map(r => `
                    <a href="https://drive.google.com/drive/folders/${this.escapeHtml(r.folderId)}" target="_blank" rel="noopener noreferrer"
                      class="group p-5 rounded-2xl bg-slate-50 border border-slate-200 hover:bg-amber-50/50 hover:border-amber-300 flex flex-col justify-between gap-3">
                      <div class="space-y-1.5">
                        <h3 class="text-xs sm:text-sm font-extrabold text-slate-900 group-hover:text-indigo-800">${this.escapeHtml(r.nama)}</h3>
                        <p class="text-xs text-slate-600 leading-relaxed">${this.escapeHtml(r.isi)}</p>
                      </div>
                      <span class="text-[11px] font-bold text-indigo-700 inline-flex items-center gap-1">
                        Buka Folder Google Drive <span class="group-hover:translate-x-1 transition-transform">&nearr;</span>
                      </span>
                    </a>
                  `).join('')}
                </div>
              </div>
            </div>
          </section>
        ` : ''}
      </div>
    `;

    if (preserveFocus) {
      const inp = document.getElementById('info-search-input');
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    }
  },

  // ==========================================================================
  // 7. PANEL KURASI ADMIN (APPROVE, PUBLISH, REJECT & HAPUS QUESTION_STAGING)
  // ==========================================================================
  async renderAdminCuration() {
    const root = document.getElementById('app-root');
    if (!root) return;

    if (!this.user) {
      root.innerHTML = `
        <div class="bezel-shell max-w-2xl mx-auto">
          <div class="bezel-core p-8 text-center space-y-4">
            <h1 class="font-editorial italic text-3xl text-slate-900">Panel Kurasi Admin</h1>
            <p class="text-sm text-slate-600">Silakan login menggunakan akun Admin terdaftar untuk mengakses antrean kurasi soal.</p>
            <button onclick="App.openAuthModal()" class="px-5 py-2.5 rounded-full bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold">
              Login Akun Admin
            </button>
          </div>
        </div>
      `;
      return;
    }

    if (!this.isAdmin) {
      const ok = await this.checkAdminStatus();
      if (!ok) {
        root.innerHTML = `
          <div class="bezel-shell max-w-2xl mx-auto">
            <div class="bezel-core p-8 text-center space-y-4">
              <span class="inline-flex px-3 py-1 rounded-full bg-rose-100 text-rose-800 text-[11px] font-bold">Akses Terbatas</span>
              <h1 class="font-editorial italic text-3xl text-slate-900">Hanya untuk Akun Admin</h1>
              <p class="text-sm text-slate-600">
                Akun <strong>${this.escapeHtml(this.user.email || '')}</strong> tidak terdaftar sebagai kurator admin di <code>public.app_admins</code>.
              </p>
              <button onclick="App.navigate('bank')" class="px-5 py-2.5 rounded-full bg-slate-900 text-white text-xs font-bold">
                Kembali ke Bank Soal
              </button>
            </div>
          </div>
        `;
        return;
      }
    }

    root.innerHTML = `
      <div class="space-y-6 fade-in">
        <div class="bezel-shell">
          <div class="bezel-core p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div class="space-y-1.5">
              <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-extrabold uppercase tracking-[0.18em]">
                <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
                Kurator Terverifikasi &bull; ${this.escapeHtml(this.user.email || 'Admin')}
              </div>
              <h1 class="font-editorial italic text-3xl sm:text-4xl text-slate-900 leading-tight">Panel Kurasi Bank Soal</h1>
              <p class="text-xs sm:text-sm text-slate-600 max-w-2xl">
                Review hasil upload user (Cloud OCR) maupun crawler di <code>question_staging</code>. Klik <strong>Approve &amp; Publish</strong> agar soal langsung masuk ke <strong>Bank Soal Live</strong> dan siap dipakai latihan &amp; Simulasi CAT.
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2.5 shrink-0">
              <button id="admin-approve-all-btn" onclick="App.adminRunAction('APPROVE_ALL_PENDING_AND_PUBLISH')" class="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold shadow-sm">
                Approve &amp; Publish Semua PENDING
              </button>
              <button onclick="App.loadAdminStaging()" class="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold border border-slate-200">
                Muat Ulang
              </button>
            </div>
          </div>
        </div>

        <!-- Status Filter Pills -->
        <div id="admin-status-tabs" class="flex flex-wrap gap-2"></div>

        <!-- Batch Action Bar -->
        <div id="admin-batch-bar" class="hidden bg-white rounded-2xl p-4 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <label class="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer select-none">
            <input id="admin-select-all" type="checkbox" onchange="App.adminToggleSelectAll(this.checked)" class="rounded border-slate-300 text-indigo-600" />
            <span>Pilih Semua di Halaman Ini (<span id="admin-selected-count">0</span> terpilih)</span>
          </label>
          <div class="flex flex-wrap items-center gap-2">
            <button onclick="App.adminRunAction('APPROVE_AND_PUBLISH')" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">
              Approve &amp; Publish Terpilih
            </button>
            <button onclick="App.adminRunAction('REJECT')" class="px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold">
              Tolak (Reject)
            </button>
            <button onclick="App.adminRunAction('DELETE')" class="px-3.5 py-2 rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-800 text-xs font-bold">
              Hapus Permanen
            </button>
          </div>
        </div>

        <!-- Staging List -->
        <div id="admin-staging-list" class="space-y-4">
          <div class="bg-white rounded-2xl p-8 text-center text-xs text-slate-500">Memuat antrean kurasi dari Supabase...</div>
        </div>

        <!-- Pagination -->
        <div id="admin-pagination" class="flex items-center justify-between gap-3"></div>
      </div>
    `;

    await this.loadAdminStaging();
  },

  async loadAdminStaging() {
    const listEl = document.getElementById('admin-staging-list');
    const tabsEl = document.getElementById('admin-status-tabs');
    const batchBar = document.getElementById('admin-batch-bar');
    const approveAllBtn = document.getElementById('admin-approve-all-btn');
    const pagEl = document.getElementById('admin-pagination');
    if (!listEl || !this.supabase) return;

    listEl.innerHTML = `<div class="bg-white rounded-2xl p-8 text-center text-xs text-slate-500">Memuat data <code>${this.escapeHtml(this.adminState.status)}</code>...</div>`;
    this.adminState.selectedIds = new Set();

    const { data, error } = await this.supabase.rpc('admin_list_staging', {
      p_status: this.adminState.status,
      p_limit: this.adminState.limit,
      p_offset: this.adminState.offset
    });

    if (error) {
      listEl.innerHTML = `<div class="bg-rose-50 border border-rose-200 rounded-2xl p-5 text-xs text-rose-800 font-semibold">Gagal memuat antrean kurasi: ${this.escapeHtml(error.message)}</div>`;
      return;
    }

    const counts = data?.counts || {};
    const items = Array.isArray(data?.items) ? data.items : [];
    this.adminState.counts = counts;
    this.adminState.items = items;

    const pendingCount = Number(counts.PENDING || 0);
    if (approveAllBtn) {
      approveAllBtn.textContent = `Approve & Publish Semua PENDING (${pendingCount})`;
      approveAllBtn.disabled = pendingCount === 0;
      approveAllBtn.classList.toggle('opacity-50', pendingCount === 0);
      approveAllBtn.classList.toggle('cursor-not-allowed', pendingCount === 0);
    }

    const statusDefs = [
      { key: 'PENDING', label: 'Menunggu Kurasi (PENDING)', cls: 'amber' },
      { key: 'CONFLICT_KEY_EXPLANATION', label: 'Konflik Kunci', cls: 'rose' },
      { key: 'DUPLICATE_SUSPECT', label: 'Suspek Duplikat', cls: 'slate' },
      { key: 'REJECTED', label: 'Ditolak', cls: 'slate' },
      { key: 'SYNCED', label: 'Sudah Live (SYNCED)', cls: 'emerald' }
    ];

    if (tabsEl) {
      tabsEl.innerHTML = statusDefs.map((s) => {
        const active = this.adminState.status === s.key;
        const cnt = Number(counts[s.key] || 0);
        return `
          <button onclick="App.adminSelectStatus('${s.key}')" class="px-3.5 py-2 rounded-full text-xs font-bold border transition ${
            active
              ? 'bg-stone-950 text-amber-200 border-amber-300/40 shadow-sm'
              : 'bg-white/95 text-slate-700 border-slate-200 hover:bg-slate-100'
          }">
            ${this.escapeHtml(s.label)}
            <span class="ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono ${active ? 'bg-amber-300/20 text-amber-200' : 'bg-slate-100 text-slate-700'}">${cnt}</span>
          </button>
        `;
      }).join('');
    }

    const isActionable = this.adminState.status !== 'SYNCED' && items.length > 0;
    if (batchBar) {
      batchBar.classList.toggle('hidden', !isActionable);
      const selAll = document.getElementById('admin-select-all');
      if (selAll) selAll.checked = false;
      this.updateAdminSelectedCount();
    }

    if (items.length === 0) {
      listEl.innerHTML = `
        <div class="bg-white rounded-2xl p-10 text-center space-y-2 border border-slate-200">
          <p class="text-sm font-bold text-slate-800">Tidak ada antrean dengan status ${this.escapeHtml(this.adminState.status)}</p>
          <p class="text-xs text-slate-500">Semua soal pada kategori ini sudah bersih atau sudah dipublikasikan ke Bank Soal Live.</p>
        </div>
      `;
    } else {
      listEl.innerHTML = items.map((item) => {
        const opts = Array.isArray(item.opsi_json) ? item.opsi_json : [];
        const kb = item.kunci_atau_bobot_json || {};
        const kunciKey = String(kb.kunci || '').toLowerCase();
        const isTkp = String(item.kategori || '').toUpperCase() === 'TKP';
        const isUserUpload = String(item.source_url || '').startsWith('user-upload:');
        const createdStr = item.created_at ? new Date(item.created_at).toLocaleString('id-ID') : '-';

        return `
          <article class="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div class="flex items-start gap-2.5">
                ${this.adminState.status !== 'SYNCED' ? `
                  <input type="checkbox" data-admin-id="${this.escapeHtml(item.id)}" onchange="App.adminToggleSelect('${this.escapeHtml(item.id)}', this.checked)" class="mt-1 rounded border-slate-300 text-indigo-600" />
                ` : ''}
                <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span class="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-900 font-extrabold">${this.escapeHtml(item.tahap || 'SKD')}</span>
                  <span class="px-2 py-0.5 rounded-md bg-slate-900 text-amber-200 font-bold">${this.escapeHtml(item.kategori || '-')}</span>
                  <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">${this.escapeHtml(item.sub_kategori || 'Umum')}</span>
                  <span class="px-2 py-0.5 rounded-md ${isUserUpload ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900'} font-bold">
                    ${isUserUpload ? 'Upload User' : 'Crawler'}
                  </span>
                  <span class="text-slate-400 font-mono">${this.escapeHtml(createdStr)}</span>
                </div>
              </div>
              ${this.adminState.status !== 'SYNCED' ? `
                <div class="flex items-center gap-1.5 shrink-0">
                  <button onclick="App.adminRunAction('APPROVE_AND_PUBLISH', ['${this.escapeHtml(item.id)}'])" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold">
                    Approve &amp; Publish
                  </button>
                  <button onclick="App.adminRunAction('REJECT', ['${this.escapeHtml(item.id)}'])" class="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-950 text-[11px] font-bold">
                    Tolak
                  </button>
                  <button onclick="App.adminRunAction('DELETE', ['${this.escapeHtml(item.id)}'])" class="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold">
                    Hapus
                  </button>
                </div>
              ` : `
                <span class="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">LIVE DI BANK SOAL</span>
              `}
            </div>

            <p class="text-sm text-slate-900 font-medium leading-relaxed whitespace-pre-line">${this.escapeHtml(item.pertanyaan)}</p>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
              ${opts.map((o) => {
                const oid = String(o.id || '').toLowerCase();
                const isKey = !isTkp && oid === kunciKey;
                const tkpScore = isTkp ? (kb[oid] ?? kb[oid.toUpperCase()] ?? '-') : null;
                return `
                  <div class="px-3 py-2 rounded-xl border ${isKey ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold' : 'bg-slate-50 border-slate-200/80 text-slate-700'}">
                    <span class="font-mono font-bold uppercase mr-1.5">${this.escapeHtml(oid)}.</span>
                    <span>${this.escapeHtml(o.text)}</span>
                    ${isKey ? `<span class="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">KUNCI</span>` : ''}
                    ${isTkp ? `<span class="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-mono font-bold">Bobot ${this.escapeHtml(tkpScore)}</span>` : ''}
                  </div>
                `;
              }).join('')}
            </div>

            <div class="p-3 rounded-xl bg-amber-50/70 border border-amber-200/70 text-xs text-slate-700 leading-relaxed">
              <strong class="text-amber-950">Pembahasan:</strong> ${this.escapeHtml(item.pembahasan || '-')}
            </div>
          </article>
        `;
      }).join('');
    }

    if (pagEl) {
      const totalForStatus = Number(counts[this.adminState.status] || 0);
      const hasPrev = this.adminState.offset > 0;
      const hasNext = this.adminState.offset + this.adminState.limit < totalForStatus;
      pagEl.innerHTML = `
        <span class="text-xs text-stone-200 font-mono">
          Menampilkan ${items.length === 0 ? 0 : this.adminState.offset + 1}–${this.adminState.offset + items.length} dari ${totalForStatus} soal
        </span>
        <div class="flex items-center gap-2">
          <button onclick="App.adminChangePage(-1)" ${!hasPrev ? 'disabled' : ''} class="px-3.5 py-1.5 rounded-xl bg-white text-slate-800 text-xs font-bold disabled:opacity-40">
            &larr; Sebelumnya
          </button>
          <button onclick="App.adminChangePage(1)" ${!hasNext ? 'disabled' : ''} class="px-3.5 py-1.5 rounded-xl bg-white text-slate-800 text-xs font-bold disabled:opacity-40">
            Berikutnya &rarr;
          </button>
        </div>
      `;
    }
  },

  adminSelectStatus(status) {
    this.adminState.status = status;
    this.adminState.offset = 0;
    this.loadAdminStaging();
  },

  adminChangePage(delta) {
    this.adminState.offset = Math.max(0, this.adminState.offset + delta * this.adminState.limit);
    this.loadAdminStaging();
  },

  adminToggleSelect(id, checked) {
    if (checked) this.adminState.selectedIds.add(id);
    else this.adminState.selectedIds.delete(id);
    this.updateAdminSelectedCount();
  },

  adminToggleSelectAll(checked) {
    this.adminState.selectedIds = new Set();
    document.querySelectorAll('[data-admin-id]').forEach((cb) => {
      cb.checked = checked;
      if (checked) this.adminState.selectedIds.add(cb.dataset.adminId);
    });
    this.updateAdminSelectedCount();
  },

  updateAdminSelectedCount() {
    const el = document.getElementById('admin-selected-count');
    if (el) el.textContent = String(this.adminState.selectedIds.size);
  },

  async adminRunAction(action, explicitIds = null) {
    if (!this.supabase || !this.isAdmin) return;
    const isAllPending = action === 'APPROVE_ALL_PENDING_AND_PUBLISH';
    const ids = explicitIds || Array.from(this.adminState.selectedIds);

    if (!isAllPending && ids.length === 0) {
      this.toast('Pilih minimal 1 soal terlebih dahulu.', 'warn');
      return;
    }

    if (action === 'DELETE' && !confirm(`Hapus permanen ${ids.length} soal dari antrean staging?`)) {
      return;
    }
    if (isAllPending && !confirm(`Approve & Publish SEMUA ${this.adminState.counts?.PENDING || 0} soal PENDING ke Bank Soal Live sekarang?`)) {
      return;
    }

    const { data, error } = await this.supabase.rpc('admin_review_staging', {
      p_ids: isAllPending ? null : ids,
      p_action: action
    });

    if (error) {
      this.toast('Aksi kurasi gagal: ' + error.message, 'warn');
      return;
    }

    if (action === 'APPROVE_AND_PUBLISH' || isAllPending) {
      this.toast(
        `Berhasil! +${data?.published || 0} soal resmi LIVE di Bank Soal (disetujui: ${data?.approved || 0}, dilewati: ${data?.skipped || 0}).`,
        'success'
      );
    } else if (action === 'REJECT') {
      this.toast(`${data?.rejected || 0} soal ditandai REJECTED.`, 'info');
    } else if (action === 'DELETE') {
      this.toast(`${data?.deleted || 0} soal dihapus permanen dari staging.`, 'info');
    }

    await this.loadAdminStaging();
  },

  recordLocalQuestionAttempt(q, res) {
    const qHist = JSON.parse(localStorage.getItem('cpns_demo_q_history') || '{}');
    qHist[q.id] = {
      tahap: q.tahap,
      kategori: q.kategori,
      sub_kategori: q.sub_kategori,
      skor: res.skor,
      is_correct: res.is_correct,
      updated_at: new Date().toISOString()
    };
    localStorage.setItem('cpns_demo_q_history', JSON.stringify(qHist));
  },

  recordLocalSession(result, durasiDetik) {
    const sessions = JSON.parse(localStorage.getItem('cpns_demo_sessions') || '[]');
    sessions.unshift({
      mode: 'SIMULASI',
      tahap: result.tahap || 'SKD',
      skor_twk: result.skor_twk,
      skor_tiu: result.skor_tiu,
      skor_tkp: result.skor_tkp,
      skor_skb: result.skor_skb,
      skor_total: result.skor_total,
      lolos_pg: result.lolos_pg,
      durasi_detik: durasiDetik,
      completed_at: new Date().toISOString()
    });
    localStorage.setItem('cpns_demo_sessions', JSON.stringify(sessions.slice(0, 12)));
  }
};

window.addEventListener('DOMContentLoaded', () => App.init());
