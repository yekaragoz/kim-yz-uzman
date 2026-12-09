/* ==========================================================================
   Main Application & Millionaire Quiz Engine
   ========================================================================== */
(function () {
  const LETTERS = ["A", "B", "C", "D"];
  const RANK_ICONS = ["🌱", "⚙️", "💻", "📊", "🛡️", "🧩", "🧠", "🕸️", "🚀", "🏅", "🌐", "🔬", "💎", "👑", "🏆"];
  const TIER_SECONDS = { 1: 30, 2: 35, 3: 45, 4: 50, 5: 60 };
  const RING_CIRCUMFERENCE = 2 * Math.PI * 36; // r=36 -> 226.195

  const MODE_TOPICS = {
    all: ["dla", "dlb", "dm", "ops", "genai", "bil", "java", "isg", "met"],
    ai_dl: ["dla", "dlb", "genai"],
    dm: ["dm"],
    ops: ["ops"],
    extra: ["java", "bil", "isg", "met"]
  };

  const AI_CORE_TOPICS = new Set(["dla", "dlb", "dm", "ops", "genai"]);
  const AVATARS = ["🧠", "🤖", "🧬", "🚀", "🦉", "⚡", "👑", "🛸"];

  const STORAGE_KEYS = {
    lang: "kyz_lang",
    sound: "kyz_sound",
    musicStyle: "kyz_music_style",
    autoRead: "kyz_auto_read",
    audioMix: "kyz_audio_mix",
    playerProfile: "kyz_player_profile",
    wrongIds: "kyz_wrong_ids",
    theme: "kyz_theme",
    bestXp: "kyz_best_xp",
    bestRankIdx: "kyz_best_rank_idx",
    gamesPlayed: "kyz_games_played",
    seen: "kyz_seen_ids",
    adminConfig: "kyz_admin_config",
    adminQuestions: "kyz_admin_questions",
    runHistory: "kyz_run_history"
  };

  function getActiveConfig() {
    const defaults = {
      tierSeconds: { "1": 30, "2": 35, "3": 45, "4": 50, "5": 60 },
      audio: { master: 1.45, music: 0.62, sfx: 1.2 },
      safeLevels: [5, 10],
      doubleEnabled: true,
      doubleUnlockLevel: 10,
      defaultLang: "tr",
      defaultTheme: "dark"
    };
    const fileCfg = (window.GAME_CONFIG && typeof window.GAME_CONFIG === "object") ? window.GAME_CONFIG : {};
    let localCfg = {};
    if (isLocalEnvironment()) {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.adminConfig);
        if (raw) localCfg = JSON.parse(raw) || {};
      } catch (_) {}
    }

    const merged = Object.assign({}, defaults, fileCfg, localCfg);
    merged.tierSeconds = Object.assign({}, defaults.tierSeconds, fileCfg.tierSeconds || {}, localCfg.tierSeconds || {});
    merged.audio = Object.assign({}, defaults.audio, fileCfg.audio || {}, localCfg.audio || {});
    if (!Array.isArray(merged.safeLevels) || merged.safeLevels.length !== 2) {
      merged.safeLevels = defaults.safeLevels;
    }
    return merged;
  }

  const state = {
    lang: "tr",
    theme: "dark", // "dark" | "light"
    autoRead: true,
    player: { name: "", avatar: "🧠" },
    draftAvatar: "🧠",
    mode: "all",
    questionStartedAt: 0,
    screen: "home", // "home" | "quiz" | "result"
    deck: [],
    sparesByTier: { 1: [], 2: [], 3: [], 4: [], 5: [] },
    currentIndex: 0,
    phase: "idle", // "idle" | "answering" | "locking" | "revealed" | "finished"
    timerMax: 30,
    timeLeft: 30,
    timerId: null,
    eliminated: new Set(),
    jokers: { fifty: false, audience: false, ai: false, swap: false, double: false },
    doubleUnlocked: false,
    doubleJustUnlocked: false,
    doubleDipActive: false,
    doubleDipSecondChance: false,
    activeJokerView: null, // null | { type: "audience", votes } | { type: "ai", confidence, suggestedIdx } | { type: "swap" }
    lastOutcome: null, // null | { kind: "correct"|"wrong"|"timeout", chosenIdx }
    history: [], // [{ question, chosenIdx, correct }]
    modalAction: null,
    endReason: null // "win" | "walk" | "lose"
  };

  // DOM Cache
  const $ = (id) => document.getElementById(id);
  const el = {
    topbarLangWrap: $("topbar-lang-wrap"),
    btnLangMenu: $("btn-lang-menu"),
    topbarFlagSlot: $("topbar-flag-slot"),
    topbarLangDropdown: $("topbar-lang-dropdown"),
    btnHomeLangTab: $("btn-home-lang-tab"),
    homeFlagSlot: $("home-flag-slot"),
    homeLangCurrent: $("home-lang-current"),
    homeLangDrawer: $("home-lang-drawer"),
    homeLangGrid: $("home-lang-grid"),
    modeGrid: $("mode-grid"),
    btnBrandHome: $("btn-brand-home"),
    btnThemeToggle: $("btn-theme-toggle"),
    themeIcon: $("theme-icon"),
    themeLabel: $("theme-label"),
    linkAdmin: $("link-admin"),
    btnProfile: $("btn-profile"),
    topbarAvatar: $("topbar-avatar"),
    topbarPlayerName: $("topbar-player-name"),
    btnRules: $("btn-rules"),
    btnScores: $("btn-scores"),
    btnNotebook: $("btn-notebook"),
    notebookBadge: $("notebook-badge"),
    topbarMixerWrap: $("topbar-mixer-wrap"),
    btnMixer: $("btn-mixer"),
    mixerPopover: $("mixer-popover"),
    mixStyleFun: $("mix-style-fun"),
    mixStyleTension: $("mix-style-tension"),
    mixStyleCustom: $("mix-style-custom"),
    mixMaster: $("mix-master"),
    mixMusic: $("mix-music"),
    mixSfx: $("mix-sfx"),
    mixValMaster: $("mix-val-master"),
    mixValMusic: $("mix-val-music"),
    mixValSfx: $("mix-val-sfx"),
    mixAutoRead: $("mix-auto-read"),
    btnFullscreen: $("btn-fullscreen"),
    fullscreenIcon: $("fullscreen-icon"),
    btnSoundTop: $("btn-sound-top"),
    btnSoundHome: $("btn-sound-home"),
    soundLabelTop: $("sound-label-top"),
    soundLabelHome: $("sound-label-home"),
    btnMobileLadder: $("btn-mobile-ladder"),
    mobileLadderText: $("mobile-ladder-text"),
    screenHome: $("screen-home"),
    screenQuiz: $("screen-quiz"),
    screenResult: $("screen-result"),
    btnStartGame: $("btn-start-game"),
    btnMusicFun: $("btn-music-fun"),
    btnMusicTension: $("btn-music-tension"),
    lblMusicMp3: $("lbl-music-mp3"),
    mp3PickLabel: $("mp3-pick-label"),
    inputCustomMp3: $("input-custom-mp3"),
    btnClearMp3: $("btn-clear-mp3"),
    statBankCount: $("stat-bank-count"),
    statBestScore: $("stat-best-score"),
    careerBestRank: $("career-best-rank"),
    careerGames: $("career-games"),
    careerMasteryText: $("career-mastery-text"),
    careerMasteryBar: $("career-mastery-bar"),
    homeTopicsStrip: $("home-topics-strip"),
    qCounter: $("q-counter"),
    qTopicPill: $("q-topic-pill"),
    qTierLabel: $("q-tier-label"),
    qTierStars: $("q-tier-stars"),
    timerWidget: $("timer-widget"),
    timerRing: $("timer-ring"),
    timerValue: $("timer-value"),
    btnWalkAway: $("btn-walkaway"),
    btnQuitHome: $("btn-quit-home"),
    joker5050: $("joker-5050"),
    jokerAudience: $("joker-audience"),
    jokerAI: $("joker-ai"),
    jokerSwap: $("joker-swap"),
    jokerDouble: $("joker-double"),
    jokerPanel: $("joker-panel"),
    jokerPanelTitle: $("joker-panel-title"),
    jokerPanelBadge: $("joker-panel-badge"),
    jokerPanelBody: $("joker-panel-body"),
    questionText: $("question-text"),
    btnSpeakQuestion: $("btn-speak-question"),
    speakQuestionLabel: $("speak-question-label"),
    btnAutoRead: $("btn-auto-read"),
    autoReadLabel: $("auto-read-label"),
    optionsGrid: $("options-grid"),
    feedbackPanel: $("feedback-panel"),
    rankupBanner: $("rankup-banner"),
    rankupIcon: $("rankup-icon"),
    rankupBadge: $("rankup-badge"),
    rankupXp: $("rankup-xp"),
    rankupPlayerLine: $("rankup-player-line"),
    rankupTitle: $("rankup-title"),
    rankupMsg: $("rankup-msg"),
    rankupTelemetry: $("rankup-telemetry"),
    rankupNext: $("rankup-next"),
    rankupProgressFill: $("rankup-progress-fill"),
    feedbackStatus: $("feedback-status"),
    feedbackSource: $("feedback-source"),
    feedbackExplanation: $("feedback-explanation"),
    btnNextQuestion: $("btn-next-question"),
    btnNextLabel: $("btn-next-label"),
    ladderSidebar: $("ladder-sidebar"),
    ladderList: $("ladder-list"),
    ladderBackdrop: $("ladder-backdrop"),
    btnCloseLadder: $("btn-close-ladder"),
    resultShowcase: $("result-showcase"),
    resultOrb: $("result-orb"),
    resultKicker: $("result-kicker"),
    resultPlayerGreeting: $("result-player-greeting"),
    resultBannerLabel: $("result-banner-label"),
    resultGiantTitle: $("result-giant-title"),
    resultSubMessage: $("result-sub-message"),
    resultTelemetry: $("result-telemetry"),
    btnReplayResultAudio: $("btn-replay-result-audio"),
    replayAudioIcon: $("replay-audio-icon"),
    replayAudioLabel: $("replay-audio-label"),
    btnAnnounceTitleVoice: $("btn-announce-title-voice"),
    resultHeading: $("result-heading"),
    resScore: $("res-score"),
    resCorrect: $("res-correct"),
    resAccuracy: $("res-accuracy"),
    resJokers: $("res-jokers"),
    btnPlayAgain: $("btn-play-again"),
    btnResultHome: $("btn-result-home"),
    reviewList: $("review-list"),
    confirmModal: $("confirm-modal"),
    modalTitle: $("modal-title"),
    modalDesc: $("modal-desc"),
    modalCancel: $("modal-cancel"),
    modalConfirm: $("modal-confirm"),
    profileModal: $("profile-modal"),
    profileForm: $("profile-form"),
    profileNameInput: $("profile-name-input"),
    avatarGrid: $("avatar-grid"),
    rulesModal: $("rules-modal"),
    scoresModal: $("scores-modal"),
    scBestXp: $("sc-best-xp"),
    scBestRank: $("sc-best-rank"),
    scGames: $("sc-games"),
    scAvgAcc: $("sc-avg-acc"),
    scoresHistoryList: $("scores-history-list"),
    notebookModal: $("notebook-modal"),
    btnPracticeWrong: $("btn-practice-wrong"),
    btnPracticeWrongLbl: $("btn-practice-wrong-lbl"),
    btnClearWrong: $("btn-clear-wrong"),
    notebookList: $("notebook-list")
  };

  /* ==================== HELPERS ==================== */
  function isLocalEnvironment() {
    const proto = (window.location.protocol || "").toLowerCase();
    const host = (window.location.hostname || "").toLowerCase();
    if (proto === "file:") return true;
    return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
  }

  function getBank() {
    let list = Array.isArray(window.QUESTION_BANK) ? window.QUESTION_BANK : [];
    if (isLocalEnvironment()) {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.adminQuestions);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            list = parsed;
          }
        }
      } catch (_) {}
    }
    return list.filter((q) => q && !q.disabled);
  }

  function t(key, vars) {
    return window.I18N.get(state.lang, key, vars);
  }

  function formatNumber(n) {
    try {
      return Number(n).toLocaleString(state.lang === "ar" ? "ar-EG" : state.lang);
    } catch (_) {
      return String(n);
    }
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function loadSeenIds() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.seen);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveSeenIds(set) {
    try {
      const arr = Array.from(set).slice(-400);
      localStorage.setItem(STORAGE_KEYS.seen, JSON.stringify(arr));
    } catch (_) {}
  }

  function getBestXp() {
    try {
      return Number(localStorage.getItem(STORAGE_KEYS.bestXp) || 0);
    } catch (_) {
      return 0;
    }
  }

  function saveBestXp(xp) {
    if (xp > getBestXp()) {
      try {
        localStorage.setItem(STORAGE_KEYS.bestXp, String(xp));
      } catch (_) {}
    }
  }

  function getBestRankIdx() {
    try {
      const v = localStorage.getItem(STORAGE_KEYS.bestRankIdx);
      return v === null ? -1 : Number(v);
    } catch (_) {
      return -1;
    }
  }

  function saveBestRankIdx(idx) {
    if (idx > getBestRankIdx()) {
      try {
        localStorage.setItem(STORAGE_KEYS.bestRankIdx, String(idx));
      } catch (_) {}
    }
  }

  function getGamesPlayed() {
    try {
      return Number(localStorage.getItem(STORAGE_KEYS.gamesPlayed) || 0);
    } catch (_) {
      return 0;
    }
  }

  function incrementGamesPlayed() {
    try {
      localStorage.setItem(STORAGE_KEYS.gamesPlayed, String(getGamesPlayed() + 1));
    } catch (_) {}
  }

  function recordRunHistory(entry) {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.runHistory);
      const list = raw ? JSON.parse(raw) : [];
      const arr = Array.isArray(list) ? list : [];
      arr.unshift(entry);
      localStorage.setItem(STORAGE_KEYS.runHistory, JSON.stringify(arr.slice(0, 25)));
    } catch (_) {}
  }

  function getSafeLevels() {
    return getActiveConfig().safeLevels;
  }

  function getSafeXp(correctCount) {
    const safe = getSafeLevels();
    let secured = 0;
    for (const lvl of safe) {
      if (correctCount >= lvl) {
        secured = window.I18N.LEVEL_XP[lvl - 1];
      }
    }
    return secured;
  }

  function getSafeLevelIndex(correctCount) {
    let lvlIdx = -1;
    for (const lvl of getSafeLevels()) {
      if (correctCount >= lvl) lvlIdx = lvl - 1;
    }
    return lvlIdx;
  }

  /* ==================== PLAYER PROFILE & MISTAKES NOTEBOOK ==================== */
  function getDisplayPlayerName() {
    const clean = (state.player.name || "").trim();
    return clean || t("defaultPlayerName");
  }

  function loadPlayerProfile() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.playerProfile);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          state.player.name = typeof parsed.name === "string" ? parsed.name.slice(0, 24) : "";
          if (AVATARS.includes(parsed.avatar)) state.player.avatar = parsed.avatar;
        }
      }
    } catch (_) {}
  }

  function savePlayerProfile(name, avatar) {
    state.player.name = String(name || "").trim().slice(0, 24);
    state.player.avatar = AVATARS.includes(avatar) ? avatar : "🧠";
    try {
      localStorage.setItem(STORAGE_KEYS.playerProfile, JSON.stringify(state.player));
    } catch (_) {}
    syncProfileUI();
  }

  function syncProfileUI() {
    if (el.topbarAvatar) el.topbarAvatar.textContent = state.player.avatar;
    if (el.topbarPlayerName) el.topbarPlayerName.textContent = getDisplayPlayerName();
  }

  function loadWrongIds() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.wrongIds);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveWrongIds(ids) {
    try {
      localStorage.setItem(STORAGE_KEYS.wrongIds, JSON.stringify(Array.from(new Set(ids))));
    } catch (_) {}
    syncNotebookBadge();
  }

  function recordWrongQuestionId(qid) {
    const arr = loadWrongIds().filter((id) => id !== qid);
    arr.unshift(qid);
    saveWrongIds(arr);
  }

  function clearWrongQuestionId(qid) {
    const arr = loadWrongIds().filter((id) => id !== qid);
    saveWrongIds(arr);
  }

  function syncNotebookBadge() {
    if (!el.notebookBadge) return;
    const bankIds = new Set(getBank().map((q) => q.id));
    const count = loadWrongIds().filter((id) => bankIds.has(id)).length;
    el.notebookBadge.textContent = String(count);
    el.notebookBadge.classList.toggle("hidden", count === 0);
  }

  /* ==================== DECK BUILDER ==================== */
  function buildQuizDeck(mode) {
    const bank = getBank();

    if (mode === "wrong") {
      const wrongIds = new Set(loadWrongIds());
      const wrongPool = shuffle(bank.filter((q) => wrongIds.has(q.id)))
        .sort((a, b) => a.tier - b.tier)
        .slice(0, 15);
      return {
        deck: wrongPool,
        sparesByTier: { 1: [], 2: [], 3: [], 4: [], 5: [] }
      };
    }

    const allowedTopics = new Set(MODE_TOPICS[mode] || MODE_TOPICS.all);
    const pool = bank.filter((q) => allowedTopics.has(q.topic));
    const seen = loadSeenIds();

    const deck = [];
    const sparesByTier = { 1: [], 2: [], 3: [], 4: [], 5: [] };

    for (let tier = 1; tier <= 5; tier++) {
      const tierPool = pool.filter((q) => q.tier === tier);
      const unseen = shuffle(tierPool.filter((q) => !seen.has(q.id)));
      const alreadySeen = shuffle(tierPool.filter((q) => seen.has(q.id)));
      const ordered = [...unseen, ...alreadySeen];

      let chosen = [];
      if (mode === "all") {
        // Ensure AI/Data Science leads (~2 per tier) while mixing in extra courses (~1 per tier)
        const aiCore = ordered.filter((q) => AI_CORE_TOPICS.has(q.topic));
        const extra = ordered.filter((q) => !AI_CORE_TOPICS.has(q.topic));
        const pickedIds = new Set();

        const pickDistinct = (list, count) => {
          const usedTopics = new Set(chosen.map((c) => c.topic));
          for (const item of list) {
            if (chosen.length >= 3 || count <= 0) break;
            if (!pickedIds.has(item.id) && !usedTopics.has(item.topic)) {
              chosen.push(item);
              pickedIds.add(item.id);
              usedTopics.add(item.topic);
              count--;
            }
          }
          for (const item of list) {
            if (chosen.length >= 3 || count <= 0) break;
            if (!pickedIds.has(item.id)) {
              chosen.push(item);
              pickedIds.add(item.id);
              count--;
            }
          }
        };

        pickDistinct(aiCore, 2);
        pickDistinct(extra, 1);
        pickDistinct(ordered, 3 - chosen.length);
        chosen = shuffle(chosen);
      } else {
        chosen = ordered.slice(0, 3);
      }

      const chosenIds = new Set(chosen.map((q) => q.id));
      deck.push(...chosen);
      sparesByTier[tier] = ordered.filter((q) => !chosenIds.has(q.id));
    }

    // Fallback: if a custom pool had fewer than 15 items, fill remaining from spares
    if (deck.length < 15) {
      const allSpares = Object.values(sparesByTier).flat();
      while (deck.length < 15 && allSpares.length) {
        deck.push(allSpares.shift());
      }
    }

    return { deck: deck.slice(0, 15), sparesByTier };
  }

  /* ==================== RENDERING: LANGUAGE & CHROME ==================== */
  function setTopbarLangMenuOpen(open) {
    if (!el.topbarLangDropdown || !el.btnLangMenu) return;
    el.topbarLangDropdown.classList.toggle("hidden", !open);
    el.btnLangMenu.setAttribute("aria-expanded", String(open));
  }

  function setHomeLangDrawerOpen(open) {
    if (!el.homeLangDrawer || !el.btnHomeLangTab) return;
    el.homeLangDrawer.classList.toggle("hidden", !open);
    el.btnHomeLangTab.setAttribute("aria-expanded", String(open));
  }

  function buildLanguageControls() {
    if (el.topbarLangDropdown) el.topbarLangDropdown.innerHTML = "";
    if (el.homeLangGrid) el.homeLangGrid.innerHTML = "";

    window.I18N.LANGUAGES.forEach((lang) => {
      const flagSvg = window.I18N.getFlagSvg(lang.code);

      // Topbar "Diller" dropdown menu item with flag
      if (el.topbarLangDropdown) {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "lang-dropdown-item";
        item.setAttribute("role", "menuitem");
        item.dataset.lang = lang.code;
        item.innerHTML = `
          <span class="lang-item-left">${flagSvg}<span>${lang.label}</span></span>
          <span class="lang-item-check" aria-hidden="true">✓</span>
        `;
        item.addEventListener("click", () => {
          window.StudioAudio.playClick();
          setLanguage(lang.code);
          setTopbarLangMenuOpen(false);
        });
        el.topbarLangDropdown.appendChild(item);
      }

      // Home screen collapsible "Diller" drawer card with flag
      if (el.homeLangGrid) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "home-lang-btn";
        card.dataset.lang = lang.code;
        card.innerHTML = `${flagSvg}<span>${lang.label}</span>`;
        card.addEventListener("click", () => {
          window.StudioAudio.playClick();
          setLanguage(lang.code);
          setHomeLangDrawerOpen(false);
        });
        el.homeLangGrid.appendChild(card);
      }
    });
  }

  function renderModeCards() {
    const bank = getBank();
    const modesMeta = t("modes");
    el.modeGrid.innerHTML = "";

    Object.keys(MODE_TOPICS).forEach((modeKey) => {
      const topics = new Set(MODE_TOPICS[modeKey]);
      const count = bank.filter((q) => topics.has(q.topic)).length;
      const meta = modesMeta[modeKey];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mode-card" + (state.mode === modeKey ? " active" : "");
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", state.mode === modeKey ? "true" : "false");
      btn.innerHTML = `
        <span class="mode-icon" aria-hidden="true">${meta.icon}</span>
        <span class="mode-name">${meta.name}</span>
        <span class="mode-count">${t("questionsSuffix", { n: count })}</span>
      `;
      btn.addEventListener("click", () => {
        window.StudioAudio.playClick();
        state.mode = modeKey;
        renderModeCards();
      });
      el.modeGrid.appendChild(btn);
    });
  }

  function syncSoundUI() {
    const on = window.StudioAudio.enabled;
    [el.btnSoundTop, el.btnSoundHome].forEach((btn) => {
      btn.classList.toggle("muted", !on);
      btn.setAttribute("aria-pressed", String(on));
    });
    el.soundLabelTop.textContent = t(on ? "soundOn" : "soundOff");
    el.soundLabelHome.textContent = t(on ? "musicAndSfxOn" : "musicAndSfxOff");
  }

  function applyTheme(theme) {
    state.theme = theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = state.theme;
    try {
      localStorage.setItem(STORAGE_KEYS.theme, state.theme);
    } catch (_) {}
    syncThemeUI();
  }

  function syncThemeUI() {
    const isLight = state.theme === "light";
    if (el.btnThemeToggle) {
      el.btnThemeToggle.setAttribute("aria-pressed", String(isLight));
    }
    if (el.themeIcon) {
      el.themeIcon.textContent = isLight ? "🌙" : "☀️";
    }
    if (el.themeLabel) {
      el.themeLabel.textContent = t(isLight ? "themeDark" : "themeLight");
    }
  }

  function applyStaticTranslations() {
    const meta = window.I18N.getLangMeta(state.lang);
    document.documentElement.lang = meta.code;
    document.documentElement.dir = meta.dir;
    document.title = t("gameTitle");

    document.querySelectorAll("[data-i18n]").forEach((node) => {
      const key = node.getAttribute("data-i18n");
      const val = t(key);
      if (typeof val === "string") node.textContent = val;
    });

    document.querySelectorAll("[data-i18n-title]").forEach((node) => {
      const key = node.getAttribute("data-i18n-title");
      const val = t(key);
      if (typeof val === "string") node.setAttribute("title", val);
    });

    // Active states on language buttons + current flag on "Diller" tabs
    document.querySelectorAll("[data-lang]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.lang === state.lang);
    });
    const flagSvg = window.I18N.getFlagSvg(meta.code);
    if (el.topbarFlagSlot) el.topbarFlagSlot.innerHTML = flagSvg;
    if (el.homeFlagSlot) el.homeFlagSlot.innerHTML = flagSvg;
    if (el.homeLangCurrent) el.homeLangCurrent.textContent = meta.label;

    syncSoundUI();
    syncThemeUI();
    syncProfileUI();
    syncNotebookBadge();
    syncVoiceUI();
    syncMusicStyleUI();
    syncMixerUI();
    renderModeCards();
    el.statBankCount.textContent = formatNumber(getBank().length);
    el.statBestScore.textContent = `${formatNumber(getBestXp())} XP`;
    renderHomeDetails();
  }

  function renderHomeDetails() {
    const bank = getBank();
    const ranks = t("ranks");
    const bestIdx = getBestRankIdx();
    if (el.careerBestRank) {
      el.careerBestRank.textContent = bestIdx >= 0 && ranks[bestIdx] ? ranks[bestIdx] : t("noRank");
    }
    if (el.careerGames) {
      el.careerGames.textContent = formatNumber(getGamesPlayed());
    }
    if (el.careerMasteryText && el.careerMasteryBar) {
      const seen = loadSeenIds();
      const total = bank.length;
      const explored = bank.filter((q) => seen.has(q.id)).length;
      const pct = total > 0 ? Math.min(100, Math.round((explored / total) * 100)) : 0;
      el.careerMasteryText.textContent = `${formatNumber(explored)} / ${formatNumber(total)}`;
      el.careerMasteryBar.style.width = `${pct}%`;
    }
    if (el.homeTopicsStrip) {
      const topicsMap = t("topics");
      const counts = {};
      bank.forEach((q) => { counts[q.topic] = (counts[q.topic] || 0) + 1; });
      el.homeTopicsStrip.innerHTML = "";
      MODE_TOPICS.all.forEach((topicKey) => {
        const chip = document.createElement("span");
        chip.className = "topic-chip-home";
        chip.innerHTML = `<span>${escapeHtml(topicsMap[topicKey] || topicKey)}</span><span class="topic-chip-count">${counts[topicKey] || 0}</span>`;
        el.homeTopicsStrip.appendChild(chip);
      });
    }
  }

  function syncMusicStyleUI() {
    const style = window.StudioAudio.musicStyle;
    const hasCustom = Boolean(window.StudioAudio.customTrackName);
    if (el.btnMusicFun) el.btnMusicFun.classList.toggle("active", style === "fun");
    if (el.btnMusicTension) el.btnMusicTension.classList.toggle("active", style === "tension");
    if (el.lblMusicMp3) el.lblMusicMp3.classList.toggle("active", style === "custom" && hasCustom);
    if (el.mp3PickLabel) {
      if (hasCustom) {
        const shortName = window.StudioAudio.customTrackName.replace(/\.[^.]+$/, "").slice(0, 18);
        el.mp3PickLabel.textContent = t("musicCustomLoaded", { name: shortName });
      } else {
        el.mp3PickLabel.textContent = t("musicUploadMp3");
      }
    }
    if (el.btnClearMp3) el.btnClearMp3.classList.toggle("hidden", !hasCustom);
    syncMixerUI();
  }

  function setMixerPopoverOpen(open) {
    if (!el.mixerPopover || !el.btnMixer) return;
    el.mixerPopover.classList.toggle("hidden", !open);
    el.btnMixer.setAttribute("aria-expanded", String(open));
    if (open) syncMixerUI();
  }

  function syncMixerUI() {
    const style = window.StudioAudio.musicStyle;
    const hasCustom = Boolean(window.StudioAudio.customTrackName);
    if (el.mixStyleFun) el.mixStyleFun.classList.toggle("active", style === "fun");
    if (el.mixStyleTension) el.mixStyleTension.classList.toggle("active", style === "tension");
    if (el.mixStyleCustom) {
      el.mixStyleCustom.classList.toggle("hidden", !hasCustom);
      el.mixStyleCustom.classList.toggle("active", style === "custom" && hasCustom);
    }
    if (el.mixMaster) el.mixMaster.value = String(window.StudioAudio.masterVol);
    if (el.mixMusic) el.mixMusic.value = String(window.StudioAudio.musicVol);
    if (el.mixSfx) el.mixSfx.value = String(window.StudioAudio.sfxVol);
    if (el.mixValMaster) el.mixValMaster.textContent = `${Math.round(window.StudioAudio.masterVol * 100)}%`;
    if (el.mixValMusic) el.mixValMusic.textContent = `${Math.round(window.StudioAudio.musicVol * 100)}%`;
    if (el.mixValSfx) el.mixValSfx.textContent = `${Math.round(window.StudioAudio.sfxVol * 100)}%`;
    if (el.mixAutoRead) el.mixAutoRead.checked = Boolean(state.autoRead);
  }

  function syncVoiceUI(isSpeaking = window.StudioAudio.speaking) {
    if (el.btnSpeakQuestion) {
      el.btnSpeakQuestion.classList.toggle("speaking", Boolean(isSpeaking));
      el.btnSpeakQuestion.setAttribute("aria-pressed", String(Boolean(isSpeaking)));
    }
    if (el.speakQuestionLabel) {
      el.speakQuestionLabel.textContent = t(isSpeaking ? "stopSpeaking" : "speakQuestion");
    }
    if (el.btnAutoRead) {
      el.btnAutoRead.classList.toggle("off", !state.autoRead);
      el.btnAutoRead.setAttribute("aria-pressed", String(state.autoRead));
    }
    if (el.autoReadLabel) {
      el.autoReadLabel.textContent = t(state.autoRead ? "autoReadOn" : "autoReadOff");
    }
  }

  function readCurrentQuestionAloud() {
    const q = state.deck[state.currentIndex];
    if (!q || !window.StudioAudio.enabled) return;
    const loc = q[state.lang] || q.tr;
    if (!loc || !loc.q) return;
    window.StudioAudio.speakQuestion(state.lang, loc.q, (speaking) => {
      syncVoiceUI(speaking);
    });
  }

  function setLanguage(code) {
    if (!window.I18N.TRANSLATIONS[code]) return;
    state.lang = code;
    try {
      localStorage.setItem(STORAGE_KEYS.lang, code);
    } catch (_) {}

    applyStaticTranslations();

    // Live-translate active screen without losing any progress!
    if (state.screen === "quiz") {
      renderLadder();
      renderCurrentQuestionTextOnly();
      if (state.activeJokerView) renderJokerPanel();
      if (state.lastOutcome) renderFeedbackPanel();
      if (state.phase === "answering" && state.autoRead && window.StudioAudio.enabled) {
        readCurrentQuestionAloud();
      }
    } else if (state.screen === "result") {
      renderResultScreen(false);
    }
  }

  function switchScreen(name) {
    state.screen = name;
    el.screenHome.classList.toggle("active", name === "home");
    el.screenQuiz.classList.toggle("active", name === "quiz");
    el.screenResult.classList.toggle("active", name === "result");
    el.btnMobileLadder.classList.toggle("hidden", name !== "quiz");
    closeMobileLadder();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ==================== LADDER / LEVEL TREE ==================== */
  function renderLadder() {
    const ranks = t("ranks");
    const xpList = window.I18N.LEVEL_XP;
    const total = state.deck.length || 15;
    el.ladderList.innerHTML = "";

    const safeLevels = getSafeLevels();
    for (let i = total - 1; i >= 0; i--) {
      const lvlNum = i + 1;
      const li = document.createElement("li");
      li.className = "ladder-step";

      const isSafe = safeLevels.includes(lvlNum);
      if (isSafe) li.classList.add("safe");
      if (lvlNum === total) li.classList.add("top-crown");

      const completedCount = state.history.filter((h) => h.correct).length;
      if (i < completedCount) {
        li.classList.add("passed");
      } else if (i === state.currentIndex && state.phase !== "finished") {
        li.classList.add("current");
      }

      const numDisplay = i < completedCount ? "✓" : String(lvlNum).padStart(2, "0");
      const badge = lvlNum === total ? "🏆 " : isSafe ? "🛡️ " : "";
      li.innerHTML = `
        <span class="ladder-num">${numDisplay}</span>
        <span class="ladder-rank" title="${ranks[i] || ""}">${badge}${ranks[i] || ""}</span>
        <span class="ladder-xp">${formatNumber(xpList[i] || 0)} XP</span>
      `;
      el.ladderList.appendChild(li);
    }

    el.mobileLadderText.textContent = `${Math.min(state.currentIndex + 1, total)} / ${total}`;
  }

  /* ==================== QUIZ FLOW ==================== */
  function startNewGame(overrideMode = null) {
    const bank = getBank();
    if (!bank.length) {
      alert("Soru bankası henüz yüklenmedi.");
      return;
    }

    const activeMode = typeof overrideMode === "string" ? overrideMode : state.mode;
    const { deck, sparesByTier } = buildQuizDeck(activeMode);
    if (!deck.length) return;

    window.StudioAudio.stopSpeech();
    window.StudioAudio.playClick();
    state.deck = deck;
    state.sparesByTier = sparesByTier;
    state.currentIndex = 0;
    state.phase = "answering";
    state.jokers = { fifty: false, audience: false, ai: false, swap: false, double: false };
    state.doubleUnlocked = false;
    state.doubleJustUnlocked = false;
    state.doubleDipActive = false;
    state.doubleDipSecondChance = false;
    state.history = [];
    state.endReason = null;

    switchScreen("quiz");
    window.StudioAudio.stopMusic();
    window.StudioAudio.startMusic("quiz", 1);
    loadQuestion(0);
  }

  function loadQuestion(idx) {
    stopTimer();
    window.StudioAudio.stopSpeech();
    state.currentIndex = idx;
    state.phase = "answering";
    state.eliminated = new Set();
    state.doubleDipActive = false;
    state.doubleDipSecondChance = false;
    state.activeJokerView = null;
    state.lastOutcome = null;

    const q = state.deck[idx];
    if (!q) {
      finishGame("win");
      return;
    }

    // Track seen question IDs for replay variety
    const seen = loadSeenIds();
    seen.add(q.id);
    saveSeenIds(seen);

    window.StudioAudio.setTier(q.tier);

    el.jokerPanel.classList.add("hidden");
    el.feedbackPanel.classList.add("hidden");
    el.feedbackPanel.classList.remove("is-correct", "is-wrong");

    // Reset option buttons
    el.optionsGrid.querySelectorAll(".option-btn").forEach((btn) => {
      btn.disabled = false;
      btn.classList.remove("eliminated", "locking", "correct", "wrong");
      btn.querySelector(".option-status-icon").textContent = "";
    });

    // Walk away only allowed once player earned at least 1 correct answer
    el.btnWalkAway.disabled = state.history.filter((h) => h.correct).length === 0;

    syncJokerButtons();
    renderLadder();
    renderCurrentQuestionTextOnly();
    const cfg = getActiveConfig();
    const secs = Number(cfg.tierSeconds[String(q.tier)]) || TIER_SECONDS[q.tier] || 35;
    state.questionStartedAt = Date.now();
    startTimer(secs);

    // Automatically read the question aloud in the selected language
    if (state.autoRead && window.StudioAudio.enabled) {
      readCurrentQuestionAloud();
    } else {
      syncVoiceUI(false);
    }

    // Show celebration banner when Level 10 milestone just unlocked x2 Double Dip!
    if (state.doubleJustUnlocked) {
      state.doubleJustUnlocked = false;
      state.activeJokerView = { type: "doubleUnlocked" };
      renderJokerPanel();
      window.StudioAudio.playJoker("double");
    }
  }

  function renderCurrentQuestionTextOnly() {
    const q = state.deck[state.currentIndex];
    if (!q) return;
    const loc = q[state.lang] || q.tr;
    const total = state.deck.length;

    el.qCounter.textContent = t("questionCounter", { n: state.currentIndex + 1, total });
    const topicsMap = t("topics");
    el.qTopicPill.textContent = topicsMap[q.topic] || q.topic.toUpperCase();

    const tierNames = t("tierNames");
    el.qTierLabel.textContent = t("tierLabel", { name: tierNames[q.tier - 1] || q.tier });
    el.qTierStars.textContent = "★".repeat(q.tier) + "☆".repeat(5 - q.tier);

    el.questionText.textContent = loc.q;
    for (let i = 0; i < 4; i++) {
      const optNode = $("opt-text-" + i);
      if (optNode) optNode.textContent = loc.o[i] || "";
    }
  }

  function syncJokerButtons() {
    const answering = state.phase === "answering";
    const inDoubleCommit = state.doubleDipActive || state.doubleDipSecondChance;
    const q = state.deck[state.currentIndex];
    const hasSwapSpare = q && (
      (state.sparesByTier[q.tier] && state.sparesByTier[q.tier].length > 0) ||
      Object.values(state.sparesByTier).some((arr) => arr.length > 0)
    );

    const map = [
      [el.joker5050, "fifty", answering && !state.jokers.fifty && !state.doubleDipSecondChance],
      [el.jokerAudience, "audience", answering && !state.jokers.audience],
      [el.jokerAI, "ai", answering && !state.jokers.ai],
      [el.jokerSwap, "swap", answering && !state.jokers.swap && !inDoubleCommit && hasSwapSpare]
    ];

    map.forEach(([btn, key, canUse]) => {
      btn.classList.toggle("used", state.jokers[key]);
      btn.disabled = !canUse;
    });

    if (el.jokerDouble) {
      const cfg = getActiveConfig();
      el.jokerDouble.classList.toggle("hidden", !cfg.doubleEnabled);
      const lockBadge = $("joker-double-lock");
      if (lockBadge && cfg.doubleUnlockLevel !== 10) {
        lockBadge.textContent = `🔒 ${cfg.doubleUnlockLevel}`;
      }
      const unlocked = state.doubleUnlocked;
      const used = state.jokers.double;
      const canUseDouble = answering && cfg.doubleEnabled && unlocked && !used && !inDoubleCommit;
      el.jokerDouble.classList.toggle("locked", !unlocked);
      el.jokerDouble.classList.toggle("used", used && !inDoubleCommit);
      el.jokerDouble.classList.toggle("active-double", inDoubleCommit);
      el.jokerDouble.classList.toggle("unlocked-glow", canUseDouble);
      el.jokerDouble.disabled = !canUseDouble;
    }

    // Cannot walk away once Double Dip is committed on this question
    if (inDoubleCommit) {
      el.btnWalkAway.disabled = true;
    }
  }

  /* ==================== TIMER ==================== */
  function startTimer(seconds) {
    stopTimer();
    state.timerMax = Math.max(seconds, state.timerMax && state.doubleDipSecondChance ? state.timerMax : seconds);
    state.timeLeft = seconds;
    window.StudioAudio.setUrgent(state.timeLeft <= 10);
    updateTimerDisplay();

    state.timerId = window.setInterval(() => {
      if (state.phase !== "answering") return;
      state.timeLeft = Math.max(0, state.timeLeft - 1);
      window.StudioAudio.setUrgent(state.timeLeft <= 10);
      updateTimerDisplay();

      if (state.timeLeft <= 10 && state.timeLeft > 0) {
        window.StudioAudio.playTick(state.timeLeft <= 5);
      }

      if (state.timeLeft === 0) {
        stopTimer();
        handleTimeout();
      }
    }, 1000);
  }

  function stopTimer() {
    if (state.timerId) {
      window.clearInterval(state.timerId);
      state.timerId = null;
    }
    window.StudioAudio.setUrgent(false);
  }

  function updateTimerDisplay() {
    const ratio = state.timerMax > 0 ? state.timeLeft / state.timerMax : 0;
    const offset = RING_CIRCUMFERENCE * (1 - ratio);
    el.timerRing.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    el.timerRing.style.strokeDashoffset = String(offset);
    el.timerValue.textContent = String(state.timeLeft);

    el.timerWidget.classList.remove("warning", "danger");
    if (state.timeLeft <= 10) {
      el.timerWidget.classList.add("danger");
    } else if (state.timeLeft <= Math.ceil(state.timerMax * 0.4)) {
      el.timerWidget.classList.add("warning");
    }
  }

  /* ==================== ANSWERING & REVEAL ==================== */
  function handleOptionClick(chosenIdx) {
    if (state.phase !== "answering") return;
    if (state.eliminated.has(chosenIdx)) return;

    stopTimer();
    window.StudioAudio.stopSpeech();
    state.phase = "locking";
    syncJokerButtons();
    el.btnWalkAway.disabled = true;

    const buttons = el.optionsGrid.querySelectorAll(".option-btn");
    buttons.forEach((b) => { b.disabled = true; });
    buttons[chosenIdx].classList.add("locking");

    window.StudioAudio.playLock();

    window.setTimeout(() => {
      revealAnswer(chosenIdx);
    }, 760);
  }

  function handleTimeout() {
    if (state.phase !== "answering") return;
    window.StudioAudio.stopSpeech();
    state.phase = "revealed";
    state.doubleDipActive = false;
    state.doubleDipSecondChance = false;
    syncJokerButtons();
    el.btnWalkAway.disabled = true;

    const q = state.deck[state.currentIndex];
    const buttons = el.optionsGrid.querySelectorAll(".option-btn");
    buttons.forEach((b) => { b.disabled = true; });
    buttons[q.answer].classList.add("correct");
    buttons[q.answer].querySelector(".option-status-icon").textContent = "✓";

    state.history.push({
      question: q,
      chosenIdx: -1,
      correct: false,
      elapsedSec: state.timerMax || 30
    });
    recordWrongQuestionId(q.id);
    state.lastOutcome = { kind: "timeout", chosenIdx: -1 };
    window.StudioAudio.playWrong();
    renderFeedbackPanel();
  }

  function revealAnswer(chosenIdx) {
    const q = state.deck[state.currentIndex];
    const isCorrect = chosenIdx === q.answer;
    const buttons = el.optionsGrid.querySelectorAll(".option-btn");
    buttons.forEach((b) => b.classList.remove("locking"));

    // DOUBLE DIP FIRST-ATTEMPT MISS: eliminate wrong pick and grant 2nd chance!
    if (!isCorrect && state.doubleDipActive) {
      state.doubleDipActive = false;
      state.doubleDipSecondChance = true;
      state.eliminated.add(chosenIdx);
      buttons[chosenIdx].classList.add("wrong");
      buttons[chosenIdx].querySelector(".option-status-icon").textContent = "✕";
      buttons[chosenIdx].disabled = true;

      // Re-enable remaining active options for the 2nd attempt
      buttons.forEach((btn, idx) => {
        if (!state.eliminated.has(idx)) {
          btn.disabled = false;
        }
      });

      state.phase = "answering";
      state.activeJokerView = { type: "doubleSecondChance" };
      window.StudioAudio.playJoker("doubleMiss");
      syncJokerButtons();
      renderJokerPanel();
      startTimer(Math.max(state.timeLeft, 15));
      return;
    }

    state.phase = "revealed";
    state.doubleDipActive = false;
    state.doubleDipSecondChance = false;
    syncJokerButtons();

    const elapsedSec = Math.max(1, Math.round((Date.now() - (state.questionStartedAt || Date.now())) / 1000));
    const ranks = t("ranks");
    const playerName = getDisplayPlayerName();

    if (isCorrect) {
      buttons[chosenIdx].classList.add("correct");
      buttons[chosenIdx].querySelector(".option-status-icon").textContent = "✓";
      clearWrongQuestionId(q.id);

      const lvlNum = state.currentIndex + 1;
      const isFullRun = state.deck.length >= 15;
      const isGrandWin = isFullRun && lvlNum >= state.deck.length;
      const cfg = getActiveConfig();
      const isMilestone = cfg.safeLevels.includes(lvlNum);
      const earnedRank = ranks[Math.min(14, lvlNum - 1)] || "";

      // Passing configured unlock milestone (default Level 10) unlocks x2 Double Dip!
      if (cfg.doubleEnabled && lvlNum >= cfg.doubleUnlockLevel && !state.doubleUnlocked && lvlNum < state.deck.length) {
        state.doubleUnlocked = true;
        state.doubleJustUnlocked = true;
      }

      window.StudioAudio.playCorrect(isMilestone, isGrandWin, lvlNum);
      celebrateRankUp(lvlNum);

      // Always announce earned rank title aloud ("ne olursa olsun seslendirilsin ünvanı")
      if (!isGrandWin && lvlNum < state.deck.length && earnedRank) {
        window.StudioAudio.speakRankAnnouncement(
          state.lang,
          t("rankVoiceMid", { name: playerName, rank: earnedRank }),
          isMilestone ? 680 : 420
        );
      }
    } else {
      buttons[chosenIdx].classList.add("wrong");
      buttons[chosenIdx].querySelector(".option-status-icon").textContent = "✕";
      buttons[q.answer].classList.add("correct");
      buttons[q.answer].querySelector(".option-status-icon").textContent = "✓";
      recordWrongQuestionId(q.id);
      window.StudioAudio.playWrong();
    }

    state.history.push({ question: q, chosenIdx, correct: isCorrect, elapsedSec });
    state.lastOutcome = { kind: isCorrect ? "correct" : "wrong", chosenIdx, elapsedSec };
    renderLadder();
    renderFeedbackPanel();
  }

  function renderFeedbackPanel() {
    const q = state.deck[state.currentIndex];
    if (!q || !state.lastOutcome) return;
    const loc = q[state.lang] || q.tr;
    const { kind } = state.lastOutcome;
    const isCorrect = kind === "correct";
    const isLast = state.currentIndex + 1 >= state.deck.length;

    el.feedbackPanel.classList.remove("hidden", "is-correct", "is-wrong");
    el.feedbackPanel.classList.add(isCorrect ? "is-correct" : "is-wrong");

    // Populate escalating Rank-Up Celebration Banner on every correct answer
    if (el.rankupBanner) {
      if (isCorrect) {
        const lvlNum = state.currentIndex + 1;
        const idx = Math.min(14, lvlNum - 1);
        const ranks = t("ranks");
        const congrats = t("rankCongrats");
        const xpList = window.I18N.LEVEL_XP;

        el.rankupBanner.classList.remove(
          "hidden", "rank-lvl-low", "rank-lvl-mid", "rank-lvl-milestone", "rank-lvl-elite", "rank-lvl-legend"
        );
        const tierCls =
          lvlNum >= 15 ? "rank-lvl-legend" :
          (lvlNum === 5 || lvlNum === 10) ? "rank-lvl-milestone" :
          lvlNum >= 11 ? "rank-lvl-elite" :
          lvlNum >= 6 ? "rank-lvl-mid" :
          "rank-lvl-low";
        el.rankupBanner.classList.add(tierCls);

        el.rankupIcon.textContent = RANK_ICONS[idx] || "🌟";
        el.rankupBadge.textContent = t("rankUpBadge", { lvl: lvlNum });
        el.rankupXp.textContent = `${formatNumber(xpList[idx] || 0)} XP`;
        if (el.rankupPlayerLine) {
          el.rankupPlayerLine.textContent = `${state.player.avatar} ${t("celebratePlayer", { name: getDisplayPlayerName() })}`;
        }
        el.rankupTitle.textContent = ranks[idx] || "";
        el.rankupMsg.textContent = (Array.isArray(congrats) && congrats[idx]) ? congrats[idx] : t("celebrateSub");

        if (el.rankupTelemetry) {
          const secs = (state.lastOutcome && state.lastOutcome.elapsedSec) || 1;
          const speedText = secs <= 8 ? t("teleSpeedFast", { s: secs }) : t("teleSpeedNormal", { s: secs });
          const safeXpNow = getSafeXp(lvlNum);
          const safeText = safeXpNow > 0 ? `${formatNumber(safeXpNow)} XP` : t("teleNoVaultYet");
          const totalJokers = getActiveConfig().doubleEnabled ? 5 : 4;
          const usedJokers = Object.values(state.jokers).filter(Boolean).length;
          const jokersLeft = Math.max(0, totalJokers - usedJokers);
          el.rankupTelemetry.innerHTML = `
            <div class="tele-chip"><span class="tele-lbl">${escapeHtml(t("teleAnswerSpeed"))}</span><strong class="tele-val">⚡ ${escapeHtml(speedText)}</strong></div>
            <div class="tele-chip"><span class="tele-lbl">${escapeHtml(t("teleStreak"))}</span><strong class="tele-val">🔥 ${lvlNum} / ${state.deck.length || 15}</strong></div>
            <div class="tele-chip"><span class="tele-lbl">${escapeHtml(t("teleSafeVault"))}</span><strong class="tele-val">🛡️ ${escapeHtml(safeText)}</strong></div>
            <div class="tele-chip"><span class="tele-lbl">${escapeHtml(t("teleJokersLeft"))}</span><strong class="tele-val">🃏 ${jokersLeft}</strong></div>
          `;
        }

        if (lvlNum >= state.deck.length) {
          el.rankupNext.textContent = t("rankUpMaxReached");
        } else {
          el.rankupNext.textContent = t("rankUpNextTarget", {
            lvl: lvlNum + 1,
            rank: ranks[lvlNum] || "",
            xp: formatNumber(xpList[lvlNum] || 0)
          });
        }
        const pct = Math.round((lvlNum / (state.deck.length || 15)) * 100);
        el.rankupProgressFill.style.width = `${pct}%`;
      } else {
        el.rankupBanner.classList.add("hidden");
      }
    }

    el.feedbackStatus.textContent =
      kind === "correct" ? t("correctStatus") :
      kind === "timeout" ? t("timeoutStatus") :
      t("wrongStatus");

    el.feedbackSource.textContent = `${t("sourcePrefix")} ${q.source}`;
    el.feedbackExplanation.textContent = loc.e;

    const goResults = !isCorrect || isLast;
    el.btnNextLabel.textContent = t(goResults ? "seeResults" : "nextQuestion");
  }

  function advanceAfterFeedback() {
    if (state.phase !== "revealed" || !state.lastOutcome) return;
    window.StudioAudio.playClick();

    if (state.lastOutcome.kind === "correct") {
      if (state.currentIndex + 1 >= state.deck.length) {
        finishGame("win");
      } else {
        loadQuestion(state.currentIndex + 1);
      }
    } else {
      finishGame("lose");
    }
  }

  /* ==================== JOKERS / LIFELINES ==================== */
  function useJokerFifty() {
    if (state.phase !== "answering" || state.jokers.fifty) return;
    const q = state.deck[state.currentIndex];
    const wrongIndices = shuffle([0, 1, 2, 3].filter((i) => i !== q.answer && !state.eliminated.has(i)));
    const toRemove = wrongIndices.slice(0, 2);

    state.jokers.fifty = true;
    toRemove.forEach((idx) => state.eliminated.add(idx));

    const buttons = el.optionsGrid.querySelectorAll(".option-btn");
    toRemove.forEach((idx) => {
      buttons[idx].classList.add("eliminated");
      buttons[idx].disabled = true;
    });

    window.StudioAudio.playJoker("fifty");
    syncJokerButtons();
  }

  function useJokerAudience() {
    if (state.phase !== "answering" || state.jokers.audience) return;
    const q = state.deck[state.currentIndex];
    state.jokers.audience = true;
    window.StudioAudio.playJoker("audience");

    // Weighted realistic audience distribution respecting 50:50 eliminations
    const active = [0, 1, 2, 3].filter((i) => !state.eliminated.has(i));
    const baseRight = [74, 65, 56, 48, 42][q.tier - 1] || 55;
    const rightPct = Math.min(86, Math.max(34, baseRight + Math.floor(Math.random() * 13) - 6));
    const remaining = 100 - rightPct;

    const votes = [0, 0, 0, 0];
    votes[q.answer] = rightPct;

    const others = active.filter((i) => i !== q.answer);
    let left = remaining;
    others.forEach((idx, pos) => {
      if (pos === others.length - 1) {
        votes[idx] = left;
      } else {
        const share = Math.floor(Math.random() * (left + 1) * 0.65);
        votes[idx] = share;
        left -= share;
      }
    });

    state.activeJokerView = { type: "audience", votes };
    syncJokerButtons();
    renderJokerPanel();
  }

  function useJokerAI() {
    if (state.phase !== "answering" || state.jokers.ai) return;
    const q = state.deck[state.currentIndex];
    state.jokers.ai = true;
    window.StudioAudio.playJoker("ai");

    // AI evaluates every active option and commits to an analytical verdict
    const confRange = [
      [89, 96], [85, 93], [79, 89], [74, 85], [70, 82]
    ][q.tier - 1] || [80, 90];
    const topScore = confRange[0] + Math.floor(Math.random() * (confRange[1] - confRange[0] + 1));

    const accuracyChance = [0.97, 0.95, 0.92, 0.89, 0.85][q.tier - 1] || 0.92;
    const active = [0, 1, 2, 3].filter((i) => !state.eliminated.has(i));
    const activeWrong = active.filter((i) => i !== q.answer);
    const verdictIdx = (Math.random() < accuracyChance || !activeWrong.length)
      ? q.answer
      : activeWrong[Math.floor(Math.random() * activeWrong.length)];

    // Distribute remaining probability across other active options so scores sum to 100%
    const scores = [0, 0, 0, 0];
    scores[verdictIdx] = topScore;
    const others = active.filter((i) => i !== verdictIdx);
    let rem = 100 - topScore;
    others.forEach((idx, pos) => {
      if (pos === others.length - 1) {
        scores[idx] = rem;
      } else {
        const portion = Math.floor(rem * (0.42 + Math.random() * 0.3));
        scores[idx] = portion;
        rem -= portion;
      }
    });

    const eliminatedSnapshot = new Set(state.eliminated);
    state.activeJokerView = {
      type: "ai",
      confidence: topScore,
      verdictIdx,
      scores,
      eliminatedSnapshot,
      loading: true
    };
    syncJokerButtons();
    renderJokerPanel();

    window.setTimeout(() => {
      if (state.activeJokerView && state.activeJokerView.type === "ai") {
        state.activeJokerView.loading = false;
        renderJokerPanel();
      }
    }, 850);
  }

  function useJokerDouble() {
    if (state.phase !== "answering" || !state.doubleUnlocked || state.jokers.double || state.doubleDipActive) return;
    state.jokers.double = true;
    state.doubleDipActive = true;
    state.doubleDipSecondChance = false;
    window.StudioAudio.playJoker("double");

    state.activeJokerView = { type: "doubleActive" };
    syncJokerButtons();
    renderJokerPanel();
  }

  function useJokerSwap() {
    if (state.phase !== "answering" || state.jokers.swap) return;
    const current = state.deck[state.currentIndex];
    let replacement = null;

    if (state.sparesByTier[current.tier] && state.sparesByTier[current.tier].length > 0) {
      replacement = state.sparesByTier[current.tier].shift();
    } else {
      for (const tierKey of [current.tier, current.tier - 1, current.tier + 1, 1, 2, 3, 4, 5]) {
        if (state.sparesByTier[tierKey] && state.sparesByTier[tierKey].length > 0) {
          replacement = state.sparesByTier[tierKey].shift();
          break;
        }
      }
    }
    if (!replacement) return;

    state.jokers.swap = true;
    state.deck[state.currentIndex] = replacement;
    window.StudioAudio.playJoker("swap");

    loadQuestion(state.currentIndex);
    state.activeJokerView = { type: "swap" };
    renderJokerPanel();
  }

  function renderJokerPanel() {
    const view = state.activeJokerView;
    if (!view) {
      el.jokerPanel.classList.add("hidden");
      return;
    }

    el.jokerPanel.classList.remove("hidden");

    if (view.type === "audience") {
      el.jokerPanelTitle.textContent = t("audienceTitle");
      el.jokerPanelBadge.textContent = t("audienceBadge");
      el.jokerPanelBody.innerHTML = `
        <div class="audience-bars">
          ${view.votes.map((pct, i) => `
            <div class="aud-col">
              <span class="aud-pct">${pct}%</span>
              <div class="aud-bar-track">
                <div class="aud-bar-fill" data-target-h="${pct}" style="height: 0%"></div>
              </div>
              <span class="aud-letter">${LETTERS[i]}</span>
            </div>
          `).join("")}
        </div>
      `;
      requestAnimationFrame(() => {
        el.jokerPanelBody.querySelectorAll(".aud-bar-fill").forEach((bar) => {
          bar.style.height = bar.dataset.targetH + "%";
        });
      });
      return;
    }

    if (view.type === "ai") {
      const q = state.deck[state.currentIndex];
      const loc = q[state.lang] || q.tr;
      el.jokerPanelTitle.textContent = t("aiTitle");
      el.jokerPanelBadge.textContent = t("aiBadge", { conf: view.confidence });

      if (view.loading) {
        el.jokerPanelBody.innerHTML = `
          <p class="ai-hint-text">🧠 ${escapeHtml(t("aiAnalyzing"))}</p>
          <div class="ai-scan-bar"><i></i></div>
        `;
      } else {
        const verdictText = t("aiVerdictSentence", {
          letter: LETTERS[view.verdictIdx],
          option: loc.o[view.verdictIdx] || ""
        });
        const rowsHtml = [0, 1, 2, 3].map((idx) => {
          const isElim = view.eliminatedSnapshot.has(idx);
          const isBest = idx === view.verdictIdx;
          const pct = view.scores[idx] || 0;
          const tag = isElim
            ? t("aiTagEliminated")
            : isBest
              ? t("aiTagBest")
              : pct >= 10 ? t("aiTagPossible") : t("aiTagWeak");
          const rowCls = isBest ? "best" : isElim ? "elim" : "";
          return `
            <div class="ai-eval-row ${rowCls}">
              <div class="ai-eval-top">
                <span><span class="ai-eval-letter">${LETTERS[idx]}</span> • ${pct}%</span>
                <span class="ai-eval-tag">${escapeHtml(tag)}</span>
              </div>
              <div class="ai-eval-bar-track">
                <div class="ai-eval-bar-fill" data-target-w="${pct}" style="width: 0%"></div>
              </div>
            </div>
          `;
        }).join("");

        el.jokerPanelBody.innerHTML = `
          <div class="ai-terminal">
            <div class="ai-eval-grid">${rowsHtml}</div>
            <p class="ai-hint-text">💡 ${escapeHtml(loc.h)}</p>
            <div class="ai-verdict-box">
              <strong>🤖 ${escapeHtml(t("aiVerdictLabel"))}</strong> ${escapeHtml(verdictText)}
            </div>
          </div>
        `;
        requestAnimationFrame(() => {
          el.jokerPanelBody.querySelectorAll(".ai-eval-bar-fill").forEach((bar) => {
            bar.style.width = bar.dataset.targetW + "%";
          });
        });
      }
      return;
    }

    if (view.type === "doubleUnlocked") {
      el.jokerPanelTitle.textContent = t("doubleUnlockedTitle");
      el.jokerPanelBadge.textContent = "×2";
      el.jokerPanelBody.innerHTML = `<p class="double-notice">${escapeHtml(t("doubleUnlockedDesc"))}</p>`;
      return;
    }

    if (view.type === "doubleActive") {
      el.jokerPanelTitle.textContent = t("doubleActiveTitle");
      el.jokerPanelBadge.textContent = t("doubleActiveBadge");
      el.jokerPanelBody.innerHTML = `<p class="double-notice">${escapeHtml(t("doubleActiveDesc"))}</p>`;
      return;
    }

    if (view.type === "doubleSecondChance") {
      el.jokerPanelTitle.textContent = t("doubleSecondChanceTitle");
      el.jokerPanelBadge.textContent = t("doubleSecondChanceBadge");
      el.jokerPanelBody.innerHTML = `<p class="double-notice">${escapeHtml(t("doubleSecondChanceDesc"))}</p>`;
      return;
    }

    if (view.type === "swap") {
      el.jokerPanelTitle.textContent = t("swapBadge");
      el.jokerPanelBadge.textContent = "⚡";
      el.jokerPanelBody.innerHTML = `<p class="ai-hint-text">${escapeHtml(t("swapNotice"))}</p>`;
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ==================== END / RESULT SCREEN ==================== */
  function finishGame(reason) {
    stopTimer();
    window.StudioAudio.stopSpeech();
    state.phase = "finished";
    state.endReason = reason;
    incrementGamesPlayed();
    window.StudioAudio.stopMusic();
    window.StudioAudio.startMusic("lobby", 1);

    switchScreen("result");
    renderResultScreen(true);
  }

  function computeFinalResult() {
    const correctCount = state.history.filter((h) => h.correct).length;
    const totalPlayed = state.history.length;
    const xpList = window.I18N.LEVEL_XP;
    const ranks = t("ranks");
    const isFullRun = (state.deck.length || 15) >= 15;

    let earnedXp = 0;
    let achievedRankIdx = correctCount > 0 ? Math.min(ranks.length - 1, correctCount - 1) : -1;

    if (state.endReason === "win" && isFullRun) {
      earnedXp = xpList[xpList.length - 1];
      achievedRankIdx = ranks.length - 1;
    } else if (state.endReason === "walk" || state.endReason === "win") {
      earnedXp = correctCount > 0 ? xpList[Math.min(14, correctCount - 1)] : 0;
    } else {
      earnedXp = getSafeXp(correctCount);
    }

    const rankTitle = achievedRankIdx >= 0 ? ranks[achievedRankIdx] : t("noRank");
    return { correctCount, totalPlayed, earnedXp, rankTitle, achievedRankIdx };
  }

  function buildRankAnnouncementText(correctCount, rankTitle) {
    const name = getDisplayPlayerName();
    if (correctCount === 0) {
      return t("rankVoiceZero", { name, rank: rankTitle });
    }
    if (state.endReason === "win" && (state.deck.length || 15) >= 15) {
      return t("rankVoiceGrandWin", { name, rank: rankTitle });
    }
    return t("rankVoiceFinish", { name, rank: rankTitle });
  }

  function playResultFeedbackSound(correctCount, rankTitle) {
    const announcement = buildRankAnnouncementText(correctCount, rankTitle);
    if (correctCount === 0) {
      window.StudioAudio.playConsolation(state.lang, t("consolationTitle"), true);
      window.StudioAudio.speakRankAnnouncement(state.lang, announcement, 420);
    } else {
      const intensity = (state.endReason === "win" || correctCount >= 10) ? 3 : correctCount >= 5 ? 2 : 1;
      window.StudioAudio.playApplause(intensity, true);
      window.StudioAudio.speakRankAnnouncement(state.lang, announcement, 520);
    }
  }

  function renderResultScreen(shouldCelebrate) {
    const { correctCount, totalPlayed, earnedXp, rankTitle, achievedRankIdx } = computeFinalResult();
    saveBestXp(earnedXp);
    if (achievedRankIdx >= 0) saveBestRankIdx(achievedRankIdx);
    el.statBestScore.textContent = `${formatNumber(getBestXp())} XP`;
    renderHomeDetails();

    const accuracy = totalPlayed > 0 ? Math.round((correctCount / totalPlayed) * 100) : 0;
    const usedJokers = Object.values(state.jokers).filter(Boolean).length;
    const totalJokers = getActiveConfig().doubleEnabled ? 5 : 4;
    const playerName = getDisplayPlayerName();
    if (shouldCelebrate) {
      recordRunHistory({
        ts: new Date().toISOString(),
        player: `${state.player.avatar} ${playerName}`,
        mode: state.deck.length < 15 && state.history.length ? "wrong" : state.mode,
        correct: correctCount,
        total: state.deck.length || 15,
        xp: earnedXp,
        rank: rankTitle,
        reason: state.endReason || "lose",
        accuracy,
        jokersUsed: usedJokers
      });
    }
    const isConsolation = correctCount === 0;

    el.resultShowcase.classList.toggle("is-consolation", isConsolation);
    el.resultShowcase.classList.toggle("is-celebration", !isConsolation);

    if (el.resultPlayerGreeting) {
      const greetText = isConsolation
        ? t("consolationPlayer", { name: playerName })
        : t("celebratePlayer", { name: playerName });
      el.resultPlayerGreeting.textContent = `${state.player.avatar} ${greetText}`;
    }

    if (el.resultTelemetry) {
      const rightTimes = state.history.filter((h) => h.correct && h.elapsedSec).map((h) => h.elapsedSec);
      const fastest = rightTimes.length ? `${Math.min(...rightTimes)} sn` : "—";
      const safeVault = getSafeXp(correctCount);
      const safeStr = safeVault > 0 ? `${formatNumber(safeVault)} XP` : t("teleNoVaultYet");
      const summitPct = Math.round(((achievedRankIdx + 1) / 15) * 100);
      el.resultTelemetry.innerHTML = `
        <div class="res-tele-box"><span class="res-tele-lbl">${escapeHtml(t("teleContestant"))}</span><strong class="res-tele-val">${escapeHtml(state.player.avatar)} ${escapeHtml(playerName)}</strong></div>
        <div class="res-tele-box"><span class="res-tele-lbl">${escapeHtml(t("teleFastestAnswer"))}</span><strong class="res-tele-val">⚡ ${escapeHtml(fastest)}</strong></div>
        <div class="res-tele-box"><span class="res-tele-lbl">${escapeHtml(t("teleSafeVault"))}</span><strong class="res-tele-val">🛡️ ${escapeHtml(safeStr)}</strong></div>
        <div class="res-tele-box"><span class="res-tele-lbl">${escapeHtml(t("teleSummitPath"))}</span><strong class="res-tele-val">🚀 ${summitPct}% (${Math.max(0, totalJokers - usedJokers)}/${totalJokers} 🃏)</strong></div>
      `;
    }

    if (isConsolation) {
      el.resultOrb.textContent = "💪";
      el.resultKicker.textContent = t("loseKicker");
      el.resultBannerLabel.textContent = rankTitle;
      el.resultGiantTitle.textContent = t("consolationTitle");
      el.resultSubMessage.textContent = t("consolationSub");
      el.resultHeading.textContent = "";
      el.replayAudioIcon.textContent = "🔊";
      el.replayAudioLabel.textContent = t("replayConsolationVoice");
      if (shouldCelebrate) {
        playResultFeedbackSound(0, rankTitle);
      }
    } else {
      const congratsList = t("rankCongrats");
      const customRankMsg = (Array.isArray(congratsList) && achievedRankIdx >= 0 && congratsList[achievedRankIdx])
        ? congratsList[achievedRankIdx]
        : t("celebrateSub");

      el.resultBannerLabel.textContent = t("rankUpBadge", { lvl: achievedRankIdx + 1 });
      el.resultGiantTitle.textContent = rankTitle;
      el.resultSubMessage.textContent = customRankMsg;
      el.replayAudioIcon.textContent = "👏";
      el.replayAudioLabel.textContent = t("replayApplause");

      if (state.endReason === "win") {
        el.resultOrb.textContent = "👑";
        el.resultKicker.textContent = t("winKicker");
        el.resultHeading.textContent = t("winHeading");
      } else if (state.endReason === "walk") {
        el.resultOrb.textContent = RANK_ICONS[achievedRankIdx] || "🛡️";
        el.resultKicker.textContent = t("walkKicker");
        el.resultHeading.textContent = t("walkHeading");
      } else {
        el.resultOrb.textContent = RANK_ICONS[achievedRankIdx] || "🌟";
        el.resultKicker.textContent = t("loseKicker");
        el.resultHeading.textContent = t("loseHeading");
      }

      if (shouldCelebrate) {
        const intensity = (state.endReason === "win" || correctCount >= 10) ? 3 : correctCount >= 5 ? 2 : 1;
        playResultFeedbackSound(correctCount, rankTitle);
        launchGrandCelebration(intensity);
      }
    }

    el.resScore.textContent = `${formatNumber(earnedXp)} XP`;
    el.resCorrect.textContent = `${correctCount} / ${state.deck.length || 15}`;
    el.resAccuracy.textContent = `${accuracy}%`;
    el.resJokers.textContent = `${usedJokers} / ${state.doubleUnlocked ? 5 : 4}`;

    // Render study review list
    el.reviewList.innerHTML = "";
    state.history.forEach((item, idx) => {
      const q = item.question;
      const loc = q[state.lang] || q.tr;
      const div = document.createElement("div");
      div.className = "review-item " + (item.correct ? "ok" : "fail");
      div.innerHTML = `
        <div class="review-item-head">
          <span class="review-q">${idx + 1}. ${escapeHtml(loc.q)}</span>
          <span class="review-src">📄 ${escapeHtml(q.source)}</span>
        </div>
        <div class="review-ans">${escapeHtml(t("correctAnswerPrefix"))} ${LETTERS[q.answer]}) ${escapeHtml(loc.o[q.answer])}</div>
        <div class="review-exp">${escapeHtml(loc.e)}</div>
      `;
      el.reviewList.appendChild(div);
    });
  }

  /* ==================== MODALS & MOBILE DRAWER ==================== */
  function openConfirmModal(title, desc, onConfirm) {
    el.modalTitle.textContent = title;
    el.modalDesc.textContent = desc;
    state.modalAction = onConfirm;
    el.confirmModal.classList.remove("hidden");
  }

  function closeConfirmModal() {
    state.modalAction = null;
    el.confirmModal.classList.add("hidden");
  }

  /* ==================== STUDIO MODALS (PROFILE, RULES, SCORES, NOTEBOOK, FULLSCREEN) ==================== */
  function openStudioModal(modalEl) {
    if (!modalEl) return;
    setTopbarLangMenuOpen(false);
    setMixerPopoverOpen(false);
    modalEl.classList.remove("hidden");
  }

  function closeAllStudioModals() {
    [el.profileModal, el.rulesModal, el.scoresModal, el.notebookModal].forEach((m) => {
      if (m) m.classList.add("hidden");
    });
  }

  function renderProfileModal() {
    state.draftAvatar = state.player.avatar;
    if (el.profileNameInput) el.profileNameInput.value = state.player.name || "";
    if (el.avatarGrid) {
      el.avatarGrid.innerHTML = "";
      AVATARS.forEach((av) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "avatar-choice" + (av === state.draftAvatar ? " active" : "");
        btn.textContent = av;
        btn.addEventListener("click", () => {
          window.StudioAudio.playClick();
          state.draftAvatar = av;
          el.avatarGrid.querySelectorAll(".avatar-choice").forEach((b) => {
            b.classList.toggle("active", b.textContent === av);
          });
        });
        el.avatarGrid.appendChild(btn);
      });
    }
  }

  function renderScoresModal() {
    const ranks = t("ranks");
    const bestXp = getBestXp();
    const bestIdx = getBestRankIdx();
    const games = getGamesPlayed();
    let runs = [];
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.runHistory);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) runs = parsed;
    } catch (_) {}

    if (el.scBestXp) el.scBestXp.textContent = `${formatNumber(bestXp)} XP`;
    if (el.scBestRank) el.scBestRank.textContent = bestIdx >= 0 && ranks[bestIdx] ? ranks[bestIdx] : t("noRank");
    if (el.scGames) el.scGames.textContent = formatNumber(games);

    let avgAcc = 0;
    if (runs.length > 0) {
      const sum = runs.reduce((acc, r) => acc + (typeof r.accuracy === "number" ? r.accuracy : Math.round(((r.correct || 0) / (r.total || 15)) * 100)), 0);
      avgAcc = Math.round(sum / runs.length);
    }
    if (el.scAvgAcc) el.scAvgAcc.textContent = `${avgAcc}%`;

    if (el.scoresHistoryList) {
      if (runs.length === 0) {
        el.scoresHistoryList.innerHTML = `<div class="empty-studio-msg">${escapeHtml(t("scoresNoRuns"))}</div>`;
      } else {
        const modesMeta = t("modes");
        el.scoresHistoryList.innerHTML = runs.slice(0, 12).map((r) => {
          const dt = r.ts ? new Date(r.ts).toLocaleString(state.lang === "ar" ? "ar-EG" : state.lang) : "—";
          const modeLabel = r.mode === "wrong"
            ? t("modeWrongBadge")
            : ((modesMeta[r.mode] && modesMeta[r.mode].name) || r.mode);
          const who = r.player || `${state.player.avatar} ${getDisplayPlayerName()}`;
          return `
            <div class="history-run-row">
              <div>
                <strong>${escapeHtml(who)}</strong> • <span>${escapeHtml(r.rank || t("noRank"))}</span>
                <div style="font-size:0.74rem;color:var(--text-muted);margin-top:2px;">${escapeHtml(modeLabel)} • ${escapeHtml(dt)}</div>
              </div>
              <div style="text-align:end;white-space:nowrap;">
                <strong style="color:var(--cyan);">${formatNumber(r.xp || 0)} XP</strong>
                <div style="font-size:0.74rem;color:var(--green-bright);font-weight:700;">${r.correct || 0} / ${r.total || 15}</div>
              </div>
            </div>
          `;
        }).join("");
      }
    }
  }

  function renderNotebookModal() {
    const bank = getBank();
    const byId = new Map(bank.map((q) => [q.id, q]));
    const items = loadWrongIds().map((id) => byId.get(id)).filter(Boolean);

    if (el.btnPracticeWrong) el.btnPracticeWrong.disabled = items.length === 0;
    if (el.btnClearWrong) el.btnClearWrong.disabled = items.length === 0;
    if (el.btnPracticeWrongLbl) el.btnPracticeWrongLbl.textContent = t("notebookPracticeBtn", { n: items.length });

    if (el.notebookList) {
      if (items.length === 0) {
        el.notebookList.innerHTML = `<div class="empty-studio-msg">${escapeHtml(t("notebookEmpty"))}</div>`;
      } else {
        el.notebookList.innerHTML = items.map((q) => {
          const loc = q[state.lang] || q.tr;
          return `
            <div class="wrong-item-card">
              <div class="wrong-item-body">
                <div class="wrong-item-q">${escapeHtml(loc.q)}</div>
                <div class="wrong-item-a">${escapeHtml(t("correctAnswerPrefix"))} ${LETTERS[q.answer]}) ${escapeHtml(loc.o[q.answer])}</div>
                <div class="wrong-item-e">${escapeHtml(loc.e)}</div>
              </div>
              <button type="button" class="btn-got-it" data-clear-wrong="${escapeHtml(q.id)}">✓ ${escapeHtml(t("notebookRemoveItem"))}</button>
            </div>
          `;
        }).join("");
      }
    }
  }

  function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    } catch (_) {}
  }

  function syncFullscreenUI() {
    const isFs = Boolean(document.fullscreenElement);
    if (el.btnFullscreen) el.btnFullscreen.setAttribute("aria-pressed", String(isFs));
    if (el.fullscreenIcon) el.fullscreenIcon.textContent = isFs ? "🗗" : "⛶";
  }

  function openMobileLadder() {
    el.ladderSidebar.classList.add("open");
    el.ladderBackdrop.classList.remove("hidden");
  }

  function closeMobileLadder() {
    el.ladderSidebar.classList.remove("open");
    el.ladderBackdrop.classList.add("hidden");
  }

  /* ==================== ANIMATED NEURAL NETWORK BACKGROUND ==================== */
  function initNeuralCanvas() {
    const canvas = $("neural-bg");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let w = 0, h = 0;
    const nodes = [];
    const colors = ["#a855f7", "#3b82f6", "#22d3ee"];

    function resize() {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
      const targetCount = Math.min(62, Math.max(24, Math.floor((w * h) / 26000)));
      while (nodes.length < targetCount) {
        nodes.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.45,
          vy: (Math.random() - 0.5) * 0.45,
          r: 1.6 + Math.random() * 2.2,
          c: colors[Math.floor(Math.random() * colors.length)]
        });
      }
      if (nodes.length > targetCount) nodes.length = targetCount;
    }

    function frame() {
      ctx.clearRect(0, 0, w, h);
      const maxDist = 148;

      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        a.x += a.vx;
        a.y += a.vy;
        if (a.x < 0 || a.x > w) a.vx *= -1;
        if (a.y < 0 || a.y > h) a.vy *= -1;

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < maxDist) {
            const isLight = state.theme === "light";
            const alpha = (1 - dist / maxDist) * (isLight ? 0.22 : 0.24);
            ctx.strokeStyle = isLight
              ? `rgba(79, 70, 229, ${alpha.toFixed(3)})`
              : `rgba(56, 189, 248, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      for (const n of nodes) {
        ctx.fillStyle = n.c;
        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }

    resize();
    window.addEventListener("resize", resize);
    requestAnimationFrame(frame);
  }

  /* ==================== CONFETTI & FIREWORKS CELEBRATION ENGINE ==================== */
  let confettiPieces = [];
  let confettiActive = false;

  function ensureCelebrationLoop() {
    if (confettiActive) return;
    const canvas = $("confetti-canvas");
    if (!canvas) return;
    confettiActive = true;
    const ctx = canvas.getContext("2d");
    const loop = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      confettiPieces = confettiPieces.filter((p) => p.life > 0 && p.y < canvas.height + 40);
      for (const p of confettiPieces) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= p.drag;
        p.rot += p.vrot;
        p.life--;
        const alpha = Math.min(1, p.life / 35);
        ctx.save();
        ctx.globalAlpha = alpha;
        if (p.shape === "spark") {
          ctx.fillStyle = p.color;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.52);
        }
        ctx.restore();
      }
      if (confettiPieces.length > 0) {
        requestAnimationFrame(loop);
      } else {
        confettiActive = false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };
    requestAnimationFrame(loop);
  }

  function burstConfetti(count = 90) {
    const canvas = $("confetti-canvas");
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const palette = ["#a855f7", "#3b82f6", "#22d3ee", "#34d399", "#fbbf24", "#f472b6"];

    for (let i = 0; i < count; i++) {
      confettiPieces.push({
        shape: "ribbon",
        x: canvas.width * (0.12 + Math.random() * 0.76),
        y: -10 - Math.random() * 90,
        vx: (Math.random() - 0.5) * 9,
        vy: 3 + Math.random() * 6.5,
        gravity: 0.11,
        drag: 0.995,
        size: 6 + Math.random() * 7,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.24,
        color: palette[Math.floor(Math.random() * palette.length)],
        life: 165 + Math.random() * 85
      });
    }
    ensureCelebrationLoop();
  }

  function burstFirework(cx, cy, sparkCount = 42) {
    const canvas = $("confetti-canvas");
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const palette = ["#22d3ee", "#a855f7", "#fbbf24", "#34d399", "#60a5fa", "#f472b6"];
    const primary = palette[Math.floor(Math.random() * palette.length)];
    const secondary = palette[Math.floor(Math.random() * palette.length)];

    for (let i = 0; i < sparkCount; i++) {
      const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.14;
      const speed = 2.4 + Math.random() * 6.4;
      confettiPieces.push({
        shape: "spark",
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: 0.065,
        drag: 0.972,
        size: 2.2 + Math.random() * 2.4,
        rot: 0,
        vrot: 0,
        color: i % 2 === 0 ? primary : secondary,
        life: 62 + Math.random() * 34
      });
    }
    ensureCelebrationLoop();
  }

  function celebrateRankUp(levelNum) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (levelNum >= 15) {
      launchGrandCelebration(3);
      return;
    }
    if (levelNum === 10) {
      burstConfetti(165);
      burstFirework(w * 0.22, h * 0.25, 48);
      burstFirework(w * 0.78, h * 0.25, 48);
      window.setTimeout(() => burstFirework(w * 0.5, h * 0.18, 54), 480);
      return;
    }
    if (levelNum === 5) {
      burstConfetti(115);
      burstFirework(w * 0.28, h * 0.26, 42);
      burstFirework(w * 0.72, h * 0.26, 42);
      return;
    }
    if (levelNum >= 11) {
      const ribbons = 110 + (levelNum - 11) * 18;
      burstConfetti(ribbons);
      burstFirework(w * 0.25, h * 0.26, 44);
      burstFirework(w * 0.75, h * 0.24, 44);
      if (levelNum >= 13) {
        window.setTimeout(() => burstFirework(w * 0.5, h * 0.2, 50), 420);
      }
      return;
    }
    if (levelNum >= 6) {
      burstConfetti(65 + (levelNum - 6) * 10);
      burstFirework(w * (0.28 + Math.random() * 0.44), h * 0.24, 34);
      if (levelNum >= 8) {
        window.setTimeout(() => burstFirework(w * 0.7, h * 0.28, 36), 360);
      }
      return;
    }
    // Early levels 1-4: crisp escalating sparkles
    burstConfetti(24 + (levelNum - 1) * 12);
    if (levelNum >= 3) {
      burstFirework(w * 0.5, h * 0.26, 26);
    }
  }

  function launchGrandCelebration(intensity = 2) {
    const w = window.innerWidth;
    const h = window.innerHeight;
    burstConfetti(intensity >= 3 ? 210 : intensity === 2 ? 140 : 90);
    burstFirework(w * 0.24, h * 0.26, 44);
    burstFirework(w * 0.76, h * 0.24, 44);

    if (intensity >= 2) {
      window.setTimeout(() => {
        if (state.screen !== "result") return;
        burstFirework(w * 0.5, h * 0.2, 56);
        burstConfetti(80);
      }, 650);
    }
    if (intensity >= 3) {
      window.setTimeout(() => {
        if (state.screen !== "result") return;
        burstFirework(w * 0.3, h * 0.32, 48);
        burstFirework(w * 0.7, h * 0.3, 48);
        burstConfetti(100);
      }, 1350);
    }
  }

  /* ==================== EVENT WIRING ==================== */
  function bindEvents() {
    el.btnStartGame.addEventListener("click", startNewGame);
    el.btnPlayAgain.addEventListener("click", startNewGame);

    el.btnResultHome.addEventListener("click", () => {
      window.StudioAudio.stopSpeech();
      window.StudioAudio.playClick();
      switchScreen("home");
    });

    if (el.btnReplayResultAudio) {
      el.btnReplayResultAudio.addEventListener("click", () => {
        const { correctCount, rankTitle } = computeFinalResult();
        playResultFeedbackSound(correctCount, rankTitle);
        if (correctCount > 0) {
          launchGrandCelebration(1);
        }
      });
    }

    if (el.btnAnnounceTitleVoice) {
      el.btnAnnounceTitleVoice.addEventListener("click", () => {
        const { correctCount, rankTitle } = computeFinalResult();
        const msg = buildRankAnnouncementText(correctCount, rankTitle);
        window.StudioAudio.speakRankAnnouncement(state.lang, msg, 0);
      });
    }

    // Studio Topbar Modals, Mixer & Fullscreen
    if (el.btnProfile) {
      el.btnProfile.addEventListener("click", () => {
        window.StudioAudio.playClick();
        renderProfileModal();
        openStudioModal(el.profileModal);
        if (el.profileNameInput) window.setTimeout(() => el.profileNameInput.focus(), 50);
      });
    }

    if (el.profileForm) {
      el.profileForm.addEventListener("submit", (e) => {
        e.preventDefault();
        window.StudioAudio.playClick();
        savePlayerProfile(el.profileNameInput.value, state.draftAvatar);
        closeAllStudioModals();
        if (state.screen === "result") renderResultScreen(false);
      });
    }

    if (el.btnRules) {
      el.btnRules.addEventListener("click", () => {
        window.StudioAudio.playClick();
        openStudioModal(el.rulesModal);
      });
    }

    if (el.btnScores) {
      el.btnScores.addEventListener("click", () => {
        window.StudioAudio.playClick();
        renderScoresModal();
        openStudioModal(el.scoresModal);
      });
    }

    if (el.btnNotebook) {
      el.btnNotebook.addEventListener("click", () => {
        window.StudioAudio.playClick();
        renderNotebookModal();
        openStudioModal(el.notebookModal);
      });
    }

    if (el.btnPracticeWrong) {
      el.btnPracticeWrong.addEventListener("click", () => {
        closeAllStudioModals();
        startNewGame("wrong");
      });
    }

    if (el.btnClearWrong) {
      el.btnClearWrong.addEventListener("click", () => {
        window.StudioAudio.playClick();
        saveWrongIds([]);
        renderNotebookModal();
      });
    }

    if (el.notebookList) {
      el.notebookList.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-clear-wrong]");
        if (!btn) return;
        window.StudioAudio.playClick();
        clearWrongQuestionId(btn.dataset.clearWrong);
        renderNotebookModal();
      });
    }

    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window.StudioAudio.playClick();
        closeAllStudioModals();
      });
    });

    [el.profileModal, el.rulesModal, el.scoresModal, el.notebookModal].forEach((overlay) => {
      if (!overlay) return;
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) closeAllStudioModals();
      });
    });

    if (el.btnMixer) {
      el.btnMixer.addEventListener("click", (e) => {
        e.stopPropagation();
        window.StudioAudio.playClick();
        const isOpen = el.btnMixer.getAttribute("aria-expanded") === "true";
        setTopbarLangMenuOpen(false);
        setMixerPopoverOpen(!isOpen);
      });
    }

    const persistMixLevels = () => {
      const mix = {
        master: Number(el.mixMaster.value) || 1.45,
        music: Number(el.mixMusic.value) || 0.62,
        sfx: Number(el.mixSfx.value) || 1.2
      };
      window.StudioAudio.applyConfig(mix);
      try { localStorage.setItem(STORAGE_KEYS.audioMix, JSON.stringify(mix)); } catch (_) {}
      syncMixerUI();
    };
    [el.mixMaster, el.mixMusic, el.mixSfx].forEach((inp) => {
      if (inp) inp.addEventListener("input", persistMixLevels);
    });

    if (el.mixAutoRead) {
      el.mixAutoRead.addEventListener("change", () => {
        state.autoRead = el.mixAutoRead.checked;
        try { localStorage.setItem(STORAGE_KEYS.autoRead, state.autoRead ? "1" : "0"); } catch (_) {}
        if (!state.autoRead) window.StudioAudio.stopSpeech();
        syncVoiceUI();
      });
    }

    [el.mixStyleFun, el.mixStyleTension, el.mixStyleCustom].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", () => switchMusicStyle(btn.dataset.musicStyle));
    });

    if (el.btnFullscreen) {
      el.btnFullscreen.addEventListener("click", () => {
        window.StudioAudio.playClick();
        toggleFullscreen();
      });
    }
    document.addEventListener("fullscreenchange", syncFullscreenUI);

    el.btnBrandHome.addEventListener("click", () => {
      window.StudioAudio.playClick();
      if (state.screen === "quiz" && state.phase !== "finished") {
        openConfirmModal(t("quitModalTitle"), t("quitModalDesc"), () => {
          stopTimer();
          window.StudioAudio.stopSpeech();
          window.StudioAudio.stopMusic();
          window.StudioAudio.startMusic("lobby", 1);
          switchScreen("home");
        });
      } else {
        switchScreen("home");
      }
    });

    const handleSoundToggle = () => {
      const enabled = window.StudioAudio.toggle();
      try {
        localStorage.setItem(STORAGE_KEYS.sound, enabled ? "1" : "0");
      } catch (_) {}
      syncSoundUI();
    };
    el.btnSoundTop.addEventListener("click", handleSoundToggle);
    el.btnSoundHome.addEventListener("click", handleSoundToggle);

    const switchMusicStyle = (style) => {
      window.StudioAudio.playClick();
      window.StudioAudio.setMusicStyle(style);
      try { localStorage.setItem(STORAGE_KEYS.musicStyle, window.StudioAudio.musicStyle); } catch (_) {}
      if (window.StudioAudio.enabled && !window.StudioAudio.musicRunning) {
        window.StudioAudio.startMusic(state.screen === "quiz" ? "quiz" : "lobby", 1);
      }
      syncMusicStyleUI();
    };
    if (el.btnMusicFun) el.btnMusicFun.addEventListener("click", () => switchMusicStyle("fun"));
    if (el.btnMusicTension) el.btnMusicTension.addEventListener("click", () => switchMusicStyle("tension"));

    if (el.inputCustomMp3) {
      el.inputCustomMp3.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = "";
        if (!file) return;
        await window.StudioAudio.loadCustomTrackFile(file);
        try { localStorage.setItem(STORAGE_KEYS.musicStyle, "custom"); } catch (_) {}
        if (window.StudioAudio.enabled) {
          window.StudioAudio.startMusic(state.screen === "quiz" ? "quiz" : "lobby", 1);
        }
        syncMusicStyleUI();
      });
    }

    if (el.btnClearMp3) {
      el.btnClearMp3.addEventListener("click", async () => {
        window.StudioAudio.playClick();
        await window.StudioAudio.clearCustomTrack();
        try { localStorage.setItem(STORAGE_KEYS.musicStyle, "fun"); } catch (_) {}
        syncMusicStyleUI();
      });
    }

    if (el.btnThemeToggle) {
      el.btnThemeToggle.addEventListener("click", () => {
        window.StudioAudio.playClick();
        applyTheme(state.theme === "light" ? "dark" : "light");
      });
    }

    if (el.btnLangMenu) {
      el.btnLangMenu.addEventListener("click", (e) => {
        e.stopPropagation();
        window.StudioAudio.playClick();
        const isOpen = el.btnLangMenu.getAttribute("aria-expanded") === "true";
        setTopbarLangMenuOpen(!isOpen);
      });
    }

    if (el.btnHomeLangTab) {
      el.btnHomeLangTab.addEventListener("click", () => {
        window.StudioAudio.playClick();
        const isOpen = el.btnHomeLangTab.getAttribute("aria-expanded") === "true";
        setHomeLangDrawerOpen(!isOpen);
      });
    }

    document.addEventListener("click", (e) => {
      if (el.topbarLangWrap && !el.topbarLangWrap.contains(e.target)) {
        setTopbarLangMenuOpen(false);
      }
      if (el.topbarMixerWrap && !el.topbarMixerWrap.contains(e.target)) {
        setMixerPopoverOpen(false);
      }
    });

    if (el.btnSpeakQuestion) {
      el.btnSpeakQuestion.addEventListener("click", () => {
        if (window.StudioAudio.speaking) {
          window.StudioAudio.stopSpeech();
          syncVoiceUI(false);
        } else {
          if (!window.StudioAudio.enabled) {
            window.StudioAudio.setEnabled(true);
            try { localStorage.setItem(STORAGE_KEYS.sound, "1"); } catch (_) {}
            syncSoundUI();
          }
          readCurrentQuestionAloud();
        }
      });
    }

    if (el.btnAutoRead) {
      el.btnAutoRead.addEventListener("click", () => {
        window.StudioAudio.playClick();
        state.autoRead = !state.autoRead;
        try { localStorage.setItem(STORAGE_KEYS.autoRead, state.autoRead ? "1" : "0"); } catch (_) {}
        if (!state.autoRead) {
          window.StudioAudio.stopSpeech();
        }
        syncVoiceUI();
      });
    }

    // Option clicks
    el.optionsGrid.querySelectorAll(".option-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.index);
        handleOptionClick(idx);
      });
    });

    el.btnNextQuestion.addEventListener("click", advanceAfterFeedback);

    // Jokers
    el.joker5050.addEventListener("click", useJokerFifty);
    el.jokerAudience.addEventListener("click", useJokerAudience);
    el.jokerAI.addEventListener("click", useJokerAI);
    el.jokerSwap.addEventListener("click", useJokerSwap);
    if (el.jokerDouble) el.jokerDouble.addEventListener("click", useJokerDouble);

    // Walk away & quit
    el.btnWalkAway.addEventListener("click", () => {
      if (state.phase !== "answering") return;
      const correctCount = state.history.filter((h) => h.correct).length;
      if (correctCount <= 0) return;
      window.StudioAudio.playClick();
      const xp = formatNumber(window.I18N.LEVEL_XP[correctCount - 1]);
      const rank = t("ranks")[correctCount - 1];
      openConfirmModal(t("walkModalTitle"), t("walkModalDesc", { xp, rank }), () => {
        finishGame("walk");
      });
    });

    el.btnQuitHome.addEventListener("click", () => {
      window.StudioAudio.playClick();
      openConfirmModal(t("quitModalTitle"), t("quitModalDesc"), () => {
        stopTimer();
        window.StudioAudio.stopMusic();
        window.StudioAudio.startMusic("lobby", 1);
        switchScreen("home");
      });
    });

    el.modalCancel.addEventListener("click", () => {
      window.StudioAudio.playClick();
      closeConfirmModal();
    });
    el.modalConfirm.addEventListener("click", () => {
      window.StudioAudio.playClick();
      const fn = state.modalAction;
      closeConfirmModal();
      if (typeof fn === "function") fn();
    });

    // Mobile level ladder drawer
    el.btnMobileLadder.addEventListener("click", () => {
      window.StudioAudio.playClick();
      openMobileLadder();
    });
    el.btnCloseLadder.addEventListener("click", closeMobileLadder);
    el.ladderBackdrop.addEventListener("click", closeMobileLadder);

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (!el.confirmModal.classList.contains("hidden")) {
        if (e.key === "Escape") closeConfirmModal();
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "m") {
        handleSoundToggle();
        return;
      }
      if (key === "f") {
        toggleFullscreen();
        return;
      }
      if (key === "escape") {
        closeAllStudioModals();
        setTopbarLangMenuOpen(false);
        setMixerPopoverOpen(false);
        setHomeLangDrawerOpen(false);
        closeMobileLadder();
        return;
      }
      if (state.screen === "quiz") {
        if (state.phase === "answering") {
          const map = { a: 0, b: 1, c: 2, d: 3, "1": 0, "2": 1, "3": 2, "4": 3 };
          if (key in map) {
            e.preventDefault();
            handleOptionClick(map[key]);
          }
        } else if (state.phase === "revealed" && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          advanceAfterFeedback();
        }
      }
    });

    // Unlock subtle ambient audio on first click anywhere if sound enabled
    const unlockOnce = (e) => {
      if (e.target && e.target.closest && e.target.closest(".sound-toggle")) return;
      if (window.StudioAudio.enabled && !window.StudioAudio.musicRunning) {
        window.StudioAudio.startMusic(state.screen === "quiz" ? "quiz" : "lobby", 1);
      }
      document.removeEventListener("pointerdown", unlockOnce);
    };
    document.addEventListener("pointerdown", unlockOnce, { passive: true });
  }

  /* ==================== BOOTSTRAP ==================== */
  function init() {
    const localEnv = isLocalEnvironment();
    if (el.linkAdmin) {
      if (localEnv) {
        el.linkAdmin.classList.remove("hidden");
      } else {
        el.linkAdmin.remove();
      }
    }

    const cfg = getActiveConfig();
    let savedMix = null;
    try {
      const rm = localStorage.getItem(STORAGE_KEYS.audioMix);
      if (rm) savedMix = JSON.parse(rm);
    } catch (_) {}
    window.StudioAudio.applyConfig(savedMix || cfg.audio);
    loadPlayerProfile();
    state.lang = window.I18N.TRANSLATIONS[cfg.defaultLang] ? cfg.defaultLang : "tr";
    state.theme = cfg.defaultTheme === "light" ? "light" : "dark";

    try {
      const savedLang = localStorage.getItem(STORAGE_KEYS.lang);
      if (savedLang && window.I18N.TRANSLATIONS[savedLang]) {
        state.lang = savedLang;
      }
      const savedSound = localStorage.getItem(STORAGE_KEYS.sound);
      if (savedSound === "0") {
        window.StudioAudio.enabled = false;
      }
      const savedAutoRead = localStorage.getItem(STORAGE_KEYS.autoRead);
      if (savedAutoRead === "0") {
        state.autoRead = false;
      }
      const savedMusicStyle = localStorage.getItem(STORAGE_KEYS.musicStyle);
      if (savedMusicStyle === "tension" || savedMusicStyle === "fun") {
        window.StudioAudio.musicStyle = savedMusicStyle;
      }
      // Restore previously loaded custom MP3 from IndexedDB if user picked one
      window.StudioAudio.restoreCustomTrack().then((name) => {
        if (name) {
          const pref = localStorage.getItem(STORAGE_KEYS.musicStyle);
          if (pref === "custom") {
            window.StudioAudio.setMusicStyle("custom");
          }
          syncMusicStyleUI();
        }
      }).catch(() => {});
      const savedTheme = localStorage.getItem(STORAGE_KEYS.theme);
      if (savedTheme === "light" || savedTheme === "dark") {
        state.theme = savedTheme;
      }
    } catch (_) {}

    // Warm up speech synthesis voice list early so localized consolation voice is ready
    try {
      if (window.speechSynthesis && window.speechSynthesis.getVoices) {
        window.speechSynthesis.getVoices();
      }
    } catch (_) {}

    document.documentElement.dataset.theme = state.theme;
    buildLanguageControls();
    bindEvents();
    applyStaticTranslations();
    initNeuralCanvas();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
