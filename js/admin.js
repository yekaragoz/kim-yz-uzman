/* ==========================================================================
   Local Hybrid Admin Panel Controller
   - Automatically uses Python local API (server.py) for permanent file writes
     when available, and seamlessly falls back to browser localStorage + Export
     when opened directly via file://
   ========================================================================== */
(function () {
  function isLocalEnvironment() {
    const proto = (window.location.protocol || "").toLowerCase();
    const host = (window.location.hostname || "").toLowerCase();
    if (proto === "file:") return true;
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  }

  if (window.__ADMIN_BLOCKED__ || !isLocalEnvironment()) {
    document.documentElement.classList.add("admin-blocked");
    const gate = document.getElementById("local-only-gate");
    if (gate) gate.classList.remove("hidden");
    return;
  }

  const LANGS = ["tr", "en", "de", "fr", "es", "it", "ru", "ar"];
  const TOPICS = ["dla", "dlb", "dm", "ops", "genai", "bil", "java", "isg", "met"];
  const LETTERS = ["A", "B", "C", "D"];

  const STORAGE_KEYS = {
    theme: "kyz_theme",
    adminConfig: "kyz_admin_config",
    adminQuestions: "kyz_admin_questions",
    bestXp: "kyz_best_xp",
    bestRankIdx: "kyz_best_rank_idx",
    gamesPlayed: "kyz_games_played",
    seen: "kyz_seen_ids",
    runHistory: "kyz_run_history",
    pinSession: "kyz_admin_unlocked"
  };

  const DEFAULT_CONFIG = {
    tierSeconds: { "1": 30, "2": 35, "3": 45, "4": 50, "5": 60 },
    audio: { master: 1.45, music: 0.62, sfx: 1.2 },
    safeLevels: [5, 10],
    doubleEnabled: true,
    doubleUnlockLevel: 10,
    defaultLang: "tr",
    defaultTheme: "dark",
    pinEnabled: true,
    adminPin: "2025",
    googleClientId: ""
  };

  const state = {
    serverMode: false,
    theme: "dark",
    questions: [],
    config: clone(DEFAULT_CONFIG),
    editingOriginalId: null,
    draftQuestion: null,
    editorLang: "tr",
    toastTimer: null
  };

  const $ = (id) => document.getElementById(id);

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(new RegExp('"', "g"), "&quot;");
  }

  function topicLabel(code) {
    const map = window.I18N.TRANSLATIONS.tr.topics;
    return map[code] || code.toUpperCase();
  }

  function showToast(msg, isError = false) {
    const el = $("admin-toast");
    el.textContent = msg;
    el.classList.remove("hidden", "error");
    if (isError) el.classList.add("error");
    if (state.toastTimer) window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => el.classList.add("hidden"), 3400);
  }

  /* ==================== THEME ==================== */
  function applyTheme(theme) {
    state.theme = theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = state.theme;
    try { localStorage.setItem(STORAGE_KEYS.theme, state.theme); } catch (_) {}
    const isLight = state.theme === "light";
    $("admin-theme-icon").textContent = isLight ? "🌙" : "☀️";
    $("admin-theme-label").textContent = isLight ? "Koyu" : "Aydınlık";
    $("btn-admin-theme").setAttribute("aria-pressed", String(isLight));
  }

  /* ==================== HYBRID STORAGE & API ==================== */
  function mergeConfig(fileCfg, localCfg) {
    const m = Object.assign(clone(DEFAULT_CONFIG), fileCfg || {}, localCfg || {});
    m.tierSeconds = Object.assign({}, DEFAULT_CONFIG.tierSeconds, (fileCfg && fileCfg.tierSeconds) || {}, (localCfg && localCfg.tierSeconds) || {});
    m.audio = Object.assign({}, DEFAULT_CONFIG.audio, (fileCfg && fileCfg.audio) || {}, (localCfg && localCfg.audio) || {});
    if (!Array.isArray(m.safeLevels) || m.safeLevels.length !== 2) m.safeLevels = [5, 10];
    return m;
  }

  async function detectServerAndLoad() {
    let serverOk = false;
    if (window.location.protocol.startsWith("http")) {
      try {
        const res = await fetch("/api/status", { cache: "no-store" });
        if (res.ok) {
          const info = await res.json();
          if (info && info.ok && info.mode === "server") {
            serverOk = true;
          }
        }
      } catch (_) {}
    }

    state.serverMode = serverOk;
    if (serverOk) {
      try {
        const res = await fetch("/api/data", { cache: "no-store" });
        const data = await res.json();
        if (data && data.ok) {
          state.questions = Array.isArray(data.questions) ? data.questions : [];
          state.config = mergeConfig(data.config, null);
          // Clear stale browser-only overrides so server files are the single source of truth
          try {
            localStorage.removeItem(STORAGE_KEYS.adminQuestions);
            localStorage.removeItem(STORAGE_KEYS.adminConfig);
          } catch (_) {}
        }
      } catch (_) {
        state.serverMode = false;
      }
    }

    if (!state.serverMode) {
      let localQ = null;
      let localCfg = null;
      try {
        const rq = localStorage.getItem(STORAGE_KEYS.adminQuestions);
        if (rq) localQ = JSON.parse(rq);
        const rc = localStorage.getItem(STORAGE_KEYS.adminConfig);
        if (rc) localCfg = JSON.parse(rc);
      } catch (_) {}

      state.questions = Array.isArray(localQ) && localQ.length
        ? localQ
        : clone(Array.isArray(window.QUESTION_BANK) ? window.QUESTION_BANK : []);
      state.config = mergeConfig(window.GAME_CONFIG, localCfg);
    }

    window.StudioAudio.applyConfig(state.config.audio);
    updateModeUI();
  }

  function updateModeUI() {
    const pill = $("storage-mode-pill");
    const banner = $("mode-banner-text");
    const kpiMode = $("kpi-mode");
    const resetLocalBtn = $("btn-reset-local-questions");

    if (state.serverMode) {
      pill.textContent = "🟢 Sunucu Bağlı (Kalıcı)";
      pill.classList.add("server-on");
      kpiMode.textContent = "Sunucu (Disk)";
      banner.textContent = "🟢 Yerel Python sunucusu (server.py) aktif — yaptığınız tüm soru ve ayar değişiklikleri doğrudan data/questions/*.json, js/questions.js ve js/config.js dosyalarına kalıcı olarak kaydedilir.";
      resetLocalBtn.classList.add("hidden");
    } else {
      pill.textContent = "🟡 Tarayıcı Modu";
      pill.classList.remove("server-on");
      kpiMode.textContent = "Tarayıcı";
      banner.textContent = "🟡 Sunucusuz tarayıcı modundasınız — değişiklikler anında bu tarayıcıdaki oyuna (localStorage) yansır. Dosyalara kalıcı yazmak için baslat.bat (python server.py) çalıştırabilir veya İstatistik & Yedekleme sekmesinden questions.js / config.js indirebilirsiniz.";
      let hasLocal = false;
      try { hasLocal = Boolean(localStorage.getItem(STORAGE_KEYS.adminQuestions)); } catch (_) {}
      resetLocalBtn.classList.toggle("hidden", !hasLocal);
    }
  }

  async function persistQuestions() {
    if (state.serverMode) {
      const res = await fetch("/api/questions/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questions: state.questions })
      });
      const payload = await res.json();
      if (!res.ok || !payload.ok) {
        const msg = (payload && payload.errors && payload.errors.join(" | ")) || "Kaydetme hatası";
        throw new Error(msg);
      }
      showToast(`✅ ${payload.count} soru dosyalara ve questions.js'e kalıcı kaydedildi!`);
    } else {
      localStorage.setItem(STORAGE_KEYS.adminQuestions, JSON.stringify(state.questions));
      updateModeUI();
      showToast("✅ Değişiklikler tarayıcıya kaydedildi (oyunda hemen geçerli)!");
    }
  }

  async function persistConfig() {
    window.StudioAudio.applyConfig(state.config.audio);
    if (state.serverMode) {
      const res = await fetch("/api/config/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: state.config })
      });
      const payload = await res.json();
      if (!res.ok || !payload.ok) {
        throw new Error("Ayarlar kaydedilemedi");
      }
      state.config = mergeConfig(payload.config, null);
      showToast("✅ Ayarlar js/config.js dosyasına kalıcı kaydedildi!");
    } else {
      localStorage.setItem(STORAGE_KEYS.adminConfig, JSON.stringify(state.config));
      showToast("✅ Ayarlar tarayıcıya kaydedildi (oyunda hemen geçerli)!");
    }
    syncLockButton();
  }

  /* ==================== PIN LOCK GATE ==================== */
  function syncLockButton() {
    $("btn-admin-lock").classList.toggle("hidden", !state.config.pinEnabled);
  }

  function checkPinGate() {
    syncLockButton();
    const gate = $("pin-gate");
    if (!state.config.pinEnabled) {
      gate.classList.add("hidden");
      return;
    }
    let unlocked = false;
    try { unlocked = sessionStorage.getItem(STORAGE_KEYS.pinSession) === "1"; } catch (_) {}
    gate.classList.toggle("hidden", unlocked);
    $("pin-hint").classList.toggle("hidden", state.config.adminPin !== "2025");
    if (!unlocked) {
      $("pin-input").value = "";
      $("pin-error").classList.add("hidden");
      window.setTimeout(() => $("pin-input").focus(), 50);
    }
  }

  /* ==================== TAB 1: QUESTION BANK RENDERING ==================== */
  function populateTopicSelects() {
    const filterSel = $("filter-topic");
    const edSel = $("ed-topic");
    filterSel.innerHTML = `<option value="all">Tüm Konular</option>`;
    edSel.innerHTML = "";
    TOPICS.forEach((code) => {
      const lbl = `${topicLabel(code)} (${code})`;
      filterSel.innerHTML += `<option value="${code}">${escapeHtml(lbl)}</option>`;
      edSel.innerHTML += `<option value="${code}">${escapeHtml(lbl)}</option>`;
    });
  }

  function renderQuestionsTable() {
    const qStr = ($("filter-search").value || "").trim().toLowerCase();
    const topicF = $("filter-topic").value;
    const tierF = $("filter-tier").value;
    const statusF = $("filter-status").value;
    const lang = $("filter-lang").value || "tr";

    const total = state.questions.length;
    const disabledCount = state.questions.filter((q) => q.disabled).length;
    $("kpi-total").textContent = String(total);
    $("kpi-active").textContent = String(total - disabledCount);
    $("kpi-disabled").textContent = String(disabledCount);

    const filtered = state.questions.filter((q) => {
      if (topicF !== "all" && q.topic !== topicF) return false;
      if (tierF !== "all" && String(q.tier) !== tierF) return false;
      if (statusF === "active" && q.disabled) return false;
      if (statusF === "disabled" && !q.disabled) return false;
      if (qStr) {
        const blk = q[lang] || q.tr || {};
        const hay = `${q.id} ${q.source} ${blk.q || ""} ${(blk.o || []).join(" ")}`.toLowerCase();
        if (!hay.includes(qStr)) return false;
      }
      return true;
    });

    $("table-count-label").textContent = `${filtered.length} / ${total} soru listeleniyor`;
    const tbody = $("questions-tbody");
    tbody.innerHTML = "";

    filtered.forEach((q) => {
      const blk = q[lang] || q.tr || { q: "", o: [] };
      const tr = document.createElement("tr");
      if (q.disabled) tr.classList.add("is-disabled");
      const stars = "★".repeat(q.tier) + "☆".repeat(5 - q.tier);

      tr.innerHTML = `
        <td class="td-id">${escapeHtml(q.id)}</td>
        <td><span class="topic-pill">${escapeHtml(topicLabel(q.topic))}</span></td>
        <td class="td-stars">${stars}</td>
        <td class="td-q" dir="${lang === "ar" ? "rtl" : "ltr"}">${escapeHtml(blk.q)}</td>
        <td><span class="td-ans">${LETTERS[q.answer] || "A"}</span></td>
        <td class="td-src">${escapeHtml(q.source)}</td>
        <td>
          <button type="button" class="status-toggle ${q.disabled ? "off" : ""}" data-action="toggle" data-id="${escapeHtml(q.id)}">
            ${q.disabled ? "Pasif" : "Aktif"}
          </button>
        </td>
        <td>
          <div class="row-actions">
            <button type="button" class="btn-row" data-action="edit" data-id="${escapeHtml(q.id)}" title="Düzenle">✏️</button>
            <button type="button" class="btn-row" data-action="dup" data-id="${escapeHtml(q.id)}" title="Kopyala">📋</button>
            <button type="button" class="btn-row del" data-action="del" data-id="${escapeHtml(q.id)}" title="Sil">🗑️</button>
          </div>
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  /* ==================== QUESTION EDITOR MODAL ==================== */
  function createEmptyQuestion(topic = "dla") {
    const nums = state.questions
      .filter((q) => q.topic === topic)
      .map((q) => {
        const m = String(q.id).match(/(\d+)$/);
        return m ? Number(m[1]) : 0;
      });
    const nextNum = (nums.length ? Math.max(...nums) : 0) + 1;
    const id = `${topic}-${String(nextNum).padStart(2, "0")}`;
    const q = { id, topic, tier: 1, answer: 0, source: "", disabled: false };
    LANGS.forEach((l) => {
      q[l] = { q: "", o: ["", "", "", ""], e: "", h: "" };
    });
    return q;
  }

  function isLangFilled(blk) {
    if (!blk) return false;
    return Boolean(
      blk.q && blk.q.trim() &&
      blk.e && blk.e.trim() &&
      blk.h && blk.h.trim() &&
      Array.isArray(blk.o) && blk.o.length === 4 &&
      blk.o.every((x) => x && x.trim())
    );
  }

  function saveEditorCurrentLangToDraft() {
    if (!state.draftQuestion) return;
    const l = state.editorLang;
    state.draftQuestion[l] = {
      q: $("ed-q").value.trim(),
      o: [$("ed-o0").value.trim(), $("ed-o1").value.trim(), $("ed-o2").value.trim(), $("ed-o3").value.trim()],
      e: $("ed-e").value.trim(),
      h: $("ed-h").value.trim()
    };
  }

  function renderEditorLangTabs() {
    const wrap = $("ed-lang-tabs");
    wrap.innerHTML = "";
    LANGS.forEach((l) => {
      const done = isLangFilled(state.draftQuestion[l]);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ed-lang-tab" + (l === state.editorLang ? " active" : "");
      btn.innerHTML = `<span class="ed-dot ${done ? "done" : ""}"></span><span>${l.toUpperCase()}</span>`;
      btn.addEventListener("click", () => {
        saveEditorCurrentLangToDraft();
        state.editorLang = l;
        loadEditorLangFields();
        renderEditorLangTabs();
      });
      wrap.appendChild(btn);
    });
  }

  function checkOptionParenWarnings() {
    for (let i = 0; i < 4; i++) {
      const val = $("ed-o" + i).value || "";
      const hasParen = /[()（）]/.test(val);
      $("warn-o" + i).classList.toggle("hidden", !hasParen);
    }
  }

  function loadEditorLangFields() {
    const l = state.editorLang;
    const blk = state.draftQuestion[l] || { q: "", o: ["", "", "", ""], e: "", h: "" };
    $("ed-cur-lang-lbl").textContent = l.toUpperCase();
    $("ed-lang-fields").dir = l === "ar" ? "rtl" : "ltr";
    $("ed-q").value = blk.q || "";
    for (let i = 0; i < 4; i++) {
      $("ed-o" + i).value = (blk.o && blk.o[i]) || "";
    }
    $("ed-e").value = blk.e || "";
    $("ed-h").value = blk.h || "";
    checkOptionParenWarnings();
  }

  function openEditor(questionObj, isNew = false) {
    state.editingOriginalId = isNew ? null : questionObj.id;
    state.draftQuestion = clone(questionObj);
    state.editorLang = "tr";

    $("editor-title").textContent = isNew ? "Yeni Soru Ekle" : `Soru Düzenle — ${questionObj.id}`;
    $("ed-id").value = state.draftQuestion.id || "";
    $("ed-topic").value = state.draftQuestion.topic || "dla";
    $("ed-tier").value = String(state.draftQuestion.tier || 1);
    $("ed-answer").value = String(state.draftQuestion.answer || 0);
    $("ed-source").value = state.draftQuestion.source || "";
    $("ed-active").checked = !state.draftQuestion.disabled;
    $("editor-errors").classList.add("hidden");

    loadEditorLangFields();
    renderEditorLangTabs();
    $("editor-modal").classList.remove("hidden");
  }

  function closeEditor() {
    $("editor-modal").classList.add("hidden");
    state.draftQuestion = null;
    state.editingOriginalId = null;
  }

  function validateQuestionClient(q) {
    const errs = [];
    if (!q.id || !q.id.trim()) errs.push("Soru ID boş olamaz.");
    if (!TOPICS.includes(q.topic)) errs.push("Geçersiz konu.");
    if (![1, 2, 3, 4, 5].includes(q.tier)) errs.push("Zorluk 1–5 arası olmalı.");
    if (![0, 1, 2, 3].includes(q.answer)) errs.push("Doğru cevap A–D arası olmalı.");
    if (!q.source || !q.source.trim()) errs.push("Kaynak adı boş olamaz.");

    const dup = state.questions.find((item) => item.id === q.id && item.id !== state.editingOriginalId);
    if (dup) errs.push(`"${q.id}" ID'si zaten başka bir soruda kullanılıyor.`);

    LANGS.forEach((l) => {
      const b = q[l];
      if (!isLangFilled(b)) {
        errs.push(`${l.toUpperCase()} dilinde eksik alanlar var (kolaylık için "TR → Boş Dillere Kopyala" kullanabilirsiniz).`);
        return;
      }
      const lower = b.o.map((x) => x.trim().toLowerCase());
      if (new Set(lower).size !== 4) {
        errs.push(`${l.toUpperCase()} seçeneklerinde tekrar eden şık var.`);
      }
      if (b.o.some((x) => /[()（）]/.test(x))) {
        errs.push(`${l.toUpperCase()} seçeneklerinde parantez ( ) kullanılamaz.`);
      }
    });
    return errs;
  }

  /* ==================== TAB 2: SETTINGS ==================== */
  function renderSettingsForm() {
    const c = state.config;
    for (let t = 1; t <= 5; t++) {
      $("cfg-t" + t).value = c.tierSeconds[String(t)] || 30;
    }
    $("cfg-aud-master").value = c.audio.master;
    $("val-master").textContent = Number(c.audio.master).toFixed(2);
    $("cfg-aud-music").value = c.audio.music;
    $("val-music").textContent = Number(c.audio.music).toFixed(2);
    $("cfg-aud-sfx").value = c.audio.sfx;
    $("val-sfx").textContent = Number(c.audio.sfx).toFixed(2);

    $("cfg-safe1").value = c.safeLevels[0];
    $("cfg-safe2").value = c.safeLevels[1];
    $("cfg-double-enabled").checked = Boolean(c.doubleEnabled);
    $("cfg-double-lvl").value = c.doubleUnlockLevel;

    $("cfg-default-lang").value = c.defaultLang || "tr";
    $("cfg-default-theme").value = c.defaultTheme || "dark";
    $("cfg-pin-enabled").checked = Boolean(c.pinEnabled);
    $("cfg-admin-pin").value = c.adminPin || "2025";
    if ($("cfg-google-client-id")) $("cfg-google-client-id").value = c.googleClientId || "";
  }

  function readSettingsForm() {
    const s1 = Math.max(1, Math.min(13, parseInt($("cfg-safe1").value, 10) || 5));
    const s2 = Math.max(s1 + 1, Math.min(14, parseInt($("cfg-safe2").value, 10) || 10));
    const pin = ($("cfg-admin-pin").value || "").trim();
    return {
      tierSeconds: {
        "1": Math.max(10, Math.min(180, parseInt($("cfg-t1").value, 10) || 30)),
        "2": Math.max(10, Math.min(180, parseInt($("cfg-t2").value, 10) || 35)),
        "3": Math.max(10, Math.min(180, parseInt($("cfg-t3").value, 10) || 45)),
        "4": Math.max(10, Math.min(180, parseInt($("cfg-t4").value, 10) || 50)),
        "5": Math.max(10, Math.min(180, parseInt($("cfg-t5").value, 10) || 60))
      },
      audio: {
        master: Number($("cfg-aud-master").value) || 1.45,
        music: Number($("cfg-aud-music").value) || 0.62,
        sfx: Number($("cfg-aud-sfx").value) || 1.2
      },
      safeLevels: [s1, s2],
      doubleEnabled: $("cfg-double-enabled").checked,
      doubleUnlockLevel: Math.max(1, Math.min(14, parseInt($("cfg-double-lvl").value, 10) || 10)),
      defaultLang: $("cfg-default-lang").value || "tr",
      defaultTheme: $("cfg-default-theme").value || "dark",
      pinEnabled: $("cfg-pin-enabled").checked,
      adminPin: pin.length >= 4 ? pin : "2025",
      googleClientId: ($("cfg-google-client-id") ? $("cfg-google-client-id").value : "").trim()
    };
  }

  /* ==================== TAB 3: STATS & BACKUP ==================== */
  function renderStatsTab() {
    // 1. Topic Distribution Chart
    const topicCounts = {};
    TOPICS.forEach((t) => { topicCounts[t] = 0; });
    state.questions.forEach((q) => {
      if (!q.disabled) topicCounts[q.topic] = (topicCounts[q.topic] || 0) + 1;
    });
    const maxTopic = Math.max(1, ...Object.values(topicCounts));
    $("chart-topics").innerHTML = TOPICS.map((code) => {
      const cnt = topicCounts[code] || 0;
      const pct = Math.round((cnt / maxTopic) * 100);
      return `
        <div class="chart-row">
          <span>${escapeHtml(topicLabel(code))}</span>
          <div class="chart-track"><div class="chart-fill" style="width:${pct}%"></div></div>
          <span class="chart-val">${cnt}</span>
        </div>
      `;
    }).join("");

    // 2. Tier Distribution Chart
    const tierCounts = [0, 0, 0, 0, 0];
    state.questions.forEach((q) => {
      if (!q.disabled && q.tier >= 1 && q.tier <= 5) tierCounts[q.tier - 1]++;
    });
    const maxTier = Math.max(1, ...tierCounts);
    const tierNames = window.I18N.TRANSLATIONS.tr.tierNames;
    $("chart-tiers").innerHTML = tierCounts.map((cnt, idx) => {
      const pct = Math.round((cnt / maxTier) * 100);
      return `
        <div class="chart-row">
          <span>${idx + 1}. ${escapeHtml(tierNames[idx])} (${"★".repeat(idx + 1)})</span>
          <div class="chart-track"><div class="chart-fill" style="width:${pct}%"></div></div>
          <span class="chart-val">${cnt}</span>
        </div>
      `;
    }).join("");

    // 3. Player Career & Run History
    let bestXp = 0, bestRankIdx = -1, games = 0, seenArr = [], runs = [];
    try {
      bestXp = Number(localStorage.getItem(STORAGE_KEYS.bestXp) || 0);
      const bri = localStorage.getItem(STORAGE_KEYS.bestRankIdx);
      bestRankIdx = bri === null ? -1 : Number(bri);
      games = Number(localStorage.getItem(STORAGE_KEYS.gamesPlayed) || 0);
      seenArr = JSON.parse(localStorage.getItem(STORAGE_KEYS.seen) || "[]");
      runs = JSON.parse(localStorage.getItem(STORAGE_KEYS.runHistory) || "[]");
    } catch (_) {}

    const ranks = window.I18N.TRANSLATIONS.tr.ranks;
    $("st-best-xp").textContent = `${bestXp.toLocaleString("tr-TR")} XP`;
    $("st-best-rank").textContent = bestRankIdx >= 0 && ranks[bestRankIdx] ? ranks[bestRankIdx] : "Başlangıç Adayı";
    $("st-games").textContent = String(games);
    const activeTotal = state.questions.filter((q) => !q.disabled).length;
    const seenSet = new Set(Array.isArray(seenArr) ? seenArr : []);
    const seenActive = state.questions.filter((q) => !q.disabled && seenSet.has(q.id)).length;
    $("st-seen").textContent = `${seenActive} / ${activeTotal}`;

    const modes = window.I18N.TRANSLATIONS.tr.modes;
    const reasonLabels = { win: "👑 Büyük Zafer", walk: "🛡️ Çekildi", lose: "Yarışma Bitti" };
    const tbody = $("history-tbody");
    if (!Array.isArray(runs) || runs.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--text-muted)">Henüz tamamlanmış oyun kaydı yok.</td></tr>`;
    } else {
      tbody.innerHTML = runs.map((r) => {
        const dt = r.ts ? new Date(r.ts).toLocaleString("tr-TR") : "—";
        const modeName = (modes[r.mode] && modes[r.mode].name) || r.mode || "Tümü";
        return `
          <tr>
            <td>${escapeHtml(dt)}</td>
            <td>${escapeHtml(modeName)}</td>
            <td><strong>${r.correct || 0} / ${r.total || 15}</strong></td>
            <td style="color:var(--cyan);font-weight:800">${Number(r.xp || 0).toLocaleString("tr-TR")} XP</td>
            <td>${escapeHtml(r.rank || "—")}</td>
            <td>${escapeHtml(reasonLabels[r.reason] || r.reason || "—")}</td>
          </tr>
        `;
      }).join("");
    }
  }

  function downloadFile(filename, content, mime = "application/javascript;charset=utf-8") {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ==================== EVENTS ==================== */
  function bindEvents() {
    // Theme toggle
    $("btn-admin-theme").addEventListener("click", () => {
      applyTheme(state.theme === "light" ? "dark" : "light");
    });

    // PIN login & lock
    $("pin-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const val = ($("pin-input").value || "").trim();
      if (val === state.config.adminPin) {
        try { sessionStorage.setItem(STORAGE_KEYS.pinSession, "1"); } catch (_) {}
        $("pin-gate").classList.add("hidden");
        showToast("🔓 Admin Paneli kilidi açıldı.");
      } else {
        $("pin-error").classList.remove("hidden");
        $("pin-input").select();
      }
    });

    $("btn-admin-lock").addEventListener("click", () => {
      try { sessionStorage.removeItem(STORAGE_KEYS.pinSession); } catch (_) {}
      checkPinGate();
    });

    // Main tabs
    document.querySelectorAll(".admin-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.tab;
        document.querySelectorAll(".admin-tab").forEach((b) => {
          b.classList.toggle("active", b === btn);
          b.setAttribute("aria-selected", String(b === btn));
        });
        document.querySelectorAll(".admin-section").forEach((sec) => {
          sec.classList.toggle("active", sec.id === "tab-" + target);
        });
        if (target === "stats") renderStatsTab();
        if (target === "settings") renderSettingsForm();
      });
    });

    // Filters
    ["filter-search", "filter-topic", "filter-tier", "filter-status", "filter-lang"].forEach((id) => {
      $(id).addEventListener("input", renderQuestionsTable);
      $(id).addEventListener("change", renderQuestionsTable);
    });

    // New question
    $("btn-new-question").addEventListener("click", () => {
      const selectedTopic = $("filter-topic").value !== "all" ? $("filter-topic").value : "dla";
      openEditor(createEmptyQuestion(selectedTopic), true);
    });

    // Table actions delegation
    $("questions-tbody").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      const id = btn.dataset.id;
      const idx = state.questions.findIndex((q) => q.id === id);
      if (idx === -1) return;

      if (action === "edit") {
        openEditor(state.questions[idx], false);
      } else if (action === "dup") {
        const copy = clone(state.questions[idx]);
        copy.id = `${copy.id}-copy`;
        openEditor(copy, true);
      } else if (action === "toggle") {
        state.questions[idx].disabled = !state.questions[idx].disabled;
        try {
          await persistQuestions();
          renderQuestionsTable();
        } catch (err) {
          state.questions[idx].disabled = !state.questions[idx].disabled;
          showToast(err.message, true);
        }
      } else if (action === "del") {
        if (!window.confirm(`"${id}" sorusunu kalıcı olarak silmek istiyor musunuz?`)) return;
        const removed = state.questions.splice(idx, 1)[0];
        try {
          await persistQuestions();
          renderQuestionsTable();
        } catch (err) {
          state.questions.splice(idx, 0, removed);
          showToast(err.message, true);
        }
      }
    });

    // Reset browser-only question overrides
    $("btn-reset-local-questions").addEventListener("click", () => {
      if (!window.confirm("Tarayıcıdaki geçici soru değişikliklerini temizleyip varsayılan soru bankasına dönülsün mü?")) return;
      try { localStorage.removeItem(STORAGE_KEYS.adminQuestions); } catch (_) {}
      state.questions = clone(Array.isArray(window.QUESTION_BANK) ? window.QUESTION_BANK : []);
      updateModeUI();
      renderQuestionsTable();
      showToast("↺ Varsayılan soru bankası geri yüklendi.");
    });

    // Editor controls
    $("btn-close-editor").addEventListener("click", closeEditor);
    $("btn-cancel-editor").addEventListener("click", closeEditor);
    ["ed-o0", "ed-o1", "ed-o2", "ed-o3"].forEach((id) => {
      $(id).addEventListener("input", checkOptionParenWarnings);
    });

    $("btn-copy-tr-empty").addEventListener("click", () => {
      saveEditorCurrentLangToDraft();
      const trBlk = state.draftQuestion.tr;
      if (!isLangFilled(trBlk)) {
        showToast("Önce TR sekmesindeki soru, 4 şık, açıklama ve ipucunu doldurun.", true);
        return;
      }
      let filled = 0;
      LANGS.forEach((l) => {
        if (l !== "tr" && !isLangFilled(state.draftQuestion[l])) {
          state.draftQuestion[l] = clone(trBlk);
          filled++;
        }
      });
      renderEditorLangTabs();
      loadEditorLangFields();
      showToast(filled > 0 ? `⚡ TR içeriği ${filled} boş dile kopyalandı.` : "Tüm diller zaten dolu.");
    });

    $("editor-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      saveEditorCurrentLangToDraft();
      const q = clone(state.draftQuestion);
      q.id = $("ed-id").value.trim();
      q.topic = $("ed-topic").value;
      q.tier = parseInt($("ed-tier").value, 10);
      q.answer = parseInt($("ed-answer").value, 10);
      q.source = $("ed-source").value.trim();
      q.disabled = !$("ed-active").checked;

      const errs = validateQuestionClient(q);
      if (errs.length > 0) {
        const box = $("editor-errors");
        box.innerHTML = errs.map((x) => `• ${escapeHtml(x)}`).join("<br>");
        box.classList.remove("hidden");
        renderEditorLangTabs();
        return;
      }

      const prevSnapshot = clone(state.questions);
      if (state.editingOriginalId) {
        const idx = state.questions.findIndex((item) => item.id === state.editingOriginalId);
        if (idx !== -1) state.questions[idx] = q;
        else state.questions.push(q);
      } else {
        state.questions.unshift(q);
      }

      try {
        await persistQuestions();
        closeEditor();
        renderQuestionsTable();
      } catch (err) {
        state.questions = prevSnapshot;
        const box = $("editor-errors");
        box.textContent = err.message;
        box.classList.remove("hidden");
      }
    });

    // Audio slider live preview
    [["cfg-aud-master", "val-master"], ["cfg-aud-music", "val-music"], ["cfg-aud-sfx", "val-sfx"]].forEach(([id, lbl]) => {
      $(id).addEventListener("input", () => {
        $(lbl).textContent = Number($(id).value).toFixed(2);
        window.StudioAudio.applyConfig({
          master: Number($("cfg-aud-master").value),
          music: Number($("cfg-aud-music").value),
          sfx: Number($("cfg-aud-sfx").value)
        });
      });
    });

    $("btn-test-correct").addEventListener("click", () => {
      window.StudioAudio.setEnabled(true);
      window.StudioAudio.stopMusic();
      window.StudioAudio.playCorrect(true, false, 10);
    });

    $("btn-test-applause").addEventListener("click", () => {
      window.StudioAudio.setEnabled(true);
      window.StudioAudio.stopMusic();
      window.StudioAudio.playApplause(2);
    });

    // Save / Reset Settings
    $("btn-save-settings").addEventListener("click", async () => {
      state.config = readSettingsForm();
      try {
        await persistConfig();
        renderSettingsForm();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $("btn-reset-settings").addEventListener("click", async () => {
      if (!window.confirm("Tüm yarışma ayarları varsayılan değerlere sıfırlansın mı?")) return;
      state.config = clone(DEFAULT_CONFIG);
      try {
        await persistConfig();
        renderSettingsForm();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Stats resets
    $("btn-clear-seen").addEventListener("click", () => {
      if (!window.confirm("Keşfedilen soru geçmişi sıfırlansın mı?")) return;
      try { localStorage.removeItem(STORAGE_KEYS.seen); } catch (_) {}
      renderStatsTab();
      showToast("🔄 Keşfedilen sorular sıfırlandı.");
    });

    $("btn-clear-career").addEventListener("click", () => {
      if (!window.confirm("En yüksek skor, ünvan ve tüm oyun geçmişi silinsin mi?")) return;
      [STORAGE_KEYS.bestXp, STORAGE_KEYS.bestRankIdx, STORAGE_KEYS.gamesPlayed, STORAGE_KEYS.runHistory].forEach((k) => {
        try { localStorage.removeItem(k); } catch (_) {}
      });
      renderStatsTab();
      showToast("🗑️ Kariyer ve oyun geçmişi sıfırlandı.");
    });

    // Export / Import
    $("btn-export-questions-js").addEventListener("click", () => {
      const content = "/* Admin Paneli ile disari aktarildi */\nwindow.QUESTION_BANK = " +
        JSON.stringify(state.questions) + ";\n";
      downloadFile("questions.js", content);
      showToast("⬇️ questions.js indirildi (js/ klasörüne kopyalayabilirsiniz).");
    });

    $("btn-export-config-js").addEventListener("click", () => {
      const content = "/* Admin Paneli ile disari aktarildi */\nwindow.GAME_CONFIG = " +
        JSON.stringify(state.config, null, 2) + ";\n";
      downloadFile("config.js", content);
      showToast("⬇️ config.js indirildi (js/ klasörüne kopyalayabilirsiniz).");
    });

    $("btn-export-json").addEventListener("click", () => {
      const dump = {
        exportedAt: new Date().toISOString(),
        config: state.config,
        questions: state.questions
      };
      downloadFile("kim-yz-uzman-yedek.json", JSON.stringify(dump, null, 2), "application/json;charset=utf-8");
      showToast("⬇️ Tam JSON yedeği indirildi.");
    });

    $("input-import-json").addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const importedQ = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.questions) ? parsed.questions : null);
        const importedCfg = !Array.isArray(parsed) && parsed.config ? parsed.config : null;

        if (!importedQ && !importedCfg) {
          throw new Error("Geçerli soru dizisi veya yedek formatı bulunamadı.");
        }
        if (importedQ) {
          // Validate imported questions quickly
          for (const q of importedQ) {
            for (const l of LANGS) {
              if (!q[l] || !Array.isArray(q[l].o) || q[l].o.length !== 4) {
                throw new Error(`Eksik dil/şık yapısı: ${q.id} (${l})`);
              }
              if (q[l].o.some((x) => /[()（）]/.test(String(x)))) {
                throw new Error(`Seçeneklerde parantez tespit edildi: ${q.id} (${l})`);
              }
            }
          }
          state.questions = importedQ;
          await persistQuestions();
        }
        if (importedCfg) {
          state.config = mergeConfig(importedCfg, null);
          await persistConfig();
        }
        renderQuestionsTable();
        renderSettingsForm();
        renderStatsTab();
        showToast("✅ JSON yedeği başarıyla içe aktarıldı!");
      } catch (err) {
        showToast("İçe aktarma hatası: " + err.message, true);
      }
    });
  }

  /* ==================== INIT ==================== */
  async function init() {
    try {
      const savedTheme = localStorage.getItem(STORAGE_KEYS.theme);
      if (savedTheme === "light" || savedTheme === "dark") {
        state.theme = savedTheme;
      }
    } catch (_) {}
    applyTheme(state.theme);

    populateTopicSelects();
    bindEvents();
    await detectServerAndLoad();
    checkPinGate();
    renderQuestionsTable();
    renderSettingsForm();
    renderStatsTab();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
