/* ==========================================================================
   Modular Studio Analytics & Features
   - Topic Skill Radar SVG Builder
   - 12 Achievement Badges Catalog & Evaluator
   - Deterministic Daily Challenge Seed Manager
   - Canvas PNG Achievement Certificate Generator (file:// & http:// safe)
   ========================================================================== */
(function () {
  const CAT_STATS_KEY = "kyz_cat_stats";
  const BADGES_KEY = "kyz_badges";
  const LANGS_PLAYED_KEY = "kyz_langs_played";
  const DAILY_KEY = "kyz_daily_meta";

  const RADAR_BUCKETS = [
    ["dla", "dlb", "genai"],
    ["dm"],
    ["ops"],
    ["java"],
    ["bil"],
    ["isg", "met"]
  ];

  const BADGE_CATALOG = [
    { id: "first_step", icon: "✨" },
    { id: "safe_1", icon: "🛡️" },
    { id: "safe_2", icon: "💎" },
    { id: "grand_master", icon: "👑" },
    { id: "speed_demon", icon: "⚡" },
    { id: "streak_5", icon: "🎯" },
    { id: "no_lifeline", icon: "🧠" },
    { id: "blitz_10", icon: "🔥" },
    { id: "daily_hero", icon: "📅" },
    { id: "duel_victor", icon: "⚔️" },
    { id: "polyglot", icon: "🌐" },
    { id: "mistake_slayer", icon: "🦅" }
  ];

  function safeJsonRead(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function safeJsonWrite(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  /* -------------------- 1. TOPIC SKILL RADAR -------------------- */
  const StudioRadar = {
    record(topic, isCorrect) {
      if (!topic) return;
      const stats = safeJsonRead(CAT_STATS_KEY, {});
      const cur = stats[topic] && typeof stats[topic] === "object" ? stats[topic] : { right: 0, total: 0 };
      cur.total += 1;
      if (isCorrect) cur.right += 1;
      stats[topic] = cur;
      safeJsonWrite(CAT_STATS_KEY, stats);
    },

    getAxisStats() {
      const raw = safeJsonRead(CAT_STATS_KEY, {});
      let grandTotal = 0;
      const axes = RADAR_BUCKETS.map((topics) => {
        let r = 0;
        let tot = 0;
        topics.forEach((tp) => {
          const item = raw[tp];
          if (item && typeof item === "object") {
            r += Number(item.right) || 0;
            tot += Number(item.total) || 0;
          }
        });
        grandTotal += tot;
        const pct = tot > 0 ? Math.round((r / tot) * 100) : 0;
        return { right: r, total: tot, pct };
      });
      return { axes, grandTotal };
    },

    renderSvg(axesLabels, emptyMsg) {
      const { axes, grandTotal } = this.getAxisStats();
      if (grandTotal === 0) {
        return `<div class="empty-studio-msg">${escapeStr(emptyMsg)}</div>`;
      }
      const cx = 180;
      const cy = 128;
      const maxR = 82;
      const count = 6;
      const angleFor = (i) => (-Math.PI / 2) + (i * Math.PI * 2) / count;

      const rings = [0.33, 0.66, 1.0].map((scale) => {
        const pts = [];
        for (let i = 0; i < count; i++) {
          const a = angleFor(i);
          pts.push(`${(cx + Math.cos(a) * maxR * scale).toFixed(1)},${(cy + Math.sin(a) * maxR * scale).toFixed(1)}`);
        }
        return `<polygon points="${pts.join(" ")}" class="radar-grid-poly" />`;
      }).join("");

      const spokes = [];
      const polyPts = [];
      const dots = [];
      const lbls = [];

      for (let i = 0; i < count; i++) {
        const a = angleFor(i);
        const ax = cx + Math.cos(a) * maxR;
        const ay = cy + Math.sin(a) * maxR;
        spokes.push(`<line x1="${cx}" y1="${cy}" x2="${ax.toFixed(1)}" y2="${ay.toFixed(1)}" class="radar-spoke" />`);

        const ratio = axes[i].total > 0 ? Math.max(0.12, axes[i].pct / 100) : 0.08;
        const px = cx + Math.cos(a) * maxR * ratio;
        const py = cy + Math.sin(a) * maxR * ratio;
        polyPts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
        dots.push(`<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.2" fill="${axes[i].total > 0 ? "#22d3ee" : "#64748b"}" stroke="#ffffff" stroke-width="1.4" />`);

        const lx = cx + Math.cos(a) * (maxR + 24);
        const ly = cy + Math.sin(a) * (maxR + 18);
        const anchor = Math.abs(Math.cos(a)) < 0.2 ? "middle" : (Math.cos(a) > 0 ? "start" : "end");
        const txt = (axesLabels && axesLabels[i]) || "";
        const valTag = axes[i].total > 0 ? `${axes[i].pct}%` : "—";
        lbls.push(
          `<text x="${lx.toFixed(1)}" y="${(ly - 2).toFixed(1)}" text-anchor="${anchor}" class="radar-lbl">${escapeStr(txt)}</text>` +
          `<text x="${lx.toFixed(1)}" y="${(ly + 11).toFixed(1)}" text-anchor="${anchor}" class="radar-val">${valTag}</text>`
        );
      }

      return `
        <svg class="skill-radar-svg" viewBox="0 0 360 264" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Skill Radar">
          <defs>
            <linearGradient id="radarAreaGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#a855f7" stop-opacity="0.45"/>
              <stop offset="50%" stop-color="#3b82f6" stop-opacity="0.38"/>
              <stop offset="100%" stop-color="#22d3ee" stop-opacity="0.48"/>
            </linearGradient>
          </defs>
          ${rings}
          ${spokes.join("")}
          <polygon points="${polyPts.join(" ")}" fill="url(#radarAreaGrad)" stroke="#22d3ee" stroke-width="2.2" />
          ${dots.join("")}
          ${lbls.join("")}
        </svg>
      `;
    }
  };

  /* -------------------- 2. ACHIEVEMENTS SYSTEM -------------------- */
  const StudioBadges = {
    catalog: BADGE_CATALOG,

    getUnlockedMap() {
      const obj = safeJsonRead(BADGES_KEY, {});
      return (obj && typeof obj === "object") ? obj : {};
    },

    evaluate(ctx) {
      const unlocked = this.getUnlockedMap();
      const newly = [];
      const unlock = (id) => {
        if (!unlocked[id]) {
          unlocked[id] = new Date().toISOString();
          newly.push(id);
        }
      };

      // Track distinct languages played
      const langs = safeJsonRead(LANGS_PLAYED_KEY, []);
      const langSet = new Set(Array.isArray(langs) ? langs : []);
      if (ctx.lang) {
        langSet.add(ctx.lang);
        safeJsonWrite(LANGS_PLAYED_KEY, Array.from(langSet));
      }

      if (ctx.finished) unlock("first_step");
      if (ctx.playFormat === "classic" && ctx.correctCount >= 5) unlock("safe_1");
      if (ctx.playFormat === "classic" && ctx.correctCount >= 10) unlock("safe_2");
      if (ctx.playFormat === "classic" && ctx.endReason === "win" && ctx.correctCount >= 15) unlock("grand_master");
      if (ctx.hasFast3s) unlock("speed_demon");
      if (ctx.maxStreak >= 5) unlock("streak_5");
      if (ctx.correctCount >= 8 && ctx.jokersUsed === 0) unlock("no_lifeline");
      if (ctx.playFormat === "blitz" && ctx.correctCount >= 10) unlock("blitz_10");
      if (ctx.playFormat === "daily" && ctx.finished) unlock("daily_hero");
      if (ctx.playFormat === "duel" && ctx.duelWinner) unlock("duel_victor");
      if (langSet.size >= 2) unlock("polyglot");
      if (ctx.mode === "wrong" && ctx.totalPlayed > 0 && ctx.correctCount === ctx.totalPlayed) unlock("mistake_slayer");

      if (newly.length) {
        safeJsonWrite(BADGES_KEY, unlocked);
      }
      return newly;
    }
  };

  /* -------------------- 3. DAILY CHALLENGE SEED -------------------- */
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(a) {
    return function () {
      let t = (a += 0x6D2B79F5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const StudioDaily = {
    getTodayKey() {
      const d = new Date();
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    },

    getMeta() {
      const meta = safeJsonRead(DAILY_KEY, { lastDate: "", streak: 0, bestToday: 0 });
      const today = this.getTodayKey();
      const d = new Date();
      d.setDate(d.getDate() - 1);
      const yest = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      let activeStreak = Number(meta.streak) || 0;
      if (meta.lastDate && meta.lastDate !== today && meta.lastDate !== yest) {
        activeStreak = 0;
      }
      return {
        todayKey: today,
        completedToday: meta.lastDate === today,
        streak: activeStreak,
        bestToday: meta.lastDate === today ? (Number(meta.bestToday) || 0) : 0
      };
    },

    markCompleted(xp) {
      const today = this.getTodayKey();
      const prev = this.getMeta();
      const nextStreak = prev.completedToday ? prev.streak : Math.max(1, prev.streak + 1);
      const bestToday = Math.max(prev.bestToday, Number(xp) || 0);
      safeJsonWrite(DAILY_KEY, { lastDate: today, streak: nextStreak, bestToday });
      return { todayKey: today, completedToday: true, streak: nextStreak, bestToday };
    },

    buildDailyDeck(bank) {
      const today = this.getTodayKey();
      const rng = mulberry32(hashSeed("KYZ_DAILY_" + today));
      const seededShuffle = (arr) => {
        const copy = arr.slice();
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
      };
      const picked = [];
      for (let tier = 1; tier <= 5; tier++) {
        const tierList = seededShuffle(bank.filter((q) => q.tier === tier));
        picked.push(...tierList.slice(0, 2));
      }
      if (picked.length < 10) {
        const usedIds = new Set(picked.map((q) => q.id));
        const rem = seededShuffle(bank.filter((q) => !usedIds.has(q.id)));
        picked.push(...rem.slice(0, 10 - picked.length));
      }
      return picked.slice(0, 10);
    }
  };

  /* -------------------- 4. PNG CERTIFICATE GENERATOR -------------------- */
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  const StudioCert = {
    downloadPng(opts) {
      const W = 1200;
      const H = 675;
      const canvas = document.createElement("canvas");
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext("2d");

      // Deep Studio Background Gradient
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, "#050819");
      bg.addColorStop(0.5, "#0d1236");
      bg.addColorStop(1, "#061b33");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Ambient Aurora Blobs
      const glowLeft = ctx.createRadialGradient(180, 120, 10, 180, 120, 340);
      glowLeft.addColorStop(0, "rgba(168, 85, 247, 0.28)");
      glowLeft.addColorStop(1, "rgba(168, 85, 247, 0)");
      ctx.fillStyle = glowLeft;
      ctx.fillRect(0, 0, W, H);

      const glowRight = ctx.createRadialGradient(1020, 560, 10, 1020, 560, 360);
      glowRight.addColorStop(0, "rgba(34, 211, 238, 0.26)");
      glowRight.addColorStop(1, "rgba(34, 211, 238, 0)");
      ctx.fillStyle = glowRight;
      ctx.fillRect(0, 0, W, H);

      // Outer & Inner Borders
      const borderGrad = ctx.createLinearGradient(0, 0, W, H);
      borderGrad.addColorStop(0, "#a855f7");
      borderGrad.addColorStop(0.5, "#3b82f6");
      borderGrad.addColorStop(1, "#22d3ee");

      ctx.strokeStyle = borderGrad;
      ctx.lineWidth = 4;
      roundRect(ctx, 28, 28, W - 56, H - 56, 26);
      ctx.stroke();

      ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
      ctx.lineWidth = 1.5;
      roundRect(ctx, 44, 44, W - 88, H - 88, 18);
      ctx.stroke();

      // Header Emblem Hexagon (Vector pure - 100% file:// safe)
      ctx.save();
      ctx.translate(W / 2, 102);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const r = 32;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = "rgba(34, 211, 238, 0.14)";
      ctx.fill();
      ctx.strokeStyle = "#22d3ee";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.font = "28px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(opts.avatar || "🏆", 0, 2);
      ctx.restore();

      // Studio Verification Pill
      ctx.textAlign = "center";
      ctx.fillStyle = "#22d3ee";
      ctx.font = "bold 15px 'Exo 2', 'Segoe UI', sans-serif";
      ctx.fillText(String(opts.verifiedText || "WHO WANTS TO BE AN AI EXPERT?").toUpperCase(), W / 2, 156);

      // Certificate Main Heading
      ctx.fillStyle = "#fde68a";
      ctx.font = "900 38px 'Orbitron', 'Exo 2', 'Segoe UI', sans-serif";
      ctx.fillText(String(opts.heading || "BAŞARI SERTİFİKASI").toUpperCase(), W / 2, 208);

      // Divider
      ctx.strokeStyle = "rgba(34, 211, 238, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(300, 232);
      ctx.lineTo(900, 232);
      ctx.stroke();

      // Player Name
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 42px 'Exo 2', 'Segoe UI', sans-serif";
      ctx.fillText(String(opts.playerName || "Yarışmacı"), W / 2, 294);

      // Rank Title Spotlight
      const rankGrad = ctx.createLinearGradient(250, 320, 950, 370);
      rankGrad.addColorStop(0, "#c084fc");
      rankGrad.addColorStop(0.5, "#38bdf8");
      rankGrad.addColorStop(1, "#fde68a");
      ctx.fillStyle = rankGrad;
      ctx.font = "900 34px 'Exo 2', 'Segoe UI', sans-serif";
      ctx.fillText(String(opts.rankTitle || ""), W / 2, 354);

      // 4 Stat Cards Row
      const cards = [
        { lbl: opts.lblScore || "XP", val: opts.valScore || "0 XP" },
        { lbl: opts.lblCorrect || "Score", val: opts.valCorrect || "0/15" },
        { lbl: opts.lblAcc || "Accuracy", val: opts.valAcc || "0%" },
        { lbl: opts.lblMode || "Format", val: opts.valMode || "Classic" }
      ];
      const boxW = 246;
      const boxH = 92;
      const gap = 22;
      const startX = (W - (cards.length * boxW + (cards.length - 1) * gap)) / 2;
      const boxY = 416;

      cards.forEach((c, idx) => {
        const bx = startX + idx * (boxW + gap);
        ctx.fillStyle = "rgba(15, 23, 54, 0.85)";
        ctx.strokeStyle = idx === 0 ? "rgba(34, 211, 238, 0.65)" : "rgba(148, 163, 184, 0.25)";
        ctx.lineWidth = 1.6;
        roundRect(ctx, bx, boxY, boxW, boxH, 14);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#94a3b8";
        ctx.font = "700 13px 'Exo 2', 'Segoe UI', sans-serif";
        ctx.fillText(String(c.lbl).toUpperCase(), bx + boxW / 2, boxY + 29);

        ctx.fillStyle = idx === 0 ? "#22d3ee" : "#f8fafc";
        ctx.font = "800 22px 'Exo 2', 'Segoe UI', sans-serif";
        ctx.fillText(String(c.val).slice(0, 22), bx + boxW / 2, boxY + 62);
      });

      // Footer Signature & Date
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 16px 'Exo 2', 'Segoe UI', sans-serif";
      ctx.fillText(`${opts.gameTitle || ""}  •  ${opts.dateText || ""}`, W / 2, 575);

      // Export PNG download
      try {
        const url = canvas.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = url;
        a.download = `ai-expert-certificate-${Date.now()}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return true;
      } catch (_) {
        return false;
      }
    }
  };

  function escapeStr(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  window.StudioRadar = StudioRadar;
  window.StudioBadges = StudioBadges;
  window.StudioDaily = StudioDaily;
  window.StudioCert = StudioCert;
})();
