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
    voicePrefs: "kyz_voice_prefs",
    audioMix: "kyz_audio_mix",
    playerProfile: "kyz_player_profile",
    duelPlayer2: "kyz_duel_p2",
    wrongIds: "kyz_wrong_ids",
    bookmarks: "kyz_bookmarks",
    flashKnown: "kyz_flash_known",
    theme: "kyz_theme",
    bestXp: "kyz_best_xp",
    bestRankIdx: "kyz_best_rank_idx",
    gamesPlayed: "kyz_games_played",
    seen: "kyz_seen_ids",
    adminConfig: "kyz_admin_config",
    adminQuestions: "kyz_admin_questions",
    runHistory: "kyz_run_history",
    siteReviews: "kyz_site_reviews",
    googleUser: "kyz_google_user"
  };

  function getActiveConfig() {
    const defaults = {
      tierSeconds: { "1": 30, "2": 35, "3": 45, "4": 50, "5": 60 },
      audio: { master: 1.45, music: 0.62, sfx: 1.2 },
      safeLevels: [5, 10],
      doubleEnabled: true,
      doubleUnlockLevel: 10,
      defaultLang: "tr",
      defaultTheme: "dark",
      googleClientId: ""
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
    readOptions: false,
    voiceStyle: "lively", // "lively" | "natural" | "calm"
    player: { name: "", avatar: "🧠" },
    duelP2: { name: "", avatar: "🤖" },
    draftAvatar: "🧠",
    selectedStar: 0,
    googleUser: null,
    googleSdkRequested: false,
    playFormat: "classic", // "classic" | "blitz" | "daily" | "duel" | "flashcards"
    runFormat: "classic",
    mode: "all",
    questionStartedAt: 0,
    screen: "home", // "home" | "quiz" | "flashcards" | "result"
    deck: [],
    sparesByTier: { 1: [], 2: [], 3: [], 4: [], 5: [] },
    currentIndex: 0,
    phase: "idle", // "idle" | "answering" | "locking" | "revealed" | "finished"
    timerMax: 30,
    timeLeft: 30,
    timerId: null,
    timerPaused: false,
    presentationMode: false,
    streak: 0,
    maxStreak: 0,
    blitzXp: 0,
    duelTurn: 0,
    duelScores: [
      { xp: 0, correct: 0, total: 0 },
      { xp: 0, correct: 0, total: 0 }
    ],
    hostBubbleTimer: null,
    lastUnlockedBadges: [],
    flash: {
      deck: [],
      index: 0,
      flipped: false,
      knownIds: new Set()
    },
    eliminated: new Set(),
    jokers: { fifty: false, audience: false, ai: false, swap: false, double: false },
    doubleUnlocked: false,
    doubleJustUnlocked: false,
    doubleDipActive: false,
    doubleDipSecondChance: false,
    activeJokerView: null, // null | { type: "audience", votes } | { type: "ai", confidence, suggestedIdx } | { type: "swap" }
    lastOutcome: null, // null | { kind: "correct"|"wrong"|"timeout", chosenIdx }
    history: [], // [{ question, chosenIdx, correct, elapsedSec, playerTurn }]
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
    btnGoogleAuthNav: $("btn-google-auth-nav"),
    topbarGoogleIcon: $("topbar-google-icon"),
    topbarGooglePic: $("topbar-google-pic"),
    topbarGoogleLabel: $("topbar-google-label"),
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
    mixReadOptions: $("mix-read-options"),
    mixVoiceStyle: $("mix-voice-style"),
    btnPresentMode: $("btn-present-mode"),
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
    screenFlashcards: $("screen-flashcards"),
    screenResult: $("screen-result"),
    screenAuth: $("screen-auth"),
    btnAuthBackHome: $("btn-auth-back-home"),
    authPageLoggedOut: $("auth-page-logged-out"),
    authPageLoggedIn: $("auth-page-logged-in"),
    authPageGoogleBtn: $("auth-page-google-btn"),
    authPagePublicHint: $("auth-page-public-hint"),
    authLocalSetupCard: $("auth-local-setup-card"),
    authClientIdForm: $("auth-clientid-form"),
    authClientIdInput: $("auth-clientid-input"),
    authClientIdError: $("auth-clientid-error"),
    authProfilePicLg: $("auth-profile-pic-lg"),
    authProfileNameLg: $("auth-profile-name-lg"),
    authProfileEmailLg: $("auth-profile-email-lg"),
    btnAuthGoReviews: $("btn-auth-go-reviews"),
    btnAuthGoHome: $("btn-auth-go-home"),
    btnAuthPageSignout: $("btn-auth-page-signout"),
    btnOpenAuthFromFb: $("btn-open-auth-from-fb"),
    playFormatGrid: $("play-format-grid"),
    dailyStatusPill: $("daily-status-pill"),
    duelSetupPanel: $("duel-setup-panel"),
    duelP2Input: $("duel-p2-input"),
    duelP2Avatars: $("duel-p2-avatars"),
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
    duelHud: $("duel-hud"),
    duelCard0: $("duel-card-0"),
    duelCard1: $("duel-card-1"),
    duelP1Name: $("duel-p1-name"),
    duelP1Xp: $("duel-p1-xp"),
    duelP2Name: $("duel-p2-name"),
    duelP2Xp: $("duel-p2-xp"),
    duelTurnPill: $("duel-turn-pill"),
    qCounter: $("q-counter"),
    qTopicPill: $("q-topic-pill"),
    qFormatPill: $("q-format-pill"),
    comboPill: $("combo-pill"),
    qTierLabel: $("q-tier-label"),
    qTierStars: $("q-tier-stars"),
    timerWidget: $("timer-widget"),
    timerRing: $("timer-ring"),
    timerValue: $("timer-value"),
    btnPauseTimer: $("btn-pause-timer"),
    pauseTimerIcon: $("pause-timer-icon"),
    hostBubble: $("host-bubble"),
    hostBubbleText: $("host-bubble-text"),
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
    btnBookmarkQ: $("btn-bookmark-q"),
    bookmarkQIco: $("bookmark-q-icon"),
    bookmarkQLbl: $("bookmark-q-label"),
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
    btnFlashHome: $("btn-flash-home"),
    flashCounter: $("flash-counter"),
    flashKnownStat: $("flash-known-stat"),
    btnFlashSpeak: $("btn-flash-speak"),
    btnFlashBookmark: $("btn-flash-bookmark"),
    flashBookmarkIco: $("flash-bookmark-ico"),
    flashBookmarkLbl: $("flash-bookmark-lbl"),
    flashcard3d: $("flashcard-3d"),
    flashFrontTopic: $("flash-front-topic"),
    flashFrontStars: $("flash-front-stars"),
    flashFrontQ: $("flash-front-q"),
    flashBackAnswer: $("flash-back-answer"),
    flashBackExp: $("flash-back-exp"),
    flashBackSrc: $("flash-back-src"),
    btnFlashPrev: $("btn-flash-prev"),
    btnFlashFlip: $("btn-flash-flip"),
    btnFlashKnow: $("btn-flash-know"),
    btnFlashKnowLbl: $("btn-flash-know-lbl"),
    btnFlashNext: $("btn-flash-next"),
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
    btnDownloadCert: $("btn-download-cert"),
    duelResultBox: $("duel-result-box"),
    resultUnlockedBadges: $("result-unlocked-badges"),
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
    scoresPanelOverview: $("scores-panel-overview"),
    scoresPanelBadges: $("scores-panel-badges"),
    scoresPanelHistory: $("scores-panel-history"),
    scBestXp: $("sc-best-xp"),
    scBestRank: $("sc-best-rank"),
    scGames: $("sc-games"),
    scAvgAcc: $("sc-avg-acc"),
    scDailyStreak: $("sc-daily-streak"),
    skillRadarBox: $("skill-radar-box"),
    badgesProgressLbl: $("badges-progress-lbl"),
    badgesGrid: $("badges-grid"),
    scoresHistoryList: $("scores-history-list"),
    notebookModal: $("notebook-modal"),
    nbPanelWrong: $("nb-panel-wrong"),
    nbPanelBookmarks: $("nb-panel-bookmarks"),
    btnPracticeWrong: $("btn-practice-wrong"),
    btnPracticeWrongLbl: $("btn-practice-wrong-lbl"),
    btnClearWrong: $("btn-clear-wrong"),
    notebookList: $("notebook-list"),
    btnPracticeBookmarks: $("btn-practice-bookmarks"),
    btnPracticeBookmarksLbl: $("btn-practice-bookmarks-lbl"),
    btnClearBookmarks: $("btn-clear-bookmarks"),
    bookmarksList: $("bookmarks-list"),
    studioToastHost: $("studio-toast-host"),
    siteRatingAvg: $("site-rating-avg"),
    siteRatingCount: $("site-rating-count"),
    fbAuthGate: $("fb-auth-gate"),
    fbGoogleBtnSlot: $("fb-google-btn-slot"),
    fbGoogleSetupHint: $("fb-google-setup-hint"),
    fbSignedBar: $("fb-signed-bar"),
    fbUserPic: $("fb-user-pic"),
    fbUserName: $("fb-user-name"),
    fbUserEmail: $("fb-user-email"),
    btnGoogleSignout: $("btn-google-signout"),
    siteFeedbackForm: $("site-feedback-form"),
    starPicker: $("star-picker"),
    fbCommentInput: $("fb-comment-input"),
    fbErrorMsg: $("fb-error-msg"),
    siteReviewsList: $("site-reviews-list")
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

  function loadBookmarkIds() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.bookmarks);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveBookmarkIds(ids) {
    try {
      localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify(Array.from(new Set(ids))));
    } catch (_) {}
  }

  function isBookmarked(qid) {
    return loadBookmarkIds().includes(qid);
  }

  function toggleBookmark(qid) {
    if (!qid) return false;
    const arr = loadBookmarkIds();
    let saved = false;
    if (arr.includes(qid)) {
      saveBookmarkIds(arr.filter((id) => id !== qid));
    } else {
      arr.unshift(qid);
      saveBookmarkIds(arr);
      saved = true;
    }
    syncQuestionBookmarkUI();
    return saved;
  }

  function loadFlashKnownIds() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.flashKnown);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (_) {
      return new Set();
    }
  }

  function saveFlashKnownIds() {
    try {
      localStorage.setItem(STORAGE_KEYS.flashKnown, JSON.stringify(Array.from(state.flash.knownIds)));
    } catch (_) {}
  }

  function loadDuelP2() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.duelPlayer2);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          state.duelP2.name = typeof parsed.name === "string" ? parsed.name.slice(0, 20) : "";
          if (AVATARS.includes(parsed.avatar)) state.duelP2.avatar = parsed.avatar;
        }
      }
    } catch (_) {}
  }

  function saveDuelP2() {
    try {
      localStorage.setItem(STORAGE_KEYS.duelPlayer2, JSON.stringify(state.duelP2));
    } catch (_) {}
  }

  function getDuelP2Name() {
    const clean = (state.duelP2.name || "").trim();
    return clean || t("duelP2Default");
  }

  function showStudioToast(text) {
    if (!el.studioToastHost || !text) return;
    const toast = document.createElement("div");
    toast.className = "studio-toast";
    toast.textContent = text;
    el.studioToastHost.appendChild(toast);
    window.setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(8px)";
      toast.style.transition = "opacity 0.25s ease, transform 0.25s ease";
      window.setTimeout(() => { if (toast.parentNode) toast.parentNode.removeChild(toast); }, 280);
    }, 3400);
  }

  function showHostBubble(text, ms = 3200) {
    if (!el.hostBubble || !el.hostBubbleText || !text) return;
    if (state.hostBubbleTimer) {
      window.clearTimeout(state.hostBubbleTimer);
      state.hostBubbleTimer = null;
    }
    el.hostBubbleText.textContent = text;
    el.hostBubble.classList.remove("hidden");
    state.hostBubbleTimer = window.setTimeout(() => {
      state.hostBubbleTimer = null;
      if (el.hostBubble) el.hostBubble.classList.add("hidden");
    }, ms);
  }

  function syncQuestionBookmarkUI() {
    const q = state.deck[state.currentIndex];
    const saved = q ? isBookmarked(q.id) : false;
    if (el.btnBookmarkQ) {
      el.btnBookmarkQ.classList.toggle("saved", saved);
      el.btnBookmarkQ.setAttribute("aria-pressed", String(saved));
    }
    if (el.bookmarkQIco) el.bookmarkQIco.textContent = saved ? "★" : "☆";
    if (el.bookmarkQLbl) el.bookmarkQLbl.textContent = t(saved ? "bookmarkSavedLabel" : "bookmarkLabel");
  }

  function updateComboUI() {
    if (!el.comboPill) return;
    if (state.streak >= 2 && state.runFormat !== "duel") {
      el.comboPill.textContent = t("comboBadge", { n: state.streak });
      el.comboPill.classList.remove("hidden");
    } else {
      el.comboPill.classList.add("hidden");
    }
  }

  /* ==================== DECK BUILDER ==================== */
  function buildQuizDeck(mode, playFormat = "classic") {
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

    if (mode === "bookmarks") {
      const bmIds = new Set(loadBookmarkIds());
      const bmPool = shuffle(bank.filter((q) => bmIds.has(q.id)))
        .sort((a, b) => a.tier - b.tier)
        .slice(0, 15);
      return {
        deck: bmPool,
        sparesByTier: { 1: [], 2: [], 3: [], 4: [], 5: [] }
      };
    }

    if (playFormat === "daily" && window.StudioDaily) {
      return {
        deck: window.StudioDaily.buildDailyDeck(bank),
        sparesByTier: { 1: [], 2: [], 3: [], 4: [], 5: [] }
      };
    }

    const allowedTopics = new Set(MODE_TOPICS[mode] || MODE_TOPICS.all);
    const pool = bank.filter((q) => allowedTopics.has(q.topic));

    if (playFormat === "blitz") {
      return {
        deck: shuffle(pool).slice(0, 45),
        sparesByTier: { 1: [], 2: [], 3: [], 4: [], 5: [] }
      };
    }

    if (playFormat === "duel") {
      const duelDeck = [];
      for (let tier = 1; tier <= 5; tier++) {
        const tierList = shuffle(pool.filter((q) => q.tier === tier));
        duelDeck.push(...tierList.slice(0, 2));
      }
      if (duelDeck.length < 10) {
        const picked = new Set(duelDeck.map((q) => q.id));
        duelDeck.push(...shuffle(pool.filter((q) => !picked.has(q.id))).slice(0, 10 - duelDeck.length));
      }
      return {
        deck: duelDeck.slice(0, 10),
        sparesByTier: { 1: [], 2: [], 3: [], 4: [], 5: [] }
      };
    }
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

  function renderPlayFormatCards() {
    if (!el.playFormatGrid) return;
    const formats = [
      { id: "classic", ico: "🏆", name: t("formatClassicName"), desc: t("formatClassicDesc") },
      { id: "blitz", ico: "⚡", name: t("formatBlitzName"), desc: t("formatBlitzDesc") },
      { id: "daily", ico: "📅", name: t("formatDailyName"), desc: t("formatDailyDesc") },
      { id: "duel", ico: "⚔️", name: t("formatDuelName"), desc: t("formatDuelDesc") },
      { id: "flashcards", ico: "🃏", name: t("formatFlashName"), desc: t("formatFlashDesc") }
    ];
    el.playFormatGrid.innerHTML = "";
    formats.forEach((f) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "format-card" + (state.playFormat === f.id ? " active" : "");
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", String(state.playFormat === f.id));
      btn.dataset.format = f.id;
      btn.innerHTML = `
        <span class="format-ico" aria-hidden="true">${f.ico}</span>
        <span class="format-name">${escapeHtml(f.name)}</span>
        <span class="format-desc">${escapeHtml(f.desc)}</span>
      `;
      btn.addEventListener("click", () => {
        window.StudioAudio.playClick();
        state.playFormat = f.id;
        renderPlayFormatCards();
        renderDuelSetupPanel();
      });
      el.playFormatGrid.appendChild(btn);
    });

    if (el.dailyStatusPill && window.StudioDaily) {
      const meta = window.StudioDaily.getMeta();
      el.dailyStatusPill.classList.toggle("done", meta.completedToday);
      el.dailyStatusPill.textContent = meta.completedToday
        ? t("dailyStatusDone", { streak: meta.streak })
        : t("dailyStatusReady", { streak: meta.streak });
    }
  }

  function renderDuelSetupPanel() {
    if (!el.duelSetupPanel) return;
    const isDuel = state.playFormat === "duel";
    el.duelSetupPanel.classList.toggle("hidden", !isDuel);
    if (!isDuel) return;
    if (el.duelP2Input && el.duelP2Input.value !== state.duelP2.name) {
      el.duelP2Input.value = state.duelP2.name || "";
    }
    if (el.duelP2Input) el.duelP2Input.placeholder = t("duelP2Default");
    if (el.duelP2Avatars) {
      el.duelP2Avatars.innerHTML = "";
      AVATARS.forEach((av) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "duel-av-btn" + (state.duelP2.avatar === av ? " active" : "");
        b.textContent = av;
        b.addEventListener("click", () => {
          window.StudioAudio.playClick();
          state.duelP2.avatar = av;
          saveDuelP2();
          renderDuelSetupPanel();
        });
        el.duelP2Avatars.appendChild(b);
      });
    }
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
    syncFeedbackAuthUI();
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
    renderPlayFormatCards();
    renderDuelSetupPanel();
    renderModeCards();
    el.statBankCount.textContent = formatNumber(getBank().length);
    el.statBestScore.textContent = `${formatNumber(getBestXp())} XP`;
    renderHomeDetails();
    renderSiteReviews();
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
    if (el.mixReadOptions) el.mixReadOptions.checked = Boolean(state.readOptions);
    if (el.mixVoiceStyle) {
      el.mixVoiceStyle.querySelectorAll("[data-voice-style]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.voiceStyle === state.voiceStyle);
      });
    }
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
    const optionLines = state.readOptions
      ? [0, 1, 2, 3].map((i) => t("voiceOptionSpeak", { letter: LETTERS[i], text: (loc.o && loc.o[i]) || "" }))
      : null;
    window.StudioAudio.speakQuestion(state.lang, loc.q, (speaking) => {
      syncVoiceUI(speaking);
    }, optionLines);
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
      syncQuestionBookmarkUI();
      updateComboUI();
      if (state.runFormat === "duel") renderDuelHud();
      if (state.activeJokerView) renderJokerPanel();
      if (state.lastOutcome) renderFeedbackPanel();
      if (state.phase === "answering" && state.autoRead && window.StudioAudio.enabled) {
        readCurrentQuestionAloud();
      }
    } else if (state.screen === "flashcards") {
      renderFlashcardView();
    } else if (state.screen === "result") {
      renderResultScreen(false);
    }
  }

  function switchScreen(name) {
    state.screen = name;
    el.screenHome.classList.toggle("active", name === "home");
    el.screenQuiz.classList.toggle("active", name === "quiz");
    if (el.screenFlashcards) el.screenFlashcards.classList.toggle("active", name === "flashcards");
    el.screenResult.classList.toggle("active", name === "result");
    if (el.screenAuth) el.screenAuth.classList.toggle("active", name === "auth");
    if (el.btnGoogleAuthNav) el.btnGoogleAuthNav.classList.toggle("active-tab", name === "auth");
    el.btnMobileLadder.classList.toggle("hidden", name !== "quiz");
    if (name === "auth") syncFeedbackAuthUI();
    closeMobileLadder();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderDuelHud() {
    if (!el.duelHud) return;
    const isDuel = state.runFormat === "duel";
    el.duelHud.classList.toggle("hidden", !isDuel);
    if (!isDuel) return;
    const p1Name = `${state.player.avatar} ${getDisplayPlayerName()}`;
    const p2Name = `${state.duelP2.avatar} ${getDuelP2Name()}`;
    if (el.duelP1Name) el.duelP1Name.textContent = p1Name;
    if (el.duelP2Name) el.duelP2Name.textContent = p2Name;
    if (el.duelP1Xp) el.duelP1Xp.textContent = `${formatNumber(state.duelScores[0].xp)} XP`;
    if (el.duelP2Xp) el.duelP2Xp.textContent = `${formatNumber(state.duelScores[1].xp)} XP`;
    if (el.duelCard0) el.duelCard0.classList.toggle("active-turn", state.duelTurn === 0);
    if (el.duelCard1) el.duelCard1.classList.toggle("active-turn", state.duelTurn === 1);
    const activeName = state.duelTurn === 0 ? getDisplayPlayerName() : getDuelP2Name();
    if (el.duelTurnPill) el.duelTurnPill.textContent = `${t("duelTurnLabel")} ${activeName}`;
  }

  /* ==================== LADDER / LEVEL TREE ==================== */
  function renderLadder() {
    const ranks = t("ranks");
    const xpList = window.I18N.LEVEL_XP;
    const isBlitz = state.runFormat === "blitz";
    const total = isBlitz ? 15 : (state.deck.length || 15);
    el.ladderList.innerHTML = "";

    const safeLevels = state.runFormat === "classic" ? getSafeLevels() : [];
    const completedCount = state.history.filter((h) => h.correct).length;
    const activeRowIdx = isBlitz ? Math.min(total - 1, completedCount) : state.currentIndex;

    for (let i = total - 1; i >= 0; i--) {
      const lvlNum = i + 1;
      const li = document.createElement("li");
      li.className = "ladder-step";

      const isSafe = safeLevels.includes(lvlNum);
      if (isSafe) li.classList.add("safe");
      if (lvlNum === total) li.classList.add("top-crown");

      if (i < completedCount) {
        li.classList.add("passed");
      } else if (i === activeRowIdx && state.phase !== "finished") {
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

    el.mobileLadderText.textContent = isBlitz
      ? `${completedCount} ⚡`
      : `${Math.min(state.currentIndex + 1, total)} / ${total}`;
  }

  /* ==================== QUIZ FLOW ==================== */
  function startNewGame(overrideMode = null) {
    const bank = getBank();
    if (!bank.length) {
      alert("Soru bankası henüz yüklenmedi.");
      return;
    }

    const activeMode = typeof overrideMode === "string" ? overrideMode : state.mode;
    const activeFormat = (activeMode === "wrong" || activeMode === "bookmarks")
      ? activeMode
      : state.playFormat;

    if (activeFormat === "flashcards") {
      startFlashcardsSession();
      return;
    }

    const { deck, sparesByTier } = buildQuizDeck(activeMode, activeFormat);
    if (!deck.length) return;

    window.StudioAudio.stopSpeech();
    window.StudioAudio.playClick();
    state.runFormat = activeFormat;
    state.deck = deck;
    state.sparesByTier = sparesByTier;
    state.currentIndex = 0;
    state.phase = "answering";
    state.streak = 0;
    state.maxStreak = 0;
    state.blitzXp = 0;
    state.timerPaused = false;
    state.duelTurn = 0;
    state.duelScores = [
      { xp: 0, correct: 0, total: 0 },
      { xp: 0, correct: 0, total: 0 }
    ];
    state.lastUnlockedBadges = [];
    state.jokers = { fifty: false, audience: false, ai: false, swap: false, double: false };
    state.doubleUnlocked = false;
    state.doubleJustUnlocked = false;
    state.doubleDipActive = false;
    state.doubleDipSecondChance = false;
    state.history = [];
    state.endReason = null;

    if (el.pauseTimerIcon) el.pauseTimerIcon.textContent = "⏸";
    if (el.btnPauseTimer) el.btnPauseTimer.setAttribute("aria-pressed", "false");
    if (el.hostBubble) el.hostBubble.classList.add("hidden");
    updateComboUI();
    renderDuelHud();

    switchScreen("quiz");
    window.StudioAudio.stopMusic();
    window.StudioAudio.startMusic("quiz", 1);
    loadQuestion(0);

    if (activeFormat === "daily" && window.StudioDaily && window.StudioDaily.getMeta().completedToday) {
      showHostBubble(t("dailyPracticeNote"), 4200);
    }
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

    if (state.runFormat === "duel") {
      state.duelTurn = idx % 2;
      renderDuelHud();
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

    // Walk away only allowed in classic mode once player earned at least 1 correct answer
    el.btnWalkAway.disabled = state.runFormat !== "classic" || state.history.filter((h) => h.correct).length === 0;

    syncJokerButtons();
    syncQuestionBookmarkUI();
    updateComboUI();
    renderLadder();
    renderCurrentQuestionTextOnly();
    const cfg = getActiveConfig();
    if (state.runFormat === "blitz") {
      const blitzInitial = idx === 0 ? 90 : Math.max(1, state.timeLeft);
      if (idx === 0) state.timerMax = 90;
      state.questionStartedAt = Date.now();
      startTimer(blitzInitial, true);
    } else {
      const secs = Number(cfg.tierSeconds[String(q.tier)]) || TIER_SECONDS[q.tier] || 35;
      state.questionStartedAt = Date.now();
      startTimer(secs, false);
    }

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

    if (el.qFormatPill) {
      const formatLabels = {
        blitz: t("blitzModeBadge"),
        daily: t("dailyModeBadge"),
        duel: t("duelModeBadge"),
        wrong: t("modeWrongBadge"),
        bookmarks: t("modeBookmarksBadge")
      };
      const lbl = formatLabels[state.runFormat];
      el.qFormatPill.textContent = lbl || "";
      el.qFormatPill.classList.toggle("hidden", !lbl);
    }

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
  function startTimer(seconds, keepMax = false) {
    stopTimer();
    if (!keepMax) {
      state.timerMax = Math.max(seconds, state.timerMax && state.doubleDipSecondChance ? state.timerMax : seconds);
    }
    state.timeLeft = seconds;
    window.StudioAudio.setUrgent(state.timeLeft <= 10);
    updateTimerDisplay();

    state.timerId = window.setInterval(() => {
      if (state.phase !== "answering" || state.timerPaused) return;
      state.timeLeft = Math.max(0, state.timeLeft - 1);
      window.StudioAudio.setUrgent(state.timeLeft <= 10);
      updateTimerDisplay();

      if (state.timeLeft === 5 && state.runFormat !== "duel") {
        showHostBubble(t("hostLast5"), 2600);
      }

      if (state.timeLeft <= 10 && state.timeLeft > 0) {
        window.StudioAudio.playTick(state.timeLeft <= 5);
      }

      if (state.timeLeft === 0) {
        stopTimer();
        handleTimeout();
      }
    }, 1000);
  }

  function toggleTimerPause() {
    if (state.screen !== "quiz" || state.phase !== "answering") return;
    state.timerPaused = !state.timerPaused;
    if (el.pauseTimerIcon) el.pauseTimerIcon.textContent = state.timerPaused ? "▶" : "⏸";
    if (el.btnPauseTimer) {
      el.btnPauseTimer.setAttribute("aria-pressed", String(state.timerPaused));
      el.btnPauseTimer.setAttribute("title", t(state.timerPaused ? "presentResumeTimer" : "presentPauseTimer"));
    }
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
    state.streak = 0;
    updateComboUI();
    syncJokerButtons();
    el.btnWalkAway.disabled = true;

    const q = state.deck[state.currentIndex];
    const buttons = el.optionsGrid.querySelectorAll(".option-btn");
    buttons.forEach((b) => { b.disabled = true; });
    buttons[q.answer].classList.add("correct");
    buttons[q.answer].querySelector(".option-status-icon").textContent = "✓";

    if (window.StudioRadar) window.StudioRadar.record(q.topic, false);
    if (state.runFormat === "duel") {
      state.duelScores[state.duelTurn].total += 1;
      renderDuelHud();
    }

    state.history.push({
      question: q,
      chosenIdx: -1,
      correct: false,
      elapsedSec: state.timerMax || 30,
      playerTurn: state.runFormat === "duel" ? state.duelTurn : 0
    });
    recordWrongQuestionId(q.id);
    state.lastOutcome = { kind: "timeout", chosenIdx: -1, forceEnd: state.runFormat === "blitz" };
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
      startTimer(Math.max(state.timeLeft, 15), state.runFormat === "blitz");
      return;
    }

    state.phase = "revealed";
    state.doubleDipActive = false;
    state.doubleDipSecondChance = false;
    syncJokerButtons();

    const elapsedSec = Math.max(1, Math.round((Date.now() - (state.questionStartedAt || Date.now())) / 1000));
    const ranks = t("ranks");
    const playerName = state.runFormat === "duel"
      ? (state.duelTurn === 0 ? getDisplayPlayerName() : getDuelP2Name())
      : getDisplayPlayerName();

    if (window.StudioRadar) {
      window.StudioRadar.record(q.topic, isCorrect);
    }

    if (isCorrect) {
      buttons[chosenIdx].classList.add("correct");
      buttons[chosenIdx].querySelector(".option-status-icon").textContent = "✓";
      clearWrongQuestionId(q.id);

      state.streak += 1;
      if (state.streak > state.maxStreak) state.maxStreak = state.streak;

      const lvlNum = state.runFormat === "blitz"
        ? Math.min(15, state.history.filter((h) => h.correct).length + 1)
        : (state.currentIndex + 1);
      const isFullRun = state.runFormat === "classic" && state.deck.length >= 15;
      const isGrandWin = isFullRun && lvlNum >= state.deck.length;
      const cfg = getActiveConfig();
      const isMilestone = state.runFormat === "classic" && cfg.safeLevels.includes(lvlNum);
      const earnedRank = ranks[Math.min(14, lvlNum - 1)] || "";

      if (state.runFormat === "blitz") {
        const mult = Math.min(4, 1 + Math.floor((state.streak - 1) / 2));
        state.blitzXp += 2500 * mult;
        state.timeLeft = Math.min(120, Math.max(1, state.timeLeft) + 3);
        state.timerMax = Math.max(state.timerMax, state.timeLeft);
        updateTimerDisplay();
        window.StudioAudio.playBlitzAdjust(true);
        showHostBubble(t("hostBlitzPlus", { x: mult }), 3000);
      } else if (state.runFormat === "duel") {
        const pts = (q.tier || 1) * 5000;
        state.duelScores[state.duelTurn].xp += pts;
        state.duelScores[state.duelTurn].correct += 1;
        state.duelScores[state.duelTurn].total += 1;
        renderDuelHud();
      }

      // Passing configured unlock milestone (default Level 10) unlocks x2 Double Dip in Classic!
      if (state.runFormat === "classic" && cfg.doubleEnabled && lvlNum >= cfg.doubleUnlockLevel && !state.doubleUnlocked && lvlNum < state.deck.length) {
        state.doubleUnlocked = true;
        state.doubleJustUnlocked = true;
      }

      window.StudioAudio.playCorrect(isMilestone, isGrandWin, lvlNum);
      if (state.streak >= 2 && state.runFormat !== "duel") {
        window.StudioAudio.playComboChime(state.streak);
        if (state.runFormat !== "blitz") {
          const msg = state.streak >= 4
            ? t("hostStreak4", { n: state.streak })
            : t("hostStreak2", { name: playerName, n: state.streak });
          showHostBubble(msg, 3400);
        }
      } else if (elapsedSec <= 3 && state.runFormat !== "blitz") {
        showHostBubble(t("hostFast"), 2800);
      }
      celebrateRankUp(lvlNum);

      // Always announce earned rank title aloud in classic / mid progression
      if (state.runFormat === "classic" && !isGrandWin && lvlNum < state.deck.length && earnedRank) {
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
      state.streak = 0;

      if (state.runFormat === "blitz") {
        state.timeLeft = Math.max(0, state.timeLeft - 4);
        updateTimerDisplay();
        window.StudioAudio.playBlitzAdjust(false);
        showHostBubble(t("hostBlitzMinus"), 3000);
      } else if (state.runFormat === "duel") {
        state.duelScores[state.duelTurn].total += 1;
        renderDuelHud();
        window.StudioAudio.playWrong();
      } else {
        window.StudioAudio.playWrong();
      }
    }

    updateComboUI();
    state.history.push({
      question: q,
      chosenIdx,
      correct: isCorrect,
      elapsedSec,
      playerTurn: state.runFormat === "duel" ? state.duelTurn : 0
    });
    const blitzExpired = state.runFormat === "blitz" && state.timeLeft <= 0;
    state.lastOutcome = { kind: isCorrect ? "correct" : "wrong", chosenIdx, elapsedSec, forceEnd: blitzExpired };
    renderLadder();
    renderFeedbackPanel();
  }

  function renderFeedbackPanel() {
    const q = state.deck[state.currentIndex];
    if (!q || !state.lastOutcome) return;
    const loc = q[state.lang] || q.tr;
    const { kind, forceEnd } = state.lastOutcome;
    const isCorrect = kind === "correct";
    const isLast = state.currentIndex + 1 >= state.deck.length;
    const multiQuestionRun = state.runFormat === "blitz" || state.runFormat === "duel" || state.runFormat === "daily";

    el.feedbackPanel.classList.remove("hidden", "is-correct", "is-wrong");
    el.feedbackPanel.classList.add(isCorrect ? "is-correct" : "is-wrong");

    // Populate escalating Rank-Up Celebration Banner on every correct answer
    if (el.rankupBanner) {
      if (isCorrect) {
        const correctSoFar = state.history.filter((h) => h.correct).length;
        const lvlNum = state.runFormat === "classic"
          ? (state.currentIndex + 1)
          : Math.min(15, Math.max(1, correctSoFar));
        const idx = Math.min(14, lvlNum - 1);
        const ranks = t("ranks");
        const congrats = t("rankCongrats");
        const xpList = window.I18N.LEVEL_XP;
        const activeName = state.runFormat === "duel"
          ? `${state.duelTurn === 0 ? state.player.avatar : state.duelP2.avatar}`
          : state.player.avatar;
        const activePlayerTitle = state.runFormat === "duel"
          ? (state.duelTurn === 0 ? getDisplayPlayerName() : getDuelP2Name())
          : getDisplayPlayerName();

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
        el.rankupXp.textContent = state.runFormat === "blitz"
          ? `${formatNumber(state.blitzXp)} XP`
          : `${formatNumber(xpList[idx] || 0)} XP`;
        if (el.rankupPlayerLine) {
          el.rankupPlayerLine.textContent = `${activeName} ${t("celebratePlayer", { name: activePlayerTitle })}`;
        }
        el.rankupTitle.textContent = ranks[idx] || "";
        el.rankupMsg.textContent = (Array.isArray(congrats) && congrats[idx]) ? congrats[idx] : t("celebrateSub");

        if (el.rankupTelemetry) {
          const secs = (state.lastOutcome && state.lastOutcome.elapsedSec) || 1;
          const speedText = secs <= 8 ? t("teleSpeedFast", { s: secs }) : t("teleSpeedNormal", { s: secs });
          const safeXpNow = state.runFormat === "classic" ? getSafeXp(lvlNum) : 0;
          const safeText = safeXpNow > 0 ? `${formatNumber(safeXpNow)} XP` : t("teleNoVaultYet");
          const totalJokers = getActiveConfig().doubleEnabled ? 5 : 4;
          const usedJokers = Object.values(state.jokers).filter(Boolean).length;
          const jokersLeft = Math.max(0, totalJokers - usedJokers);
          el.rankupTelemetry.innerHTML = `
            <div class="tele-chip"><span class="tele-lbl">${escapeHtml(t("teleAnswerSpeed"))}</span><strong class="tele-val">⚡ ${escapeHtml(speedText)}</strong></div>
            <div class="tele-chip"><span class="tele-lbl">${escapeHtml(t("teleStreak"))}</span><strong class="tele-val">🔥 ${state.streak || lvlNum} / ${state.deck.length || 15}</strong></div>
            <div class="tele-chip"><span class="tele-lbl">${escapeHtml(t("teleSafeVault"))}</span><strong class="tele-val">🛡️ ${escapeHtml(safeText)}</strong></div>
            <div class="tele-chip"><span class="tele-lbl">${escapeHtml(t("teleJokersLeft"))}</span><strong class="tele-val">🃏 ${jokersLeft}</strong></div>
          `;
        }

        if (lvlNum >= 15) {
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

    const goResults = forceEnd || isLast || (!multiQuestionRun && !isCorrect);
    el.btnNextLabel.textContent = t(goResults ? "seeResults" : "nextQuestion");
  }

  function advanceAfterFeedback() {
    if (state.phase !== "revealed" || !state.lastOutcome) return;
    window.StudioAudio.playClick();

    const multiQuestionRun = state.runFormat === "blitz" || state.runFormat === "duel" || state.runFormat === "daily";
    if (state.lastOutcome.forceEnd) {
      finishGame(state.history.some((h) => h.correct) ? "win" : "lose");
      return;
    }

    if (multiQuestionRun) {
      if (state.currentIndex + 1 >= state.deck.length) {
        finishGame("win");
      } else {
        loadQuestion(state.currentIndex + 1);
      }
      return;
    }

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
    const isFullClassic = state.runFormat === "classic" && (state.deck.length || 15) >= 15;

    let earnedXp = 0;
    let achievedRankIdx = correctCount > 0 ? Math.min(ranks.length - 1, correctCount - 1) : -1;

    if (state.runFormat === "blitz") {
      earnedXp = state.blitzXp;
      achievedRankIdx = correctCount > 0 ? Math.min(ranks.length - 1, Math.floor(correctCount * 1.15) - 1) : -1;
      if (correctCount > 0 && achievedRankIdx < 0) achievedRankIdx = 0;
    } else if (state.runFormat === "duel") {
      const p1 = state.duelScores[0];
      const p2 = state.duelScores[1];
      earnedXp = Math.max(p1.xp, p2.xp);
      const maxCorrect = Math.max(p1.correct, p2.correct);
      achievedRankIdx = maxCorrect > 0 ? Math.min(ranks.length - 1, maxCorrect * 2) : -1;
    } else if (state.endReason === "win" && isFullClassic) {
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
    if (state.runFormat === "duel") {
      const p1 = state.duelScores[0];
      const p2 = state.duelScores[1];
      if (p1.xp === p2.xp && p1.correct === p2.correct) {
        return t("duelVoiceTie");
      }
      const winnerName = (p1.xp > p2.xp || (p1.xp === p2.xp && p1.correct > p2.correct))
        ? getDisplayPlayerName()
        : getDuelP2Name();
      return t("duelVoiceWin", { name: winnerName });
    }
    const name = getDisplayPlayerName();
    if (correctCount === 0) {
      return t("rankVoiceZero", { name, rank: rankTitle });
    }
    if (state.runFormat === "classic" && state.endReason === "win" && (state.deck.length || 15) >= 15) {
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
    const isDuel = state.runFormat === "duel";
    const duelP1 = state.duelScores[0];
    const duelP2 = state.duelScores[1];
    const duelTie = isDuel && duelP1.xp === duelP2.xp && duelP1.correct === duelP2.correct;
    const duelWinnerIsP1 = isDuel && !duelTie && (duelP1.xp > duelP2.xp || (duelP1.xp === duelP2.xp && duelP1.correct > duelP2.correct));

    if (shouldCelebrate) {
      recordRunHistory({
        ts: new Date().toISOString(),
        player: `${state.player.avatar} ${playerName}`,
        mode: state.runFormat === "classic" ? state.mode : state.runFormat,
        correct: correctCount,
        total: state.deck.length || 15,
        xp: earnedXp,
        rank: rankTitle,
        reason: state.endReason || "lose",
        accuracy,
        jokersUsed: usedJokers
      });

      if (state.runFormat === "daily" && window.StudioDaily) {
        window.StudioDaily.markCompleted(earnedXp);
        renderPlayFormatCards();
      }

      if (window.StudioBadges) {
        const hasFast3s = state.history.some((h) => h.correct && h.elapsedSec && h.elapsedSec <= 3);
        const unlockedNow = window.StudioBadges.evaluate({
          finished: true,
          lang: state.lang,
          playFormat: state.runFormat,
          mode: state.mode,
          endReason: state.endReason,
          correctCount,
          totalPlayed,
          hasFast3s,
          maxStreak: state.maxStreak,
          jokersUsed: usedJokers,
          duelWinner: isDuel && !duelTie
        });
        state.lastUnlockedBadges = unlockedNow;
        if (unlockedNow.length) {
          window.StudioAudio.playBadgeUnlock();
          const bDict = t("badges") || {};
          unlockedNow.forEach((id) => {
            const meta = bDict[id];
            if (meta) showStudioToast(t("badgeUnlockedToast", { title: meta.title }));
          });
        }
      }
    }

    if (el.duelResultBox) {
      el.duelResultBox.classList.toggle("hidden", !isDuel);
      if (isDuel) {
        const winnerDisplay = duelTie
          ? t("duelTieBanner")
          : t("duelWinnerBanner", {
              name: duelWinnerIsP1
                ? `${state.player.avatar} ${playerName}`
                : `${state.duelP2.avatar} ${getDuelP2Name()}`
            });
        const summary = t("duelSummaryLine", {
          p1: `${state.player.avatar} ${playerName}`,
          s1: formatNumber(duelP1.xp),
          c1: duelP1.correct,
          t1: duelP1.total || 5,
          p2: `${state.duelP2.avatar} ${getDuelP2Name()}`,
          s2: formatNumber(duelP2.xp),
          c2: duelP2.correct,
          t2: duelP2.total || 5
        });
        el.duelResultBox.innerHTML = `
          <div class="duel-result-title">${escapeHtml(winnerDisplay)}</div>
          <div class="duel-result-sub">${escapeHtml(summary)}</div>
        `;
      }
    }

    if (el.resultUnlockedBadges) {
      const unlockedIds = state.lastUnlockedBadges || [];
      el.resultUnlockedBadges.classList.toggle("hidden", unlockedIds.length === 0);
      if (unlockedIds.length && window.StudioBadges) {
        const bDict = t("badges") || {};
        const catMap = new Map(window.StudioBadges.catalog.map((c) => [c.id, c.icon]));
        el.resultUnlockedBadges.innerHTML = unlockedIds.map((id) => {
          const ico = catMap.get(id) || "🏅";
          const title = (bDict[id] && bDict[id].title) || id;
          return `<span class="unlocked-pill">${ico} ${escapeHtml(title)}</span>`;
        }).join("");
      }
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
    if (el.scDailyStreak && window.StudioDaily) {
      el.scDailyStreak.textContent = String(window.StudioDaily.getMeta().streak || 0);
    }

    let avgAcc = 0;
    if (runs.length > 0) {
      const sum = runs.reduce((acc, r) => acc + (typeof r.accuracy === "number" ? r.accuracy : Math.round(((r.correct || 0) / (r.total || 15)) * 100)), 0);
      avgAcc = Math.round(sum / runs.length);
    }
    if (el.scAvgAcc) el.scAvgAcc.textContent = `${avgAcc}%`;

    // Render Skill Radar SVG
    if (el.skillRadarBox && window.StudioRadar) {
      el.skillRadarBox.innerHTML = window.StudioRadar.renderSvg(t("radarAxes"), t("radarEmpty"));
    }

    // Render Achievements Grid
    if (el.badgesGrid && window.StudioBadges) {
      const unlocked = window.StudioBadges.getUnlockedMap();
      const bDict = t("badges") || {};
      const cat = window.StudioBadges.catalog;
      const unlockedCount = cat.filter((b) => Boolean(unlocked[b.id])).length;
      if (el.badgesProgressLbl) {
        el.badgesProgressLbl.textContent = t("badgesProgress", { u: unlockedCount, t: cat.length });
      }
      el.badgesGrid.innerHTML = cat.map((b) => {
        const isUnlocked = Boolean(unlocked[b.id]);
        const info = bDict[b.id] || { title: b.id, desc: "" };
        return `
          <div class="badge-card ${isUnlocked ? "unlocked" : "locked"}">
            <div class="badge-ico" aria-hidden="true">${b.icon}</div>
            <div class="badge-info">
              <div class="badge-title">${escapeHtml(info.title)}</div>
              <div class="badge-desc">${escapeHtml(info.desc)}</div>
            </div>
            <span class="badge-status-pill">${escapeHtml(t(isUnlocked ? "badgeUnlockedTag" : "badgeLockedTag"))}</span>
          </div>
        `;
      }).join("");
    }

    if (el.scoresHistoryList) {
      if (runs.length === 0) {
        el.scoresHistoryList.innerHTML = `<div class="empty-studio-msg">${escapeHtml(t("scoresNoRuns"))}</div>`;
      } else {
        const modesMeta = t("modes");
        const formatNames = {
          blitz: t("blitzModeBadge"),
          daily: t("dailyModeBadge"),
          duel: t("duelModeBadge"),
          wrong: t("modeWrongBadge"),
          bookmarks: t("modeBookmarksBadge")
        };
        el.scoresHistoryList.innerHTML = runs.slice(0, 15).map((r) => {
          const dt = r.ts ? new Date(r.ts).toLocaleString(state.lang === "ar" ? "ar-EG" : state.lang) : "—";
          const modeLabel = formatNames[r.mode] || (modesMeta[r.mode] && modesMeta[r.mode].name) || r.mode;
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
    const bmItems = loadBookmarkIds().map((id) => byId.get(id)).filter(Boolean);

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

    if (el.btnPracticeBookmarks) el.btnPracticeBookmarks.disabled = bmItems.length === 0;
    if (el.btnClearBookmarks) el.btnClearBookmarks.disabled = bmItems.length === 0;
    if (el.btnPracticeBookmarksLbl) el.btnPracticeBookmarksLbl.textContent = t("bookmarksPracticeBtn", { n: bmItems.length });

    if (el.bookmarksList) {
      if (bmItems.length === 0) {
        el.bookmarksList.innerHTML = `<div class="empty-studio-msg">${escapeHtml(t("bookmarksEmpty"))}</div>`;
      } else {
        el.bookmarksList.innerHTML = bmItems.map((q) => {
          const loc = q[state.lang] || q.tr;
          return `
            <div class="wrong-item-card">
              <div class="wrong-item-body">
                <div class="wrong-item-q">★ ${escapeHtml(loc.q)}</div>
                <div class="wrong-item-a">${escapeHtml(t("correctAnswerPrefix"))} ${LETTERS[q.answer]}) ${escapeHtml(loc.o[q.answer])}</div>
                <div class="wrong-item-e">${escapeHtml(loc.e)}</div>
              </div>
              <button type="button" class="btn-got-it" data-remove-bm="${escapeHtml(q.id)}">✕ ${escapeHtml(t("bookmarkRemove"))}</button>
            </div>
          `;
        }).join("");
      }
    }
  }

  /* ==================== FLASHCARDS STUDIO ENGINE ==================== */
  function startFlashcardsSession() {
    const bank = getBank();
    const allowedTopics = new Set(MODE_TOPICS[state.mode] || MODE_TOPICS.all);
    const pool = shuffle(bank.filter((q) => allowedTopics.has(q.topic)));
    if (!pool.length) return;
    state.flash.knownIds = loadFlashKnownIds();
    state.flash.deck = pool;
    state.flash.index = 0;
    state.flash.flipped = false;
    window.StudioAudio.stopSpeech();
    window.StudioAudio.playClick();
    switchScreen("flashcards");
    renderFlashcardView();
  }

  function renderFlashcardView() {
    const deck = state.flash.deck;
    if (!deck || !deck.length) return;
    const idx = Math.max(0, Math.min(deck.length - 1, state.flash.index));
    state.flash.index = idx;
    const q = deck[idx];
    const loc = q[state.lang] || q.tr;
    const topicsMap = t("topics");

    if (el.flashCounter) el.flashCounter.textContent = t("flashCounter", { n: idx + 1, total: deck.length });
    const knownCount = deck.filter((item) => state.flash.knownIds.has(item.id)).length;
    if (el.flashKnownStat) el.flashKnownStat.textContent = t("flashKnownStat", { k: knownCount, total: deck.length });

    if (el.flashFrontTopic) el.flashFrontTopic.textContent = topicsMap[q.topic] || q.topic;
    if (el.flashFrontStars) el.flashFrontStars.textContent = "★".repeat(q.tier) + "☆".repeat(5 - q.tier);
    if (el.flashFrontQ) el.flashFrontQ.textContent = loc.q;
    if (el.flashBackAnswer) el.flashBackAnswer.textContent = `${LETTERS[q.answer]}) ${loc.o[q.answer] || ""}`;
    if (el.flashBackExp) el.flashBackExp.textContent = loc.e;
    if (el.flashBackSrc) el.flashBackSrc.textContent = `${t("sourcePrefix")} ${q.source}`;

    if (el.flashcard3d) el.flashcard3d.classList.toggle("flipped", Boolean(state.flash.flipped));

    const isKnown = state.flash.knownIds.has(q.id);
    if (el.btnFlashKnow) el.btnFlashKnow.classList.toggle("active", isKnown);
    if (el.btnFlashKnowLbl) el.btnFlashKnowLbl.textContent = t(isKnown ? "flashUnmarkKnown" : "flashMarkKnown");

    const bm = isBookmarked(q.id);
    if (el.btnFlashBookmark) {
      el.btnFlashBookmark.classList.toggle("saved", bm);
      el.btnFlashBookmark.setAttribute("aria-pressed", String(bm));
    }
    if (el.flashBookmarkIco) el.flashBookmarkIco.textContent = bm ? "★" : "☆";
    if (el.flashBookmarkLbl) el.flashBookmarkLbl.textContent = t(bm ? "bookmarkSavedLabel" : "bookmarkLabel");
  }

  function flipFlashcard() {
    window.StudioAudio.playClick();
    state.flash.flipped = !state.flash.flipped;
    if (el.flashcard3d) el.flashcard3d.classList.toggle("flipped", state.flash.flipped);
  }

  function togglePresentationMode() {
    state.presentationMode = !state.presentationMode;
    document.body.classList.toggle("presentation-mode", state.presentationMode);
    if (el.btnPresentMode) el.btnPresentMode.setAttribute("aria-pressed", String(state.presentationMode));
    if (state.presentationMode) {
      showStudioToast(t("presentBannerBadge"));
    }
  }

  /* ==================== GOOGLE IDENTITY SERVICES (STRICT REAL GOOGLE SIGN-IN) ==================== */
  function isValidGoogleClientId(id) {
    return /^[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(String(id || "").trim());
  }

  function loadStoredGoogleUser() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.googleUser);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const nowSec = Math.floor(Date.now() / 1000);
      if (
        parsed &&
        parsed.sub &&
        parsed.name &&
        parsed.email &&
        parsed.emailVerified === true &&
        typeof parsed.exp === "number" &&
        parsed.exp > nowSec
      ) {
        return parsed;
      }
      localStorage.removeItem(STORAGE_KEYS.googleUser);
    } catch (_) {}
    return null;
  }

  function saveStoredGoogleUser(user) {
    state.googleUser = user || null;
    try {
      if (user) {
        localStorage.setItem(STORAGE_KEYS.googleUser, JSON.stringify(user));
      } else {
        localStorage.removeItem(STORAGE_KEYS.googleUser);
      }
    } catch (_) {}
  }

  function decodeGoogleJwt(token) {
    try {
      const parts = String(token || "").split(".");
      if (parts.length !== 3) return null;
      const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const pad = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
      const bin = atob(pad);
      const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
      const jsonStr = new TextDecoder("utf-8").decode(bytes);
      return JSON.parse(jsonStr);
    } catch (_) {
      return null;
    }
  }

  function handleGoogleCredentialResponse(resp) {
    const clientId = String(getActiveConfig().googleClientId || "").trim();
    const payload = decodeGoogleJwt(resp && resp.credential);
    const nowSec = Math.floor(Date.now() / 1000);
    const validIssuer = payload && (payload.iss === "https://accounts.google.com" || payload.iss === "accounts.google.com");
    const validAudience = payload && clientId && payload.aud === clientId;
    const validExp = payload && typeof payload.exp === "number" && payload.exp > nowSec;
    const validEmail = payload && payload.email_verified === true && typeof payload.email === "string" && payload.email.includes("@");
    const validIdentity = payload && typeof payload.sub === "string" && payload.sub.length >= 6 && typeof payload.name === "string" && payload.name.trim().length > 0;

    if (!validIssuer || !validAudience || !validExp || !validEmail || !validIdentity) {
      showStudioToast(t("authJwtRejected"));
      return;
    }

    const user = {
      sub: String(payload.sub),
      name: String(payload.name).trim().slice(0, 40),
      email: String(payload.email).trim(),
      picture: String(payload.picture || ""),
      emailVerified: true,
      exp: Number(payload.exp)
    };
    saveStoredGoogleUser(user);
    // If contestant hasn't picked a custom nickname yet, adopt their real Google name smoothly
    if (!state.player.name) {
      savePlayerProfile(user.name.slice(0, 24), state.player.avatar);
    }
    syncFeedbackAuthUI();
    renderSiteReviews();
    showStudioToast(t("fbGoogleSignedInToast", { name: user.name }));
  }

  function renderGoogleSignInButton(clientId) {
    const slots = [el.fbGoogleBtnSlot, el.authPageGoogleBtn].filter(Boolean);
    if (!slots.length || !isValidGoogleClientId(clientId)) return;
    if (window.google && window.google.accounts && window.google.accounts.id) {
      try {
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: handleGoogleCredentialResponse,
          auto_select: false,
          ux_mode: "popup"
        });
        slots.forEach((slot) => {
          slot.innerHTML = "";
          window.google.accounts.id.renderButton(slot, {
            theme: state.theme === "light" ? "outline" : "filled_black",
            size: "large",
            shape: "pill",
            text: "signin_with",
            locale: state.lang
          });
        });
      } catch (_) {}
      return;
    }
    if (!state.googleSdkRequested) {
      state.googleSdkRequested = true;
      const s = document.createElement("script");
      s.src = "https://accounts.google.com/gsi/client";
      s.async = true;
      s.defer = true;
      s.onload = () => {
        if (!state.googleUser) renderGoogleSignInButton(clientId);
      };
      document.head.appendChild(s);
    }
  }

  function syncTopbarGoogleNav() {
    const user = state.googleUser;
    const isSignedIn = Boolean(user && user.sub && user.emailVerified);
    if (el.btnGoogleAuthNav) {
      el.btnGoogleAuthNav.classList.toggle("signed-in", isSignedIn);
    }
    if (el.topbarGoogleIcon) {
      el.topbarGoogleIcon.classList.toggle("hidden", isSignedIn && Boolean(user.picture));
    }
    if (el.topbarGooglePic) {
      if (isSignedIn && user.picture) {
        el.topbarGooglePic.src = user.picture;
        el.topbarGooglePic.classList.remove("hidden");
      } else {
        el.topbarGooglePic.classList.add("hidden");
      }
    }
    if (el.topbarGoogleLabel) {
      el.topbarGoogleLabel.textContent = isSignedIn ? user.name : t("navGoogleSignIn");
    }
  }

  function syncFeedbackAuthUI() {
    syncTopbarGoogleNav();
    const user = state.googleUser;
    const isSignedIn = Boolean(user && user.sub && user.emailVerified);

    if (el.fbAuthGate) el.fbAuthGate.classList.toggle("hidden", isSignedIn);
    if (el.fbSignedBar) el.fbSignedBar.classList.toggle("hidden", !isSignedIn);
    if (el.siteFeedbackForm) el.siteFeedbackForm.classList.toggle("hidden", !isSignedIn);
    if (el.authPageLoggedOut) el.authPageLoggedOut.classList.toggle("hidden", isSignedIn);
    if (el.authPageLoggedIn) el.authPageLoggedIn.classList.toggle("hidden", !isSignedIn);

    if (isSignedIn) {
      if (el.fbUserName) el.fbUserName.textContent = user.name || "";
      if (el.fbUserEmail) el.fbUserEmail.textContent = user.email ? `(${user.email})` : "";
      if (el.authProfileNameLg) el.authProfileNameLg.textContent = user.name || "";
      if (el.authProfileEmailLg) el.authProfileEmailLg.textContent = user.email || "";
      [el.fbUserPic, el.authProfilePicLg].forEach((img) => {
        if (!img) return;
        if (user.picture) {
          img.src = user.picture;
          img.classList.remove("hidden");
        } else {
          img.classList.add("hidden");
        }
      });
      return;
    }

    const clientId = String(getActiveConfig().googleClientId || "").trim();
    const validClient = isValidGoogleClientId(clientId);
    if (el.authClientIdInput) {
      el.authClientIdInput.placeholder = t("authClientIdPlaceholder");
      if (validClient && !el.authClientIdInput.value) el.authClientIdInput.value = clientId;
    }

    if (validClient) {
      if (el.fbGoogleSetupHint) el.fbGoogleSetupHint.classList.add("hidden");
      if (el.authPagePublicHint) el.authPagePublicHint.classList.add("hidden");
      if (el.authLocalSetupCard) el.authLocalSetupCard.classList.add("hidden");
      renderGoogleSignInButton(clientId);
    } else {
      const lockedHtml = `<button type="button" class="fb-google-placeholder-btn" disabled>🔒 ${escapeHtml(t("fbGoogleBtnLabel"))}</button>`;
      if (el.fbGoogleBtnSlot) el.fbGoogleBtnSlot.innerHTML = lockedHtml;
      if (el.authPageGoogleBtn) el.authPageGoogleBtn.innerHTML = lockedHtml;

      const localEnv = isLocalEnvironment();
      if (el.fbGoogleSetupHint) {
        el.fbGoogleSetupHint.textContent = localEnv
          ? t("fbGoogleConfigHintLocal")
          : t("fbGoogleConfigHintPublic");
        el.fbGoogleSetupHint.classList.remove("hidden");
      }
      if (el.authPagePublicHint) {
        el.authPagePublicHint.textContent = t("fbGoogleConfigHintPublic");
        el.authPagePublicHint.classList.toggle("hidden", localEnv);
      }
      if (el.authLocalSetupCard) {
        el.authLocalSetupCard.classList.toggle("hidden", !localEnv);
      }
    }
  }

  async function saveLocalGoogleClientId(clientId) {
    if (!isLocalEnvironment()) return;
    const cfg = getActiveConfig();
    cfg.googleClientId = clientId;
    try {
      localStorage.setItem(STORAGE_KEYS.adminConfig, JSON.stringify(cfg));
    } catch (_) {}
    // Also persist permanently to js/config.js if local server.py API is running
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      try {
        await fetch("/api/config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cfg)
        });
      } catch (_) {}
    }
    syncFeedbackAuthUI();
    showStudioToast(t("authClientIdSavedToast"));
  }

  function signOutGoogleUser() {
    try {
      if (window.google && window.google.accounts && window.google.accounts.id) {
        window.google.accounts.id.disableAutoSelect();
      }
    } catch (_) {}
    saveStoredGoogleUser(null);
    state.selectedStar = 0;
    syncFeedbackAuthUI();
    renderSiteReviews();
    showStudioToast(t("fbGoogleSignedOutToast"));
  }

  /* ==================== SITE RATING & REVIEWS (REAL USER SUBMISSIONS ONLY) ==================== */
  function loadSiteReviews() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.siteReviews);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveSiteReviews(list) {
    try {
      localStorage.setItem(STORAGE_KEYS.siteReviews, JSON.stringify(list.slice(0, 60)));
    } catch (_) {}
  }

  function syncStarPickerUI(hoverVal = 0) {
    if (!el.starPicker) return;
    const activeCutoff = hoverVal > 0 ? hoverVal : state.selectedStar;
    el.starPicker.querySelectorAll(".star-btn").forEach((btn) => {
      const v = Number(btn.dataset.star) || 0;
      btn.classList.toggle("active", v <= state.selectedStar);
      btn.classList.toggle("hovered", hoverVal > 0 && v <= activeCutoff);
    });
  }

  function renderSiteReviews() {
    syncFeedbackAuthUI();
    const reviews = loadSiteReviews();
    if (el.fbCommentInput) {
      el.fbCommentInput.placeholder = t("feedbackCommentPlaceholder");
    }
    if (el.siteRatingCount) {
      el.siteRatingCount.textContent = t("feedbackCountLabel", { n: formatNumber(reviews.length) });
    }
    if (el.siteRatingAvg) {
      if (reviews.length === 0) {
        el.siteRatingAvg.textContent = "—";
      } else {
        const sum = reviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0);
        el.siteRatingAvg.textContent = (sum / reviews.length).toFixed(1);
      }
    }
    syncStarPickerUI(0);

    if (!el.siteReviewsList) return;
    if (reviews.length === 0) {
      el.siteReviewsList.innerHTML = `<div class="empty-studio-msg">${escapeHtml(t("feedbackEmpty"))}</div>`;
      return;
    }

    const activeSub = state.googleUser && state.googleUser.sub;
    el.siteReviewsList.innerHTML = reviews.map((rev) => {
      const starsNum = Math.max(1, Math.min(5, Number(rev.rating) || 5));
      const starsStr = "★".repeat(starsNum) + "☆".repeat(5 - starsNum);
      const dt = rev.ts ? new Date(rev.ts).toLocaleString(state.lang === "ar" ? "ar-EG" : state.lang) : "";
      const author = (rev.name || "").trim() || t("defaultPlayerName");
      const avatarHtml = rev.picture
        ? `<img src="${escapeHtml(rev.picture)}" alt="" class="fb-review-avatar-img" referrerpolicy="no-referrer">`
        : `<span>${escapeHtml(rev.avatar || "🧠")}</span>`;
      const canDelete = Boolean(activeSub && rev.googleSub && rev.googleSub === activeSub);
      return `
        <article class="fb-review-card">
          <div class="fb-review-head">
            <span class="fb-review-who">${avatarHtml}<span>${escapeHtml(author)}</span></span>
            <span class="fb-review-meta">
              <span class="fb-review-stars" aria-label="${starsNum}/5">${starsStr}</span>
              <span class="fb-review-date">${escapeHtml(dt)}</span>
              ${canDelete ? `<button type="button" class="fb-delete-btn" data-del-review="${escapeHtml(rev.id)}">${escapeHtml(t("feedbackDeleteBtn"))}</button>` : ""}
            </span>
          </div>
          ${rev.comment ? `<p class="fb-review-text">${escapeHtml(rev.comment)}</p>` : ""}
        </article>
      `;
    }).join("");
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
    el.btnStartGame.addEventListener("click", () => startNewGame());
    el.btnPlayAgain.addEventListener("click", () => startNewGame());

    if (el.duelP2Input) {
      el.duelP2Input.addEventListener("input", () => {
        state.duelP2.name = el.duelP2Input.value.slice(0, 20);
        saveDuelP2();
      });
    }

    if (el.btnDownloadCert) {
      el.btnDownloadCert.addEventListener("click", () => {
        if (!window.StudioCert) return;
        window.StudioAudio.playClick();
        const { correctCount, totalPlayed, earnedXp, rankTitle } = computeFinalResult();
        const acc = totalPlayed > 0 ? Math.round((correctCount / totalPlayed) * 100) : 0;
        const playerName = getDisplayPlayerName();
        const formatLabels = {
          classic: t("formatClassicName"),
          blitz: t("formatBlitzName"),
          daily: t("formatDailyName"),
          duel: t("formatDuelName"),
          wrong: t("modeWrongBadge"),
          bookmarks: t("modeBookmarksBadge")
        };
        const dtStr = new Date().toLocaleDateString(state.lang === "ar" ? "ar-EG" : state.lang);
        window.StudioCert.downloadPng({
          avatar: state.player.avatar,
          verifiedText: t("certVerified"),
          heading: t("certHeading"),
          playerName,
          rankTitle,
          lblScore: t("finalScore"),
          valScore: `${formatNumber(earnedXp)} XP`,
          lblCorrect: t("correctAnswers"),
          valCorrect: `${correctCount} / ${state.deck.length || 15}`,
          lblAcc: t("accuracy"),
          valAcc: `${acc}%`,
          lblMode: t("selectPlayFormat"),
          valMode: formatLabels[state.runFormat] || t("formatClassicName"),
          gameTitle: t("shortTitle"),
          dateText: dtStr
        });
      });
    }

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

    if (el.btnPracticeBookmarks) {
      el.btnPracticeBookmarks.addEventListener("click", () => {
        closeAllStudioModals();
        startNewGame("bookmarks");
      });
    }

    if (el.btnClearBookmarks) {
      el.btnClearBookmarks.addEventListener("click", () => {
        window.StudioAudio.playClick();
        saveBookmarkIds([]);
        syncQuestionBookmarkUI();
        renderNotebookModal();
      });
    }

    if (el.bookmarksList) {
      el.bookmarksList.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-remove-bm]");
        if (!btn) return;
        window.StudioAudio.playClick();
        saveBookmarkIds(loadBookmarkIds().filter((id) => id !== btn.dataset.removeBm));
        syncQuestionBookmarkUI();
        renderNotebookModal();
      });
    }

    // Tab switching in Scores & Notebook Modals
    document.querySelectorAll("[data-scores-tab]").forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        window.StudioAudio.playClick();
        const target = tabBtn.dataset.scoresTab;
        document.querySelectorAll("[data-scores-tab]").forEach((b) => {
          b.classList.toggle("active", b === tabBtn);
        });
        if (el.scoresPanelOverview) el.scoresPanelOverview.classList.toggle("hidden", target !== "overview");
        if (el.scoresPanelBadges) el.scoresPanelBadges.classList.toggle("hidden", target !== "badges");
        if (el.scoresPanelHistory) el.scoresPanelHistory.classList.toggle("hidden", target !== "history");
      });
    });

    document.querySelectorAll("[data-nb-tab]").forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        window.StudioAudio.playClick();
        const target = tabBtn.dataset.nbTab;
        document.querySelectorAll("[data-nb-tab]").forEach((b) => {
          b.classList.toggle("active", b === tabBtn);
        });
        if (el.nbPanelWrong) el.nbPanelWrong.classList.toggle("hidden", target !== "wrong");
        if (el.nbPanelBookmarks) el.nbPanelBookmarks.classList.toggle("hidden", target !== "bookmarks");
      });
    });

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

    const persistVoicePrefs = () => {
      try {
        localStorage.setItem(STORAGE_KEYS.voicePrefs, JSON.stringify({
          voiceStyle: state.voiceStyle,
          readOptions: state.readOptions
        }));
      } catch (_) {}
    };

    if (el.mixReadOptions) {
      el.mixReadOptions.addEventListener("change", () => {
        state.readOptions = el.mixReadOptions.checked;
        window.StudioAudio.setReadOptions(state.readOptions);
        persistVoicePrefs();
      });
    }

    if (el.mixVoiceStyle) {
      el.mixVoiceStyle.querySelectorAll("[data-voice-style]").forEach((btn) => {
        btn.addEventListener("click", () => {
          window.StudioAudio.playClick();
          state.voiceStyle = btn.dataset.voiceStyle || "lively";
          window.StudioAudio.setVoiceStyle(state.voiceStyle);
          persistVoicePrefs();
          syncMixerUI();
        });
      });
    }

    if (el.btnPresentMode) {
      el.btnPresentMode.addEventListener("click", () => {
        window.StudioAudio.playClick();
        togglePresentationMode();
      });
    }

    // Site Rating & Comments Form (Real User Submissions)
    if (el.starPicker) {
      el.starPicker.querySelectorAll(".star-btn").forEach((btn) => {
        const val = Number(btn.dataset.star) || 0;
        btn.addEventListener("mouseenter", () => syncStarPickerUI(val));
        btn.addEventListener("click", () => {
          window.StudioAudio.playClick();
          state.selectedStar = val;
          if (el.fbErrorMsg) el.fbErrorMsg.classList.add("hidden");
          syncStarPickerUI(0);
        });
      });
      el.starPicker.addEventListener("mouseleave", () => syncStarPickerUI(0));
    }

    if (el.btnGoogleSignout) {
      el.btnGoogleSignout.addEventListener("click", () => {
        window.StudioAudio.playClick();
        signOutGoogleUser();
      });
    }

    const openGoogleAuthScreen = () => {
      window.StudioAudio.playClick();
      if (state.screen === "quiz" && state.phase !== "finished") {
        openConfirmModal(t("quitModalTitle"), t("quitModalDesc"), () => {
          stopTimer();
          window.StudioAudio.stopSpeech();
          window.StudioAudio.stopMusic();
          window.StudioAudio.startMusic("lobby", 1);
          switchScreen("auth");
        });
      } else {
        switchScreen("auth");
      }
    };

    if (el.btnGoogleAuthNav) el.btnGoogleAuthNav.addEventListener("click", openGoogleAuthScreen);
    if (el.btnOpenAuthFromFb) el.btnOpenAuthFromFb.addEventListener("click", openGoogleAuthScreen);

    if (el.btnAuthBackHome) {
      el.btnAuthBackHome.addEventListener("click", () => {
        window.StudioAudio.playClick();
        switchScreen("home");
      });
    }
    if (el.btnAuthGoHome) {
      el.btnAuthGoHome.addEventListener("click", () => {
        window.StudioAudio.playClick();
        switchScreen("home");
      });
    }
    if (el.btnAuthGoReviews) {
      el.btnAuthGoReviews.addEventListener("click", () => {
        window.StudioAudio.playClick();
        switchScreen("home");
        const sec = $("site-feedback-section");
        if (sec) window.setTimeout(() => sec.scrollIntoView({ behavior: "smooth" }), 80);
      });
    }
    if (el.btnAuthPageSignout) {
      el.btnAuthPageSignout.addEventListener("click", () => {
        window.StudioAudio.playClick();
        signOutGoogleUser();
      });
    }
    if (el.authClientIdForm) {
      el.authClientIdForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const val = el.authClientIdInput ? el.authClientIdInput.value.trim() : "";
        if (!isValidGoogleClientId(val)) {
          if (el.authClientIdError) {
            el.authClientIdError.textContent = t("authInvalidClientId");
            el.authClientIdError.classList.remove("hidden");
          }
          return;
        }
        if (el.authClientIdError) el.authClientIdError.classList.add("hidden");
        window.StudioAudio.playClick();
        await saveLocalGoogleClientId(val);
      });
    }

    if (el.siteFeedbackForm) {
      el.siteFeedbackForm.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!state.googleUser || !state.googleUser.sub) {
          syncFeedbackAuthUI();
          return;
        }
        if (state.selectedStar < 1 || state.selectedStar > 5) {
          if (el.fbErrorMsg) {
            el.fbErrorMsg.textContent = t("feedbackStarError");
            el.fbErrorMsg.classList.remove("hidden");
          }
          return;
        }
        window.StudioAudio.playClick();
        const comment = el.fbCommentInput ? el.fbCommentInput.value.trim().slice(0, 400) : "";
        const sub = state.googleUser.sub;
        const list = loadSiteReviews().filter((r) => r.googleSub !== sub);
        list.unshift({
          id: "rev_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
          googleSub: sub,
          name: state.googleUser.name,
          picture: state.googleUser.picture || "",
          avatar: state.player.avatar || "🧠",
          rating: state.selectedStar,
          comment,
          ts: new Date().toISOString()
        });
        saveSiteReviews(list);
        state.selectedStar = 0;
        if (el.fbCommentInput) el.fbCommentInput.value = "";
        if (el.fbErrorMsg) el.fbErrorMsg.classList.add("hidden");
        renderSiteReviews();
        showStudioToast(t("feedbackSavedToast"));
      });
    }

    if (el.siteReviewsList) {
      el.siteReviewsList.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-del-review]");
        if (!btn || !state.googleUser || !state.googleUser.sub) return;
        window.StudioAudio.playClick();
        const next = loadSiteReviews().filter((r) => !(r.id === btn.dataset.delReview && r.googleSub === state.googleUser.sub));
        saveSiteReviews(next);
        renderSiteReviews();
      });
    }

    if (el.btnPauseTimer) {
      el.btnPauseTimer.addEventListener("click", () => {
        window.StudioAudio.playClick();
        toggleTimerPause();
      });
    }

    if (el.btnBookmarkQ) {
      el.btnBookmarkQ.addEventListener("click", () => {
        const q = state.deck[state.currentIndex];
        if (!q) return;
        window.StudioAudio.playClick();
        toggleBookmark(q.id);
      });
    }

    // Flashcards Studio Handlers
    if (el.btnFlashHome) {
      el.btnFlashHome.addEventListener("click", () => {
        window.StudioAudio.stopSpeech();
        window.StudioAudio.playClick();
        switchScreen("home");
      });
    }
    if (el.flashcard3d) {
      el.flashcard3d.addEventListener("click", flipFlashcard);
      el.flashcard3d.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          flipFlashcard();
        }
      });
    }
    if (el.btnFlashFlip) el.btnFlashFlip.addEventListener("click", flipFlashcard);
    if (el.btnFlashPrev) {
      el.btnFlashPrev.addEventListener("click", () => {
        if (!state.flash.deck.length) return;
        window.StudioAudio.playClick();
        window.StudioAudio.stopSpeech();
        state.flash.flipped = false;
        state.flash.index = (state.flash.index - 1 + state.flash.deck.length) % state.flash.deck.length;
        renderFlashcardView();
      });
    }
    if (el.btnFlashNext) {
      el.btnFlashNext.addEventListener("click", () => {
        if (!state.flash.deck.length) return;
        window.StudioAudio.playClick();
        window.StudioAudio.stopSpeech();
        state.flash.flipped = false;
        state.flash.index = (state.flash.index + 1) % state.flash.deck.length;
        renderFlashcardView();
      });
    }
    if (el.btnFlashKnow) {
      el.btnFlashKnow.addEventListener("click", () => {
        const q = state.flash.deck[state.flash.index];
        if (!q) return;
        window.StudioAudio.playClick();
        if (state.flash.knownIds.has(q.id)) {
          state.flash.knownIds.delete(q.id);
        } else {
          state.flash.knownIds.add(q.id);
        }
        saveFlashKnownIds();
        renderFlashcardView();
      });
    }
    if (el.btnFlashBookmark) {
      el.btnFlashBookmark.addEventListener("click", () => {
        const q = state.flash.deck[state.flash.index];
        if (!q) return;
        window.StudioAudio.playClick();
        toggleBookmark(q.id);
        renderFlashcardView();
      });
    }
    if (el.btnFlashSpeak) {
      el.btnFlashSpeak.addEventListener("click", () => {
        const q = state.flash.deck[state.flash.index];
        if (!q) return;
        if (!window.StudioAudio.enabled) {
          window.StudioAudio.setEnabled(true);
          try { localStorage.setItem(STORAGE_KEYS.sound, "1"); } catch (_) {}
          syncSoundUI();
        }
        const loc = q[state.lang] || q.tr;
        const txt = state.flash.flipped ? `${loc.o[q.answer]}. ${loc.e}` : loc.q;
        window.StudioAudio.speakQuestion(state.lang, txt);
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
      if (key === "escape") {
        closeAllStudioModals();
        setTopbarLangMenuOpen(false);
        setMixerPopoverOpen(false);
        setHomeLangDrawerOpen(false);
        closeMobileLadder();
        return;
      }
      const activeEl = document.activeElement;
      const targetEl = e.target;
      const isField = (node) => {
        if (!node || !node.tagName) return false;
        const tName = node.tagName.toUpperCase();
        return tName === "INPUT" || tName === "TEXTAREA" || tName === "SELECT" || Boolean(node.isContentEditable);
      };
      const anyStudioModalOpen = [el.profileModal, el.rulesModal, el.scoresModal, el.notebookModal]
        .some((m) => m && !m.classList.contains("hidden"));
      if (isField(activeEl) || isField(targetEl) || anyStudioModalOpen || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      if (key === "m") {
        handleSoundToggle();
        return;
      }
      if (key === "p") {
        togglePresentationMode();
        return;
      }
      if (state.screen === "flashcards") {
        if (e.key === "ArrowRight" && el.btnFlashNext) { e.preventDefault(); el.btnFlashNext.click(); }
        else if (e.key === "ArrowLeft" && el.btnFlashPrev) { e.preventDefault(); el.btnFlashPrev.click(); }
        else if ((e.key === " " || e.key === "Enter") && document.activeElement !== el.flashcard3d) {
          e.preventDefault();
          flipFlashcard();
        }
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
    if (!localEnv && el.authLocalSetupCard) {
      el.authLocalSetupCard.remove();
    }

    const cfg = getActiveConfig();
    let savedMix = null;
    try {
      const rm = localStorage.getItem(STORAGE_KEYS.audioMix);
      if (rm) savedMix = JSON.parse(rm);
    } catch (_) {}
    window.StudioAudio.applyConfig(savedMix || cfg.audio);
    loadPlayerProfile();
    loadDuelP2();
    state.googleUser = loadStoredGoogleUser();
    state.lang = window.I18N.TRANSLATIONS[cfg.defaultLang] ? cfg.defaultLang : "tr";
    state.theme = cfg.defaultTheme === "light" ? "light" : "dark";

    try {
      const savedVoiceRaw = localStorage.getItem(STORAGE_KEYS.voicePrefs);
      if (savedVoiceRaw) {
        const vp = JSON.parse(savedVoiceRaw);
        if (vp && typeof vp === "object") {
          if (vp.voiceStyle === "lively" || vp.voiceStyle === "natural" || vp.voiceStyle === "calm") {
            state.voiceStyle = vp.voiceStyle;
          }
          if (typeof vp.readOptions === "boolean") {
            state.readOptions = vp.readOptions;
          }
        }
      }
      window.StudioAudio.setVoiceStyle(state.voiceStyle);
      window.StudioAudio.setReadOptions(state.readOptions);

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
