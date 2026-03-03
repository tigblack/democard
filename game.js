/**
 * Mini Jigsaw Puzzle - Vanilla JS game
 * Royal Match-inspired UI, level-based puzzles, Card Album Collection.
 */

(function () {
  "use strict";

  const SNAP_THRESHOLD = 35;
  const SAVE_KEY = "puzzleGame_save_v2";
  const STORAGE_KEYS = {
    currentLevel: "puzzle_currentLevel",
    coins: "puzzle_coins",
    musicOn: "puzzle_musicOn",
    sfxOn: "puzzle_sfxOn",
    devCheatsEnabled: "puzzle_devCheatsEnabled",
  };
  const DEFAULT_COINS = 50;
  const COINS_TAP_WINDOW_MS = 2000;
  const COINS_TAP_COUNT = 5;
  const LONG_PRESS_MS = 1500;
  const LEVEL_2_INDEX = 1;
  const LEVEL_3_INDEX = 2;
  const LEVEL_4_INDEX = 3;
  const LEVEL_6_INDEX = 5;
  const RACE_TARGET_POINTS = 50;
  const RACE_BOT_INTERVALS_MS = [12000, 15000, 18000, 22000];
  const RACE_BOT_NAMES = ["Shiny Rhino", "Standing Collar", "Wonder Warrior", "Angry Diamond"];
  const RACE_EVENT_DURATION_MS = 10 * 24 * 60 * 60 * 1000;
  const RACE_KART_RED_SRC = "assets/ui/kart_rush/kart_red.png";
  const RACE_KART_BLUE_SRC = "assets/ui/kart_rush/kart_blue.png";
  const BP_STARS_PER_CARD = 10;
  const BP_XP_PER_TIER = 100;
  const WHEEL_FREE_COOLDOWN_MS = 6 * 60 * 60 * 1000;
  const WHEEL_SEGMENTS = 6;
  const WHEEL_SPIN_DURATION_MS = 3000;
  const ALBUM_FRESH_CARD_COUNT = 8;
  const BATTLE_PASS_TOKEN_INTERVAL_MS = 3000;
  const PIGGY_CAP_DEFAULT = 500;
  const PIGGY_EARN_PER_PIECE = 1;
  const BATTLE_PASS_TOKEN_LIFETIME_MS = 5000;
  const EVENT_DURATION_MS = 10 * 24 * 60 * 60 * 1000;
  const CARD_IMAGE_BASE = "assets/cards/";
  const PACK_REFERENCE_IMAGE = "assets/ui/pack_reference.png";

  function ensureEvent(save, key, startNowIfMissing) {
    const ev = save[key];
    if (ev && typeof ev.startAt === "number" && typeof ev.endAt === "number") return ev;
    if (!startNowIfMissing) return null;
    const now = Date.now();
    const event = { startAt: now, endAt: now + EVENT_DURATION_MS };
    save[key] = event;
    return event;
  }

  function isEventActive(save, key) {
    const ev = save[key];
    return !!(ev && typeof ev.endAt === "number" && Date.now() < ev.endAt);
  }

  function getRemainingMs(save, key) {
    const ev = save[key];
    if (!ev || typeof ev.endAt !== "number") return 0;
    return Math.max(0, ev.endAt - Date.now());
  }

  function formatRemaining(ms) {
    if (ms <= 0) return "Event ended";
    const d = Math.floor(ms / 86400000);
    const h = Math.floor((ms % 86400000) / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    return d + "d " + h + "h " + m + "m";
  }

  function getDefaultSave() {
    return {
      currentLevel: 0,
      coins: DEFAULT_COINS,
      collectionUnlocked: false,
      collectionTutorialCompleted: false,
      lastAnimatedInboxSignature: "",
      albums: {},
      cards: { collected: {}, newInbox: [], duplicates: {} },
      rewards: { trophies: 0, unlockedRewards: [], trophiesGoldCup: false },
      allCardsRewardClaimed: false,
      battlePassUnlocked: false,
      bpStarsTotal: 0,
      battlePassPremiumActive: false,
      xpTotal: 0,
      bpClaims: { freeClaimedTiers: [], premiumClaimedTiers: [] },
      bpPremiumPackMeta: {},
      albumEvent: null,
      battlePassEvent: null,
      wheelUnlocked: false,
      wheelNextFreeAt: 0,
      wheelTutorialSeen: false,
      piecesCollectedTotal: 0,
      leaderboardWeekId: null,
      weeklyPiecesCollected: 0,
      bpTutorCompleted: false,
      bpTutorStep: 0,
      leaderboardUnlocked: false,
      leaderboardTutorCompleted: false,
      bonusLevelUnlocked: false,
      bonusLevelCompleted: false,
      bonusLevelTimesPlayed: 0,
      gemsTotal: 0,
      piggyGemsStored: 0,
      piggyCap: PIGGY_CAP_DEFAULT,
      piggyBroken: false,
      piggyEarnPerPiece: PIGGY_EARN_PER_PIECE,
      musicOn: "true",
      sfxOn: "true",
      raceUnlocked: false,
      raceTutorialCompleted: false,
      raceState: {
        active: false,
        startTime: 0,
        playerPoints: 0,
        botPoints: [0, 0, 0, 0],
        winner: null,
        claimed: false,
      },
    };
  }

  function getLeaderboardWeekId() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + 4 - (d.getDay() || 7));
    const yearStart = new Date(d.getFullYear(), 0, 1);
    const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
    return d.getFullYear() + "-W" + String(weekNo).padStart(2, "0");
  }

  const BOT_NAMES = [
    "PuzzleMaster", "JigsawJane", "PieceHunter", "GridWalker", "SlotFiller",
    "TrayTamer", "QuickFit", "CalmPuzzler", "StarCollector", "LevelRush",
    "SmoothPlacer", "NoMistakes", "LuckyDrop", "TrophySeeker", "CupRunner",
    "PaceSetter", "ZenPuzzle", "FlashFit", "BreezeMode", "ChillBuilder",
    "ProPlacer", "AceSolver", "SwiftHand", "CleanSlate", "GoldenPieces",
    "SilverSlots", "BronzeTray", "MysterySolver", "PatternPro", "EdgeFirst",
  ];

  class LeaderboardManager {
    constructor(saveRef, persistFn) {
      this._save = saveRef;
      this._persist = persistFn || (() => {});
    }

    getPlayerScore() {
      return Math.max(0, parseInt(this._save.piecesCollectedTotal, 10) || 0);
    }

    incrementOnPiecePlaced() {
      const prev = this.getPlayerScore();
      this._save.piecesCollectedTotal = prev + 1;
      const weekId = getLeaderboardWeekId();
      if (this._save.leaderboardWeekId !== weekId) {
        this._save.leaderboardWeekId = weekId;
        this._save.weeklyPiecesCollected = 1;
      } else {
        this._save.weeklyPiecesCollected = (this._save.weeklyPiecesCollected || 0) + 1;
      }
      this._persist();
    }

    generateBotLeaderboard(playerScore) {
      const count = 30;
      const minScore = Math.max(0, playerScore - 80);
      const maxScore = Math.max(playerScore + 120, 100);
      const entries = [];
      for (let i = 0; i < count; i++) {
        const baseName = BOT_NAMES[i % BOT_NAMES.length];
        const name = i < BOT_NAMES.length ? baseName : baseName + " " + (Math.floor(i / BOT_NAMES.length) + 1);
        const base = minScore + Math.floor((maxScore - minScore) * (i / (count + 1)));
        const score = Math.max(0, base + Math.floor((Math.random() - 0.5) * 40));
        entries.push({
          id: "bot_" + i,
          name,
          score,
          isPlayer: false,
          initials: baseName.slice(0, 2).toUpperCase(),
        });
      }
      return entries;
    }

    getLeaderboardEntries() {
      const playerScore = this.getPlayerScore();
      const bots = this.generateBotLeaderboard(playerScore);
      const playerEntry = {
        id: "player",
        name: "You",
        score: playerScore,
        isPlayer: true,
        initials: "YO",
      };
      const combined = bots.concat([playerEntry]);
      combined.sort((a, b) => (b.score - a.score));
      return combined.map((e, i) => ({ ...e, rank: i + 1 }));
    }

    renderChest(type) {
      const labels = { gold: "Gold Chest", silver: "Silver Chest", bronze: "Bronze Chest" };
      const wrap = document.createElement("div");
      wrap.className = "leaderboard-chest-wrap leaderboard-chest-wrap--" + type;
      const chest = document.createElement("div");
      chest.className = "leaderboard-chest leaderboard-chest--" + type;
      chest.setAttribute("aria-hidden", "true");
      const label = document.createElement("span");
      label.className = "leaderboard-chest-label";
      label.textContent = labels[type] || type;
      wrap.appendChild(chest);
      wrap.appendChild(label);
      return wrap;
    }

    openLeaderboardModal() {
      const modal = document.getElementById("leaderboard-modal");
      if (!modal) return;
      const entries = this.getLeaderboardEntries();
      const top3 = entries.slice(0, 3);
      const rest = entries.slice(3);
      const podiumOrder = [top3[2], top3[0], top3[1]];
      const podiumClasses = ["podium-third", "podium-first", "podium-second"];
      const chestTypes = ["bronze", "gold", "silver"];

      const titleEl = document.getElementById("leaderboard-title");
      if (titleEl) titleEl.textContent = "Weekly Leaderboard";
      const subtitleEl = document.getElementById("leaderboard-subtitle");
      if (subtitleEl) subtitleEl.textContent = "Puzzle Pieces Collected";
      const timerEl = document.getElementById("leaderboard-timer");
      if (timerEl) timerEl.textContent = "Ends in: 5d 5h";

      const top3El = document.getElementById("leaderboard-top3");
      if (top3El) {
        top3El.innerHTML = "";
        podiumOrder.forEach((e, i) => {
          const card = document.createElement("div");
          card.className = "leaderboard-top-card " + podiumClasses[i] + (e.isPlayer ? " leaderboard-entry--you" : "");
          const rankBadge = document.createElement("div");
          rankBadge.className = "leaderboard-rank-badge leaderboard-rank-badge--" + e.rank;
          rankBadge.textContent = e.rank;
          const avatar = document.createElement("div");
          avatar.className = "leaderboard-avatar leaderboard-avatar--top";
          avatar.textContent = e.initials;
          const nameEl = document.createElement("div");
          nameEl.className = "leaderboard-name";
          nameEl.textContent = e.isPlayer ? "YOU" : e.name;
          const scoreEl = document.createElement("div");
          scoreEl.className = "leaderboard-score";
          scoreEl.textContent = e.score;
          const chestWrap = this.renderChest(chestTypes[i]);
          card.appendChild(rankBadge);
          card.appendChild(avatar);
          card.appendChild(nameEl);
          card.appendChild(scoreEl);
          card.appendChild(chestWrap);
          top3El.appendChild(card);
        });
      }

      const listEl = document.getElementById("leaderboard-list");
      if (listEl) {
        listEl.innerHTML = "";
        rest.forEach((e) => {
          const row = document.createElement("div");
          row.className = "leaderboard-row" + (e.isPlayer ? " leaderboard-entry--you" : "");
          row.innerHTML =
            "<span class=\"leaderboard-row-rank\">" + e.rank + "</span>" +
            "<div class=\"leaderboard-avatar leaderboard-avatar--small\">" + (e.initials || "??") + "</div>" +
            "<span class=\"leaderboard-row-name\">" + (e.isPlayer ? "YOU" : e.name) + "</span>" +
            "<span class=\"leaderboard-row-score\">" + e.score + "</span>";
          listEl.appendChild(row);
        });
      }

      modal.classList.remove("hidden");
      const close = () => this.closeLeaderboardModal();
      document.getElementById("leaderboard-close").onclick = close;
      modal.onclick = (e) => { if (e.target === modal) close(); };
    }

    closeLeaderboardModal() {
      const modal = document.getElementById("leaderboard-modal");
      if (modal) modal.classList.add("hidden");
      document.getElementById("leaderboard-close").onclick = null;
    }
  }

  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const data = JSON.parse(raw);
        const merged = { ...getDefaultSave(), ...data };
        if (merged.collectionTutorialCompleted === undefined && (data.collectionTutorialSeen === true || data.collectionUnlockFlowSeen === true)) {
          merged.collectionTutorialCompleted = true;
        }
        if (merged.rewards && typeof merged.rewards.trophiesGoldCup === "undefined") {
          merged.rewards.trophiesGoldCup = false;
        }
        if (typeof merged.allCardsRewardClaimed === "undefined") {
          merged.allCardsRewardClaimed = false;
        }
        if (typeof merged.collectionUnlocked === "undefined" && merged.currentLevel >= 2) {
          merged.collectionUnlocked = true;
        }
        if (typeof merged.battlePassUnlocked === "undefined" && merged.currentLevel >= 3) {
          merged.battlePassUnlocked = true;
        }
        if (typeof merged.battlePassUnlocked === "undefined") {
          merged.battlePassUnlocked = false;
        }
        if (typeof merged.bpStarsTotal !== "number") {
          merged.bpStarsTotal = typeof merged.starTokens === "number" ? merged.starTokens : 0;
        }
        if (merged.currentLevel < 3) {
          merged.battlePassUnlocked = false;
        }
        if (typeof merged.wheelUnlocked === "undefined") {
          merged.wheelUnlocked = merged.currentLevel >= 4;
        }
        if (typeof merged.wheelNextFreeAt !== "number") merged.wheelNextFreeAt = 0;
        if (typeof merged.wheelTutorialSeen !== "boolean") merged.wheelTutorialSeen = false;
        if (merged.collectionUnlocked && !merged.albumEvent) {
          merged.albumEvent = { startAt: Date.now(), endAt: Date.now() + EVENT_DURATION_MS };
        }
        if (merged.battlePassUnlocked && !merged.battlePassEvent) {
          merged.battlePassEvent = { startAt: Date.now(), endAt: Date.now() + EVENT_DURATION_MS };
        }
        if (typeof merged.battlePassPremiumActive !== "boolean") merged.battlePassPremiumActive = false;
        if (typeof merged.xpTotal !== "number") merged.xpTotal = 0;
        if (!merged.bpClaims || !Array.isArray(merged.bpClaims.freeClaimedTiers)) {
          merged.bpClaims = { freeClaimedTiers: [], premiumClaimedTiers: [] };
        }
        if (!Array.isArray(merged.bpClaims.premiumClaimedTiers)) merged.bpClaims.premiumClaimedTiers = [];
        if (typeof merged.piecesCollectedTotal !== "number") merged.piecesCollectedTotal = 0;
        if (merged.leaderboardWeekId === undefined) merged.leaderboardWeekId = null;
        if (typeof merged.weeklyPiecesCollected !== "number") merged.weeklyPiecesCollected = 0;
        if (typeof merged.bpTutorCompleted !== "boolean") merged.bpTutorCompleted = false;
        if (typeof merged.bpTutorStep !== "number") merged.bpTutorStep = 0;
        if (typeof merged.bonusLevelUnlocked !== "boolean") merged.bonusLevelUnlocked = false;
        if (typeof merged.bonusLevelCompleted !== "boolean") merged.bonusLevelCompleted = false;
        if (typeof merged.bonusLevelTimesPlayed !== "number") merged.bonusLevelTimesPlayed = 0;
        if (typeof merged.leaderboardUnlocked === "undefined" && merged.currentLevel >= 4) {
          merged.leaderboardUnlocked = true;
        }
        if (typeof merged.leaderboardUnlocked === "undefined") merged.leaderboardUnlocked = false;
        if (merged.currentLevel < 4) merged.leaderboardUnlocked = false;
        if (typeof merged.leaderboardTutorCompleted !== "boolean") merged.leaderboardTutorCompleted = false;
        if (typeof merged.gemsTotal !== "number") merged.gemsTotal = 0;
        if (typeof merged.piggyGemsStored !== "number") merged.piggyGemsStored = 0;
        if (typeof merged.piggyCap !== "number") merged.piggyCap = PIGGY_CAP_DEFAULT;
        if (typeof merged.piggyBroken !== "boolean") merged.piggyBroken = false;
        if (typeof merged.piggyEarnPerPiece !== "number") merged.piggyEarnPerPiece = PIGGY_EARN_PER_PIECE;
        if (typeof migrateLegacyCardIdsInSave === "function") migrateLegacyCardIdsInSave(merged);
        if (!merged.bpPremiumPackMeta || typeof merged.bpPremiumPackMeta !== "object") merged.bpPremiumPackMeta = {};
        if (typeof merged.raceUnlocked === "undefined" && merged.currentLevel >= 6) merged.raceUnlocked = true;
        if (typeof merged.raceUnlocked === "undefined") merged.raceUnlocked = false;
        if (typeof merged.raceTutorialCompleted !== "boolean") merged.raceTutorialCompleted = false;
        if (!merged.raceState || typeof merged.raceState !== "object") {
          merged.raceState = { active: false, startTime: 0, playerPoints: 0, botPoints: [0, 0, 0, 0], winner: null, claimed: false };
        }
        return merged;
      }
      const legacy = getDefaultSave();
      const level = localStorage.getItem(STORAGE_KEYS.currentLevel);
      if (level !== null) legacy.currentLevel = Math.max(0, parseInt(level, 10));
      const coins = localStorage.getItem(STORAGE_KEYS.coins);
      if (coins !== null) legacy.coins = parseInt(coins, 10);
      const music = localStorage.getItem(STORAGE_KEYS.musicOn);
      if (music !== null) legacy.musicOn = music;
      const sfx = localStorage.getItem(STORAGE_KEYS.sfxOn);
      if (sfx !== null) legacy.sfxOn = sfx;
      return legacy;
    } catch (_) {
      return getDefaultSave();
    }
  }

  function saveSave(data) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch (_) {}
  }

  function getRaceState(save) {
    const rs = save.raceState || {};
    return {
      active: !!rs.active,
      startTime: typeof rs.startTime === "number" ? rs.startTime : 0,
      playerPoints: Math.min(RACE_TARGET_POINTS, Math.max(0, parseInt(rs.playerPoints, 10) || 0)),
      botPoints: Array.isArray(rs.botPoints) ? rs.botPoints.slice(0, 4).map((n) => Math.min(RACE_TARGET_POINTS, Math.max(0, parseInt(n, 10) || 0))) : [0, 0, 0, 0],
      winner: rs.winner || null,
      claimed: !!rs.claimed,
    };
  }

  function getRaceBotPointsAtTime(save, now) {
    const rs = getRaceState(save);
    if (!rs.active || rs.winner) return rs.botPoints.slice();
    const start = rs.startTime;
    if (!start) return [0, 0, 0, 0];
    const elapsed = Math.max(0, (now - start) / 1000);
    return RACE_BOT_INTERVALS_MS.map((intervalMs, i) => {
      const intervalSec = intervalMs / 1000;
      return Math.min(RACE_TARGET_POINTS, Math.floor(elapsed / intervalSec));
    });
  }

  function syncRaceBotPoints(save) {
    const rs = save.raceState || {};
    if (!rs.active || rs.winner) return;
    const now = Date.now();
    const botPoints = getRaceBotPointsAtTime(save, now);
    if (!save.raceState.botPoints) save.raceState.botPoints = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) save.raceState.botPoints[i] = botPoints[i];
  }

  function raceOnPuzzleCompleted(save) {
    const rs = getRaceState(save);
    if (!rs.active || rs.winner) return false;
    if (!save.raceState) save.raceState = { active: true, startTime: rs.startTime, playerPoints: 0, botPoints: [0, 0, 0, 0], winner: null, claimed: false };
    save.raceState.playerPoints = Math.min(RACE_TARGET_POINTS, (save.raceState.playerPoints || 0) + 1);
    if (save.raceState.playerPoints >= RACE_TARGET_POINTS) {
      save.raceState.winner = "player";
      return true;
    }
    syncRaceBotPoints(save);
    for (let i = 0; i < 4; i++) {
      if (save.raceState.botPoints[i] >= RACE_TARGET_POINTS) {
        save.raceState.winner = "bot" + (i + 1);
        return true;
      }
    }
    return false;
  }

  function startRace(save) {
    if (!save.raceState) save.raceState = { active: false, startTime: 0, playerPoints: 0, botPoints: [0, 0, 0, 0], winner: null, claimed: false };
    save.raceState.active = true;
    save.raceState.startTime = Date.now();
    save.raceState.playerPoints = 0;
    save.raceState.botPoints = [0, 0, 0, 0];
    save.raceState.winner = null;
    save.raceState.claimed = false;
  }

  function isRaceActive(save) {
    const rs = getRaceState(save);
    return rs.active && !rs.winner;
  }

  function isRaceFinished(save) {
    return !!(save.raceState && save.raceState.winner);
  }

  function getRaceWinner(save) {
    return (save.raceState && save.raceState.winner) || null;
  }

  function isRaceClaimable(save) {
    return getRaceWinner(save) === "player" && !(save.raceState && save.raceState.claimed);
  }

  const SHAPE_TYPES = ["triangle", "square", "pentagon", "hexagon", "star", "circle", "heart"];
  const PIECE_SIZE = 80;

  class ShapeRenderer {
    static drawShapePath(ctx, shapeType, rotationDeg = 0) {
      const cx = 0.5;
      const cy = 0.5;
      const r = 0.45;
      const rot = (rotationDeg * Math.PI) / 180;
      const cos = Math.cos;
      const sin = Math.sin;
      const at = (i, n, radius) => {
        const a = (i / n) * Math.PI * 2 - Math.PI / 2 + rot;
        return { x: cx + cos(a) * radius, y: cy + sin(a) * radius };
      };
      ctx.beginPath();
      switch (shapeType) {
        case "triangle": {
          for (let i = 0; i < 3; i++) {
            const p = at(i, 3, r);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.closePath();
          break;
        }
        case "square": {
          for (let i = 0; i < 4; i++) {
            const p = at(i, 4, r);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.closePath();
          break;
        }
        case "pentagon": {
          for (let i = 0; i < 5; i++) {
            const p = at(i, 5, r);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.closePath();
          break;
        }
        case "hexagon": {
          for (let i = 0; i < 6; i++) {
            const p = at(i, 6, r);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.closePath();
          break;
        }
        case "star": {
          const n = 5;
          for (let i = 0; i < n * 2; i++) {
            const p = at(i, n * 2, i % 2 === 0 ? r : r * 0.4);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.closePath();
          break;
        }
        case "circle":
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          break;
        case "heart": {
          const t = 0.5;
          const w = 0.45;
          ctx.moveTo(t, cy - r * 0.3);
          ctx.bezierCurveTo(t + w * 0.5, cy - r * 0.9, t + w, cy - r * 0.2, t + w * 0.5, cy + r * 0.2);
          ctx.bezierCurveTo(t, cy + r * 0.5, t, cy + r * 0.9, t, cy + r * 0.9);
          ctx.bezierCurveTo(t, cy + r * 0.9, t - w * 0.5, cy + r * 0.2, t - w * 0.5, cy + r * 0.2);
          ctx.bezierCurveTo(t - w, cy - r * 0.2, t - w * 0.5, cy - r * 0.9, t, cy - r * 0.3);
          ctx.closePath();
          break;
        }
        default:
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
      }
    }

    static render(width, height, shapeType, seed, rotationDeg = 0) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.clearRect(0, 0, width, height);

      const hue = (seed * 137) % 360;
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, `hsl(${hue}, 75%, 72%)`);
      grad.addColorStop(0.5, `hsl(${(hue + 35) % 360}, 80%, 78%)`);
      grad.addColorStop(1, `hsl(${(hue + 70) % 360}, 75%, 68%)`);

      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.scale(Math.min(width, height) * 0.9, Math.min(width, height) * 0.9);
      ctx.translate(-0.5, -0.5);
      this.drawShapePath(ctx, shapeType, rotationDeg);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.lineWidth = 0.08;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.stroke();
      ctx.restore();

      if (seed % 3 === 1) {
        ctx.save();
        ctx.globalAlpha = 0.15;
        ctx.translate(width / 2, height / 2);
        ctx.scale(Math.min(width, height) * 0.7, Math.min(width, height) * 0.7);
        ctx.translate(-0.5, -0.5);
        this.drawShapePath(ctx, shapeType, rotationDeg);
        ctx.fillStyle = "#fff";
        ctx.fill();
        ctx.restore();
      }
      return canvas;
    }
  }

  const shapePiecesCache = {};

  function generateShapePieces(level) {
    const key = level.id != null ? "l" + level.id : level.shapeType + "-" + level.shapeSeed + "-" + level.cols + "x" + level.rows;
    if (shapePiecesCache[key]) return shapePiecesCache[key];

    const { cols, rows, shapeType, shapeSeed, rotation = 0 } = level;
    const fullWidth = cols * PIECE_SIZE;
    const fullHeight = rows * PIECE_SIZE;
    const canvas = ShapeRenderer.render(fullWidth, fullHeight, shapeType, shapeSeed, rotation);

    const urls = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const sliceCanvas = document.createElement("canvas");
        sliceCanvas.width = PIECE_SIZE;
        sliceCanvas.height = PIECE_SIZE;
        const sctx = sliceCanvas.getContext("2d");
        sctx.drawImage(
          canvas,
          col * PIECE_SIZE,
          row * PIECE_SIZE,
          PIECE_SIZE,
          PIECE_SIZE,
          0,
          0,
          PIECE_SIZE,
          PIECE_SIZE
        );
        urls.push(sliceCanvas.toDataURL("image/png"));
      }
    }
    const result = urls;
    shapePiecesCache[key] = result;
    return result;
  }

  const shapeGhostCache = {};
  function getShapeGhostDataUrl(level) {
    const key = level.id != null ? "g" + level.id : level.shapeType + "-" + level.shapeSeed + "-" + level.cols + "x" + level.rows;
    if (shapeGhostCache[key]) return shapeGhostCache[key];
    const { cols, rows, shapeType, shapeSeed, rotation = 0 } = level;
    const fullWidth = cols * PIECE_SIZE;
    const fullHeight = rows * PIECE_SIZE;
    const canvas = ShapeRenderer.render(fullWidth, fullHeight, shapeType, shapeSeed, rotation);
    const url = canvas.toDataURL("image/png");
    shapeGhostCache[key] = url;
    return url;
  }

  function generateCardArt(artSeed, size) {
    size = size || 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const hue = (artSeed * 67) % 360;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, `hsl(${hue}, 75%, 85%)`);
    grad.addColorStop(1, `hsl(${hue}, 70%, 55%)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = `hsl(${(hue + 80) % 360}, 60%, 40%)`;
    ctx.beginPath();
    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.32 * (0.8 + (artSeed % 3) * 0.1);
    for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.2)";
    ctx.lineWidth = 2;
    ctx.stroke();
    return canvas.toDataURL("image/png");
  }

  function generateRewardCharacterArt(artSeed, size) {
    size = size || 200;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const cx = size / 2;
    const cy = size / 2;
    const hue = (artSeed * 67) % 360;
    for (let i = 8; i >= 0; i--) {
      const r = 60 + i * 8;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r + 20);
      g.addColorStop(0, `hsla(${hue}, 70%, 75%, ${0.15 - i * 0.012})`);
      g.addColorStop(1, "transparent");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 20, 0, Math.PI * 2);
      ctx.fill();
    }
    const bodyGrad = ctx.createRadialGradient(cx, cy - 10, 0, cx, cy, 55);
    bodyGrad.addColorStop(0, `hsl(${hue}, 75%, 78%)`);
    bodyGrad.addColorStop(1, `hsl(${hue}, 70%, 50%)`);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 42, 48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.25)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#2d3436";
    ctx.beginPath();
    ctx.ellipse(cx - 12, cy - 8, 6, 8, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 12, cy - 8, 6, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    return canvas.toDataURL("image/png");
  }

  const CARDS_PER_ALBUM = 9;
  const ALBUM_DEFS = [
    { id: "africa", name: "Africa", cardIds: ["africa_0", "africa_1", "africa_2", "africa_3", "africa_4", "africa_5", "africa_6", "africa_7", "africa_8"] },
    { id: "fantasy", name: "Fantasy", cardIds: ["fantasy_0", "fantasy_1", "fantasy_2", "fantasy_3", "fantasy_4", "fantasy_5", "fantasy_6", "fantasy_7", "fantasy_8"] },
    { id: "pixar", name: "Pixar-like Cartoon", cardIds: ["pixar_0", "pixar_1", "pixar_2", "pixar_3", "pixar_4", "pixar_5", "pixar_6", "pixar_7", "pixar_8"] },
    { id: "holiday", name: "Holiday & New Year", cardIds: ["holiday_0", "holiday_1", "holiday_2", "holiday_3", "holiday_4", "holiday_5", "holiday_6", "holiday_7", "holiday_8"] },
    { id: "space", name: "Space Opera", cardIds: ["space_0", "space_1", "space_2", "space_3", "space_4", "space_5", "space_6", "space_7", "space_8"] },
    { id: "postapoc", name: "Post-Apocalypse", cardIds: ["postapoc_0", "postapoc_1", "postapoc_2", "postapoc_3", "postapoc_4", "postapoc_5", "postapoc_6", "postapoc_7", "postapoc_8"] },
    { id: "paris", name: "Paris", cardIds: ["paris_0", "paris_1", "paris_2", "paris_3", "paris_4", "paris_5", "paris_6", "paris_7", "paris_8"] },
    { id: "victorian", name: "Victorian Era", cardIds: ["victorian_0", "victorian_1", "victorian_2", "victorian_3", "victorian_4", "victorian_5", "victorian_6", "victorian_7", "victorian_8"] },
  ];

  const LEGACY_CARD_ID_MAP = {};
  for (let i = 0; i < CARDS_PER_ALBUM; i++) {
    LEGACY_CARD_ID_MAP["fresh_" + i] = "africa_" + i;
    LEGACY_CARD_ID_MAP["safari_" + i] = "fantasy_" + i;
  }

  function migrateLegacyCardIdsInSave(save) {
    const cards = save && save.cards;
    if (!cards) return;
    for (const [legacyId, newId] of Object.entries(LEGACY_CARD_ID_MAP)) {
      if (cards.collected && cards.collected[legacyId]) {
        cards.collected[newId] = true;
        delete cards.collected[legacyId];
      }
      if (cards.duplicates && cards.duplicates[legacyId]) {
        cards.duplicates[newId] = (cards.duplicates[newId] || 0) + (cards.duplicates[legacyId] || 0);
        delete cards.duplicates[legacyId];
      }
    }
    if (cards.newInbox && cards.newInbox.length) {
      cards.newInbox = cards.newInbox.map((id) => LEGACY_CARD_ID_MAP[id] || id);
    }
    save.albums = save.albums || {};
    ALBUM_DEFS.forEach((def) => {
      if (!save.albums[def.id]) save.albums[def.id] = { collectedCount: 0 };
      const count = (def.cardIds || []).filter((id) => cards.collected && cards.collected[id]).length;
      save.albums[def.id].collectedCount = count;
    });
  }

  const CARD_NAMES_BY_ALBUM = {
    africa: ["Elephant", "Giraffes", "Lion", "Zebra", "Waterfall", "Savanna Sunset", "Acacia Tree", "Oasis", "Village Drums"],
    fantasy: ["Dragon", "Castle", "Enchanted Forest", "Magic Staff", "Unicorn", "Wizard Hat", "Treasure Chest", "Fairy", "Knight Shield"],
    pixar: ["Robot Helper", "Kid with Backpack", "Raccoon with Cookie", "Toy Airplane", "Family Dinner", "Submarine in Bathtub", "Magical Library", "Treehouse at Sunset", "Monster in Pajamas"],
    holiday: ["Snowy Cabin", "Christmas Tree", "Gingerbread House", "Santa Silhouette", "Fireworks", "Hot Cocoa", "Reindeer with Scarf", "Snowman", "Gift Boxes"],
    space: ["Hero at Ringed Planet", "Starship in Nebula", "Alien Marketplace", "Energy Blade", "Space Station", "Droid Companion", "Desert Outpost", "Galactic Hologram", "Space Battle"],
    postapoc: ["Robot Watering Plants", "Overgrown Street", "Solar Camper", "Drone with Seeds", "Welcome Sign", "Rooftop Garden", "Robot Dog", "Subway Mushrooms", "Sunrise Valley"],
    paris: ["Eiffel Tower", "Paris Café", "Seine Boat", "Accordion Player", "Arc de Triomphe", "Montmartre Stairs", "Croissant & Coffee", "Metro Entrance", "Rainy Umbrellas"],
    victorian: ["Steam Carriage", "Parlor Chandelier", "Pocket Watch", "Feathered Hat", "Gas Lamp Library", "Train Station", "Tea Set", "Street Lanterns", "Ornate Key"],
  };
  const CARD_DEFS = {};
  ALBUM_DEFS.forEach((album, aIdx) => {
    const names = CARD_NAMES_BY_ALBUM[album.id] || [];
    for (let i = 0; i < CARDS_PER_ALBUM; i++) {
      const id = album.cardIds[i];
      const num = String(i + 1).padStart(2, "0");
      const rarity = i < 6 ? 1 : i < 8 ? 2 : 3;
      CARD_DEFS[id] = {
        id,
        name: names[i] || album.name + " " + (i + 1),
        rarity,
        rarityStars: rarity,
        albumId: album.id,
        artSeed: aIdx * 20 + i,
        imageSrc: CARD_IMAGE_BASE + album.id + "/card_" + num + ".png",
      };
    }
  });

  const PACK_RARITY_WEIGHTS = {
    1: [85, 13, 2],
    2: [65, 28, 7],
    3: [45, 40, 15],
  };
  const PACK_MIN_CARDS = 2;
  const PACK_MAX_CARDS = 5;
  const COINS_PER_DUPLICATE = { 1: 50, 2: 150, 3: 500 };
  const CARDS_BY_RARITY = { 1: [], 2: [], 3: [] };
  Object.keys(CARD_DEFS).forEach((id) => {
    const r = CARD_DEFS[id].rarity;
    if (CARDS_BY_RARITY[r]) CARDS_BY_RARITY[r].push(id);
  });

  function getPackStarsForTier(tier) {
    if (tier <= 3) return 1;
    if (tier <= 7) return 2;
    return 3;
  }

  function ensurePackMeta(save, tier) {
    save.bpPremiumPackMeta = save.bpPremiumPackMeta || {};
    if (!save.bpPremiumPackMeta[tier]) {
      save.bpPremiumPackMeta[tier] = {
        cardCount: PACK_MIN_CARDS + Math.floor(Math.random() * (PACK_MAX_CARDS - PACK_MIN_CARDS + 1)),
        packStars: getPackStarsForTier(tier),
      };
    }
    return save.bpPremiumPackMeta[tier];
  }

  function renderPackIcon(opts) {
    const { cardCount = 2, locked = false, dimmed = false, size = "small", claimable = false } = opts || {};
    const wrap = document.createElement("div");
    wrap.className = "bp-pack-icon bp-pack-icon--" + size + (locked ? " bp-pack-icon--locked" : "") + (dimmed ? " bp-pack-icon--dim" : "") + (claimable ? " bp-pack-icon--claimable" : "");
    wrap.setAttribute("aria-hidden", "true");
    const img = document.createElement("img");
    img.className = "bp-pack-icon__img";
    img.src = PACK_REFERENCE_IMAGE;
    img.alt = "";
    wrap.appendChild(img);
    const countWrap = document.createElement("div");
    countWrap.className = "bp-pack-icon__count";
    countWrap.innerHTML = "<span class=\"bp-pack-icon__count-cards\"><span class=\"bp-pack-icon__count-card bp-pack-icon__count-card--back\"></span><span class=\"bp-pack-icon__count-card bp-pack-icon__count-card--front\"><span class=\"bp-pack-icon__count-num\">" + cardCount + "</span></span></span>";
    wrap.appendChild(countWrap);
    if (locked) {
      const lock = document.createElement("div");
      lock.className = "bp-pack-icon__lock";
      lock.innerHTML = "<svg viewBox=\"0 0 24 24\" class=\"bp-pack-icon__lock-svg\"><path fill=\"currentColor\" d=\"M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z\"/></svg>";
      wrap.appendChild(lock);
    }
    return wrap;
  }

  function rollRarity(packStars) {
    const weights = PACK_RARITY_WEIGHTS[packStars] || PACK_RARITY_WEIGHTS[1];
    const roll = Math.random() * 100;
    if (roll < weights[0]) return 1;
    if (roll < weights[0] + weights[1]) return 2;
    return 3;
  }

  function rollPack(packStars, saveRef, fixedCount) {
    const cards = saveRef.cards || {};
    const collected = cards.collected || {};
    const inbox = cards.newInbox || [];
    const owned = (id) => !!collected[id] || inbox.indexOf(id) >= 0;
    const count = typeof fixedCount === "number" && fixedCount >= PACK_MIN_CARDS && fixedCount <= PACK_MAX_CARDS ? fixedCount : PACK_MIN_CARDS + Math.floor(Math.random() * (PACK_MAX_CARDS - PACK_MIN_CARDS + 1));
    const results = [];
    const pickedInPack = [];
    for (let i = 0; i < count; i++) {
      const rarity = rollRarity(packStars);
      const pool = CARDS_BY_RARITY[rarity] && CARDS_BY_RARITY[rarity].length ? CARDS_BY_RARITY[rarity] : Object.keys(CARD_DEFS);
      let cardId;
      let attempts = 0;
      do {
        cardId = pool[Math.floor(Math.random() * pool.length)];
        attempts++;
        if (attempts > 50) break;
      } while (pickedInPack.indexOf(cardId) >= 0);
      pickedInPack.push(cardId);
      const isDuplicate = owned(cardId);
      const coinsAwarded = isDuplicate ? (COINS_PER_DUPLICATE[rarity] || 50) : 0;
      results.push({ cardId, rarity, isDuplicate, coinsAwarded });
    }
    const totalCoins = results.reduce((s, r) => s + r.coinsAwarded, 0);
    return { results, totalCoins };
  }

  function applyPackResults(save, packResult) {
    const cards = save.cards || {};
    if (!cards.newInbox) cards.newInbox = [];
    if (!cards.collected) cards.collected = {};
    let totalCoins = 0;
    packResult.results.forEach((r) => {
      if (r.isDuplicate && r.coinsAwarded) {
        save.coins = (save.coins || 0) + r.coinsAwarded;
        totalCoins += r.coinsAwarded;
      } else if (!r.isDuplicate) {
        cards.newInbox.push(r.cardId);
      }
    });
    return totalCoins;
  }

  const REWARD_DEFS = {};
  ALBUM_DEFS.forEach((a) => {
    REWARD_DEFS[a.id] = { name: a.name, rarity: "Common", artSeed: 10 };
  });

  function getTotalCardsAvailable() {
    return ALBUM_DEFS.reduce((sum, a) => sum + (a.cardIds ? a.cardIds.length : 0), 0);
  }

  class CollectionManager {
    constructor(saveRef, persistFn) {
      this._save = saveRef;
      this._persist = persistFn || (() => saveSave(this._save));
    }

    getState() {
      return this._save;
    }

    _persist() {
      saveSave(this._save);
    }

    isUnlockTriggered() {
      return this._save.collectionUnlocked === true;
    }

    isAvailable() {
      return this._save.collectionTutorialCompleted === true;
    }

    getLastAnimatedInboxSignature() {
      return this._save.lastAnimatedInboxSignature || "";
    }

    setLastAnimatedInboxSignature(sig) {
      this._save.lastAnimatedInboxSignature = sig;
      this._persist();
    }

    hasUncollectedNew() {
      return (this._save.cards.newInbox || []).length > 0;
    }

    _ensureCardsStructure() {
      const cards = this._save.cards;
      if (!cards.collected) cards.collected = {};
      if (!cards.newInbox) cards.newInbox = [];
      if (!cards.duplicates) cards.duplicates = {};
      this._save.albums = this._save.albums || {};
      ALBUM_DEFS.forEach((def) => {
        if (!this._save.albums[def.id]) this._save.albums[def.id] = { collectedCount: 0 };
      });
      this._migrateLegacyCardIds();
    }

    _migrateLegacyCardIds() {
      const cards = this._save.cards;
      let changed = false;
      for (const [legacyId, newId] of Object.entries(LEGACY_CARD_ID_MAP)) {
        if (cards.collected[legacyId]) {
          cards.collected[newId] = true;
          delete cards.collected[legacyId];
          changed = true;
        }
        if (cards.duplicates[legacyId]) {
          cards.duplicates[newId] = (cards.duplicates[newId] || 0) + (cards.duplicates[legacyId] || 0);
          delete cards.duplicates[legacyId];
          changed = true;
        }
      }
      if (cards.newInbox && cards.newInbox.length) {
        const migrated = cards.newInbox.map((id) => LEGACY_CARD_ID_MAP[id] || id);
        if (migrated.some((id, i) => id !== cards.newInbox[i])) {
          cards.newInbox = migrated;
          changed = true;
        }
      }
      if (changed) this._persist();
    }

    grantGiftCards() {
      this._ensureCardsStructure();
      const firstAlbum = ALBUM_DEFS[0];
      const giftIds = firstAlbum && firstAlbum.cardIds ? firstAlbum.cardIds.slice(0, 2) : [];
      const cards = this._save.cards;
      const added = [];
      for (const cardId of giftIds) {
        if (cards.collected[cardId]) continue;
        if ((cards.newInbox || []).indexOf(cardId) >= 0) continue;
        cards.newInbox.push(cardId);
        added.push(cardId);
      }
      this._persist();
      return added;
    }

    grantLevelDrop(levelIndex) {
      if (!this.isAvailable()) return null;
      this._ensureCardsStructure();
      const allCardIds = ALBUM_DEFS.reduce((acc, a) => acc.concat(a.cardIds || []), []);
      const cards = this._save.cards;
      const inbox = cards.newInbox || [];
      const uncollected = allCardIds.filter((id) => !cards.collected[id] && inbox.indexOf(id) < 0);
      let cardId;
      if (uncollected.length > 0) {
        cardId = uncollected[0];
        cards.newInbox.push(cardId);
      } else {
        cardId = allCardIds[levelIndex % allCardIds.length];
        cards.duplicates[cardId] = (cards.duplicates[cardId] || 0) + 1;
      }
      this._persist();
      return cardId;
    }

    onLevelCompleted(levelIndex, opts) {
      opts = opts || {};
      if (levelIndex < LEVEL_2_INDEX) {
        return { unlockedNow: false, droppedCardIds: [] };
      }
      if (levelIndex === LEVEL_2_INDEX && !this._save.collectionUnlocked) {
        this._save.collectionUnlocked = true;
        const now = Date.now();
        this._save.albumEvent = { startAt: now, endAt: now + EVENT_DURATION_MS };
        this._persist();
        return { unlockedNow: true, droppedCardIds: [] };
      }
      this._persist();
      return { unlockedNow: false, droppedCardIds: [] };
    }

    awardCardFromBattlePass() {
      this._ensureCardsStructure();
      const allCardIds = ALBUM_DEFS.reduce((acc, a) => acc.concat(a.cardIds || []), []);
      const cards = this._save.cards;
      const inbox = cards.newInbox || [];
      const uncollected = allCardIds.filter((id) => !cards.collected[id] && inbox.indexOf(id) < 0);
      if (uncollected.length > 0) {
        const cardId = uncollected[0];
        cards.newInbox.push(cardId);
        this._persist();
        return { cardId };
      }
      const coinReward = 10;
      this._save.coins = (this._save.coins || 0) + coinReward;
      this._persist();
      return { cardId: null, coins: coinReward };
    }

    getWheelSegmentPool() {
      this._ensureCardsStructure();
      const allCardIds = ALBUM_DEFS.reduce((acc, a) => acc.concat(a.cardIds || []), []);
      const cards = this._save.cards;
      const inbox = cards.newInbox || [];
      const uncollected = allCardIds.filter((id) => !cards.collected[id] && inbox.indexOf(id) < 0);
      const collected = allCardIds.filter((id) => cards.collected[id]);
      const cardPool = [];
      const cardSegmentCount = 4;
      for (let i = 0; i < cardSegmentCount; i++) {
        if (i < uncollected.length) {
          cardPool.push(uncollected[i]);
        } else if (collected.length > 0) {
          cardPool.push(collected[(i - uncollected.length) % collected.length]);
        } else {
          cardPool.push(allCardIds[i % allCardIds.length]);
        }
      }
      return [
        { type: "card", cardId: cardPool[0] },
        { type: "card", cardId: cardPool[1] },
        { type: "card", cardId: cardPool[2] },
        { type: "card", cardId: cardPool[3] },
        { type: "pack", packStars: 1, cardCount: 2 },
        { type: "pack", packStars: 2, cardCount: 3 },
      ];
    }

    awardCardFromWheel(cardId) {
      this._ensureCardsStructure();
      const cards = this._save.cards;
      const alreadyCollected = !!cards.collected[cardId];
      cards.newInbox.push(cardId);
      if (alreadyCollected) {
        cards.duplicates[cardId] = (cards.duplicates[cardId] || 0) + 1;
      }
      this._persist();
      return { cardId };
    }

    markTutorialCompleted() {
      this._save.collectionTutorialCompleted = true;
      this._persist();
    }

    resetCollectionState() {
      this._ensureCardsStructure();
      this._save.cards.collected = {};
      this._save.cards.newInbox = [];
      this._save.cards.duplicates = {};
      ALBUM_DEFS.forEach((def) => {
        const album = this._save.albums[def.id];
        if (album) album.collectedCount = 0;
      });
      this._persist();
    }

    collectCard(cardId) {
      this._ensureCardsStructure();
      const cards = this._save.cards;
      const idx = (cards.newInbox || []).indexOf(cardId);
      if (idx < 0) return null;
      cards.newInbox.splice(idx, 1);
      cards.collected[cardId] = true;
      const albumId = CARD_DEFS[cardId] && CARD_DEFS[cardId].albumId;
      if (albumId) {
        const album = this._save.albums[albumId];
        if (album) album.collectedCount = (album.collectedCount || 0) + 1;
      }
      this._persist();
      let result = null;
      const albumId2 = CARD_DEFS[cardId] && CARD_DEFS[cardId].albumId;
      if (albumId2) {
        const albumDef = ALBUM_DEFS.find((a) => a.id === albumId2);
        const total = albumDef ? albumDef.cardIds.length : CARDS_PER_ALBUM;
        const collected = (this._save.albums[albumId2] && this._save.albums[albumId2].collectedCount) || 0;
        if (collected >= total) {
          this._save.rewards = this._save.rewards || { trophies: 0, unlockedRewards: [], trophiesGoldCup: false };
          this._save.rewards.trophies = (this._save.rewards.trophies || 0) + 1;
          this._save.rewards.unlockedRewards = this._save.rewards.unlockedRewards || [];
          if (this._save.rewards.unlockedRewards.indexOf(albumId2) < 0) {
            this._save.rewards.unlockedRewards.push(albumId2);
          }
          this._save.coins = (this._save.coins || 0) + 20;
          this._persist();
          const reward = REWARD_DEFS[albumId2] || { name: "Truffle", rarity: "Common", artSeed: 10 };
          result = { albumComplete: true, reward };
        }
      }
      const collectedTotal = this.getCollectedTotal();
      const totalAvailable = getTotalCardsAvailable();
      if (collectedTotal === totalAvailable && totalAvailable > 0 && !this._save.allCardsRewardClaimed) {
        this._save.allCardsRewardClaimed = true;
        this._save.rewards = this._save.rewards || { trophies: 0, unlockedRewards: [], trophiesGoldCup: false };
        this._save.rewards.trophiesGoldCup = true;
        this._save.rewards.unlockedRewards = this._save.rewards.unlockedRewards || [];
        if (this._save.rewards.unlockedRewards.indexOf("goldCup") < 0) {
          this._save.rewards.unlockedRewards.push("goldCup");
        }
        this._save.coins = (this._save.coins || 0) + 50;
        this._persist();
        if (!result) result = {};
        result.allCardsComplete = true;
      }
      return result;
    }

    getCollectedTotal(includeInbox) {
      const cards = this._save.cards;
      const c = cards && cards.collected ? cards.collected : {};
      let n = Object.keys(c).filter((id) => c[id]).length;
      if (includeInbox && cards && cards.newInbox && cards.newInbox.length) {
        const inInbox = cards.newInbox.filter((id) => !c[id]);
        n += inInbox.length;
      }
      return n;
    }

    getAlbumProgress(albumId, includeInbox) {
      const def = ALBUM_DEFS.find((a) => a.id === albumId);
      const total = def ? def.cardIds.length : CARDS_PER_ALBUM;
      let collected = (this._save.albums[albumId] && this._save.albums[albumId].collectedCount) || 0;
      if (includeInbox && def && this._save.cards && this._save.cards.newInbox) {
        const coll = this._save.cards.collected || {};
        const inInbox = this._save.cards.newInbox.filter((id) => def.cardIds.indexOf(id) >= 0 && !coll[id]);
        collected += inInbox.length;
      }
      return { collected, total };
    }

    getCardsForAlbum(albumId) {
      const def = ALBUM_DEFS.find((a) => a.id === albumId);
      if (!def) return [];
      return def.cardIds.map((id) => {
        const c = CARD_DEFS[id];
        const collected = this._save.cards.collected[id];
        const inNew = (this._save.cards.newInbox || []).indexOf(id) >= 0;
        const dup = (this._save.cards.duplicates[id] || 0);
        return {
          id,
          name: c ? c.name : "?",
          rarityStars: c ? c.rarityStars : 1,
          artSeed: c ? c.artSeed : 0,
          imageSrc: c ? c.imageSrc : "",
          collected,
          isNew: inNew,
          duplicates: dup,
        };
      });
    }
  }

  class CollectionUI {
    constructor(collectionManager, gameApp) {
      this.cm = collectionManager;
      this.app = gameApp;
      this.packAnimator = new CollectionPackAnimator();
      this.unlockModal = document.getElementById("collection-unlock-modal");
      this.tutorialOverlay = document.getElementById("collection-tutorial-overlay");
      this.albumScreen = document.getElementById("album-screen");
      this.rewardModal = document.getElementById("reward-modal");
      this.toast = document.getElementById("toast-card-found");
      this._selectedAlbumId = ALBUM_DEFS[0] ? ALBUM_DEFS[0].id : "pixar";
      this._collectionView = "hub";
    }

    getAlbumProgress(albumId) {
      return this.cm.getAlbumProgress(albumId, true);
    }

    albumHasNewCards(albumId) {
      const inbox = (this.cm.getState().cards && this.cm.getState().cards.newInbox) || [];
      return inbox.some((cardId) => CARD_DEFS[cardId] && CARD_DEFS[cardId].albumId === albumId);
    }

    _shouldAnimateNewPack() {
      if (!this.cm.isAvailable()) return false;
      const inbox = (this.cm.getState().cards.newInbox || []).slice();
      if (inbox.length === 0) return false;
      const sig = inbox.sort().join(",");
      return sig !== this.cm.getLastAnimatedInboxSignature();
    }

    _getInboxSignature() {
      const inbox = (this.cm.getState().cards.newInbox || []).slice();
      return inbox.sort().join(",");
    }

    showUnlockFlow(onDone) {
      this.cm.grantGiftCards();
      this._onUnlockDone = onDone;
      this.unlockModal.classList.remove("hidden");
      const preview = document.getElementById("collection-unlock-preview");
      preview.innerHTML = "";
      const firstAlbum = ALBUM_DEFS[0];
      const previewCardIds = firstAlbum && firstAlbum.cardIds ? firstAlbum.cardIds.slice(0, 2) : [];
      for (let i = 0; i < 2; i++) {
        const cardId = previewCardIds[i] || ("pixar_" + i);
        const def = CARD_DEFS[cardId];
        const div = document.createElement("div");
        div.className = "card-preview-mini";
        if (def && def.imageSrc) {
          const img = document.createElement("img");
          img.src = def.imageSrc;
          img.alt = "";
          img.loading = "eager";
          img.className = "card-preview-mini-img";
          img.onerror = () => { div.classList.add("card-preview-placeholder"); };
          div.appendChild(img);
        } else {
          div.classList.add("card-preview-placeholder");
        }
        preview.appendChild(div);
      }
      const placeholders = document.getElementById("collection-unlock-placeholders");
      placeholders.innerHTML = "";
      for (let i = 0; i < 2; i++) {
        const d = document.createElement("div");
        d.className = "placeholder-dot";
        d.textContent = "?";
        placeholders.appendChild(d);
      }
      const skip = () => {
        this.unlockModal.classList.add("hidden");
        this._runTutorialThenAlbum(() => {
          if (onDone) onDone();
        });
      };
      document.getElementById("btn-collection-lets-go").onclick = skip;
      document.getElementById("collection-unlock-skip").onclick = skip;
      this.unlockModal.onclick = (e) => { if (e.target === this.unlockModal) skip(); };
    }

    _runTutorialThenAlbum(onDone) {
      const steps = [
        "These are your cards! Complete levels to find new Blockies.",
        "Tap NEW cards in your album to collect them.",
      ];
      let stepIndex = 0;
      const bubble = document.getElementById("collection-tutorial-text");
      const overlay = this.tutorialOverlay;
      const advance = () => {
        stepIndex++;
        if (stepIndex >= steps.length) {
          overlay.classList.add("hidden");
          this.cm.markTutorialCompleted();
          this.app.collectionUI.updateCollectionButtons();
          this.showAlbum(onDone);
        } else {
          bubble.textContent = steps[stepIndex];
        }
      };
      bubble.textContent = steps[0];
      overlay.classList.remove("hidden");
      document.getElementById("collection-tutorial-skip").onclick = advance;
      overlay.onclick = (e) => { if (e.target === overlay) advance(); };
    }

    showAlbum(onBackCallback) {
      this._onAlbumBackCallback = onBackCallback;
      this.app.ui.showScreen("album-screen");
      this.updateGlobalCardsProgress();
      this._collectionView = "hub";
      this._showHubView();
      this._startAlbumEventTimer();
      this._bindAlbumInfoButton();
    }

    openAlbumInfoOverlay() {
      const overlay = document.getElementById("albumInfoOverlay");
      if (!overlay) return;
      overlay.classList.remove("hidden");
      const self = this;
      overlay.onclick = (e) => {
        if (e.target === overlay) self.closeAlbumInfoOverlay();
      };
      const closeBtn = document.getElementById("btn-album-info-close");
      if (closeBtn) closeBtn.onclick = () => self.closeAlbumInfoOverlay();
    }

    closeAlbumInfoOverlay() {
      const overlay = document.getElementById("albumInfoOverlay");
      if (overlay) {
        overlay.classList.add("hidden");
        overlay.onclick = null;
      }
      const closeBtn = document.getElementById("btn-album-info-close");
      if (closeBtn) closeBtn.onclick = null;
    }

    _bindAlbumInfoButton() {
      const btn = document.getElementById("btn-album-info");
      if (btn) btn.onclick = () => this.openAlbumInfoOverlay();
    }

    _showHubView() {
      this._collectionView = "hub";
      const hub = document.getElementById("album-overview-hub");
      const detail = document.getElementById("album-detail-view");
      const screen = document.getElementById("album-screen");
      if (hub) hub.classList.remove("hidden");
      if (detail) detail.classList.add("hidden");
      if (screen) screen.classList.remove("album-screen--detail");
      const titleEl = document.getElementById("album-screen-title");
      if (titleEl) titleEl.textContent = "Album Event";
      const progressWrap = document.getElementById("album-header-progress");
      if (progressWrap) progressWrap.classList.add("hidden");
      this.renderAlbumsOverview();
      const okBtn = document.getElementById("btn-album-ok");
      if (okBtn) okBtn.onclick = () => this._onAlbumClose();
      const backBtn = document.getElementById("btn-album-back");
      if (backBtn) backBtn.onclick = () => this._onAlbumClose();
    }

    _showDetailView() {
      this._collectionView = "albumDetail";
      const hub = document.getElementById("album-overview-hub");
      const detail = document.getElementById("album-detail-view");
      const screen = document.getElementById("album-screen");
      if (hub) hub.classList.add("hidden");
      if (detail) detail.classList.remove("hidden");
      if (screen) screen.classList.add("album-screen--detail");
      const def = ALBUM_DEFS.find((a) => a.id === this._selectedAlbumId);
      const titleEl = document.getElementById("album-screen-title");
      if (titleEl) titleEl.textContent = def ? def.name : "Album";
      const progressWrap = document.getElementById("album-header-progress");
      if (progressWrap) progressWrap.classList.remove("hidden");
      this._updateAlbumProgress(this._selectedAlbumId);
      const backBtn = document.getElementById("btn-album-back");
      if (backBtn) backBtn.onclick = () => this._onAlbumBackToHub();
    }

    _onAlbumClose() {
      if (this._albumEventTimerId) {
        clearInterval(this._albumEventTimerId);
        this._albumEventTimerId = null;
      }
      const cb = this._onAlbumBackCallback;
      this._onAlbumBackCallback = null;
      if (cb) cb();
      else this.app.ui.showScreen("game-screen");
    }

    _onAlbumBackToHub() {
      this._showHubView();
    }

    _startAlbumEventTimer() {
      const albumTimerEl = document.getElementById("album-event-timer");
      if (!albumTimerEl) return;
      const tick = () => {
        const ms = getRemainingMs(this.cm.getState(), "albumEvent");
        albumTimerEl.textContent = ms > 0 ? "Ends in: " + formatRemaining(ms) : "Event ended";
        if (ms <= 0 && this._albumEventTimerId) {
          clearInterval(this._albumEventTimerId);
          this._albumEventTimerId = null;
        }
      };
      tick();
      if (this._albumEventTimerId) clearInterval(this._albumEventTimerId);
      this._albumEventTimerId = setInterval(tick, 1000);
    }

    renderAlbumsOverview() {
      const grid = document.getElementById("album-tiles-grid");
      if (!grid) return;
      grid.innerHTML = "";
      ALBUM_DEFS.forEach((def) => {
        const p = this.getAlbumProgress(def.id);
        const hasNew = this.albumHasNewCards(def.id);
        const tile = document.createElement("button");
        tile.type = "button";
        tile.className = "album-cover-tile" + (hasNew ? " album-cover-tile--new" : "");
        tile.dataset.albumId = def.id;
        const cover = document.createElement("div");
        cover.className = "album-cover-tile-art";
        const firstCardId = (def.cardIds && def.cardIds[0]) || null;
        const imgSrc = firstCardId && CARD_DEFS[firstCardId] && CARD_DEFS[firstCardId].imageSrc ? CARD_DEFS[firstCardId].imageSrc : "";
        if (imgSrc) {
          const img = document.createElement("img");
          img.src = imgSrc;
          img.alt = "";
          img.loading = "lazy";
          img.onerror = () => cover.classList.add("album-cover-tile-art--placeholder");
          cover.appendChild(img);
        } else {
          cover.classList.add("album-cover-tile-art--placeholder");
          cover.textContent = "?";
        }
        tile.appendChild(cover);
        if (hasNew) {
          const ribbon = document.createElement("span");
          ribbon.className = "album-tile-ribbon-new";
          ribbon.textContent = "NEW!";
          tile.appendChild(ribbon);
        }
        const nameSpan = document.createElement("span");
        nameSpan.className = "album-cover-tile-name";
        nameSpan.textContent = def.name || def.id;
        tile.appendChild(nameSpan);
        const pill = document.createElement("span");
        pill.className = "album-cover-tile-progress";
        pill.textContent = p.collected + "/" + p.total;
        tile.appendChild(pill);
        tile.onclick = () => this.openAlbum(def.id);
        grid.appendChild(tile);
      });
    }

    openAlbum(albumId) {
      this._selectedAlbumId = albumId;
      this._renderAlbumGrid(albumId);
      this._updateAlbumProgress(albumId);
      this._updateTapCollectHint();
      this._showDetailView();
      if (this._shouldAnimateNewPack()) {
        const inbox = (this.cm.getState().cards.newInbox || []).slice();
        const firstId = inbox[0];
        const firstAlbumId = firstId && CARD_DEFS[firstId] ? CARD_DEFS[firstId].albumId : null;
        if (firstAlbumId === albumId) {
          const getTile = (cardId) => document.querySelector("#album-grid [data-card-id=\"" + cardId + "\"]");
          const getImageSrc = (cardId) => (CARD_DEFS[cardId] && CARD_DEFS[cardId].imageSrc) || "";
          this.packAnimator.play(inbox, getTile, getImageSrc, () => {
            this.cm.setLastAnimatedInboxSignature(this._getInboxSignature());
          });
        }
      }
    }

    _updateAlbumProgress(albumId) {
      const id = albumId || this._selectedAlbumId;
      const p = this.cm.getAlbumProgress(id, true);
      const def = ALBUM_DEFS.find((a) => a.id === id);
      const el = document.getElementById("album-progress-text");
      if (el) el.textContent = p.collected + "/" + p.total;
      const nameEl = document.getElementById("album-name");
      if (nameEl) nameEl.textContent = def ? def.name : "";
    }

    updateGlobalCardsProgress() {
      const total = getTotalCardsAvailable();
      const collected = this.cm.getCollectedTotal(true);
      const pct = total > 0 ? Math.min(100, (collected / total) * 100) : 0;
      const isComplete = total > 0 && collected >= total;
      const nearComplete = total > 0 && pct >= 90 && !isComplete;

      const textEl = document.getElementById("cards-progress-text");
      if (textEl) textEl.textContent = collected + " / " + total;
      const fillEl = document.getElementById("cards-progress-fill");
      if (fillEl) fillEl.style.width = pct + "%";
      const textHomeEl = document.getElementById("cards-progress-text-home");
      if (textHomeEl) textHomeEl.textContent = collected + "/" + total;
      const fillHomeEl = document.getElementById("cards-progress-fill-home");
      if (fillHomeEl) fillHomeEl.style.width = pct + "%";

      const widgetAlbum = document.getElementById("cards-progress-widget-album");
      if (widgetAlbum) {
        widgetAlbum.classList.toggle("cards-progress-gift-ready", isComplete);
        widgetAlbum.classList.toggle("cards-progress-near-complete", nearComplete);
      }
      const giftLock = document.getElementById("cards-progress-gift-lock");
      if (giftLock) giftLock.classList.toggle("hidden", isComplete);

      if (isComplete && this.app && this.app._save) {
        this.app._save.bonusLevelUnlocked = true;
        saveSave(this.app._save);
      }

      const homeWidget = document.getElementById("cards-progress-widget-home");
      if (homeWidget) {
        if (this.cm.isAvailable()) homeWidget.classList.remove("hidden");
        else homeWidget.classList.add("hidden");
      }
    }

    showFinalRewardModal(onClose) {
      const modal = document.getElementById("final-reward-modal");
      if (!modal) return;
      if (typeof AudioPlayer !== "undefined" && AudioPlayer.win) AudioPlayer.win();
      modal.classList.remove("hidden");
      const close = () => {
        modal.classList.add("hidden");
        modal.onclick = null;
        const btn = document.getElementById("btn-final-reward-close");
        if (btn) btn.onclick = null;
        this.updateGlobalCardsProgress();
        if (onClose) onClose();
      };
      modal.onclick = (e) => { if (e.target === modal) close(); };
      const btn = document.getElementById("btn-final-reward-close");
      if (btn) btn.onclick = close;
    }

    _updateTapCollectHint() {
      const hasNew = this.cm.hasUncollectedNew();
      const el = document.getElementById("album-tap-collect-hint");
      if (hasNew) el.classList.remove("hidden");
      else el.classList.add("hidden");
    }

    _renderAlbumGrid(albumId) {
      const grid = document.getElementById("album-grid");
      if (!grid) return;
      grid.innerHTML = "";
      const id = albumId || this._selectedAlbumId;
      const cards = this.cm.getCardsForAlbum(id);
      cards.forEach((card) => {
        const tile = document.createElement("div");
        tile.className = "album-card-tile" + (!card.collected && !card.isNew ? " locked" : "");
        tile.dataset.cardId = card.id;
        const stars = "★".repeat(card.rarityStars);
        tile.innerHTML = '<span class="card-stars">' + stars + "</span>";
        if (card.isNew) {
          const tag = document.createElement("span");
          tag.className = "card-new-tag";
          tag.textContent = "NEW";
          tile.appendChild(tag);
        }
        if (card.collected || card.isNew) {
          const art = document.createElement("div");
          art.className = "card-art";
          if (card.imageSrc) {
            const img = document.createElement("img");
            img.src = card.imageSrc;
            img.alt = card.name;
            img.loading = "lazy";
            img.className = "card-art-img";
            img.onerror = function () {
              art.classList.add("card-art-placeholder");
              this.style.display = "none";
            };
            art.appendChild(img);
          } else {
            art.classList.add("card-art-placeholder");
          }
          tile.appendChild(art);
          const nameSpan = document.createElement("span");
          nameSpan.className = "card-name";
          nameSpan.textContent = card.name;
          tile.appendChild(nameSpan);
          if (card.collected && card.duplicates > 0) {
            const dup = document.createElement("span");
            dup.className = "card-duplicate-count";
            dup.textContent = "x" + (card.duplicates + 1);
            tile.appendChild(dup);
          }
        } else {
          const sil = document.createElement("div");
          sil.className = "card-silhouette";
          sil.textContent = "?";
          tile.appendChild(sil);
        }
        tile.onclick = () => this._onCardTap(tile, card);
        grid.appendChild(tile);
      });
    }

    _onCardTap(tile, card) {
      if (!card.isNew) return;
      tile.classList.add("collecting");
      const result = this.cm.collectCard(card.id);
      setTimeout(() => {
        tile.classList.remove("collecting");
        this._renderAlbumGrid(this._selectedAlbumId);
        this._updateAlbumProgress(this._selectedAlbumId);
        this._updateTapCollectHint();
        this.updateGlobalCardsProgress();
        this.app.ui.setCoins(this.cm.getState().coins);
        const albumIdForReward = CARD_DEFS[card.id] ? CARD_DEFS[card.id].albumId : (ALBUM_DEFS[0] && ALBUM_DEFS[0].id);
        if (result && result.albumComplete) {
          this.showReward(result.reward, albumIdForReward, () => {
            this._updateCollectionButtons();
            if (result.allCardsComplete) this.showFinalRewardModal(() => this._updateCollectionButtons());
          });
        } else if (result && result.allCardsComplete) {
          this.showFinalRewardModal(() => this._updateCollectionButtons());
        }
        this._updateCollectionButtons();
      }, 400);
    }

    showReward(reward, albumId, onContinue) {
      if (typeof albumId === "function") {
        onContinue = albumId;
        albumId = ALBUM_DEFS[0] ? ALBUM_DEFS[0].id : "pixar";
      }
      document.getElementById("reward-name").textContent = reward.name;
      document.getElementById("reward-rarity").textContent = reward.rarity || "Common";
      const wrap = document.getElementById("reward-character-wrap");
      wrap.innerHTML = "";
      const img = new Image();
      img.src = generateRewardCharacterArt(reward.artSeed || 10, 140);
      wrap.appendChild(img);
      const p = this.cm.getAlbumProgress(albumId || (ALBUM_DEFS[0] && ALBUM_DEFS[0].id));
      document.getElementById("reward-progress-text").textContent = p.collected + "/" + p.total;
      this.rewardModal.classList.remove("hidden");
      const skip = () => {
        this.rewardModal.classList.add("hidden");
        if (onContinue) onContinue();
      };
      document.getElementById("reward-modal-skip").onclick = skip;
      this.rewardModal.onclick = (e) => { if (e.target === this.rewardModal) skip(); };
    }

    showToastCardFound() {
      this.toast.classList.remove("hidden");
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => this.toast.classList.add("hidden"), 2000);
    }

    showToastCardEarned() {
      const el = document.getElementById("toast-card-earned");
      if (!el) return;
      el.classList.remove("hidden");
      clearTimeout(this._toastCardEarnedTimer);
      this._toastCardEarnedTimer = setTimeout(() => el.classList.add("hidden"), 2000);
    }

    showToastUnlocksAfterLevel5() {
      const el = document.getElementById("toast-collection-locked");
      if (!el) return;
      el.classList.remove("hidden");
      clearTimeout(this._toastLockedTimer);
      this._toastLockedTimer = setTimeout(() => el.classList.add("hidden"), 2500);
    }

    updateCollectionButtons() {
      const save = this.cm.getState();
      const unlocked = this.cm.isAvailable();
      const albumActive = isEventActive(save, "albumEvent");
      const available = unlocked && albumActive;
      const hasNew = (save.cards.newInbox || []).length > 0;
      const btn = document.getElementById("nav-collection");
      if (btn) {
        btn.classList.toggle("locked", !available);
        btn.classList.toggle("event-ended", unlocked && !albumActive);
        btn.setAttribute("aria-disabled", available ? "false" : "true");
        btn.title = available ? "Collection" : (unlocked && !albumActive ? "Event ended" : "Unlocks after Level 2");
        btn.setAttribute("aria-label", available ? "Collection" : (unlocked && !albumActive ? "Event ended" : "Unlocks after Level 2"));
        const badge = btn.querySelector(".nav-badge") || btn.querySelector(".collection-badge");
        if (badge) {
          if (available && hasNew) badge.classList.remove("hidden");
          else badge.classList.add("hidden");
        }
      }
    }
  }

  class CollectionPackAnimator {
    constructor() {
      this._overlay = null;
      this._onComplete = null;
      this._timeouts = [];
      this._playing = false;
    }

    _clearTimeouts() {
      this._timeouts.forEach((t) => clearTimeout(t));
      this._timeouts = [];
    }

    _removeAllFlyingCards() {
      document.querySelectorAll(".flying-card").forEach((el) => el.remove());
    }

    _skip() {
      if (!this._playing) return;
      this._playing = false;
      this._clearTimeouts();
      this._removeAllFlyingCards();
      if (this._overlay && this._overlay.parentNode) this._overlay.parentNode.removeChild(this._overlay);
      this._overlay = null;
      if (this._onComplete) {
        const fn = this._onComplete;
        this._onComplete = null;
        fn();
      }
    }

    play(cardIds, getTileByCardId, getCardImageSrc, onComplete) {
      if (this._playing) return;
      this._playing = true;
      this._onComplete = onComplete;
      const ids = cardIds.slice(0, 3);
      const overlay = document.createElement("div");
      overlay.className = "pack-overlay";
      overlay.setAttribute("aria-hidden", "false");

      const skipBar = document.createElement("div");
      skipBar.className = "pack-overlay-skip tap-to-skip-bar";
      skipBar.innerHTML = '<span class="tap-to-skip-text">Tap to skip</span>';
      skipBar.onclick = () => this._skip();
      overlay.onclick = (e) => { if (e.target === overlay) this._skip(); };

      const packEl = document.createElement("div");
      packEl.className = "card-pack";
      packEl.innerHTML = '<div class="card-pack-inner"><div class="card-pack-flap"></div><div class="card-pack-shine"></div></div>';

      const sparkleContainer = document.createElement("div");
      sparkleContainer.className = "pack-sparkles";

      overlay.appendChild(packEl);
      overlay.appendChild(sparkleContainer);
      overlay.appendChild(skipBar);
      document.body.appendChild(overlay);
      this._overlay = overlay;

      const packRect = () => packEl.getBoundingClientRect();
      const packCenter = () => {
        const r = packRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      };

      this._timeouts.push(setTimeout(() => {
        packEl.classList.add("pack-opening");
        for (let i = 0; i < 8; i++) {
          const sp = document.createElement("div");
          sp.className = "pack-sparkle";
          sp.style.left = (50 + (Math.random() - 0.5) * 40) + "%";
          sp.style.top = (50 + (Math.random() - 0.5) * 40) + "%";
          sp.style.animationDelay = (i * 0.05) + "s";
          sparkleContainer.appendChild(sp);
        }
      }, 800));

      const self = this;
      const finish = () => {
        if (!self._playing) return;
        self._timeouts.push(setTimeout(() => {
          self._playing = false;
          self._clearTimeouts();
          self._removeAllFlyingCards();
          if (self._overlay && self._overlay.parentNode) self._overlay.parentNode.removeChild(self._overlay);
          self._overlay = null;
          if (self._onComplete) {
            const fn = self._onComplete;
            self._onComplete = null;
            fn();
          }
        }, 400));
      };

      const flyCards = () => {
        const center = packCenter();
        let landed = 0;
        ids.forEach((cardId, i) => {
          const tile = getTileByCardId(cardId);
          if (!tile) {
            landed++;
            if (landed === ids.length) finish();
            return;
          }
          const fly = document.createElement("div");
          fly.className = "flying-card";
          const img = document.createElement("img");
          img.src = getCardImageSrc(cardId) || "";
          img.alt = "";
          img.onerror = () => fly.classList.add("flying-card-placeholder");
          fly.appendChild(img);
          fly.style.left = center.x + "px";
          fly.style.top = center.y + "px";
          document.body.appendChild(fly);
          const flyRect = fly.getBoundingClientRect();
          const targetRect = tile.getBoundingClientRect();
          const startX = center.x - flyRect.width / 2;
          const startY = center.y - flyRect.height / 2;
          const endX = targetRect.left + (targetRect.width - flyRect.width) / 2;
          const endY = targetRect.top + (targetRect.height - flyRect.height) / 2;
          fly.style.left = startX + "px";
          fly.style.top = startY + "px";
          fly.style.transform = "scale(0.5)";
          requestAnimationFrame(() => {
            fly.classList.add("flying-card-fly");
            fly.style.setProperty("--fly-end-x", (endX - startX) + "px");
            fly.style.setProperty("--fly-end-y", (endY - startY) + "px");
          });
          const t = 600 + i * 120;
          self._timeouts.push(setTimeout(() => {
            fly.remove();
            tile.classList.add("pack-land-pulse");
            const glow = document.createElement("div");
            glow.className = "pack-land-glow";
            tile.appendChild(glow);
            setTimeout(() => glow.remove(), 600);
            setTimeout(() => tile.classList.remove("pack-land-pulse"), 400);
            landed++;
            if (landed === ids.length) finish();
          }, t));
        });
        if (ids.length === 0) finish();
      };

      this._timeouts.push(setTimeout(() => flyCards(), 1400));
    }
  }

  function buildShapeLevels() {
    const schedule = [
      "triangle", "square", "pentagon", "hexagon", "star", "circle", "heart",
      "triangle", "square", "pentagon", "hexagon", "star", "circle", "heart",
      "triangle", "square", "pentagon", "hexagon", "star", "circle", "heart",
      "triangle", "square", "pentagon", "hexagon", "star", "circle", "heart",
      "triangle", "square",
    ];
    const levels = [];
    for (let i = 0; i < 30; i++) {
      const pieceCount = i % 2 === 0 ? 10 : 12;
      const cols = pieceCount === 10 ? 2 : 3;
      const rows = pieceCount === 10 ? 5 : 4;
      const shapeType = schedule[i];
      const shapeSeed = i + 1;
      const rotation = (i % 7 >= 4) ? 90 : 0;
      levels.push({
        id: i,
        pieceCount,
        cols,
        rows,
        shapeType,
        shapeSeed,
        rotation,
      });
    }
    return levels;
  }

  const BONUS_LEVEL_DEF = {
    id: "bonus_album_complete",
    pieceCount: 12,
    cols: 3,
    rows: 4,
    shapeType: "star",
    shapeSeed: 99,
    rotation: 0,
  };

  class LevelManager {
    constructor() {
      this.levels = buildShapeLevels();
    }

    getLevel(index) {
      return this.levels[index] || null;
    }

    getBonusLevel() {
      return BONUS_LEVEL_DEF;
    }

    getTotalLevels() {
      return this.levels.length;
    }
  }

  class PuzzleBoard {
    constructor(containerEl, onComplete) {
      this.container = containerEl;
      this.onComplete = onComplete;
      this.slots = [];
      this.placedCount = 0;
      this.totalPieces = 0;
      this.gridEl = null;
    }

    build(level) {
      this.container.innerHTML = "";
      this.placedCount = 0;
      this.totalPieces = level.pieceCount;
      const { cols, rows } = level;
      const pieceUrls = generateShapePieces(level);

      const slotSize = Math.min(90, Math.floor(280 / Math.max(cols, rows)));
      const ghostUrl = getShapeGhostDataUrl(level);
      const ghostEl = document.createElement("div");
      ghostEl.className = "board-shape-ghost";
      ghostEl.setAttribute("aria-hidden", "true");
      ghostEl.style.backgroundImage = "url(" + ghostUrl + ")";
      ghostEl.style.width = cols * slotSize + "px";
      ghostEl.style.height = rows * slotSize + "px";
      this.container.appendChild(ghostEl);

      this.gridEl = document.createElement("div");
      this.gridEl.className = "board-grid";
      this.gridEl.style.display = "grid";
      this.gridEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
      this.gridEl.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
      this.gridEl.style.width = cols * slotSize + "px";
      this.gridEl.style.height = rows * slotSize + "px";

      this.slots = [];
      for (let i = 0; i < level.pieceCount; i++) {
        const slot = document.createElement("div");
        slot.className = "slot";
        slot.dataset.pieceId = String(i);
        slot.dataset.slotIndex = String(i);
        this.slots.push({
          el: slot,
          pieceId: i,
          filled: false,
          pieceUrl: pieceUrls[i],
        });
        this.gridEl.appendChild(slot);
      }
      this.container.appendChild(this.gridEl);
      return pieceUrls;
    }

    getSlotAtPoint(clientX, clientY) {
      for (const s of this.slots) {
        if (s.filled) continue;
        const rect = s.el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const dist = Math.hypot(clientX - cx, clientY - cy);
        if (dist <= SNAP_THRESHOLD) return s;
      }
      return null;
    }

    getSlotByPieceId(pieceId) {
      return this.slots.find((s) => s.pieceId === Number(pieceId));
    }

    placePiece(pieceId, pieceUrl, isCorrectSlot) {
      const slot = this.getSlotByPieceId(pieceId);
      if (!slot || slot.filled) return false;
      if (!isCorrectSlot) return false;

      slot.filled = true;
      const div = document.createElement("div");
      div.className = "piece-in-slot just-placed";
      div.style.backgroundImage = `url(${pieceUrl})`;
      div.dataset.pieceId = String(pieceId);
      slot.el.classList.add("filled");
      slot.el.appendChild(div);

      slot.el.style.position = "relative";
      for (let i = 0; i < 6; i++) {
        const sp = document.createElement("div");
        sp.className = "sparkle";
        const w = slot.el.offsetWidth || 60;
        const h = slot.el.offsetHeight || 60;
        sp.style.left = w / 2 + (Math.random() - 0.5) * w * 0.8 + "px";
        sp.style.top = h / 2 + (Math.random() - 0.5) * h * 0.8 + "px";
        slot.el.appendChild(sp);
        setTimeout(() => sp.remove(), 600);
      }

      setTimeout(() => div.classList.remove("just-placed"), 500);
      this.placedCount++;
      if (this.placedCount === this.totalPieces) this.onComplete();
      return true;
    }

    getPlacedCount() {
      return this.placedCount;
    }

    getTotalPieces() {
      return this.totalPieces;
    }
  }

  class PieceTray {
    constructor(containerEl, board, opts = {}) {
      this.container = containerEl;
      this.board = board;
      this.onPlace = opts.onPlace || (() => {});
      this.onWrongDrop = opts.onWrongDrop || (() => {});
      this.pieces = [];
      this.dragging = null;
      this.pointerId = null;
      this.offsetX = 0;
      this.offsetY = 0;
    }

    build(pieceUrls, pieceSize = 64) {
      this.container.innerHTML = "";
      this.pieces = pieceUrls.map((url, i) => {
        const el = document.createElement("div");
        el.className = "tray-piece";
        el.dataset.pieceId = String(i);
        el.style.width = pieceSize + "px";
        el.style.height = pieceSize + "px";
        el.style.backgroundImage = `url(${url})`;
        el.style.backgroundSize = "cover";
        el.style.backgroundPosition = "center";
        this.container.appendChild(el);
        return { el, pieceId: i, url, placed: false };
      });
      this._bindPointerEvents();
    }

    _bindPointerEvents() {
      this.container.addEventListener("pointerdown", (e) => {
        const pieceEl = e.target.closest(".tray-piece");
        if (!pieceEl || e.button !== 0) return;
        const piece = this.pieces[Number(pieceEl.dataset.pieceId)];
        if (!piece || piece.placed) return;
        e.preventDefault();
        this._startDrag(piece, e);
      });

      document.addEventListener("pointermove", (e) => {
        if (this.dragging && e.pointerId === this.pointerId) this._moveDrag(e);
      });

      document.addEventListener("pointerup", (e) => {
        if (this.dragging && e.pointerId === this.pointerId) this._endDrag(e);
      });
      document.addEventListener("pointercancel", (e) => {
        if (this.dragging && e.pointerId === this.pointerId) this._cancelDrag();
      });
    }

    _startDrag(piece, e) {
      this.dragging = piece;
      this.pointerId = e.pointerId;
      const rect = piece.el.getBoundingClientRect();
      this.offsetX = e.clientX - rect.left;
      this.offsetY = e.clientY - rect.top;
      piece.el.classList.add("dragging");
      piece.el.setPointerCapture?.(e.pointerId);
    }

    _moveDrag(e) {
      if (!this.dragging) return;
      const el = this.dragging.el;
      el.style.position = "fixed";
      el.style.left = e.clientX - this.offsetX + "px";
      el.style.top = e.clientY - this.offsetY + "px";
      el.style.zIndex = "1000";
    }

    _endDrag(e) {
      if (!this.dragging) return;
      const piece = this.dragging;
      const slot = this.board.getSlotAtPoint(e.clientX, e.clientY);

      piece.el.classList.remove("dragging");
      piece.el.style.position = "";
      piece.el.style.left = "";
      piece.el.style.top = "";
      piece.el.style.zIndex = "";
      piece.el.releasePointerCapture?.(e.pointerId);

      if (slot && slot.pieceId === piece.pieceId) {
        const placed = this.board.placePiece(piece.pieceId, piece.url, true);
        if (placed) {
          piece.placed = true;
          piece.el.style.visibility = "hidden";
          piece.el.style.pointerEvents = "none";
          this.onPlace(piece.pieceId);
        }
      } else {
        this.onWrongDrop(piece.pieceId);
        piece.el.classList.add("wrong-drop");
        setTimeout(() => piece.el.classList.remove("wrong-drop"), 500);
      }
      this.dragging = null;
      this.pointerId = null;
    }

    _cancelDrag() {
      if (this.dragging) {
        this.dragging.el.classList.remove("dragging");
        this.dragging.el.style.position = "";
        this.dragging.el.style.left = "";
        this.dragging.el.style.top = "";
        this.dragging.el.style.zIndex = "";
        this.dragging = null;
        this.pointerId = null;
      }
    }

    cancelDrag() {
      this._cancelDrag();
    }
  }

  class UI {
    constructor() {
      this.levelNumberEl = document.getElementById("level-number");
      this.coinsCountEl = document.getElementById("coins-count");
      this.progressTextEl = document.getElementById("progress-text");
      this.winModal = document.getElementById("win-modal");
      this.winStars = document.getElementById("win-stars");
      this.winStats = document.getElementById("win-stats");
      this.settingsModal = document.getElementById("settings-modal");
    }

    showScreen(id) {
      document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
      const el = document.getElementById(id);
      if (el) el.classList.add("active");
      const stripStart = document.getElementById("status-strip-start");
      const stripGame = document.getElementById("status-strip-game");
      if (stripStart) stripStart.classList.add("hidden");
      if (stripGame) stripGame.classList.add("hidden");
      if (id === "start-screen" && stripStart) stripStart.classList.remove("hidden");
      if (id === "game-screen" && stripGame) stripGame.classList.remove("hidden");
      document.querySelectorAll(".nav-item").forEach((n) => n.classList.remove("active"));
      const navMap = { "start-screen": "nav-home", "game-screen": "nav-game", "album-screen": "nav-collection" };
      const navId = navMap[id];
      if (navId) {
        const navEl = document.getElementById(navId);
        if (navEl) navEl.classList.add("active");
      }
      if (window.gameApp && typeof window.gameApp._updateCheatAutoButton === "function") {
        window.gameApp._updateCheatAutoButton();
      }
      if (id !== "game-screen" && window.gameApp && typeof window.gameApp._clearBattlePassTokenTimer === "function") {
        window.gameApp._clearBattlePassTokenTimer();
      }
      if (window.gameApp && typeof window.gameApp.updateBattlePassWidget === "function") {
        window.gameApp.updateBattlePassWidget();
      }
      if (id === "start-screen" && window.gameApp && window.gameApp.collectionUI && typeof window.gameApp.collectionUI.updateGlobalCardsProgress === "function") {
        window.gameApp.collectionUI.updateGlobalCardsProgress();
      }
    }

    setLevelNumber(n) {
      if (this.levelNumberEl) this.levelNumberEl.textContent = n + 1;
    }

    setLevelLabel(text) {
      if (this.levelNumberEl) this.levelNumberEl.textContent = text;
    }

    setCoins(n) {
      const v = String(n == null ? 0 : n);
      if (this.coinsCountEl) this.coinsCountEl.textContent = v;
      const startEl = document.getElementById("coins-count-start");
      if (startEl) startEl.textContent = v;
    }

    setProgress(placed, total) {
      if (this.progressTextEl) this.progressTextEl.textContent = `Pieces placed ${placed} / ${total}`;
    }

    showWinModal(stars, timeSec, mistakes, onNext, onReplay) {
      this.winModal.classList.remove("hidden");
      this.winStars.querySelectorAll(".star").forEach((s, i) => {
        s.classList.toggle("earned", i < stars);
      });
      this.winStats.textContent = `Time: ${timeSec}s • Mistakes: ${mistakes}`;
      document.getElementById("btn-next-level").onclick = onNext;
      document.getElementById("btn-replay").onclick = onReplay;
    }

    hideWinModal() {
      this.winModal.classList.add("hidden");
    }

    showSettingsModal() {
      this.settingsModal.classList.remove("hidden");
    }

    hideSettingsModal() {
      this.settingsModal.classList.add("hidden");
    }
  }

  const AudioPlayer = {
    ctx: null,
    init() {
      if (this.ctx) return;
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    },
    beep(freq, duration, type) {
      if (!this.ctx) this.init();
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.frequency.value = freq;
      osc.type = type || "sine";
      gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + duration);
      osc.start(this.ctx.currentTime);
      osc.stop(this.ctx.currentTime + duration);
    },
    place() {
      this.beep(523, 0.1, "sine");
      setTimeout(() => this.beep(659, 0.1, "sine"), 80);
    },
    wrong() {
      this.beep(200, 0.15, "sawtooth");
      setTimeout(() => this.beep(180, 0.15, "sawtooth"), 100);
    },
    win() {
      [523, 659, 784, 1047].forEach((f, i) => {
        setTimeout(() => this.beep(f, 0.12, "sine"), i * 80);
      });
    },
  };

  class GameApp {
    constructor() {
      window.gameApp = this;
      this._save = loadSave();
      this.levelManager = new LevelManager();
      this.collectionManager = new CollectionManager(this._save, () => saveSave(this._save));
      this.leaderboardManager = new LeaderboardManager(this._save, () => saveSave(this._save));
      this._migrateCollectionState();
      this.ui = new UI();
      this.board = new PuzzleBoard(
        document.getElementById("puzzle-board"),
        () => this.handlePuzzleComplete()
      );
      this.pieceTray = new PieceTray(
        document.getElementById("piece-tray"),
        this.board,
        {
          onPlace: (pieceId) => this.onPiecePlaced(pieceId),
          onWrongDrop: () => this.onWrongDrop(),
        }
      );
      this.collectionUI = new CollectionUI(this.collectionManager, this);
      this.currentLevelIndex = this._save.currentLevel;
      this.startTime = 0;
      this.mistakes = 0;
      this._cheatPlaceAnimating = false;
      this._pendingBattlePassUnlockAfterWin = false;
      this._pendingWheelUnlockAfterWin = false;
      this._pendingLeaderboardUnlockAfterWin = false;
      this._battlePassTokenTimer = null;
      this._playingBonusLevel = false;
      this._applySaveToUI();
      this._bindGlobalButtons();
      this.collectionUI.updateCollectionButtons();
      this.ui.showScreen("start-screen");
    }

    _migrateCollectionState() {
      const level = this._save.currentLevel;
      const tutorialDone = this._save.collectionTutorialCompleted === true;
      if (level < LEVEL_2_INDEX) {
        if (this._save.collectionUnlocked || tutorialDone || (this._save.cards.newInbox && this._save.cards.newInbox.length > 0) || (this._save.cards.collected && Object.keys(this._save.cards.collected).length > 0)) {
          this._save.collectionUnlocked = false;
          this._save.collectionTutorialCompleted = false;
          this.collectionManager.resetCollectionState();
          saveSave(this._save);
        }
        return;
      }
      if (level > LEVEL_2_INDEX && !tutorialDone) {
        this._save.collectionUnlocked = true;
        this.collectionManager.resetCollectionState();
        this.collectionManager.grantGiftCards();
        this._save.collectionTutorialCompleted = true;
        saveSave(this._save);
      }
    }

    addCoins(amount) {
      this._save.coins = (this._save.coins || 0) + (amount || 0);
      saveSave(this._save);
      this.ui.setCoins(this._save.coins);
    }

    _applySaveToUI() {
      this.ui.setLevelNumber(this.currentLevelIndex);
      this.ui.setCoins(this._save.coins);
      const music = this._save.musicOn !== "false";
      const sfx = this._save.sfxOn !== "false";
      document.getElementById("toggle-music").setAttribute("aria-checked", music);
      document.getElementById("toggle-sfx").setAttribute("aria-checked", sfx);
      const trophies = (this._save.rewards && this._save.rewards.trophies) || 0;
      const trophiesEl = document.getElementById("settings-trophies-count");
      if (trophiesEl) trophiesEl.textContent = trophies;
      const navTrophies = document.getElementById("nav-trophies-count");
      if (navTrophies) navTrophies.textContent = this.leaderboardManager ? this.leaderboardManager.getPlayerScore() : (this._save.piecesCollectedTotal || 0);
      const goldCupRow = document.getElementById("settings-gold-cup-row");
      if (goldCupRow) goldCupRow.classList.toggle("hidden", !(this._save.rewards && this._save.rewards.trophiesGoldCup));
      if (window.gameApp && window.gameApp.collectionUI && typeof window.gameApp.collectionUI.updateGlobalCardsProgress === "function") {
        window.gameApp.collectionUI.updateGlobalCardsProgress();
      }
      if (window.gameApp && typeof window.gameApp.updateLeaderboardWidget === "function") {
        window.gameApp.updateLeaderboardWidget();
      }
      if (window.gameApp && typeof window.gameApp.updatePiggyWidget === "function") {
        window.gameApp.updatePiggyWidget();
      }
      if (localStorage.getItem(STORAGE_KEYS.devCheatsEnabled) === "true") {
        const debugPanel = document.getElementById("debug-cheat-panel");
        if (debugPanel) debugPanel.classList.remove("hidden");
        const autoBtn = document.getElementById("btn-cheat-auto");
        if (autoBtn) autoBtn.classList.remove("hidden");
      } else {
        const autoBtn = document.getElementById("btn-cheat-auto");
        if (autoBtn) autoBtn.classList.add("hidden");
      }
      if (window.gameApp && typeof window.gameApp._updateCheatAutoButton === "function") {
        window.gameApp._updateCheatAutoButton();
      }
      this.updateWheelWidget();
      if (window.gameApp && typeof window.gameApp.updateRaceEventWidget === "function") {
        window.gameApp.updateRaceEventWidget();
      }
    }

    _saveState() {
      this._save.currentLevel = this.currentLevelIndex;
      this._save.coins = this.getCoins();
      this._save.musicOn = document.getElementById("toggle-music").getAttribute("aria-checked");
      this._save.sfxOn = document.getElementById("toggle-sfx").getAttribute("aria-checked");
      if (this._save.rewards) {
        const trophiesEl = document.getElementById("settings-trophies-count");
        if (trophiesEl) this._save.rewards.trophies = parseInt(trophiesEl.textContent, 10) || 0;
      }
      saveSave(this._save);
    }

    getCoins() {
      const el = document.getElementById("coins-count");
      return el ? parseInt(el.textContent, 10) || 0 : DEFAULT_COINS;
    }

    _updateCheatAutoButton() {
      const btn = document.getElementById("btn-cheat-auto");
      if (!btn || btn.classList.contains("hidden")) return;
      const gameActive = document.getElementById("game-screen").classList.contains("active");
      const winOpen = !document.getElementById("win-modal").classList.contains("hidden");
      const disabled = !gameActive || winOpen;
      btn.disabled = disabled;
      btn.classList.toggle("cheat-auto-disabled", disabled);
    }

    cheatPlaceOnePiece() {
      const gameScreen = document.getElementById("game-screen");
      const winModal = document.getElementById("win-modal");
      if (!gameScreen || !gameScreen.classList.contains("active")) return;
      if (!winModal || !winModal.classList.contains("hidden")) return;
      if (this._cheatPlaceAnimating) return;
      this.pieceTray.cancelDrag();
      const piece = this.pieceTray.pieces.find((p) => !p.placed);
      if (!piece) return;
      const slot = this.board.getSlotByPieceId(piece.pieceId);
      if (!slot || slot.filled) return;

      this._cheatPlaceAnimating = true;
      const doPlace = () => {
        this._cheatPlaceAnimating = false;
        const placed = this.board.placePiece(piece.pieceId, piece.url, true);
        if (!placed) return;
        piece.placed = true;
        piece.el.style.visibility = "hidden";
        piece.el.style.pointerEvents = "none";
        this.onPiecePlaced(piece.pieceId);
      };

      const trayRect = piece.el.getBoundingClientRect();
      const slotRect = slot.el.getBoundingClientRect();
      const w = trayRect.width;
      const h = trayRect.height;
      const endX = slotRect.left + (slotRect.width - w) / 2;
      const endY = slotRect.top + (slotRect.height - h) / 2;

      const clone = document.createElement("div");
      clone.className = "cheat-fly-piece";
      clone.style.width = w + "px";
      clone.style.height = h + "px";
      clone.style.left = trayRect.left + "px";
      clone.style.top = trayRect.top + "px";
      clone.style.backgroundImage = "url(" + piece.url + ")";
      document.body.appendChild(clone);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          clone.style.left = endX + "px";
          clone.style.top = endY + "px";
        });
      });
      clone.addEventListener("transitionend", () => {
        clone.remove();
        doPlace();
      }, { once: true });
      setTimeout(() => {
        if (clone.parentNode) {
          clone.remove();
          doPlace();
        }
      }, 400);
    }

    startGame() {
      this.ui.showScreen("game-screen");
      this.loadLevel(this.currentLevelIndex);
    }

    loadLevel(index) {
      const level = this.levelManager.getLevel(index);
      if (!level) return;
      this.currentLevelIndex = index;
      this.startTime = Date.now();
      this.mistakes = 0;
      this._saveState();

      this._clearBattlePassTokenTimer();

      const pieceUrls = this.board.build(level);
      this.pieceTray.build(pieceUrls, 64);

      this.ui.setLevelNumber(index);
      this.ui.setProgress(0, level.pieceCount);
      this.ui.setCoins(this.getCoins());
      this.collectionUI.updateCollectionButtons();

      if (this._save.battlePassUnlocked) {
        this._startBattlePassTokenSpawning();
      }
    }

    loadBonusLevel() {
      const level = this.levelManager.getBonusLevel();
      if (!level) return;
      this._playingBonusLevel = true;
      this.startTime = Date.now();
      this.mistakes = 0;

      this._clearBattlePassTokenTimer();

      const gameArea = document.querySelector(".game-area");
      if (gameArea) gameArea.classList.add("game-area--bonus");

      const pieceUrls = this.board.build(level);
      this.pieceTray.build(pieceUrls, 64);

      this.ui.setLevelLabel("Bonus Level");
      this.ui.setProgress(0, level.pieceCount);
      this.ui.setCoins(this.getCoins());
      this.collectionUI.updateCollectionButtons();
    }

    replayBonusLevel() {
      this.ui.hideWinModal();
      this._updateCheatAutoButton();
      this.loadBonusLevel();
    }

    onPiecePlaced(pieceId) {
      if (this._save.leaderboardUnlocked) {
        this.leaderboardManager.incrementOnPiecePlaced();
      }
      const navPieces = document.getElementById("nav-trophies-count");
      if (navPieces) navPieces.textContent = this.leaderboardManager.getPlayerScore();
      if (!this._save.piggyBroken && this._save.piggyGemsStored < this._save.piggyCap) {
        const earn = this._save.piggyEarnPerPiece || PIGGY_EARN_PER_PIECE;
        this._save.piggyGemsStored = Math.min(this._save.piggyCap, (this._save.piggyGemsStored || 0) + earn);
        saveSave(this._save);
        this.updatePiggyWidget();
      }
      this.ui.setProgress(this.board.getPlacedCount(), this.board.getTotalPieces());
      if (document.getElementById("toggle-sfx").getAttribute("aria-checked") === "true") {
        AudioPlayer.place();
      }
    }

    onWrongDrop() {
      this.mistakes++;
      if (document.getElementById("toggle-sfx").getAttribute("aria-checked") === "true") {
        AudioPlayer.wrong();
      }
    }

    completeLevel(opts) {
      opts = opts || {};
      const winModal = document.getElementById("win-modal");
      if (!winModal.classList.contains("hidden")) return;
      this.pieceTray.cancelDrag();
      const cheated = opts.cheated === true;
      const timeSec = cheated ? 0 : Math.round((Date.now() - this.startTime) / 1000);
      const mistakes = cheated ? 0 : this.mistakes;

      if (this._playingBonusLevel) {
        this._playingBonusLevel = false;
        const gameArea = document.querySelector(".game-area");
        if (gameArea) gameArea.classList.remove("game-area--bonus");
        const bonusLevel = this.levelManager.getBonusLevel();
        const total = bonusLevel ? bonusLevel.pieceCount : 12;
        const stars = cheated ? 3 : (timeSec <= total * 5 && mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1);
        this._save.bonusLevelCompleted = true;
        this._save.bonusLevelTimesPlayed = (this._save.bonusLevelTimesPlayed || 0) + 1;
        this._save.coins = (this._save.coins || 0) + 100;
        if (!this._save.rewards) this._save.rewards = { trophies: 0, unlockedRewards: [], trophiesGoldCup: false };
        this._save.rewards.trophiesGoldCup = true;
        if (this._save.rewards.unlockedRewards.indexOf("goldCup") < 0) {
          this._save.rewards.unlockedRewards = this._save.rewards.unlockedRewards || [];
          this._save.rewards.unlockedRewards.push("goldCup");
        }
        saveSave(this._save);
        this.ui.setLevelNumber(this.currentLevelIndex);
        if (document.getElementById("toggle-sfx").getAttribute("aria-checked") === "true") {
          AudioPlayer.win();
        }
        this.ui.showWinModal(
          stars,
          timeSec,
          mistakes,
          () => {
            this.ui.hideWinModal();
            this.ui.showScreen("start-screen");
            this._showToastBonusCompleted();
            this.collectionUI.updateGlobalCardsProgress();
          },
          () => this.replayBonusLevel()
        );
        this._updateCheatAutoButton();
        return;
      }

      const stars = cheated ? 3 : this._computeStars(timeSec, this.mistakes);

      const result = this.collectionManager.onLevelCompleted(this.currentLevelIndex, { cheated });
      if (result.unlockedNow) {
        this._pendingUnlockAfterWin = true;
      }
      if (this.currentLevelIndex === LEVEL_3_INDEX) {
        this._save.battlePassUnlocked = true;
        const now = Date.now();
        this._save.battlePassEvent = { startAt: now, endAt: now + EVENT_DURATION_MS };
        this._pendingBattlePassUnlockAfterWin = true;
        saveSave(this._save);
      }
      if (this.currentLevelIndex === LEVEL_4_INDEX) {
        this._save.wheelUnlocked = true;
        this._save.leaderboardUnlocked = true;
        this._pendingWheelUnlockAfterWin = true;
        this._pendingLeaderboardUnlockAfterWin = true;
        saveSave(this._save);
      }
      if (this.currentLevelIndex === LEVEL_6_INDEX) {
        this._save.raceUnlocked = true;
        this._pendingRaceUnlockAfterWin = true;
        saveSave(this._save);
      }
      if (this._save.raceUnlocked && isRaceActive(this._save)) {
        const raceFinished = raceOnPuzzleCompleted(this._save);
        saveSave(this._save);
        if (raceFinished) this.updateRaceEventWidget();
      }
      this.collectionUI.updateCollectionButtons();

      if (document.getElementById("toggle-sfx").getAttribute("aria-checked") === "true") {
        AudioPlayer.win();
      }
      this.ui.showWinModal(
        stars,
        timeSec,
        mistakes,
        () => this._onNextLevelClick(),
        () => this.replayLevel()
      );
      this._updateCheatAutoButton();
    }

    _onNextLevelClick() {
      if (this._pendingRaceUnlockAfterWin) {
        this._pendingRaceUnlockAfterWin = false;
        this.ui.hideWinModal();
        this._showRaceTutorialAndStart(() => this.nextLevel());
        return;
      }
      if (this._pendingBattlePassUnlockAfterWin) {
        this._pendingBattlePassUnlockAfterWin = false;
        this.ui.hideWinModal();
        this._showBattlePassUnlockPopup(() => this.nextLevel());
        return;
      }
      if (this._pendingLeaderboardUnlockAfterWin) {
        this._pendingLeaderboardUnlockAfterWin = false;
        this.ui.hideWinModal();
        this._showLeaderboardUnlockTutorial(() => {
          if (this._pendingWheelUnlockAfterWin) {
            this._pendingWheelUnlockAfterWin = false;
            this._showWheelUnlockTutorial(() => this.nextLevel());
          } else {
            this.nextLevel();
          }
        });
        return;
      }
      if (this._pendingWheelUnlockAfterWin) {
        this._pendingWheelUnlockAfterWin = false;
        this.ui.hideWinModal();
        this._showWheelUnlockTutorial(() => this.nextLevel());
        return;
      }
      if (this.currentLevelIndex === LEVEL_2_INDEX && this._pendingUnlockAfterWin) {
        this._pendingUnlockAfterWin = false;
        this.ui.hideWinModal();
        this.collectionUI.showUnlockFlow(() => {
          const nextIndex = LEVEL_2_INDEX + 1;
          this.currentLevelIndex = nextIndex >= this.levelManager.getTotalLevels() ? 0 : nextIndex;
          this.ui.showScreen("game-screen");
          this.loadLevel(this.currentLevelIndex);
        });
        return;
      }
      this.nextLevel();
    }

    handlePuzzleComplete() {
      this.completeLevel({ cheated: false });
    }

    skipLevelCheat() {
      const gameScreen = document.getElementById("game-screen");
      const winModal = document.getElementById("win-modal");
      const settingsModal = document.getElementById("settings-modal");
      const activeTag = document.activeElement ? document.activeElement.tagName : "";
      if (!gameScreen.classList.contains("active")) return;
      if (!winModal.classList.contains("hidden")) return;
      if (!settingsModal.classList.contains("hidden")) return;
      if (["INPUT", "TEXTAREA", "SELECT"].indexOf(activeTag) >= 0) return;
      this.pieceTray.cancelDrag();
      this.completeLevel({ cheated: true });
    }

    _computeStars(timeSec, mistakes) {
      const level = this.levelManager.getLevel(this.currentLevelIndex);
      const total = level ? level.pieceCount : 10;
      const fastTime = timeSec <= total * 5;
      const okTime = timeSec <= total * 10;
      const fewMistakes = mistakes <= 2;
      const noMistakes = mistakes === 0;
      if (noMistakes && fastTime) return 3;
      if (fewMistakes && (fastTime || okTime)) return 2;
      return 1;
    }

    nextLevel() {
      this.ui.hideWinModal();
      this._updateCheatAutoButton();
      const next = this.currentLevelIndex + 1;
      if (next >= this.levelManager.getTotalLevels()) {
        this.currentLevelIndex = 0;
        this.loadLevel(0);
      } else {
        this.currentLevelIndex = next;
        this.loadLevel(next);
      }
    }

    replayLevel() {
      this.ui.hideWinModal();
      this._updateCheatAutoButton();
      this.loadLevel(this.currentLevelIndex);
    }

    _bindGlobalButtons() {
      document.getElementById("btn-play").onclick = () => this.startGame();
      document.getElementById("btn-back").onclick = () => {
        if (this._playingBonusLevel) {
          this._playingBonusLevel = false;
          const gameArea = document.querySelector(".game-area");
          if (gameArea) gameArea.classList.remove("game-area--bonus");
          this.ui.setLevelNumber(this.currentLevelIndex);
        }
        this.ui.showScreen("start-screen");
      };
      document.getElementById("btn-close-settings").onclick = () => {
        this.ui.hideSettingsModal();
        this._saveState();
      };
      document.getElementById("toggle-music").onclick = () => this._toggle("toggle-music");
      document.getElementById("toggle-sfx").onclick = () => this._toggle("toggle-sfx");
      document.getElementById("btn-reset-progress").onclick = () => this.resetProgress();
      document.getElementById("btn-cheat-open-all-albums").onclick = () => this.cheatOpenAllAlbums();

      document.getElementById("nav-home").onclick = () => this.ui.showScreen("start-screen");
      document.getElementById("nav-game").onclick = () => this.startGame();
      document.getElementById("nav-settings").onclick = () => this.openSettings();
      document.getElementById("curs_add_leaderboard_from_trophy_button").onclick = () => this.onLeaderboardTrophyClick();
      const openCollection = () => {
        if (!this.collectionManager.isAvailable()) {
          this.collectionUI.showToastUnlocksAfterLevel5();
          return;
        }
        if (!isEventActive(this._save, "albumEvent")) {
          this._showToastEventEnded();
          return;
        }
        this.collectionUI.showAlbum();
      };
      document.getElementById("nav-collection").onclick = openCollection;

      const openBattlePass = () => {
        if (!this._save.battlePassUnlocked) {
          this._showToastBattlePassLocked();
          return;
        }
        this.openBattlePassScreen();
      };
      document.getElementById("nav-battle-pass").onclick = openBattlePass;
      const bpWidget = document.getElementById("btn-battle-pass-widget");
      if (bpWidget) bpWidget.onclick = openBattlePass;
      const bpWidgetGame = document.getElementById("btn-battle-pass-widget-game");
      if (bpWidgetGame) bpWidgetGame.onclick = openBattlePass;

      const openWheel = () => {
        if (!this._save.wheelUnlocked) return;
        this.openWheelScreen();
      };
      const btnWheel = document.getElementById("btn-wheel-widget");
      if (btnWheel) btnWheel.onclick = openWheel;

      const openRaceEvent = () => {
        if (!this._save.raceUnlocked) {
          this._showToastRaceLocked();
          return;
        }
        this.openRaceEventScreen();
      };
      const btnRaceWidget = document.getElementById("btn-race-event-widget");
      if (btnRaceWidget) btnRaceWidget.onclick = openRaceEvent;

      const giftBtn = document.getElementById("cards-progress-gift");
      if (giftBtn) giftBtn.onclick = (e) => { e.preventDefault(); this.onGiftClicked(); };

      const piggyWidget = document.getElementById("piggy-widget");
      if (piggyWidget) piggyWidget.onclick = () => { if (!this._save.piggyBroken) this.openPiggyModal(); };
      const piggyModalClose = document.getElementById("piggy-modal-close");
      if (piggyModalClose) piggyModalClose.onclick = () => this.closePiggyModal();
      const piggyPurchase = document.getElementById("piggy-btn-purchase");
      if (piggyPurchase) piggyPurchase.onclick = () => { if (this._save.piggyGemsStored >= (this._save.piggyCap || PIGGY_CAP_DEFAULT)) this._breakPiggyBank(); };
      const piggyLater = document.getElementById("piggy-btn-later");
      if (piggyLater) piggyLater.onclick = () => this.closePiggyModal();
      const piggyModal = document.getElementById("piggy-bank-modal");
      if (piggyModal) piggyModal.onclick = (e) => { if (e.target === piggyModal) this.closePiggyModal(); };

      const btnBonusPlay = document.getElementById("btn-bonus-level-play");
      if (btnBonusPlay) btnBonusPlay.onclick = () => this._onBonusLevelPlayClick();
      const btnBonusClose = document.getElementById("btn-bonus-level-close");
      if (btnBonusClose) btnBonusClose.onclick = () => this.closeBonusLevelModal();
      const bonusModal = document.getElementById("bonus-level-modal");
      if (bonusModal) bonusModal.onclick = (e) => { if (e.target === bonusModal) this.closeBonusLevelModal(); };

      const autoBtn = document.getElementById("btn-cheat-auto");
      if (autoBtn) autoBtn.onclick = () => this.cheatPlaceOnePiece();

      document.addEventListener("keydown", (e) => {
        if (e.key !== "N" || !e.shiftKey) return;
        const gameScreen = document.getElementById("game-screen");
        const winModal = document.getElementById("win-modal");
        const activeTag = document.activeElement ? document.activeElement.tagName : "";
        if (!gameScreen.classList.contains("active")) return;
        if (!winModal.classList.contains("hidden")) return;
        if (["INPUT", "TEXTAREA", "SELECT"].indexOf(activeTag) >= 0) return;
        e.preventDefault();
        this.skipLevelCheat();
      });

      let coinsTapCount = 0;
      let coinsTapTimer = null;
      document.getElementById("coins-display").addEventListener("pointerdown", () => {
        if (document.getElementById("game-screen").classList.contains("active")) {
          coinsTapCount++;
          if (coinsTapTimer) clearTimeout(coinsTapTimer);
          if (coinsTapCount >= COINS_TAP_COUNT) {
            coinsTapCount = 0;
            try {
              localStorage.setItem(STORAGE_KEYS.devCheatsEnabled, "true");
            } catch (_) {}
            document.getElementById("debug-cheat-panel").classList.remove("hidden");
            const autoBtn = document.getElementById("btn-cheat-auto");
            if (autoBtn) autoBtn.classList.remove("hidden");
          } else {
            coinsTapTimer = setTimeout(() => { coinsTapCount = 0; coinsTapTimer = null; }, COINS_TAP_WINDOW_MS);
          }
        }
      });

      const skipBtn = document.getElementById("btn-skip-level");
      let longPressTimer = null;
      let longPressHandled = false;
      skipBtn.addEventListener("pointerdown", (e) => {
        longPressHandled = false;
        longPressTimer = setTimeout(() => {
          longPressHandled = true;
          try { localStorage.removeItem(STORAGE_KEYS.devCheatsEnabled); } catch (_) {}
          document.getElementById("debug-cheat-panel").classList.add("hidden");
          const autoBtn = document.getElementById("btn-cheat-auto");
          if (autoBtn) autoBtn.classList.add("hidden");
        }, LONG_PRESS_MS);
      });
      skipBtn.addEventListener("pointerup", () => {
        if (longPressTimer) clearTimeout(longPressTimer);
        longPressTimer = null;
        if (!longPressHandled) this.skipLevelCheat();
      });
      skipBtn.addEventListener("pointercancel", () => {
        if (longPressTimer) clearTimeout(longPressTimer);
        longPressTimer = null;
      });
      skipBtn.addEventListener("click", (e) => e.preventDefault());
    }

    _toggle(id) {
      const btn = document.getElementById(id);
      const current = btn.getAttribute("aria-checked") === "true";
      btn.setAttribute("aria-checked", !current);
      this._saveState();
    }

    openSettings() {
      this.ui.showSettingsModal();
      const trophies = (this.collectionManager.getState().rewards && this.collectionManager.getState().rewards.trophies) || 0;
      const el = document.getElementById("settings-trophies-count");
      if (el) el.textContent = trophies;
    }

    updateBattlePassWidget() {
      const unlocked = this._save.battlePassUnlocked === true && isEventActive(this._save, "battlePassEvent");
      const bpStarsTotal = Math.max(0, parseInt(this._save.bpStarsTotal, 10) || 0);
      const towardNext = bpStarsTotal % BP_STARS_PER_CARD;
      const progressText = towardNext + "/" + BP_STARS_PER_CARD;
      const fillPct = (towardNext / BP_STARS_PER_CARD) * 100;
      const widgetHome = document.getElementById("battle-pass-widget");
      const widgetGame = document.getElementById("battle-pass-widget-game");
      if (widgetHome) {
        if (unlocked) widgetHome.classList.remove("hidden");
        else widgetHome.classList.add("hidden");
      }
      const countHome = document.getElementById("battle-pass-widget-count");
      if (countHome) countHome.textContent = progressText;
      const fillHome = document.getElementById("battle-pass-widget-fill");
      if (fillHome) fillHome.style.width = fillPct + "%";
      const progressHome = widgetHome ? widgetHome.querySelector(".battle-pass-widget-progress") : null;
      if (progressHome) progressHome.setAttribute("aria-valuenow", towardNext);
      if (widgetGame) {
        if (unlocked) widgetGame.classList.remove("hidden");
        else widgetGame.classList.add("hidden");
      }
      const countGame = document.getElementById("battle-pass-widget-count-game");
      if (countGame) countGame.textContent = progressText;
      const fillGame = document.getElementById("battle-pass-widget-fill-game");
      if (fillGame) fillGame.style.width = fillPct + "%";
      const progressGame = widgetGame ? widgetGame.querySelector(".battle-pass-widget-progress") : null;
      if (progressGame) progressGame.setAttribute("aria-valuenow", towardNext);
      const navBp = document.getElementById("nav-battle-pass");
      if (navBp) {
        navBp.classList.toggle("locked", !unlocked);
        navBp.setAttribute("aria-label", unlocked ? "Battle Pass" : "Battle Pass (Unlocks after Level 3)");
        const navCount = document.getElementById("nav-battle-pass-count");
        if (navCount) navCount.textContent = unlocked ? progressText : "—";
      }
    }

    _showBattlePassUnlockPopup(onAfter) {
      const modal = document.getElementById("battle-pass-unlock-modal");
      if (!modal) {
        if (onAfter) onAfter();
        return;
      }
      modal.classList.remove("hidden");
      const go = () => {
        modal.classList.add("hidden");
        document.getElementById("btn-battle-pass-lets-go").onclick = null;
        modal.onclick = null;
        this.updateBattlePassWidget();
        if (!this._save.bpTutorCompleted) {
          this._save.bpTutorStep = 1;
          saveSave(this._save);
          if (onAfter) onAfter();
        } else {
          this.openBattlePassScreen();
          if (onAfter) onAfter();
        }
      };
      document.getElementById("btn-battle-pass-lets-go").onclick = go;
      modal.onclick = (e) => { if (e.target === modal) go(); };
    }

    _showRaceTutorialAndStart(onAfter) {
      const overlay = document.getElementById("raceEventTutorialOverlay");
      if (!overlay) {
        startRace(this._save);
        saveSave(this._save);
        this.updateRaceEventWidget();
        if (onAfter) onAfter();
        return;
      }
      overlay.classList.remove("hidden");
      const dismiss = () => {
        overlay.classList.add("hidden");
        this._save.raceTutorialCompleted = true;
        startRace(this._save);
        saveSave(this._save);
        this.updateRaceEventWidget();
        document.getElementById("btn-race-tutorial-ok").onclick = null;
        overlay.onclick = null;
        if (onAfter) onAfter();
      };
      document.getElementById("btn-race-tutorial-ok").onclick = dismiss;
      overlay.onclick = (e) => { if (e.target === overlay) dismiss(); };
    }

    _openPackOpeningFlow(tier, packStars, onComplete) {
      this.collectionManager._ensureCardsStructure();
      const modal = document.getElementById("pack-opening-modal");
      const packView = document.getElementById("pack-pack-view");
      const revealView = document.getElementById("pack-reveal-view");
      const packIcon = document.getElementById("pack-pack-icon");
      const revealList = document.getElementById("pack-reveal-list");
      const doneBtn = document.getElementById("pack-done-btn");
      if (!modal || !packView || !revealView || !packIcon || !revealList || !doneBtn) return;
      ensurePackMeta(this._save, tier);
      const meta = this._save.bpPremiumPackMeta[tier];
      const cardCount = meta && typeof meta.cardCount === "number" ? meta.cardCount : 2;
      packIcon.innerHTML = "";
      packIcon.className = "pack-pack-icon";
      const packIconEl = renderPackIcon({ cardCount, locked: false, dimmed: false, size: "large", claimable: true });
      packIcon.appendChild(packIconEl);
      packView.classList.remove("hidden");
      revealView.classList.add("hidden");
      revealList.innerHTML = "";
      modal.classList.remove("hidden");

      const self = this;
      const mysteryCardSrc = CARD_IMAGE_BASE + "card_01.png";

      function onPackTap() {
        packView.onclick = null;
        packView.classList.add("pack-pack-view--bounce");
        const runOpen = () => {
          packView.classList.remove("pack-pack-view--bounce");
          const packResult = rollPack(packStars, self._save, cardCount);
        applyPackResults(self._save, packResult);
        if (!self._save.bpClaims.premiumClaimedTiers) self._save.bpClaims.premiumClaimedTiers = [];
        if (self._save.bpClaims.premiumClaimedTiers.indexOf(tier) < 0) self._save.bpClaims.premiumClaimedTiers.push(tier);
        saveSave(self._save);

        packResult.results.forEach((r) => {
          const item = document.createElement("div");
          item.className = "pack-reveal-item pack-reveal-item--r" + r.rarity;
          if (r.isDuplicate && r.coinsAwarded) {
            item.innerHTML = "<span class=\"pack-reveal-coins\">+<span class=\"pack-reveal-coins-num\">" + r.coinsAwarded + "</span> coins</span>";
          } else {
            const def = CARD_DEFS[r.cardId];
            const src = def && def.imageSrc ? def.imageSrc : mysteryCardSrc;
            const name = def ? def.name : "Card";
            const img = document.createElement("img");
            img.src = src;
            img.alt = name;
            img.className = "pack-reveal-thumb";
            img.onerror = function () { this.src = mysteryCardSrc; };
            item.appendChild(img);
            const label = document.createElement("span");
            label.className = "pack-reveal-name";
            label.textContent = name;
            item.appendChild(label);
          }
          revealList.appendChild(item);
        });

        packView.classList.add("hidden");
        revealView.classList.remove("hidden");
        self.ui.setCoins(self._save.coins);
        };
        setTimeout(runOpen, 280);
      }

      packView.onclick = onPackTap;

      function closeModal() {
        modal.classList.add("hidden");
        self.ui.setCoins(self._save.coins);
        doneBtn.onclick = null;
        if (onComplete) onComplete();
      }

      doneBtn.onclick = () => closeModal();
      modal.onclick = (e) => {
        if (e.target === modal) {
          modal.classList.add("hidden");
          modal.onclick = null;
          doneBtn.onclick = null;
        }
      };
    }

    _openGrandPrizePackFlow(onComplete) {
      this.collectionManager._ensureCardsStructure();
      const modal = document.getElementById("pack-opening-modal");
      const packView = document.getElementById("pack-pack-view");
      const revealView = document.getElementById("pack-reveal-view");
      const packIcon = document.getElementById("pack-pack-icon");
      const revealList = document.getElementById("pack-reveal-list");
      const doneBtn = document.getElementById("pack-done-btn");
      if (!modal || !packView || !revealView || !packIcon || !revealList || !doneBtn) return;
      const cardCount = 5;
      const packStars = 3;
      packIcon.innerHTML = "";
      packIcon.className = "pack-pack-icon";
      const packIconEl = renderPackIcon({ cardCount, locked: false, dimmed: false, size: "large", claimable: true });
      packIcon.appendChild(packIconEl);
      packView.classList.remove("hidden");
      revealView.classList.add("hidden");
      revealList.innerHTML = "";
      modal.classList.remove("hidden");

      const self = this;
      const mysteryCardSrc = CARD_IMAGE_BASE + "card_01.png";

      function onPackTap() {
        packView.onclick = null;
        packView.classList.add("pack-pack-view--bounce");
        const runOpen = () => {
          packView.classList.remove("pack-pack-view--bounce");
          const packResult = rollPack(packStars, self._save, cardCount);
          applyPackResults(self._save, packResult);
          if (!self._save.raceState) self._save.raceState = {};
          self._save.raceState.claimed = true;
          saveSave(self._save);

          packResult.results.forEach((r) => {
            const item = document.createElement("div");
            item.className = "pack-reveal-item pack-reveal-item--r" + r.rarity;
            if (r.isDuplicate && r.coinsAwarded) {
              item.innerHTML = "<span class=\"pack-reveal-coins\">+<span class=\"pack-reveal-coins-num\">" + r.coinsAwarded + "</span> coins</span>";
            } else {
              const def = CARD_DEFS[r.cardId];
              const src = def && def.imageSrc ? def.imageSrc : mysteryCardSrc;
              const name = def ? def.name : "Card";
              const img = document.createElement("img");
              img.src = src;
              img.alt = name;
              img.className = "pack-reveal-thumb";
              img.onerror = function () { this.src = mysteryCardSrc; };
              item.appendChild(img);
              const label = document.createElement("span");
              label.className = "pack-reveal-name";
              label.textContent = name;
              item.appendChild(label);
            }
            revealList.appendChild(item);
          });

          packView.classList.add("hidden");
          revealView.classList.remove("hidden");
          self.ui.setCoins(self._save.coins);
        };
        setTimeout(runOpen, 280);
      }

      packView.onclick = onPackTap;

      function closeModal() {
        modal.classList.add("hidden");
        self.ui.setCoins(self._save.coins);
        doneBtn.onclick = null;
        self.updateRaceEventWidget();
        if (onComplete) onComplete();
      }

      doneBtn.onclick = () => closeModal();
      modal.onclick = (e) => {
        if (e.target === modal) {
          modal.classList.add("hidden");
          modal.onclick = null;
          doneBtn.onclick = null;
          self.updateRaceEventWidget();
        }
      };
    }

    _openPackOpeningFlowGeneric(packStars, cardCount, onComplete) {
      this.collectionManager._ensureCardsStructure();
      const modal = document.getElementById("pack-opening-modal");
      const packView = document.getElementById("pack-pack-view");
      const revealView = document.getElementById("pack-reveal-view");
      const packIcon = document.getElementById("pack-pack-icon");
      const revealList = document.getElementById("pack-reveal-list");
      const doneBtn = document.getElementById("pack-done-btn");
      if (!modal || !packView || !revealView || !packIcon || !revealList || !doneBtn) return;
      packIcon.innerHTML = "";
      packIcon.className = "pack-pack-icon";
      const packIconEl = renderPackIcon({ cardCount, locked: false, dimmed: false, size: "large", claimable: true });
      packIcon.appendChild(packIconEl);
      packView.classList.remove("hidden");
      revealView.classList.add("hidden");
      revealList.innerHTML = "";
      modal.classList.remove("hidden");

      const self = this;
      const mysteryCardSrc = CARD_IMAGE_BASE + "card_01.png";

      function onPackTap() {
        packView.onclick = null;
        packView.classList.add("pack-pack-view--bounce");
        const runOpen = () => {
          packView.classList.remove("pack-pack-view--bounce");
          const packResult = rollPack(packStars, self._save, cardCount);
          applyPackResults(self._save, packResult);
          saveSave(self._save);

          packResult.results.forEach((r) => {
            const item = document.createElement("div");
            item.className = "pack-reveal-item pack-reveal-item--r" + r.rarity;
            if (r.isDuplicate && r.coinsAwarded) {
              item.innerHTML = "<span class=\"pack-reveal-coins\">+<span class=\"pack-reveal-coins-num\">" + r.coinsAwarded + "</span> coins</span>";
            } else {
              const def = CARD_DEFS[r.cardId];
              const src = def && def.imageSrc ? def.imageSrc : mysteryCardSrc;
              const name = def ? def.name : "Card";
              const img = document.createElement("img");
              img.src = src;
              img.alt = name;
              img.className = "pack-reveal-thumb";
              img.onerror = function () { this.src = mysteryCardSrc; };
              item.appendChild(img);
              const label = document.createElement("span");
              label.className = "pack-reveal-name";
              label.textContent = name;
              item.appendChild(label);
            }
            revealList.appendChild(item);
          });

          packView.classList.add("hidden");
          revealView.classList.remove("hidden");
          self.ui.setCoins(self._save.coins);
        };
        setTimeout(runOpen, 280);
      }

      packView.onclick = onPackTap;

      function closeModal() {
        modal.classList.add("hidden");
        self.ui.setCoins(self._save.coins);
        doneBtn.onclick = null;
        if (onComplete) onComplete();
      }

      doneBtn.onclick = () => closeModal();
      modal.onclick = (e) => {
        if (e.target === modal) {
          modal.classList.add("hidden");
          modal.onclick = null;
          doneBtn.onclick = null;
          if (onComplete) onComplete();
        }
      };
    }

    openBattlePassScreen() {
      if (!this._save.battlePassUnlocked) {
        this._showToastBattlePassLocked();
        return;
      }
      if (!isEventActive(this._save, "battlePassEvent")) {
        this._showToastEventEnded();
        return;
      }
      if (this._save.bpTutorStep === 2) {
        this._save.bpTutorCompleted = true;
        this._save.bpTutorStep = 0;
        saveSave(this._save);
        this._bpTutorHideHand();
        if (this._bpTutorResizeHandler) {
          window.removeEventListener("resize", this._bpTutorResizeHandler);
          this._bpTutorResizeHandler = null;
        }
      }
      const screen = document.getElementById("battlePassScreen");
      if (!screen) return;
      const bpStarsTotal = Math.max(0, parseInt(this._save.bpStarsTotal, 10) || 0);
      const towardNext = bpStarsTotal % BP_STARS_PER_CARD;
      const countEl = document.getElementById("battle-pass-modal-count");
      if (countEl) countEl.textContent = bpStarsTotal;
      const towardEl = document.getElementById("battle-pass-modal-toward");
      if (towardEl) towardEl.textContent = towardNext + "/" + BP_STARS_PER_CARD + " toward next tier";
      const fillEl = document.getElementById("battle-pass-modal-fill");
      if (fillEl) fillEl.style.width = (towardNext / BP_STARS_PER_CARD) * 100 + "%";
      const listEl = document.getElementById("battle-pass-reward-list");
      const activateBtn = document.getElementById("btn-battle-pass-activate");
      const activatePriceEl = document.getElementById("bp-activate-price");
      const premiumActive = this._save.battlePassPremiumActive === true;
      const bpClaims = this._save.bpClaims || { freeClaimedTiers: [], premiumClaimedTiers: [] };
      const freeClaimed = bpClaims.freeClaimedTiers || [];
      const premiumClaimed = bpClaims.premiumClaimedTiers || [];

      if (activateBtn) {
        activateBtn.classList.toggle("hidden", premiumActive);
        if (activatePriceEl) activatePriceEl.classList.toggle("hidden", premiumActive);
        if (!premiumActive) {
          activateBtn.onclick = () => {
            this._save.battlePassPremiumActive = true;
            saveSave(this._save);
            activateBtn.classList.add("hidden");
            if (activatePriceEl) activatePriceEl.classList.add("hidden");
            renderList();
          };
        }
      }

      const self = this;
      function renderList() {
        if (!listEl) return;
        const stars = Math.max(0, parseInt(self._save.bpStarsTotal, 10) || 0);
        const claims = self._save.bpClaims || { freeClaimedTiers: [], premiumClaimedTiers: [] };
        const fClaimed = claims.freeClaimedTiers || [];
        const pClaimed = claims.premiumClaimedTiers || [];
        const premiumOn = self._save.battlePassPremiumActive === true;
        const tiersCount = 10;
        const mysteryCardSrc = CARD_IMAGE_BASE + "card_01.png";
        const allCardIds = ALBUM_DEFS.reduce((acc, a) => acc.concat(a.cardIds || []), []);
        const cards = self._save.cards || {};
        const inbox = cards.newInbox || [];
        const uncollected = allCardIds.filter((id) => !cards.collected[id] && inbox.indexOf(id) < 0);
        const premiumAwardedCount = pClaimed.length;

        for (let ti = 1; ti <= tiersCount; ti++) ensurePackMeta(self._save, ti);
        saveSave(self._save);

        listEl.innerHTML = "";
        const rowsContainer = document.createElement("div");
        rowsContainer.className = "bp-columns";

        for (let t = 1; t <= tiersCount; t++) {
          const requiredStars = t * BP_STARS_PER_CARD;
          const tierUnlocked = stars >= requiredStars;
          const freeClaimedT = fClaimed.indexOf(t) >= 0;
          const premiumClaimedT = pClaimed.indexOf(t) >= 0;
          const isCurrent = !tierUnlocked && (t === 1 || stars >= (t - 1) * BP_STARS_PER_CARD);
          const premiumLocked = !premiumOn || !tierUnlocked;
          const premiumClaimable = premiumOn && tierUnlocked && !premiumClaimedT;
          const freeClaimable = tierUnlocked && !freeClaimedT;

          const packStars = getPackStarsForTier(t);
          const meta = self._save.bpPremiumPackMeta[t];
          const packCardCount = meta && typeof meta.cardCount === "number" ? meta.cardCount : 2;

          const row = document.createElement("div");
          row.className = "bp-row" + (!tierUnlocked ? " locked" : "") + (isCurrent ? " current" : "");

          const cellFree = document.createElement("div");
          cellFree.className = "bp-cell bp-cell-free";
          const freeTile = document.createElement("div");
          const xpAmount = BP_XP_PER_TIER;
          freeTile.className = "bp-reward-tile bp-reward-tile--free" + (!tierUnlocked ? " bp-reward-tile--locked" : "") + (freeClaimedT ? " bp-reward-tile--claimed" : "") + (freeClaimable ? " bp-reward-tile--claimable" : "");
          freeTile.setAttribute("data-tier", String(t));
          freeTile.setAttribute("data-lane", "free");
          const finner = document.createElement("div");
          finner.className = "bp-reward-tile-inner";
          const xpIcon = document.createElement("span");
          xpIcon.className = "bp-reward-tile-xp-icon";
          xpIcon.setAttribute("aria-hidden", "true");
          xpIcon.textContent = "\u2726";
          finner.appendChild(xpIcon);
          const flabel = document.createElement("span");
          flabel.className = "bp-reward-tile-label";
          flabel.textContent = "+" + xpAmount + " XP";
          finner.appendChild(flabel);
          freeTile.appendChild(finner);
          if (!tierUnlocked) {
            const lock = document.createElement("span");
            lock.className = "bp-reward-tile-lock";
            lock.setAttribute("aria-hidden", "true");
            lock.innerHTML = "&#128274;";
            freeTile.appendChild(lock);
          } else if (freeClaimedT) {
            const check = document.createElement("span");
            check.className = "bp-reward-tile-check";
            check.setAttribute("aria-hidden", "true");
            check.innerHTML = "&#10003;";
            freeTile.appendChild(check);
          } else if (freeClaimable) {
            const claimHint = document.createElement("span");
            claimHint.className = "bp-reward-tile-claim-hint";
            claimHint.textContent = "Claim";
            freeTile.appendChild(claimHint);
          }
          freeTile.onclick = (e) => {
            e.stopPropagation();
            if (!freeClaimable) return;
            self._save.xpTotal = (self._save.xpTotal || 0) + xpAmount;
            if (!self._save.bpClaims.freeClaimedTiers) self._save.bpClaims.freeClaimedTiers = [];
            self._save.bpClaims.freeClaimedTiers.push(t);
            saveSave(self._save);
            renderList();
          };
          cellFree.appendChild(freeTile);
          row.appendChild(cellFree);

          const cellCenter = document.createElement("div");
          cellCenter.className = "bp-cell bp-cell-center";
          const tierBadge = document.createElement("div");
          tierBadge.className = "bp-tier-badge" + (tierUnlocked ? " bp-tier-badge--unlocked" : "") + (isCurrent ? " bp-tier-badge--current" : "");
          tierBadge.setAttribute("aria-label", requiredStars + " stars");
          tierBadge.textContent = requiredStars;
          cellCenter.appendChild(tierBadge);
          row.appendChild(cellCenter);

          const cellPremium = document.createElement("div");
          cellPremium.className = "bp-cell bp-cell-premium";
          const premiumTile = document.createElement("div");
          premiumTile.className = "bp-reward-tile bp-reward-tile--premium bp-reward-tile--pack" + (premiumLocked ? " bp-reward-tile--locked" : "") + (premiumClaimedT ? " bp-reward-tile--claimed" : "") + (premiumClaimable ? " bp-reward-tile--claimable" : "");
          premiumTile.setAttribute("data-tier", String(t));
          premiumTile.setAttribute("data-lane", "premium");
          const premiumRibbon = document.createElement("span");
          premiumRibbon.className = "bp-reward-tile-ribbon";
          premiumRibbon.textContent = "PREMIUM";
          premiumTile.appendChild(premiumRibbon);
          const packIconEl = renderPackIcon({
            cardCount: packCardCount,
            locked: premiumLocked,
            dimmed: !tierUnlocked,
            size: "small",
            claimable: premiumClaimable,
          });
          premiumTile.appendChild(packIconEl);
          if (premiumClaimedT) {
            const check = document.createElement("span");
            check.className = "bp-reward-tile-check";
            check.setAttribute("aria-hidden", "true");
            check.innerHTML = "&#10003;";
            premiumTile.appendChild(check);
          } else if (premiumClaimable) {
            const claimHint = document.createElement("span");
            claimHint.className = "bp-reward-tile-claim-hint";
            claimHint.textContent = "Claim";
            premiumTile.appendChild(claimHint);
          }
          premiumTile.onclick = (e) => {
            e.stopPropagation();
            if (!premiumClaimable) return;
            self._openPackOpeningFlow(t, packStars, () => {
              renderList();
              self.collectionUI.updateCollectionButtons();
              self.collectionUI.updateGlobalCardsProgress();
            });
          };
          cellPremium.appendChild(premiumTile);
          row.appendChild(cellPremium);

          rowsContainer.appendChild(row);
        }
        listEl.appendChild(rowsContainer);
      }
      renderList();
      const bpTimerEl = document.getElementById("battle-pass-event-timer");
      if (bpTimerEl) {
        const tick = () => {
          const ms = getRemainingMs(this._save, "battlePassEvent");
          bpTimerEl.textContent = ms > 0 ? "Event ends in: " + formatRemaining(ms) : "Event ended";
        };
        tick();
        if (this._bpEventTimerId) clearInterval(this._bpEventTimerId);
        this._bpEventTimerId = setInterval(tick, 1000);
      }
      screen.classList.remove("hidden");
      const infoOverlay = document.getElementById("battlePassInfoOverlay");
      const closeInfo = () => {
        if (infoOverlay) infoOverlay.classList.add("hidden");
        if (infoOverlay) infoOverlay.onclick = null;
        document.getElementById("btn-bp-info-close").onclick = null;
      };
      const close = () => {
        screen.classList.add("hidden");
        closeInfo();
        if (this._bpEventTimerId) {
          clearInterval(this._bpEventTimerId);
          this._bpEventTimerId = null;
        }
        document.getElementById("btn-battle-pass-close").onclick = null;
        document.getElementById("btn-battle-pass-info").onclick = null;
      };
      document.getElementById("btn-battle-pass-close").onclick = close;
      const infoBtn = document.getElementById("btn-battle-pass-info");
      if (infoBtn) {
        infoBtn.onclick = () => {
          if (infoOverlay) {
            infoOverlay.classList.remove("hidden");
            infoOverlay.onclick = (e) => { if (e.target === infoOverlay) closeInfo(); };
            document.getElementById("btn-bp-info-close").onclick = closeInfo;
          }
        };
      }
    }

    updateWheelWidget() {
      const unlocked = this._save.wheelUnlocked === true;
      const now = Date.now();
      const nextFree = Math.max(0, parseInt(this._save.wheelNextFreeAt, 10) || 0);
      const freeAvailable = now >= nextFree;
      const widget = document.getElementById("wheel-widget");
      if (widget) {
        if (unlocked) widget.classList.remove("hidden");
        else widget.classList.add("hidden");
      }
      const badge = document.getElementById("wheel-badge");
      if (badge) badge.classList.toggle("hidden", !freeAvailable);
    }

    updateRaceEventWidget() {
      const unlocked = this._save.raceUnlocked === true;
      const active = isRaceActive(this._save);
      const claimable = isRaceClaimable(this._save);
      const showBadge = active || claimable;
      const widget = document.getElementById("race-event-widget");
      if (widget) {
        if (unlocked) widget.classList.remove("hidden");
        else widget.classList.add("hidden");
      }
      const badge = document.getElementById("race-event-badge");
      if (badge) badge.classList.toggle("hidden", !showBadge);
    }

    _renderRaceTrack() {
      syncRaceBotPoints(this._save);
      const rs = getRaceState(this._save);
      const playerPoints = rs.playerPoints;
      const botPoints = rs.botPoints.slice();
      const lanesEl = document.getElementById("race-track-lanes");
      if (!lanesEl) return;
      const lanes = lanesEl.querySelectorAll(".race-lane");
      for (let i = 0; i < lanes.length; i++) lanes[i].innerHTML = "";
      const order = [0, 1, "player", 3, 4];
      const pointsFor = (idx) => {
        if (idx === "player") return playerPoints;
        return botPoints[idx] || 0;
      };
      for (let i = 0; i < order.length; i++) {
        const lane = lanes[i];
        if (!lane) continue;
        const key = order[i];
        const points = pointsFor(key);
        const pct = Math.min(100, (points / RACE_TARGET_POINTS) * 100);
        const racer = document.createElement("div");
        racer.className = "race-racer " + (key === "player" ? "race-racer--player" : "race-racer--bot");
        racer.style.bottom = pct + "%";
        const kartImg = document.createElement("img");
        kartImg.className = "race-racer-kart";
        kartImg.src = key === "player" ? RACE_KART_RED_SRC : RACE_KART_BLUE_SRC;
        kartImg.alt = "";
        kartImg.setAttribute("aria-hidden", "true");
        const bubble = document.createElement("span");
        bubble.className = "race-racer-points";
        bubble.textContent = points;
        racer.appendChild(bubble);
        racer.appendChild(kartImg);
        lane.appendChild(racer);
      }
      const yourPointsEl = document.getElementById("race-your-points-num");
      if (yourPointsEl) yourPointsEl.textContent = playerPoints;
    }

    openRaceEventScreen() {
      const screen = document.getElementById("raceEventScreen");
      if (!screen) return;
      const rs = getRaceState(this._save);
      if (this._save.raceUnlocked && !rs.active && !rs.winner) {
        startRace(this._save);
        saveSave(this._save);
        this.updateRaceEventWidget();
      }
      this._renderRaceTrack();
      const winner = getRaceWinner(this._save);
      const self = this;
      const close = () => {
        screen.classList.add("hidden");
        if (self._raceEventRefreshId) { clearInterval(self._raceEventRefreshId); self._raceEventRefreshId = null; }
        document.getElementById("btn-race-event-close").onclick = null;
        document.getElementById("btn-race-continue").onclick = null;
        document.getElementById("btn-race-event-info").onclick = null;
        const infoOverlay = document.getElementById("raceEventInfoOverlay");
        if (infoOverlay) infoOverlay.classList.add("hidden");
        const rp = document.getElementById("raceResultPopup");
        if (rp) rp.classList.add("hidden");
      };
      document.getElementById("btn-race-event-close").onclick = close;
      document.getElementById("btn-race-continue").onclick = close;
      const infoBtn = document.getElementById("btn-race-event-info");
      if (infoBtn) {
        infoBtn.onclick = () => {
          const infoOverlay = document.getElementById("raceEventInfoOverlay");
          if (infoOverlay) {
            infoOverlay.classList.remove("hidden");
            infoOverlay.onclick = (e) => { if (e.target === infoOverlay) infoOverlay.classList.add("hidden"); };
            document.getElementById("btn-race-info-close").onclick = () => infoOverlay.classList.add("hidden");
          }
        };
      }
      screen.classList.remove("hidden");
      const resultPopup = document.getElementById("raceResultPopup");
      const resultTitle = document.getElementById("race-result-title");
      const resultMessage = document.getElementById("race-result-message");
      const btnClaim = document.getElementById("btn-race-claim-prize");
      const btnResultClose = document.getElementById("btn-race-result-close");
      if (winner && resultPopup) {
        resultPopup.classList.remove("hidden");
        if (winner === "player") {
          if (resultTitle) resultTitle.textContent = "You Won!";
          const claimed = !!(this._save.raceState && this._save.raceState.claimed);
          if (resultMessage) resultMessage.textContent = claimed ? "You already claimed your prize!" : "Claim your Grand Prize";
          if (btnClaim) {
            if (claimed) btnClaim.classList.add("hidden");
            else {
              btnClaim.classList.remove("hidden");
              btnClaim.onclick = () => {
                resultPopup.classList.add("hidden");
                btnClaim.onclick = null;
                this._openGrandPrizePackFlow(() => close());
              };
            }
          }
        } else {
          if (resultTitle) resultTitle.textContent = "You Lost";
          if (resultMessage) resultMessage.textContent = "Better luck next time!";
          if (btnClaim) btnClaim.classList.add("hidden");
        }
        if (btnResultClose) btnResultClose.onclick = () => { resultPopup.classList.add("hidden"); close(); };
      }
      const refreshTrack = () => this._renderRaceTrack();
      if (this._raceEventRefreshId) clearInterval(this._raceEventRefreshId);
      this._raceEventRefreshId = setInterval(refreshTrack, 1000);
    }

    _showWheelUnlockTutorial(onAfter) {
      const overlay = document.getElementById("wheel-tutorial-overlay");
      if (!overlay) {
        if (onAfter) onAfter();
        return;
      }
      this._save.wheelTutorialSeen = true;
      saveSave(this._save);
      this.updateWheelWidget();
      overlay.classList.remove("hidden");
      const dismiss = () => {
        overlay.classList.add("hidden");
        document.getElementById("btn-wheel-tutorial-ok").onclick = null;
        overlay.onclick = null;
        this.openWheelScreen();
        if (onAfter) onAfter();
      };
      document.getElementById("btn-wheel-tutorial-ok").onclick = dismiss;
      overlay.onclick = (e) => { if (e.target === overlay) dismiss(); };
    }

    _showLeaderboardUnlockTutorial(onAfter) {
      const overlay = document.getElementById("leaderboard-tutorial-overlay");
      if (!overlay) {
        if (onAfter) onAfter();
        return;
      }
      this._leaderboardTutorCallback = onAfter;
      this._leaderboardTutorOverlayVisible = true;
      this.updateLeaderboardWidget();
      document.body.classList.add("leaderboard-tutor-active");
      overlay.classList.remove("hidden");
      const btnGotIt = document.getElementById("btn-leaderboard-tutorial-got-it");
      const dismiss = () => this._finishLeaderboardTutorial();
      if (btnGotIt) btnGotIt.onclick = dismiss;
      overlay.onclick = (e) => { if (e.target === overlay) dismiss(); };
    }

    _finishLeaderboardTutorial() {
      const overlay = document.getElementById("leaderboard-tutorial-overlay");
      if (overlay) overlay.classList.add("hidden");
      document.body.classList.remove("leaderboard-tutor-active");
      this._leaderboardTutorOverlayVisible = false;
      this._save.leaderboardTutorCompleted = true;
      saveSave(this._save);
      const btnGotIt = document.getElementById("btn-leaderboard-tutorial-got-it");
      if (btnGotIt) btnGotIt.onclick = null;
      const cb = this._leaderboardTutorCallback;
      this._leaderboardTutorCallback = null;
      if (cb) cb();
    }

    updateLeaderboardWidget() {
      const unlocked = this._save.leaderboardUnlocked === true;
      const trophyBtn = document.getElementById("curs_add_leaderboard_from_trophy_button");
      if (trophyBtn) {
        trophyBtn.classList.toggle("locked", !unlocked);
        trophyBtn.setAttribute("aria-label", unlocked ? "Leaderboard" : "Leaderboard (Unlocks after Level 4)");
        const lockEl = trophyBtn.querySelector(".nav-icon-leaderboard-lock");
        if (lockEl) lockEl.classList.toggle("hidden", unlocked);
      }
    }

    updatePiggyWidget() {
      const widget = document.getElementById("piggy-widget");
      if (!widget) return;
      if (this._save.piggyBroken) {
        widget.classList.add("hidden");
        return;
      }
      widget.classList.remove("hidden");
      const stored = Math.min(this._save.piggyCap, this._save.piggyGemsStored || 0);
      const cap = this._save.piggyCap || PIGGY_CAP_DEFAULT;
      const isFull = stored >= cap;
      const countEl = document.getElementById("piggy-widget-count");
      if (countEl) countEl.textContent = stored + "/" + cap;
      const badgeEl = document.getElementById("piggy-full-badge");
      if (badgeEl) {
        badgeEl.classList.toggle("hidden", !isFull);
      }
      widget.classList.toggle("piggy-widget--full", isFull);
    }

    openPiggyModal() {
      if (this._save.piggyBroken) return;
      const modal = document.getElementById("piggy-bank-modal");
      if (!modal) return;
      const stored = Math.min(this._save.piggyCap, this._save.piggyGemsStored || 0);
      const cap = this._save.piggyCap || PIGGY_CAP_DEFAULT;
      const isFull = stored >= cap;
      const pct = cap > 0 ? Math.min(100, (stored / cap) * 100) : 0;
      const fillEl = document.getElementById("piggy-progress-fill");
      if (fillEl) fillEl.style.width = pct + "%";
      const currentEl = document.getElementById("piggy-progress-current");
      if (currentEl) currentEl.textContent = stored;
      const capEl = document.getElementById("piggy-progress-cap");
      if (capEl) capEl.textContent = cap;
      const descEl = document.getElementById("piggy-modal-desc");
      if (descEl) descEl.textContent = isFull ? "The piggy bank is full! Open it and get lots of gems!" : "Keep placing puzzle pieces to fill the piggy bank. Then open it for gems!";
      const purchaseBtn = document.getElementById("piggy-btn-purchase");
      if (purchaseBtn) {
        purchaseBtn.disabled = !isFull;
        purchaseBtn.textContent = isFull ? "$1.99" : "Not full yet";
      }
      modal.classList.remove("hidden");
    }

    closePiggyModal() {
      const modal = document.getElementById("piggy-bank-modal");
      if (modal) modal.classList.add("hidden");
    }

    _breakPiggyBank() {
      if (this._save.piggyBroken) return;
      const amount = this._save.piggyGemsStored || 0;
      this._save.gemsTotal = (this._save.gemsTotal || 0) + amount;
      this._save.piggyGemsStored = 0;
      this._save.piggyBroken = true;
      saveSave(this._save);
      this.closePiggyModal();
      this.updatePiggyWidget();
      const popup = document.getElementById("piggy-reward-popup");
      const amountEl = document.getElementById("piggy-reward-amount");
      if (amountEl) amountEl.textContent = "+" + amount + " gems";
      if (popup) {
        popup.classList.remove("hidden");
        const closePopup = () => {
          popup.classList.add("hidden");
          document.getElementById("piggy-reward-close").onclick = null;
          popup.onclick = null;
        };
        document.getElementById("piggy-reward-close").onclick = closePopup;
        popup.onclick = (e) => { if (e.target === popup) closePopup(); };
      }
    }

    openWheelScreen() {
      if (!this._save.wheelUnlocked) return;
      const modal = document.getElementById("wheel-modal");
      if (!modal) return;
      const now = Date.now();
      const nextFree = Math.max(0, parseInt(this._save.wheelNextFreeAt, 10) || 0);
      const freeAvailable = now >= nextFree;
      const pool = this.collectionManager.getWheelSegmentPool();
      const rotatable = document.getElementById("wheel-rotatable");
      const segmentsEl = document.getElementById("wheel-segments");
      if (segmentsEl && pool.length === WHEEL_SEGMENTS) {
        segmentsEl.innerHTML = "";
        const segmentAngle = 360 / WHEEL_SEGMENTS;
        const mysteryCardSrc = CARD_IMAGE_BASE + "card_01.png";
        for (let i = 0; i < WHEEL_SEGMENTS; i++) {
          const item = pool[i];
          const seg = document.createElement("div");
          seg.className = "wheel-segment";
          seg.style.transform = "rotate(" + (i * segmentAngle) + "deg)";
          const inner = document.createElement("div");
          inner.className = "wheel-segment-inner";
          if (item.type === "pack") {
            const packEl = renderPackIcon({ cardCount: item.cardCount, locked: false, dimmed: false, size: "small", claimable: false });
            packEl.classList.add("wheel-segment-pack");
            inner.appendChild(packEl);
          } else {
            const cardId = item.cardId;
            const def = cardId && CARD_DEFS[cardId];
            const imgSrc = (def && def.imageSrc) ? def.imageSrc : mysteryCardSrc;
            const img = document.createElement("img");
            img.src = imgSrc;
            img.alt = (def && def.name) ? def.name : "Card";
            img.className = "wheel-segment-card-thumb";
            img.onerror = function () { this.src = mysteryCardSrc; };
            inner.appendChild(img);
          }
          seg.appendChild(inner);
          segmentsEl.appendChild(seg);
        }
      }
      if (rotatable) rotatable.style.transition = "none";
      if (rotatable) rotatable.style.transform = "rotate(0deg)";
      const spinBtn = document.getElementById("btn-wheel-spin");
      const timerEl = document.getElementById("wheel-timer");
      const timerValue = document.getElementById("wheel-timer-value");
      if (freeAvailable) {
        if (spinBtn) {
          spinBtn.textContent = "FREE";
          spinBtn.disabled = false;
          spinBtn.classList.remove("hidden");
        }
        if (timerEl) timerEl.classList.add("hidden");
      } else {
        if (spinBtn) {
          spinBtn.disabled = true;
          spinBtn.textContent = "SPIN";
        }
        if (timerEl) timerEl.classList.remove("hidden");
        const updateTimer = () => {
          const remain = Math.max(0, nextFree - Date.now());
          if (remain <= 0) {
            if (timerValue) timerValue.textContent = "00:00:00";
            spinBtn.disabled = false;
            spinBtn.textContent = "FREE";
            timerEl.classList.add("hidden");
            if (this._wheelTimerId) clearInterval(this._wheelTimerId);
            this._wheelTimerId = null;
            return;
          }
          const h = Math.floor(remain / 3600000);
          const m = Math.floor((remain % 3600000) / 60000);
          const s = Math.floor((remain % 60000) / 1000);
          if (timerValue) timerValue.textContent = String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
        };
        updateTimer();
        if (this._wheelTimerId) clearInterval(this._wheelTimerId);
        this._wheelTimerId = setInterval(updateTimer, 1000);
      }
      const spinCheatBtn = document.getElementById("btn-wheel-spin-cheat");
      const doSpin = (useCooldown) => {
        if (spinBtn) spinBtn.disabled = true;
        if (spinCheatBtn) spinCheatBtn.disabled = true;
        if (spinBtn) spinBtn.onclick = null;
        if (spinCheatBtn) spinCheatBtn.onclick = null;
        const wonIndex = Math.floor(Math.random() * WHEEL_SEGMENTS);
        const wonItem = pool[wonIndex];
        const segmentAngle = 360 / WHEEL_SEGMENTS;
        const fullTurns = 360 * 4;
        const finalDeg = fullTurns - wonIndex * segmentAngle;
        if (rotatable) {
          rotatable.style.transition = "transform " + (WHEEL_SPIN_DURATION_MS / 1000) + "s cubic-bezier(0.2, 0.8, 0.2, 1)";
          rotatable.style.transform = "rotate(" + finalDeg + "deg)";
        }
        setTimeout(() => {
          const pointerEl = document.querySelector(".wheel-pointer");
          if (pointerEl) {
            pointerEl.classList.add("wheel-pointer-glow");
            setTimeout(() => pointerEl.classList.remove("wheel-pointer-glow"), 600);
          }
          if (useCooldown) {
            this._save.wheelNextFreeAt = Date.now() + WHEEL_FREE_COOLDOWN_MS;
          }
          saveSave(this._save);
          this.updateWheelWidget();
          close();
          if (wonItem.type === "pack") {
            this._openPackOpeningFlowGeneric(wonItem.packStars, wonItem.cardCount, () => {
              this.collectionUI.updateCollectionButtons();
              this.collectionUI.updateGlobalCardsProgress();
            });
            return;
          }
          const cardId = wonItem.cardId;
          this.collectionManager.awardCardFromWheel(cardId);
          saveSave(this._save);
          this.collectionUI.updateCollectionButtons();
          this.collectionUI.updateGlobalCardsProgress();
          const rewardModal = document.getElementById("wheel-reward-modal");
          const cardBack = document.getElementById("wheel-reward-card-back");
          const rewardTitle = document.querySelector(".wheel-reward-title");
          if (cardBack) {
            cardBack.innerHTML = "";
            const def = cardId && CARD_DEFS[cardId];
            const wonSrc = (def && def.imageSrc) ? def.imageSrc : CARD_IMAGE_BASE + "card_01.png";
            const wonImg = document.createElement("img");
            wonImg.src = wonSrc;
            wonImg.alt = (def && def.name) ? def.name : "Card";
            wonImg.className = "wheel-reward-card-img";
            wonImg.onerror = function () { this.src = CARD_IMAGE_BASE + "card_01.png"; };
            cardBack.appendChild(wonImg);
          }
          if (rewardTitle && cardId && CARD_DEFS[cardId] && CARD_DEFS[cardId].name) {
            rewardTitle.textContent = "You won " + CARD_DEFS[cardId].name + "!";
          } else if (rewardTitle) {
            rewardTitle.textContent = "You won a Card!";
          }
          if (rewardModal) rewardModal.classList.remove("hidden");
          const onAwesome = () => {
            if (rewardModal) rewardModal.classList.add("hidden");
            document.getElementById("btn-wheel-reward-ok").onclick = null;
            rewardModal.onclick = null;
          };
          document.getElementById("btn-wheel-reward-ok").onclick = onAwesome;
          rewardModal.onclick = (e) => { if (e.target === rewardModal) onAwesome(); };
        }, WHEEL_SPIN_DURATION_MS + 200);
      };

      const close = () => {
        modal.classList.add("hidden");
        if (this._wheelTimerId) clearInterval(this._wheelTimerId);
        this._wheelTimerId = null;
        document.getElementById("btn-wheel-close").onclick = null;
        if (spinBtn) spinBtn.onclick = null;
        if (spinCheatBtn) spinCheatBtn.onclick = null;
        modal.onclick = null;
      };
      document.getElementById("btn-wheel-close").onclick = close;
      modal.onclick = (e) => { if (e.target === modal) close(); };

      modal.classList.remove("hidden");

      if (spinBtn && freeAvailable) {
        spinBtn.onclick = () => doSpin(true);
      }
      if (spinCheatBtn) {
        spinCheatBtn.onclick = () => doSpin(false);
      }
    }

    _showToastBattlePassLocked() {
      const el = document.getElementById("toast-battle-pass-locked");
      if (!el) return;
      el.classList.remove("hidden");
      clearTimeout(this._toastBattlePassLockedTimer);
      this._toastBattlePassLockedTimer = setTimeout(() => el.classList.add("hidden"), 2500);
    }

    _showToastEventEnded() {
      const el = document.getElementById("toast-event-ended");
      if (!el) return;
      el.classList.remove("hidden");
      clearTimeout(this._toastEventEndedTimer);
      this._toastEventEndedTimer = setTimeout(() => el.classList.add("hidden"), 2500);
    }

    _showToastLeaderboardLocked() {
      const el = document.getElementById("toast-leaderboard-locked");
      if (!el) return;
      el.classList.remove("hidden");
      clearTimeout(this._toastLeaderboardLockedTimer);
      this._toastLeaderboardLockedTimer = setTimeout(() => el.classList.add("hidden"), 2500);
    }

    _showToastBonusLevelLocked() {
      const el = document.getElementById("toast-bonus-level-locked");
      if (!el) return;
      el.classList.remove("hidden");
      clearTimeout(this._toastBonusLevelLockedTimer);
      this._toastBonusLevelLockedTimer = setTimeout(() => el.classList.add("hidden"), 2500);
    }

    _showToastBonusCompleted() {
      const el = document.getElementById("toast-bonus-completed");
      if (!el) return;
      el.classList.remove("hidden");
      clearTimeout(this._toastBonusCompletedTimer);
      this._toastBonusCompletedTimer = setTimeout(() => el.classList.add("hidden"), 2500);
    }

    _showToastRaceLocked() {
      const el = document.getElementById("toast-race-locked");
      if (!el) return;
      el.classList.remove("hidden");
      clearTimeout(this._toastRaceLockedTimer);
      this._toastRaceLockedTimer = setTimeout(() => el.classList.add("hidden"), 2500);
    }

    onLeaderboardTrophyClick() {
      if (!this._save.leaderboardUnlocked) {
        this._showToastLeaderboardLocked();
        return;
      }
      if (!this._save.leaderboardTutorCompleted && this._leaderboardTutorOverlayVisible) {
        this._finishLeaderboardTutorial();
        return;
      }
      this.leaderboardManager.openLeaderboardModal();
    }

    onGiftClicked() {
      const total = getTotalCardsAvailable();
      const collected = this.collectionManager.getCollectedTotal(true);
      if (total === 0 || collected < total) {
        this._showToastBonusLevelLocked();
        return;
      }
      this.openBonusLevelModal();
    }

    openBonusLevelModal() {
      const modal = document.getElementById("bonus-level-modal");
      if (!modal) return;
      const completedHint = document.getElementById("bonus-level-modal-completed-hint");
      if (completedHint) {
        completedHint.classList.toggle("hidden", !this._save.bonusLevelCompleted);
      }
      modal.classList.remove("hidden");
    }

    closeBonusLevelModal() {
      const modal = document.getElementById("bonus-level-modal");
      if (modal) modal.classList.add("hidden");
    }

    _onBonusLevelPlayClick() {
      this.closeBonusLevelModal();
      this.ui.showScreen("game-screen");
      this.loadBonusLevel();
    }

    _clearBattlePassTokenTimer() {
      if (this._battlePassTokenTimer) {
        clearInterval(this._battlePassTokenTimer);
        this._battlePassTokenTimer = null;
      }
      document.querySelectorAll(".star-token").forEach((el) => el.remove());
      this._bpTutorHideHand();
    }

    _bpTutorHideHand() {
      const overlay = document.getElementById("bp-tutor-overlay");
      if (overlay) overlay.classList.add("hidden");
    }

    _bpTutorShowHandAtElement(targetEl, tooltipText) {
      const overlay = document.getElementById("bp-tutor-overlay");
      const handWrap = overlay ? overlay.querySelector(".bp-tutor-hand-wrap") : null;
      const tooltipEl = document.getElementById("bp-tutor-tooltip");
      if (!overlay || !handWrap) return;
      overlay.classList.remove("hidden");
      const updatePos = () => {
        if (!targetEl || !targetEl.getBoundingClientRect) return;
        const rect = targetEl.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        handWrap.style.left = cx + "px";
        handWrap.style.top = (cy - 10) + "px";
        if (tooltipEl) {
          tooltipEl.style.left = cx + "px";
          tooltipEl.style.top = (cy + 44) + "px";
          tooltipEl.style.transform = "translateX(-50%)";
          tooltipEl.textContent = tooltipText || "";
          tooltipEl.style.display = tooltipText ? "block" : "none";
        }
      };
      updatePos();
      this._bpTutorResizeHandler = updatePos;
      window.removeEventListener("resize", this._bpTutorResizeHandler);
      window.addEventListener("resize", this._bpTutorResizeHandler);
    }

    _startBattlePassTokenSpawning() {
      if (!this._save.battlePassUnlocked) return;
      if (!isEventActive(this._save, "battlePassEvent")) return;
      const self = this;
      const boardContainer = document.getElementById("puzzle-board");
      if (!boardContainer || !boardContainer.parentElement) return;
      const container = boardContainer.parentElement;

      if (self._save.bpTutorStep === 2) {
        self._bpTutorShowHandAtElement(self._getBPWidgetElement(), "Tap to open Battle Pass!");
        return;
      }

      if (self._save.bpTutorStep === 1) {
        const spawnOne = () => {
          if (!isEventActive(self._save, "battlePassEvent") || self._save.bpTutorStep !== 1) return;
          const gameScreen = document.getElementById("game-screen");
          const winModal = document.getElementById("win-modal");
          if (!gameScreen || !gameScreen.classList.contains("active")) return;
          if (!winModal || !winModal.classList.contains("hidden")) return;
          const rect = container.getBoundingClientRect();
          const padding = 24;
          const x = rect.left + padding + Math.random() * (rect.width - padding * 2 - 36);
          const y = rect.top + padding + Math.random() * (rect.height - padding * 2 - 36);
          const token = document.createElement("div");
          token.className = "star-token";
          token.innerHTML = "⭐";
          token.style.left = (x - rect.left) + "px";
          token.style.top = (y - rect.top) + "px";
          token.style.position = "absolute";
          container.style.position = "relative";
          container.appendChild(token);
          const autoRemoveTimer = setTimeout(() => {
            if (token.parentNode) token.remove();
            if (self._save.bpTutorStep === 1) {
              self._bpTutorHideHand();
              spawnOne();
            }
          }, BATTLE_PASS_TOKEN_LIFETIME_MS);
          self._bpTutorShowHandAtElement(token, "Tap to collect!");
          token.onclick = (e) => {
            e.stopPropagation();
            clearTimeout(autoRemoveTimer);
            token.remove();
            self._save.bpStarsTotal = (self._save.bpStarsTotal || 0) + 1;
            saveSave(self._save);
            self.updateBattlePassWidget();
            if (self._save.bpTutorStep === 1) {
              self._save.bpTutorStep = 2;
              saveSave(self._save);
              self._bpTutorHideHand();
              self._bpTutorShowHandAtElement(self._getBPWidgetElement(), "Tap to open Battle Pass!");
            }
            if (document.getElementById("toggle-sfx").getAttribute("aria-checked") === "true" && typeof AudioPlayer !== "undefined" && AudioPlayer.place) {
              AudioPlayer.place();
            }
          };
        };
        setTimeout(spawnOne, 300);
        return;
      }

      const spawn = () => {
        if (!isEventActive(self._save, "battlePassEvent")) return;
        if (self._save.bpTutorStep === 1 || self._save.bpTutorStep === 2) return;
        const gameScreen = document.getElementById("game-screen");
        const winModal = document.getElementById("win-modal");
        if (!gameScreen || !gameScreen.classList.contains("active")) return;
        if (!winModal || !winModal.classList.contains("hidden")) return;
        const rect = container.getBoundingClientRect();
        const padding = 24;
        const x = rect.left + padding + Math.random() * (rect.width - padding * 2 - 36);
        const y = rect.top + padding + Math.random() * (rect.height - padding * 2 - 36);
        const token = document.createElement("div");
        token.className = "star-token";
        token.innerHTML = "⭐";
        token.style.left = (x - rect.left) + "px";
        token.style.top = (y - rect.top) + "px";
        token.style.position = "absolute";
        container.style.position = "relative";
        container.appendChild(token);
        const autoRemoveTimer = setTimeout(() => {
          if (token.parentNode) token.remove();
        }, BATTLE_PASS_TOKEN_LIFETIME_MS);
        token.onclick = (e) => {
          e.stopPropagation();
          clearTimeout(autoRemoveTimer);
          token.remove();
          self._save.bpStarsTotal = (self._save.bpStarsTotal || 0) + 1;
          saveSave(self._save);
          self.updateBattlePassWidget();
          if (document.getElementById("toggle-sfx").getAttribute("aria-checked") === "true" && typeof AudioPlayer !== "undefined" && AudioPlayer.place) {
            AudioPlayer.place();
          }
        };
      };
      this._battlePassTokenTimer = setInterval(spawn, BATTLE_PASS_TOKEN_INTERVAL_MS);
    }

    _getBPWidgetElement() {
      const gameScreen = document.getElementById("game-screen");
      if (gameScreen && gameScreen.classList.contains("active")) {
        const el = document.getElementById("btn-battle-pass-widget-game");
        if (el) return el;
      }
      return document.getElementById("btn-battle-pass-widget") || document.getElementById("btn-battle-pass-widget-game");
    }

    resetProgress() {
      try {
        this._clearBattlePassTokenTimer();
        const music = this._save.musicOn;
        const sfx = this._save.sfxOn;
        Object.assign(this._save, getDefaultSave());
        this._save.musicOn = music;
        this._save.sfxOn = sfx;
        this.currentLevelIndex = 0;
        saveSave(this._save);
        this._applySaveToUI();
        this.updateWheelWidget();
        this.collectionUI.updateCollectionButtons();
        this.ui.hideSettingsModal();
        this.ui.showScreen("start-screen");
      } catch (_) {}
    }

    cheatOpenAllAlbums() {
      const now = Date.now();
      this._save.collectionUnlocked = true;
      this._save.collectionTutorialCompleted = true;
      this._save.albumEvent = { startAt: now, endAt: now + EVENT_DURATION_MS };
      this._save.battlePassUnlocked = true;
      this._save.battlePassEvent = { startAt: now, endAt: now + EVENT_DURATION_MS };
      this._save.leaderboardUnlocked = true;
      this._save.leaderboardTutorCompleted = true;
      this.collectionManager._ensureCardsStructure();
      const cards = this._save.cards;
      ALBUM_DEFS.forEach((def) => {
        (def.cardIds || []).forEach((id) => {
          cards.collected[id] = true;
        });
        if (this._save.albums[def.id]) {
          this._save.albums[def.id].collectedCount = (def.cardIds || []).length;
        }
      });
      cards.newInbox = [];
      saveSave(this._save);
      this._applySaveToUI();
      this.updateBattlePassWidget();
      this.updateLeaderboardWidget();
      this.collectionUI.updateCollectionButtons();
      this.collectionUI.updateGlobalCardsProgress();
      this.ui.hideSettingsModal();
      this.collectionUI.showAlbum();
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    window.gameApp = new GameApp();
  });
})();
