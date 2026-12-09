/* ==========================================================================
   Procedural Web Audio API Engine (High-Output Studio Mastering)
   - Zero external MP3 dependencies (works seamlessly offline & file://)
   - Built-in DynamicsCompressor for rich, loud, distortion-free audio
   - Tense Millionaire-style synth background score that evolves by tier (1-5)
   - Crisp click, lock-in, correct, wrong, tick, joker, and victory SFX
   ========================================================================== */
(function () {
  class StudioAudioEngine {
    constructor() {
      this.ctx = null;
      this.compressor = null;
      this.masterGain = null;
      this.musicGain = null;
      this.sfxGain = null;
      this.masterVol = 1.45;
      this.musicVol = 0.62;
      this.sfxVol = 1.2;
      this.enabled = true;
      this.musicTimer = null;
      this.musicRunning = false;
      this.stepIndex = 0;
      this.tier = 1;
      this.urgent = false;
      this.mode = "lobby"; // "lobby" | "quiz"
      this.musicStyle = "fun"; // "fun" (Eglenceli Turk Hicaz Drama) | "tension" | "custom"
      this.customAudio = null;
      this.customTrackName = "";
      this.customObjectUrl = null;
      this.customDucked = false;
      this.customDuckTimer = null;
      this.noiseBuffer = null;
      this.speaking = false;
      this.speechTimer = null;
      this.speechStateCb = null;
      this._speechGen = 0;
      this.voiceStyle = "lively"; // "lively" | "natural" | "calm"
      this.readOptions = false;
      this._voices = [];
      this._initVoices();
    }

    setVoiceStyle(style) {
      if (style === "natural" || style === "calm" || style === "lively") {
        this.voiceStyle = style;
      }
    }

    setReadOptions(flag) {
      this.readOptions = Boolean(flag);
    }

    _pickBestVoice(langCode) {
      let voices = this._voices;
      if (!voices || !voices.length) {
        try {
          voices = (window.speechSynthesis && window.speechSynthesis.getVoices()) || [];
          this._voices = voices;
        } catch (_) {
          voices = [];
        }
      }
      const prefix = String(langCode || "tr").toLowerCase();
      const preferredLocaleMap = {
        tr: "tr-tr", en: "en-us", de: "de-de", fr: "fr-fr",
        es: "es-es", it: "it-it", ru: "ru-ru", ar: "ar-sa"
      };
      const targetLocale = preferredLocaleMap[prefix] || prefix;
      const matches = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith(prefix));
      if (!matches.length) return null;

      let bestVoice = matches[0];
      let bestScore = -999;
      matches.forEach((v) => {
        const name = (v.name || "").toLowerCase();
        const vLang = (v.lang || "").toLowerCase();
        let score = 0;
        if (vLang === targetLocale) score += 50;
        else if (vLang.startsWith(prefix)) score += 15;
        if (/natural|neural/i.test(name)) score += 55;
        if (/online/i.test(name)) score += 40;
        if (/google/i.test(name)) score += 38;
        if (/premium|enhanced|wavenet|siri|emel|ahmet|tolga|filiz|aria|jenny|guy|denise|henri|katja|conrad|elena|elsie|diego|dmitry|hamed|zariyah/i.test(name)) {
          score += 26;
        }
        if (v.localService === false) score += 12;
        if (/espeak|compact/i.test(name)) score -= 30;
        if (score > bestScore) {
          bestScore = score;
          bestVoice = v;
        }
      });
      return bestVoice;
    }

    _prepareSpokenText(text) {
      return String(text || "")
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
        .replace(/[→•◆◇★☆🔓🔒⚡🎯🏆🛡️🧠]/g, " ")
        .replace(/×/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    }

    _splitExpressiveClauses(cleanText) {
      if (!cleanText) return [];
      const rawParts = cleanText.split(/(?<=[?!.;:])\s+/);
      const clauses = [];
      for (const part of rawParts) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        if (clauses.length && clauses[clauses.length - 1].length < 22 && !/[?!]$/.test(clauses[clauses.length - 1])) {
          clauses[clauses.length - 1] += " " + trimmed;
        } else {
          clauses.push(trimmed);
        }
      }
      return clauses.length ? clauses : [cleanText];
    }

    setMusicDucked(isDucked) {
      this.customDucked = Boolean(isDucked);
      this._syncCustomAudioVolume();
      if (!this.ctx || !this.musicGain) return;
      const now = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(now);
      const target = isDucked ? this.musicVol * 0.28 : this.musicVol;
      this.musicGain.gain.setTargetAtTime(target, now, isDucked ? 0.08 : 0.25);
    }

    _notifySpeechState(active) {
      this.speaking = Boolean(active);
      if (typeof this.speechStateCb === "function") {
        try { this.speechStateCb(this.speaking); } catch (_) {}
      }
    }

    setUrgent(flag) {
      this.urgent = Boolean(flag);
      this._syncCustomAudioVolume();
    }

    /* ==================== CUSTOM LOCAL MP3 + INDEXEDDB ==================== */
    _openTrackDb() {
      return new Promise((resolve, reject) => {
        if (!window.indexedDB) { reject(new Error("no-idb")); return; }
        const req = window.indexedDB.open("kyz_audio_db", 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains("tracks")) {
            db.createObjectStore("tracks");
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }

    async _saveTrackBlob(blob, name) {
      try {
        const db = await this._openTrackDb();
        await new Promise((res, rej) => {
          const tx = db.transaction("tracks", "readwrite");
          tx.objectStore("tracks").put({ blob, name }, "bg");
          tx.oncomplete = res;
          tx.onerror = () => rej(tx.error);
        });
      } catch (_) {}
    }

    async restoreCustomTrack() {
      try {
        const db = await this._openTrackDb();
        const rec = await new Promise((res, rej) => {
          const tx = db.transaction("tracks", "readonly");
          const req = tx.objectStore("tracks").get("bg");
          req.onsuccess = () => res(req.result || null);
          req.onerror = () => rej(req.error);
        });
        if (rec && rec.blob) {
          this._attachCustomBlob(rec.blob, rec.name || "bg.mp3");
          return this.customTrackName;
        }
      } catch (_) {}
      return "";
    }

    async clearCustomTrack() {
      this._stopCustomAudio();
      if (this.customObjectUrl) {
        try { URL.revokeObjectURL(this.customObjectUrl); } catch (_) {}
        this.customObjectUrl = null;
      }
      this.customAudio = null;
      this.customTrackName = "";
      try {
        const db = await this._openTrackDb();
        await new Promise((res) => {
          const tx = db.transaction("tracks", "readwrite");
          tx.objectStore("tracks").delete("bg");
          tx.oncomplete = res;
          tx.onerror = res;
        });
      } catch (_) {}
      if (this.musicStyle === "custom") {
        this.setMusicStyle("fun");
      }
    }

    _attachCustomBlob(blob, name) {
      this._stopCustomAudio();
      if (this.customObjectUrl) {
        try { URL.revokeObjectURL(this.customObjectUrl); } catch (_) {}
      }
      this.customObjectUrl = URL.createObjectURL(blob);
      this.customTrackName = name || "bg.mp3";
      const audio = new Audio(this.customObjectUrl);
      audio.loop = true;
      audio.preload = "auto";
      this.customAudio = audio;
      this._syncCustomAudioVolume();
    }

    async loadCustomTrackFile(file) {
      if (!file) return "";
      this._attachCustomBlob(file, file.name);
      await this._saveTrackBlob(file, file.name);
      this.setMusicStyle("custom");
      return this.customTrackName;
    }

    _syncCustomAudioVolume() {
      if (!this.customAudio) return;
      if (!this.enabled) {
        this.customAudio.volume = 0;
        return;
      }
      const base = Math.min(1, Math.max(0.05, this.musicVol * 0.72 * (this.masterVol / 1.45)));
      const tierLift = this.mode === "quiz" ? Math.min(1, base * (0.9 + this.tier * 0.04)) : base * 0.78;
      this.customAudio.volume = this.customDucked ? Math.max(0.04, tierLift * 0.22) : Math.min(1, tierLift);
      try {
        this.customAudio.playbackRate = (this.mode === "quiz" && this.urgent) ? 1.05 : 1.0;
      } catch (_) {}
    }

    _startCustomAudio() {
      if (!this.customAudio || !this.enabled) return;
      this._syncCustomAudioVolume();
      this.customAudio.play().catch(() => {});
    }

    _stopCustomAudio() {
      if (!this.customAudio) return;
      try { this.customAudio.pause(); } catch (_) {}
    }

    setMusicStyle(style) {
      const valid = (style === "tension" || style === "custom") ? style : "fun";
      this.musicStyle = (valid === "custom" && !this.customAudio) ? "fun" : valid;
      const wasRunning = this.musicRunning;
      this.stopMusic();
      if (wasRunning && this.enabled) {
        this.startMusic(this.mode, this.tier);
      }
    }

    _getNoiseBuffer() {
      if (this.noiseBuffer && this.ctx) return this.noiseBuffer;
      if (!this.ctx) return null;
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 1.6);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
      return buffer;
    }

    _initVoices() {
      try {
        if (!window.speechSynthesis) return;
        const load = () => {
          this._voices = window.speechSynthesis.getVoices() || [];
        };
        load();
        if (typeof window.speechSynthesis.addEventListener === "function") {
          window.speechSynthesis.addEventListener("voiceschanged", load);
        } else {
          window.speechSynthesis.onvoiceschanged = load;
        }
      } catch (_) {}
    }

    stopSpeech() {
      this._speechGen++;
      if (this.speechTimer) {
        window.clearTimeout(this.speechTimer);
        this.speechTimer = null;
      }
      try {
        if (window.speechSynthesis) {
          window.speechSynthesis.cancel();
        }
      } catch (_) {}
      if (this.speaking) {
        this._notifySpeechState(false);
        this.setMusicDucked(false);
      }
    }

    /**
     * Lively multi-clause speech queue with natural broadcast prosody and generation token safety
     */
    _speakSegments(langCode = "tr", segments = [], options = {}) {
      const { delayMs = 75, forceSpeak = false, excited = false, onStateChange = null } = options;
      if (typeof onStateChange === "function") {
        this.speechStateCb = onStateChange;
      }
      if (!forceSpeak && !this.enabled) return false;
      if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return false;

      const cleanSegments = (Array.isArray(segments) ? segments : [])
        .map((seg) => ({
          text: this._prepareSpokenText(seg && seg.text),
          rateDelta: (seg && seg.rateDelta) || 0,
          pitchDelta: (seg && seg.pitchDelta) || 0,
          pauseMs: (seg && typeof seg.pauseMs === "number") ? seg.pauseMs : 120
        }))
        .filter((s) => s.text.length > 0);
      if (!cleanSegments.length) return false;

      this.stopSpeech();
      const gen = ++this._speechGen;
      const localeMap = {
        tr: "tr-TR", en: "en-US", de: "de-DE", fr: "fr-FR",
        es: "es-ES", it: "it-IT", ru: "ru-RU", ar: "ar-SA"
      };
      const styleProfiles = {
        lively: { rate: 1.03, pitch: 1.07 },
        natural: { rate: 0.98, pitch: 1.01 },
        calm: { rate: 0.9, pitch: 0.98 }
      };
      const profile = styleProfiles[this.voiceStyle] || styleProfiles.lively;

      const playSegment = (idx) => {
        if (gen !== this._speechGen) return;
        if (!forceSpeak && !this.enabled) {
          this._notifySpeechState(false);
          this.setMusicDucked(false);
          return;
        }
        if (idx >= cleanSegments.length) {
          this._notifySpeechState(false);
          if (this.enabled) this.setMusicDucked(false);
          return;
        }

        const seg = cleanSegments[idx];
        const isQuestion = /\?$/.test(seg.text);
        const isExclaim = /!$/.test(seg.text);
        const utter = new SpeechSynthesisUtterance(seg.text);
        utter.lang = localeMap[langCode] || "tr-TR";
        const voice = this._pickBestVoice(langCode);
        if (voice) utter.voice = voice;

        let rate = profile.rate + seg.rateDelta;
        let pitch = profile.pitch + seg.pitchDelta;
        if (this.voiceStyle === "lively") {
          if (isQuestion) pitch += 0.06;
          if (isExclaim) { pitch += 0.07; rate += 0.03; }
          if (idx % 2 === 1 && !isQuestion) pitch -= 0.02;
        }
        if (excited) {
          pitch += 0.04;
          rate = Math.max(0.95, rate);
        }
        utter.rate = Math.max(0.72, Math.min(1.38, rate));
        utter.pitch = Math.max(0.75, Math.min(1.45, pitch));
        utter.volume = 1.0;

        utter.onstart = () => {
          if (gen !== this._speechGen) return;
          if (this.enabled) this.setMusicDucked(true);
          this._notifySpeechState(true);
        };

        const advance = () => {
          if (gen !== this._speechGen) return;
          if (idx + 1 >= cleanSegments.length) {
            this._notifySpeechState(false);
            if (this.enabled) this.setMusicDucked(false);
          } else {
            const gap = this.voiceStyle === "calm" ? seg.pauseMs + 90 : seg.pauseMs;
            this.speechTimer = window.setTimeout(() => {
              this.speechTimer = null;
              playSegment(idx + 1);
            }, Math.max(40, gap));
          }
        };
        utter.onend = advance;
        utter.onerror = advance;

        try {
          window.speechSynthesis.speak(utter);
        } catch (_) {
          this._notifySpeechState(false);
          if (this.enabled) this.setMusicDucked(false);
        }
      };

      const startQueue = () => {
        if (gen !== this._speechGen) return;
        try {
          if (typeof window.speechSynthesis.resume === "function") {
            window.speechSynthesis.resume();
          }
        } catch (_) {}
        playSegment(0);
      };

      if (delayMs > 0) {
        this.speechTimer = window.setTimeout(() => {
          this.speechTimer = null;
          startQueue();
        }, delayMs);
      } else {
        startQueue();
      }
      return true;
    }

    /**
     * ALWAYS speaks the contestant's earned rank/title aloud ("ne olursa olsun seslendirilsin ünvanı"),
     * regardless of autoRead or mute toggle, with expressive studio anchor prosody.
     */
    speakRankAnnouncement(langCode = "tr", text = "", delayMs = 380, onStateChange = null) {
      const clean = this._prepareSpokenText(text);
      if (!clean) return false;
      const clauses = this._splitExpressiveClauses(clean).map((c) => ({
        text: c,
        rateDelta: -0.02,
        pitchDelta: 0.03,
        pauseMs: 140
      }));
      return this._speakSegments(langCode, clauses, {
        delayMs,
        forceSpeak: true,
        excited: true,
        onStateChange
      });
    }

    /**
     * Speaks the active quiz question (and optionally its 4 choices) in lively multi-clause intonation,
     * smoothly ducking the background studio groove while narrating.
     */
    speakQuestion(langCode = "tr", text = "", onStateChange = null, optionLines = null) {
      const cleanQ = this._prepareSpokenText(text);
      if (!cleanQ) return false;
      const segments = this._splitExpressiveClauses(cleanQ).map((c, idx, arr) => ({
        text: c,
        rateDelta: idx === arr.length - 1 ? -0.02 : 0.01,
        pitchDelta: idx === 0 ? 0.04 : 0,
        pauseMs: idx === arr.length - 1 ? 220 : 105
      }));

      if (Array.isArray(optionLines) && optionLines.length > 0 && this.readOptions) {
        optionLines.forEach((line) => {
          const cleanOpt = this._prepareSpokenText(line);
          if (cleanOpt) {
            segments.push({
              text: cleanOpt,
              rateDelta: 0.02,
              pitchDelta: -0.01,
              pauseMs: 135
            });
          }
        });
      }

      return this._speakSegments(langCode, segments, {
        delayMs: 75,
        forceSpeak: false,
        excited: false,
        onStateChange
      });
    }

    speakQuickHost(langCode = "tr", text = "", delayMs = 120) {
      const clean = this._prepareSpokenText(text);
      if (!clean || !this.enabled) return false;
      return this._speakSegments(langCode, [{ text: clean, rateDelta: 0.04, pitchDelta: 0.05, pauseMs: 80 }], {
        delayMs,
        forceSpeak: false,
        excited: true
      });
    }

    init() {
      if (this.ctx) {
        if (this.ctx.state === "suspended" && this.enabled) {
          this.ctx.resume().catch(() => {});
        }
        return true;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      try {
        this.ctx = new AudioCtx();

        // Studio limiter/compressor so boosted volume stays punchy without clipping
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -10;
        this.compressor.knee.value = 16;
        this.compressor.ratio.value = 4.5;
        this.compressor.attack.value = 0.003;
        this.compressor.release.value = 0.14;
        this.compressor.connect(this.ctx.destination);

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.enabled ? this.masterVol : 0.0001;
        this.masterGain.connect(this.compressor);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.musicVol;
        this.musicGain.connect(this.masterGain);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxVol;
        this.sfxGain.connect(this.masterGain);
        return true;
      } catch (_) {
        return false;
      }
    }

    applyConfig(audioCfg) {
      if (!audioCfg || typeof audioCfg !== "object") return;
      if (typeof audioCfg.master === "number" && !Number.isNaN(audioCfg.master)) {
        this.masterVol = Math.max(0.2, Math.min(2.0, audioCfg.master));
      }
      if (typeof audioCfg.music === "number" && !Number.isNaN(audioCfg.music)) {
        this.musicVol = Math.max(0.0, Math.min(1.2, audioCfg.music));
      }
      if (typeof audioCfg.sfx === "number" && !Number.isNaN(audioCfg.sfx)) {
        this.sfxVol = Math.max(0.0, Math.min(1.8, audioCfg.sfx));
      }
      if (this.ctx) {
        const now = this.ctx.currentTime;
        if (this.masterGain) {
          this.masterGain.gain.setTargetAtTime(this.enabled ? this.masterVol : 0.0001, now, 0.05);
        }
        if (this.musicGain) {
          this.musicGain.gain.setTargetAtTime(this.musicVol, now, 0.05);
        }
        if (this.sfxGain) {
          this.sfxGain.gain.setTargetAtTime(this.sfxVol, now, 0.05);
        }
      }
      this._syncCustomAudioVolume();
    }

    setEnabled(flag) {
      this.enabled = Boolean(flag);
      if (this.enabled) {
        this.init();
      }
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(this.enabled ? this.masterVol : 0.0001, now, 0.05);
        if (this.enabled && this.ctx.state === "suspended") {
          this.ctx.resume().catch(() => {});
        }
      }
      if (!this.enabled) {
        this.stopMusic();
        this.stopSpeech();
      } else if (this.mode === "quiz" || this.mode === "lobby") {
        this.startMusic(this.mode, this.tier);
      }
    }

    toggle() {
      this.setEnabled(!this.enabled);
      if (this.enabled) this.playClick();
      return this.enabled;
    }

    duckMusic(durationSec = 1.0) {
      if (this.customAudio) {
        this.customDucked = true;
        this._syncCustomAudioVolume();
        if (this.customDuckTimer) window.clearTimeout(this.customDuckTimer);
        this.customDuckTimer = window.setTimeout(() => {
          this.customDuckTimer = null;
          if (!this.speaking) {
            this.customDucked = false;
            this._syncCustomAudioVolume();
          }
        }, Math.round(durationSec * 1000));
      }
      if (!this.ctx || !this.musicGain) return;
      const now = this.ctx.currentTime;
      this.musicGain.gain.cancelScheduledValues(now);
      this.musicGain.gain.setTargetAtTime(this.musicVol * 0.25, now, 0.04);
      this.musicGain.gain.setTargetAtTime(this.musicVol, now + durationSec, 0.22);
    }

    startMusic(mode = "quiz", tier = 1) {
      this.mode = mode;
      this.tier = Math.max(1, Math.min(5, tier));
      if (mode !== "quiz") this.urgent = false;
      if (!this.enabled) return;
      if (!this.init()) return;

      if (this.musicStyle === "custom" && this.customAudio) {
        this.musicRunning = true;
        this._startCustomAudio();
        return;
      }
      if (this.musicRunning) return;

      this.musicRunning = true;
      this.stepIndex = 0;
      const tick = () => {
        if (!this.musicRunning || !this.enabled || !this.ctx) return;
        if (this.musicStyle === "custom" && this.customAudio) return;
        if (this.ctx.state === "running") {
          if (this.musicStyle === "fun") {
            this._playFunOrientalStep(this.stepIndex++);
          } else {
            this._playMusicStep(this.stepIndex++);
          }
        }
        let intervalMs = this.musicStyle === "fun" ? 190 : 360;
        if (this.mode === "quiz") {
          if (this.musicStyle === "fun") {
            intervalMs = Math.max(150, 182 - (this.tier - 1) * 6);
            if (this.urgent) intervalMs = Math.max(134, intervalMs - 16);
          } else {
            intervalMs = Math.max(168, 245 - (this.tier - 1) * 14);
            if (this.urgent) intervalMs = Math.max(142, intervalMs - 24);
          }
        }
        this.musicTimer = window.setTimeout(tick, intervalMs);
      };
      tick();
    }

    setTier(tier) {
      this.tier = Math.max(1, Math.min(5, tier));
      this._syncCustomAudioVolume();
    }

    stopMusic() {
      this.musicRunning = false;
      this._stopCustomAudio();
      if (this.musicTimer) {
        window.clearTimeout(this.musicTimer);
        this.musicTimer = null;
      }
    }

    /**
     * Playful, upbeat Turkish Hicaz / Arabesk-Drama Synth Quiz Groove
     * Warm, entertaining, and adapted to every quiz tier (zero scary horror vibe!)
     */
    _playFunOrientalStep(step) {
      const bar = Math.floor(step / 16) % 8;
      const pos = step % 16;

      // Turkish Hicaz progression (D Hicaz -> Eb -> Gm -> Cm -> D) — dramatic comedy flair!
      const bassRoots = [73.42, 73.42, 77.78, 73.42, 98.00, 77.78, 65.41, 73.42];
      const chords = [
        [146.83, 185.00, 220.00], // D major (Hicaz tonic)
        [146.83, 185.00, 220.00], // D
        [155.56, 196.00, 233.08], // Eb (classic arabesk lift!)
        [146.83, 185.00, 220.00], // D
        [196.00, 233.08, 293.66], // Gm (expressive drama!)
        [155.56, 196.00, 233.08], // Eb
        [130.81, 155.56, 196.00], // Cm
        [146.83, 185.00, 220.00]  // D resolve
      ];
      const root = bassRoots[bar];
      const chord = chords[bar];
      const energy = this.mode === "lobby" ? 0.78 : (0.9 + (this.tier - 1) * 0.06);

      // 1. Bouncy Darbuka / Oriental Pop Rhythm (Düm - tek - ka - Düm - tek)
      if (pos === 0 || pos === 6 || (this.mode === "quiz" && pos === 10)) {
        this._playHeartbeat(0.42 * energy, 118);
      }
      if (pos === 4 || pos === 12) {
        this._playPercTick(0.16 * energy, 2100);
      } else if (pos === 2 || pos === 8 || pos === 14 || (this.urgent && pos % 2 === 1)) {
        this._playPercTick(0.065 * energy, 3600);
      }

      // 2. Bouncy Off-Beat Bass Groove
      if (pos === 0 || pos === 6 || pos === 8 || pos === 12) {
        const bFreq = pos === 12 ? root * 1.5 : root;
        this._synthNote(bFreq, 0.19, "triangle", 0.34 * energy, this.musicGain, 520);
      }

      // 3. Warm Expressive Oriental Strings Pad on bar start
      if (pos === 0) {
        chord.forEach((f) => {
          this._synthNote(f, 2.2, "triangle", 0.085 * energy, this.musicGain, 1250);
          if (this.tier >= 3 && this.mode === "quiz") {
            this._synthNote(f * 2, 2.0, "sine", 0.045 * energy, this.musicGain, 2000);
          }
        });
      }

      // 4. Catchy Playful Hicaz Plucked Synth-Bağlama Lead Melody (8-bar hook!)
      const hooks = [
        [293.66, 0, 369.99, 0, 392.00, 369.99, 311.13, 0, 293.66, 0, 311.13, 0, 369.99, 0, 0, 0],
        [392.00, 0, 440.00, 0, 392.00, 369.99, 311.13, 0, 293.66, 0, 0, 0, 311.13, 293.66, 0, 0],
        [311.13, 0, 392.00, 0, 466.16, 0, 440.00, 392.00, 369.99, 0, 392.00, 0, 311.13, 0, 0, 0],
        [369.99, 0, 392.00, 369.99, 311.13, 0, 293.66, 0, 293.66, 0, 0, 0, 0, 0, 0, 0],
        [392.00, 0, 466.16, 0, 523.25, 466.16, 440.00, 0, 392.00, 0, 440.00, 0, 466.16, 0, 0, 0],
        [466.16, 0, 440.00, 392.00, 369.99, 0, 392.00, 0, 311.13, 0, 369.99, 0, 311.13, 0, 0, 0],
        [392.00, 0, 369.99, 311.13, 293.66, 0, 311.13, 0, 369.99, 392.00, 369.99, 311.13, 293.66, 0, 0, 0],
        [293.66, 0, 311.13, 369.99, 392.00, 0, 369.99, 311.13, 293.66, 0, 0, 0, 220.00, 0, 293.66, 0]
      ];
      const leadFreq = hooks[bar][pos];
      if (leadFreq > 0) {
        const vol = (this.mode === "lobby" ? 0.12 : 0.145) * energy;
        this._synthNote(leadFreq, 0.24, "sawtooth", vol * 0.48, this.musicGain, 2100);
        this._synthNote(leadFreq, 0.28, "triangle", vol * 0.85, this.musicGain, 2800);
      }
    }

    _playHeartbeat(strength = 0.5, pitchStart = 88) {
      if (!this.ctx || !this.musicGain) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(pitchStart, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(strength, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.24);
    }

    _playPercTick(volume = 0.09, freq = 2600) {
      const buf = this._getNoiseBuffer();
      if (!buf || !this.ctx || !this.musicGain) return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const hp = this.ctx.createBiquadFilter();
      hp.type = "bandpass";
      hp.frequency.setValueAtTime(freq, now);
      hp.Q.setValueAtTime(3.2, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(volume, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);
      src.connect(hp);
      hp.connect(g);
      g.connect(this.musicGain);
      src.start(now, Math.random() * 0.8, 0.05);
    }

    _playMusicStep(step) {
      // Structured 8-bar cinematic suspense arc (128 steps = 8 bars x 16 steps)
      const bar = Math.floor(step / 16) % 8;
      const pos = step % 16;

      if (this.mode === "lobby") {
        // Atmospheric, futuristic dark-studio tension bed (not sleepy, builds anticipation)
        const lobbyRoots = [73.42, 69.30, 65.41, 61.74]; // Chromatic descent D2 -> C#2 -> C2 -> B1
        const root = lobbyRoots[bar % 4];
        if (pos === 0) {
          this._playHeartbeat(0.36, 76);
          this._synthNote(root, 1.4, "triangle", 0.34, this.musicGain, 340);
          this._synthNote(root * 2, 2.2, "sine", 0.14, this.musicGain, 760);
          this._synthNote(root * 3, 2.2, "triangle", 0.1, this.musicGain, 1020);
        }
        if (pos === 6 || pos === 12) {
          this._synthNote(root * 4.756, 0.26, "sine", 0.07, this.musicGain, 1400);
        }
        if (pos % 4 === 2) {
          this._playPercTick(0.04, 2100);
        }
        return;
      }

      // === PLANNED 8-BAR MILLIONAIRE THRILLER SUSPENSE SCORE ===
      // Classic descending chromatic minor-thriller bass progression:
      // Bar 0: Dm9 (D2)  | Bar 1: Dm(maj7)/C# (C#2) | Bar 2: Dm7/C (C2) | Bar 3: G/B (B1)
      // Bar 4: Bbmaj7    | Bar 5: A7b9 (A1)         | Bar 6: Gm7 (G1)   | Bar 7: A7sus4 -> Climax
      const bassRoots = [73.42, 69.30, 65.41, 61.74, 58.27, 55.00, 49.00, 55.00];
      const padChords = [
        [146.83, 174.61, 220.00, 329.63], // Dm9
        [138.59, 174.61, 220.00, 293.66], // Dm/C#
        [130.81, 174.61, 220.00, 293.66], // Dm7/C
        [123.47, 174.61, 220.00, 293.66], // Bm7b5 feel
        [116.54, 174.61, 220.00, 293.66], // Bbmaj7
        [110.00, 138.59, 174.61, 233.08], // A7b9 (maximum dark tension!)
        [98.00,  146.83, 174.61, 233.08], // Gm7
        [110.00, 146.83, 185.00, 220.00]  // A7sus/climax resolve
      ];

      const root = bassRoots[bar];
      const chord = padChords[bar];
      // Planned dynamic intensity curve across the 8-bar phrase (bars 4-7 escalate!)
      const phraseTension = bar < 4 ? 0.85 : (bar < 6 ? 1.05 : 1.22);
      const tierBoost = 1 + (this.tier - 1) * 0.14 + (this.urgent ? 0.22 : 0);
      const filterSweep = 340 + bar * 95 + this.tier * 70 + (this.urgent ? 260 : 0);

      // 1. CINEMATIC DOUBLE-HEARTBEAT (Lub-Dub) — Iconic hot-seat tension pulse!
      if (pos === 0 || pos === 8) {
        this._playHeartbeat(0.56 * phraseTension, 94);
        this._synthNote(root, 0.42, "sawtooth", 0.34 * phraseTension, this.musicGain, filterSweep * 0.65);
        this._synthNote(root, 0.46, "triangle", 0.46 * phraseTension, this.musicGain, filterSweep * 0.8);
      } else if (pos === 2 || pos === 10) {
        // The softer "dub" second heartbeat thump
        this._playHeartbeat(0.32 * phraseTension, 72);
      } else if ((this.tier >= 4 || this.urgent || bar >= 6) && (pos === 14)) {
        // Pre-bar anticipation double-hit in climactic bars/tiers
        this._playHeartbeat(0.42, 84);
      }

      // 2. DARK SWELLING THRILLER STRINGS PAD (on bar downbeat)
      if (pos === 0) {
        chord.forEach((freq, idx) => {
          const vol = (idx === 3 ? 0.075 : 0.11) * phraseTension;
          this._synthNote(freq, 2.75, "sawtooth", vol * 0.55, this.musicGain, filterSweep);
          this._synthNote(freq * 1.003, 2.75, "triangle", vol * 0.85, this.musicGain, filterSweep * 1.15);
        });
      }

      // 3. PLANNED SUSPENSE OSTINATO (tight, mysterious staccato pulse)
      const ostinatoPattern = [
        293.66, 0, 329.63, 293.66, 349.23, 0, 329.63, 293.66,
        293.66, 0, 349.23, 329.63, 233.08, 0, 220.00, 277.18
      ]; // D4-E4-F4-Bb3-A3-C#4 dark minor-2nd suspense motif
      const ostFreq = ostinatoPattern[pos];
      if (ostFreq > 0 && (pos % 2 === 0 || bar >= 4 || this.tier >= 3 || this.urgent)) {
        const ostVol = (pos % 4 === 0 ? 0.1 : 0.068) * phraseTension * Math.min(1.35, tierBoost);
        this._synthNote(ostFreq, 0.11, "triangle", ostVol, this.musicGain, 1450 + bar * 120);
      }

      // 4. CRISP STUDIO CLOCK / SUSPENSE PERCUSSION GRID
      if (pos % 4 === 2) {
        this._playPercTick(0.07 * phraseTension, 2400);
      } else if ((bar >= 4 || this.tier >= 3 || this.urgent) && pos % 2 === 1) {
        this._playPercTick(0.045 * phraseTension, 3400);
      }

      // 5. EERIE SONAR / HIGH TENSION PING AT PHRASE TRANSITIONS (Bar 4 & Bar 7)
      if ((bar === 4 || bar === 7) && pos === 0) {
        this._synthNote(880, 0.9, "sine", 0.095, this.musicGain, 2600);
        this._synthNote(932.33, 0.9, "sine", 0.055, this.musicGain, 2400, 0.06); // A5 + Bb5 minor-2nd shiver!
      }

      // 6. BAR 7 RISING TENSION CRESCENDO INTO NEXT CYCLE
      if (bar === 7 && pos >= 12) {
        const riserFreq = 220 * Math.pow(1.06, pos - 11);
        this._synthNote(riserFreq, 0.22, "sawtooth", 0.09 + (pos - 12) * 0.025, this.musicGain, 900 + (pos - 12) * 320);
      }
    }

    _synthNote(freq, duration, type, volume, dest, filterHz = 2400, delay = 0) {
      if (!this.ctx || !dest) return;
      const start = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(filterHz, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(volume, start + Math.min(0.02, duration * 0.18));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);

      osc.start(start);
      osc.stop(start + duration + 0.03);
    }

    playClick() {
      if (!this.enabled || !this.init()) return;
      this._synthNote(780, 0.075, "triangle", 0.38, this.sfxGain, 3200);
      this._synthNote(1220, 0.05, "sine", 0.22, this.sfxGain, 3800, 0.012);
    }

    playLock() {
      if (!this.enabled || !this.init()) return;
      this.duckMusic(0.8);
      this._synthNote(110, 0.5, "sawtooth", 0.45, this.sfxGain, 480);
      this._synthNote(220, 0.48, "triangle", 0.42, this.sfxGain, 1100, 0.03);
      this._synthNote(330, 0.55, "sine", 0.34, this.sfxGain, 1600, 0.09);
    }

    playCorrect(isMilestone = false, isGrandWin = false, levelNum = 1) {
      if (!this.enabled || !this.init()) return;
      const lvl = Math.max(1, Math.min(15, Number(levelNum) || 1));

      if (isGrandWin || lvl >= 15) {
        this.playApplause(3);
        const notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51, 1567.98];
        notes.forEach((f, idx) => {
          this._synthNote(f, idx === notes.length - 1 ? 1.45 : 0.28, "triangle", 0.5, this.sfxGain, 4400, idx * 0.1);
          this._synthNote(f / 2, 0.52, "sawtooth", 0.3, this.sfxGain, 1600, idx * 0.1);
        });
        return;
      }

      if (isMilestone || lvl === 10 || lvl === 5) {
        const isSecond = lvl >= 10;
        this.duckMusic(isSecond ? 2.6 : 1.9);
        this._playShortCheer(isSecond ? 2.2 : 1.45, isSecond ? 0.34 : 0.24);
        const notes = isSecond
          ? [440, 554.37, 659.25, 880, 1108.73, 1318.51]
          : [440, 554.37, 659.25, 880, 1108.73];
        notes.forEach((f, idx) => {
          this._synthNote(f, idx === notes.length - 1 ? 0.85 : 0.38, "triangle", 0.48, this.sfxGain, 3800, idx * 0.085);
          this._synthNote(f / 2, 0.5, "sine", 0.34, this.sfxGain, 1500, idx * 0.085);
        });
        return;
      }

      // Escalating rank-up fanfare: pitches lift & harmonies thicken as level climbs 1..14
      const pitchShift = Math.pow(1.032, lvl - 1);
      const isElite = lvl >= 11;
      const isMid = lvl >= 6;
      this.duckMusic(isElite ? 1.85 : isMid ? 1.35 : 1.05);

      if (isElite) {
        // Elite levels 11-14: rich 5-note triumphant arpeggio + brief crowd cheer
        this._playShortCheer(1.3, 0.24);
        const seq = [440, 554.37, 659.25, 880, 1108.73];
        seq.forEach((base, idx) => {
          const f = base * (1 + (lvl - 11) * 0.045);
          this._synthNote(f, idx === 4 ? 0.72 : 0.26, "triangle", 0.46, this.sfxGain, 3800, idx * 0.07);
          this._synthNote(f / 2, 0.44, "sine", 0.3, this.sfxGain, 1400, idx * 0.07);
        });
      } else if (isMid) {
        // Mid levels 6-9: lush 4-note major9 shimmer
        const seq = [493.88, 622.25, 739.99, 987.77];
        seq.forEach((base, idx) => {
          const f = base * (1 + (lvl - 6) * 0.03);
          this._synthNote(f, idx === 3 ? 0.62 : 0.24, "triangle", 0.44, this.sfxGain, 3600, idx * 0.07);
        });
        this._synthNote(369.99 * (1 + (lvl - 6) * 0.03), 0.55, "sine", 0.28, this.sfxGain, 1500, 0.14);
      } else {
        // Early levels 1-4: crisp ascending triad climbing brighter with each level
        this._synthNote(523.25 * pitchShift, 0.22, "triangle", 0.42, this.sfxGain, 3200, 0);
        this._synthNote(659.25 * pitchShift, 0.26, "triangle", 0.44, this.sfxGain, 3400, 0.075);
        this._synthNote(783.99 * pitchShift, 0.52, "triangle", 0.48, this.sfxGain, 3800, 0.15);
        this._synthNote(392.0 * pitchShift, 0.48, "sine", 0.28, this.sfxGain, 1400, 0.15);
      }
    }

    _playShortCheer(duration = 1.4, peak = 0.24) {
      const noiseBuf = this._getNoiseBuffer();
      if (!noiseBuf || !this.ctx || !this.sfxGain) return;
      const now = this.ctx.currentTime;
      const bed = this.ctx.createBufferSource();
      bed.buffer = noiseBuf;
      bed.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1250, now);
      bp.Q.setValueAtTime(0.95, now);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.18);
      g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      bed.connect(bp);
      bp.connect(g);
      g.connect(this.sfxGain);
      bed.start(now);
      bed.stop(now + duration + 0.05);

      const claps = Math.round(duration * 22);
      for (let i = 0; i < claps; i++) {
        const start = now + (i / claps) * (duration - 0.2) + Math.random() * 0.08;
        const len = 0.03 + Math.random() * 0.04;
        const src = this.ctx.createBufferSource();
        src.buffer = noiseBuf;
        const flt = this.ctx.createBiquadFilter();
        flt.type = "bandpass";
        flt.frequency.setValueAtTime(1000 + Math.random() * 1700, start);
        flt.Q.setValueAtTime(1.4, start);
        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(0.0001, start);
        cg.gain.linearRampToValueAtTime(peak * (0.65 + Math.random() * 0.55), start + 0.004);
        cg.gain.exponentialRampToValueAtTime(0.0001, start + len);
        src.connect(flt);
        flt.connect(cg);
        cg.connect(this.sfxGain);
        src.start(start, Math.random() * 0.9, len + 0.02);
      }
    }

    playWrong() {
      if (!this.enabled || !this.init()) return;
      this.duckMusic(1.7);
      if (this.musicStyle !== "tension") {
        // Comical dramatic Turkish Hicaz melodrama sigh ("eyvah gitti!") — fun, not scary!
        const sigh = [
          { f: 440.00, d: 0.24, t: 0.00 }, // A4
          { f: 392.00, d: 0.24, t: 0.18 }, // G4
          { f: 369.99, d: 0.28, t: 0.36 }, // F#4
          { f: 311.13, d: 0.34, t: 0.58 }, // Eb4 (classic arabesk drama drop!)
          { f: 293.66, d: 0.78, t: 0.84 }  // D4
        ];
        sigh.forEach((n) => {
          this._synthNote(n.f, n.d, "triangle", 0.42, this.sfxGain, 2200, n.t);
          this._synthNote(n.f / 2, n.d + 0.08, "sine", 0.28, this.sfxGain, 900, n.t);
        });
        return;
      }
      this._synthNote(196, 0.4, "sawtooth", 0.38, this.sfxGain, 820, 0);
      this._synthNote(185, 0.48, "sawtooth", 0.4, this.sfxGain, 700, 0.18);
      this._synthNote(130.81, 0.9, "sawtooth", 0.45, this.sfxGain, 560, 0.34);
      this._synthNote(98, 0.95, "triangle", 0.52, this.sfxGain, 340, 0.34);
    }

    playTick(urgent = false) {
      if (!this.enabled || !this.init()) return;
      const freq = urgent ? 1380 : 920;
      this._synthNote(freq, 0.065, "square", urgent ? 0.3 : 0.2, this.sfxGain, 2800);
    }

    playComboChime(combo = 2) {
      if (!this.enabled || !this.init()) return;
      const shift = Math.pow(1.06, Math.min(8, Math.max(0, combo - 2)));
      [587.33 * shift, 783.99 * shift, 1046.5 * shift].forEach((f, i) => {
        this._synthNote(f, 0.16, "triangle", 0.28, this.sfxGain, 3800, i * 0.045);
      });
    }

    playBadgeUnlock() {
      if (!this.enabled || !this.init()) return;
      this.duckMusic(1.3);
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
        this._synthNote(f, i === 4 ? 0.65 : 0.22, "triangle", 0.34, this.sfxGain, 4200, i * 0.065);
        this._synthNote(f / 2, 0.32, "sine", 0.2, this.sfxGain, 1500, i * 0.065);
      });
    }

    playBlitzAdjust(isPositive = true) {
      if (!this.enabled || !this.init()) return;
      if (isPositive) {
        this._synthNote(880, 0.09, "triangle", 0.3, this.sfxGain, 3400, 0);
        this._synthNote(1174.66, 0.14, "triangle", 0.34, this.sfxGain, 3800, 0.06);
      } else {
        this._synthNote(220, 0.14, "sawtooth", 0.28, this.sfxGain, 900, 0);
        this._synthNote(174.61, 0.2, "sawtooth", 0.32, this.sfxGain, 700, 0.08);
      }
    }

    playJoker(kind) {
      if (!this.enabled || !this.init()) return;
      if (kind === "fifty") {
        this._synthNote(940, 0.14, "sawtooth", 0.32, this.sfxGain, 2400, 0);
        this._synthNote(470, 0.2, "sawtooth", 0.32, this.sfxGain, 1700, 0.1);
      } else if (kind === "ai") {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this._synthNote(f, 0.18, "triangle", 0.32, this.sfxGain, 3400, i * 0.055);
        });
      } else if (kind === "audience") {
        [392, 493.88, 587.33].forEach((f, i) => {
          this._synthNote(f, 0.28, "triangle", 0.36, this.sfxGain, 2800, i * 0.07);
        });
      } else if (kind === "double") {
        // Power-up rising twin-chord chime for x2 Double Dip
        [392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this._synthNote(f, 0.22, "triangle", 0.36, this.sfxGain, 3800, i * 0.055);
        });
      } else if (kind === "doubleMiss") {
        // Warning buzz when 1st pick in Double Dip misses (not fatal!)
        this._synthNote(246.94, 0.26, "sawtooth", 0.32, this.sfxGain, 950, 0);
        this._synthNote(220.0, 0.32, "triangle", 0.34, this.sfxGain, 1100, 0.14);
      } else {
        [440, 587.33, 880].forEach((f, i) => {
          this._synthNote(f, 0.18, "triangle", 0.34, this.sfxGain, 3000, i * 0.06);
        });
      }
    }

    /**
     * Studio audience applause + celebratory triumph chord
     * @param {number} intensity 1 (normal) .. 3 (grand champion)
     */
    playApplause(intensity = 2, keepSpeech = false) {
      if (!this.enabled || !this.init()) return;
      if (!keepSpeech) this.stopSpeech();
      const duration = intensity >= 3 ? 4.2 : intensity === 2 ? 3.4 : 2.6;
      this.duckMusic(duration + 0.5);

      const noiseBuf = this._getNoiseBuffer();
      if (!noiseBuf) return;
      const now = this.ctx.currentTime;

      // 1. Warm crowd applause ambient swell bed
      const bed = this.ctx.createBufferSource();
      bed.buffer = noiseBuf;
      bed.loop = true;
      const bedFilter = this.ctx.createBiquadFilter();
      bedFilter.type = "bandpass";
      bedFilter.frequency.setValueAtTime(1180, now);
      bedFilter.Q.setValueAtTime(0.85, now);
      const bedGain = this.ctx.createGain();
      bedGain.gain.setValueAtTime(0.0001, now);
      bedGain.gain.linearRampToValueAtTime(0.28 + intensity * 0.06, now + 0.35);
      bedGain.gain.setValueAtTime(0.26 + intensity * 0.05, now + duration * 0.55);
      bedGain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      bed.connect(bedFilter);
      bedFilter.connect(bedGain);
      bedGain.connect(this.sfxGain);
      bed.start(now);
      bed.stop(now + duration + 0.08);

      // 2. Layered stereo hand-clap transients across virtual studio audience
      const clapCount = intensity >= 3 ? 95 : intensity === 2 ? 70 : 48;
      for (let i = 0; i < clapCount; i++) {
        const progress = i / clapCount;
        // Dense peak in first 70%, tapering naturally at end
        const tOffset = Math.pow(progress, 0.88) * (duration - 0.35) + Math.random() * 0.14;
        const start = now + tOffset;
        const clapLen = 0.032 + Math.random() * 0.048;

        const src = this.ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = this.ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(900 + Math.random() * 1900, start);
        bp.Q.setValueAtTime(1.2 + Math.random() * 1.8, start);

        const g = this.ctx.createGain();
        const envScale = Math.sin(Math.min(1, progress) * Math.PI); // swell up & down
        const amp = (0.14 + Math.random() * 0.24) * (0.35 + envScale * 0.85);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(amp, start + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, start + clapLen);

        src.connect(bp);
        bp.connect(g);

        if (typeof this.ctx.createStereoPanner === "function") {
          const pan = this.ctx.createStereoPanner();
          pan.pan.setValueAtTime((Math.random() * 2 - 1) * 0.85, start);
          g.connect(pan);
          pan.connect(this.sfxGain);
        } else {
          g.connect(this.sfxGain);
        }

        const bufOffset = Math.random() * Math.max(0.1, noiseBuf.duration - clapLen - 0.05);
        src.start(start, bufOffset, clapLen + 0.02);
      }

      // 3. Uplifting celebration brass/synth fanfare chord on top
      const chord = intensity >= 3
        ? [523.25, 659.25, 783.99, 1046.5, 1318.51]
        : [440, 554.37, 659.25, 880];
      chord.forEach((f, idx) => {
        this._synthNote(f, 0.85, "triangle", 0.3, this.sfxGain, 3600, idx * 0.085);
        this._synthNote(f / 2, 0.7, "sine", 0.2, this.sfxGain, 1400, idx * 0.085);
      });
    }

    /**
     * Warm empathetic consolation motif + spoken encouragement ("İyisin ama daha iyi olmalısın!")
     */
    playConsolation(langCode = "tr", spokenText = "İyisin ama daha iyi olmalısın!", keepSpeech = true) {
      if (!this.enabled || !this.init()) return;
      if (!keepSpeech) this.stopSpeech();
      this.duckMusic(3.4);

      // Gentle empathetic downward-then-hopeful-upward musical phrase
      const notes = [
        { f: 392.0, d: 0.34, t: 0.0 },   // G4
        { f: 349.23, d: 0.34, t: 0.24 }, // F4
        { f: 329.63, d: 0.42, t: 0.48 }, // E4
        { f: 293.66, d: 0.48, t: 0.78 }, // D4 (warm sigh)
        { f: 329.63, d: 0.35, t: 1.18 }, // E4 (hopeful lift)
        { f: 392.0, d: 0.75, t: 1.45 }   // G4 (encouraging resolve)
      ];
      notes.forEach((n) => {
        this._synthNote(n.f, n.d, "triangle", 0.34, this.sfxGain, 1900, n.t);
        this._synthNote(n.f / 2, n.d + 0.1, "sine", 0.22, this.sfxGain, 900, n.t);
      });

      // Speak the encouraging phrase aloud only when caller didn't supply external rank announcement
      const localeMap = {
        tr: "tr-TR",
        en: "en-US",
        de: "de-DE",
        fr: "fr-FR",
        es: "es-ES",
        it: "it-IT",
        ru: "ru-RU",
        ar: "ar-SA"
      };
      if (!keepSpeech) {
        this.speakRankAnnouncement(langCode, spokenText, 360);
      }
      void localeMap;
    }
  }

  window.StudioAudio = new StudioAudioEngine();
})();
