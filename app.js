"use strict";

/* ---------- persistence ---------- */

const STORAGE_KEY = "whos-the-agent:v1";
const MIN_PLAYERS = 3;
const MAX_PLAYERS = 16;
const POINTS_AGENT_WIN = 2;
const POINTS_PLAYER_WIN = 1;

// First visit: follow the browser language if we have it, otherwise English.
function browserLang() {
  const code = navigator.language?.toLowerCase().slice(0, 2);
  return code in window.STRINGS ? code : "en";
}

const defaultStore = () => ({
  players: [],
  lang: browserLang(),
  categories: window.CATEGORIES.map((c) => c.id),
  agentHint: true,
  crazy: false,
  scores: {},
  used: [],
});

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultStore();
    const data = { ...defaultStore(), ...JSON.parse(raw) };
    const known = new Set(window.CATEGORIES.map((c) => c.id));
    data.categories = data.categories.filter((id) => known.has(id));
    if (!data.categories.length) data.categories = defaultStore().categories;
    if (!(data.lang in window.STRINGS)) data.lang = "en";
    return data;
  } catch {
    return defaultStore();
  }
}

function saveStore() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* storage unavailable - the game still works for this session */
  }
}

const store = loadStore();

/* ---------- helpers ---------- */

function randomInt(max) {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % max;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

const categoryLists = { en: window.CATEGORIES, nl: window.CATEGORIES_NL, tr: window.CATEGORIES_TR };
const categoriesFor = () => categoryLists[store.lang];
const categoryById = (id) => categoriesFor().find((c) => c.id === id);

// Translated UI string; function-valued strings take placeholder arguments.
function t(key, ...args) {
  const v = window.STRINGS[store.lang][key];
  return typeof v === "function" ? v(...args) : v;
}

// "<categoryId>:<word>" for English (the original format, so old saves keep working),
// "<lang>:<categoryId>:<word>" otherwise, so each language runs out of words separately.
const usedKey = (catId, word) => (store.lang === "en" ? `${catId}:${word}` : `${store.lang}:${catId}:${word}`);
const usedKeyMatches = (key, catIds) => {
  const parts = key.split(":");
  const lang = parts.length > 2 && parts[0] in window.STRINGS ? parts[0] : "en";
  return lang === store.lang && catIds.has(lang === "en" ? parts[0] : parts[1]);
};

function applyLang() {
  document.documentElement.lang = store.lang;
}

/* ---------- game state ---------- */

// screen: home | pass | playing | result
let ui = { screen: "home", flipped: false, howto: false };
let game = null;

function pickWord() {
  const cats = store.categories.map(categoryById);
  const usedSet = new Set(store.used);
  let pool = cats.flatMap((c) => c.words.map((w) => ({ cat: c, word: w }))).filter((x) => !usedSet.has(usedKey(x.cat.id, x.word)));
  if (!pool.length) {
    // Every word in the selected categories has been played: start fresh for them.
    const ids = new Set(store.categories);
    store.used = store.used.filter((key) => !usedKeyMatches(key, ids));
    pool = cats.flatMap((c) => c.words.map((w) => ({ cat: c, word: w })));
  }
  const pick = pool[randomInt(pool.length)];
  store.used.push(usedKey(pick.cat.id, pick.word));
  return pick;
}

// Crazy mode: the agent gets another word from the same category instead of a role card.
function pickDecoy(cat, word) {
  const usedSet = new Set(store.used);
  const others = cat.words.filter((w) => w !== word);
  const fresh = others.filter((w) => !usedSet.has(usedKey(cat.id, w)));
  const pool = fresh.length ? fresh : others;
  const decoy = pool[randomInt(pool.length)];
  store.used.push(usedKey(cat.id, decoy));
  return decoy;
}

function newGame() {
  const { cat, word } = pickWord();
  const players = [...store.players];
  const crazy = store.crazy;
  game = {
    players,
    word,
    category: cat,
    crazy,
    decoy: crazy ? pickDecoy(cat, word) : null,
    agent: randomInt(players.length),
    starter: randomInt(players.length),
    revealIdx: 0,
    outcome: null,
  };
  for (const p of players) store.scores[p] ??= 0;
  saveStore();
  ui = { ...ui, screen: "pass", flipped: false };
}

function finish(outcome) {
  game.outcome = outcome;
  const agentName = game.players[game.agent];
  if (outcome === "agent") {
    store.scores[agentName] = (store.scores[agentName] ?? 0) + POINTS_AGENT_WIN;
  } else {
    game.players.forEach((p, i) => {
      if (i !== game.agent) store.scores[p] = (store.scores[p] ?? 0) + POINTS_PLAYER_WIN;
    });
  }
  saveStore();
}

/* ---------- views ---------- */

const views = {
  home() {
    const players = store.players;
    const canStart = players.length >= MIN_PLAYERS;
    const scored = Object.entries(store.scores)
      .filter(([name]) => players.includes(name))
      .sort((a, b) => b[1] - a[1]);
    const hasScores = scored.some(([, s]) => s > 0);

    return `
      <section class="screen home">
        <header class="hero">
          <div class="badge-logo" aria-hidden="true">🕵️</div>
          <h1>Who's the<br /><span class="hl">Agent?</span></h1>
          <p class="tagline">${t("tagline")}</p>
        </header>

        <div class="panel">
          <div class="panel-head">
            <h2>${t("players")}</h2>
            <span class="count ${canStart ? "ok" : ""}">${players.length}${canStart ? "" : t("minPlayers", MIN_PLAYERS)}</span>
          </div>
          <ul class="players">
            ${players
              .map(
                (p, i) => `
              <li class="player-chip" style="--hue:${(i * 47) % 360}">
                <span class="avatar">${esc(p.slice(0, 1).toLocaleUpperCase(store.lang))}</span>
                <span class="name">${esc(p)}</span>
                <button class="icon-btn" data-action="remove-player" data-index="${i}" aria-label="${t("removePlayer", esc(p))}">✕</button>
              </li>`,
              )
              .join("")}
          </ul>
          ${
            players.length < MAX_PLAYERS
              ? `<form class="add-player" data-form="add-player">
                  <input id="player-input" name="name" maxlength="16" autocomplete="off" autocapitalize="words"
                    enterkeyhint="done" placeholder="${players.length ? t("addAnother") : t("addFirst")}" aria-label="${t("playerName")}" />
                  <button class="btn small" type="submit">${t("add")}</button>
                </form>
                <p class="form-error" id="player-error" role="alert"></p>`
              : `<p class="muted">${t("fullHouse", MAX_PLAYERS)}</p>`
          }
        </div>

        <div class="panel">
          <div class="panel-head"><h2>${t("categories")}</h2></div>
          <div class="chips">
            ${categoriesFor().map(
              (c) => `
              <button class="chip ${store.categories.includes(c.id) ? "on" : ""}" data-action="toggle-cat" data-id="${c.id}" aria-pressed="${store.categories.includes(c.id)}">
                <span aria-hidden="true">${c.emoji}</span> ${esc(c.name)}
              </button>`,
            ).join("")}
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h2>${t("rules")}</h2></div>
          <div class="setting lang-setting">
            <div class="setting-title">${t("language")}</div>
            <div class="chips lang-chips" role="group" aria-label="${t("language")}">
              ${window.LANGUAGES.map(
                (l) => `<button class="chip ${store.lang === l.id ? "on" : ""}" data-action="lang" data-id="${l.id}" lang="${l.id}" aria-pressed="${store.lang === l.id}"><span aria-hidden="true">${l.flag}</span> ${l.name}</button>`,
              ).join("")}
            </div>
          </div>
          <label class="setting">
            <div>
              <div class="setting-title">${t("crazyTitle")}</div>
              <div class="muted">${t("crazySub")}</div>
            </div>
            <input type="checkbox" class="switch" data-action="crazy" ${store.crazy ? "checked" : ""} />
          </label>
          <label class="setting" id="hint-setting" ${store.crazy ? "hidden" : ""}>
            <div>
              <div class="setting-title">${t("hintTitle")}</div>
              <div class="muted">${t("hintSub")}</div>
            </div>
            <input type="checkbox" class="switch" data-action="hint" ${store.agentHint ? "checked" : ""} />
          </label>
        </div>

        ${
          hasScores
            ? `<div class="panel">
                <div class="panel-head">
                  <h2>${t("scoreboard")}</h2>
                  <button class="link-btn" data-action="reset-scores">${t("reset")}</button>
                </div>
                ${scoreboard(scored)}
              </div>`
            : ""
        }

        <div class="panel howto">
          <button class="panel-head toggle" data-action="howto" aria-expanded="${ui.howto}">
            <h2>${t("howToPlay")}</h2><span class="chev ${ui.howto ? "open" : ""}" aria-hidden="true">▾</span>
          </button>
          ${ui.howto ? howToPlay() : ""}
        </div>

        <div class="sticky-cta">
          <button class="btn primary big" data-action="start" ${canStart ? "" : "disabled"}>
            ${canStart ? t("startMission") : t("addMore", MIN_PLAYERS - players.length)}
          </button>
        </div>
      </section>`;
  },

  pass() {
    const name = game.players[game.revealIdx];
    const isAgent = game.revealIdx === game.agent;
    const last = game.revealIdx === game.players.length - 1;
    const next = last ? null : game.players[game.revealIdx + 1];
    return `
      <section class="screen pass">
        ${topbar(t("briefing", game.revealIdx + 1, game.players.length))}
        <div class="pass-to">
          <p class="eyebrow">${ui.flipped ? t("onlyYou") : t("passTo")}</p>
          <h1 class="big-name">${esc(name)}</h1>
        </div>
        <button class="card ${ui.flipped ? "flipped" : ""}" data-action="flip" aria-label="${ui.flipped ? t("yourRole") : t("tapToReveal")}">
          <span class="card-inner">
            <span class="card-face front">
              <span class="seal" aria-hidden="true">${t("topSecret")}</span>
              <span class="card-hint">${t("tapToOpen")}</span>
            </span>
            <span class="card-face back">
              ${
                ui.flipped
                  ? game.crazy
                    ? wordCard(isAgent ? game.decoy : game.word, t("crazyTip"))
                    : isAgent
                    ? `<span class="role-emoji" aria-hidden="true">🕵️</span>
                       <span class="role">${t("youAreAgent")}</span>
                       <span class="role-sub">${
                         store.agentHint
                           ? t("categoryHint", `${game.category.emoji} ${esc(game.category.name)}`)
                           : t("noHint")
                       }</span>
                       <span class="role-tip">${t("agentTip")}</span>`
                    : wordCard(game.word, t("playerTip"))
                  : ""
              }
            </span>
          </span>
        </button>
        <div class="bottom">
          ${
            ui.flipped
              ? `<button class="btn primary big" data-action="hide">${last ? t("hideStart") : t("hidePass", esc(next))}</button>`
              : `<p class="muted center">${t("noPeeking")}</p>`
          }
        </div>
      </section>`;
  },

  playing() {
    return `
      <section class="screen playing">
        ${topbar(t("inProgress"))}
        <div class="speaker">
          <div class="badge-logo" aria-hidden="true">🤫</div>
          <h1 class="title">${t("phoneDown")}</h1>
          <p class="instruction">${t("starts", esc(game.players[game.starter]))}</p>
        </div>
        <div class="bottom">
          <button class="btn primary big" data-action="reveal">${t("gameOver")}</button>
        </div>
      </section>`;
  },

  result() {
    const agentName = esc(game.players[game.agent]);
    const agentWon = game.outcome === "agent";
    const decided = game.outcome !== null;
    const scored = game.players.map((p) => [p, store.scores[p] ?? 0]).sort((a, b) => b[1] - a[1]);
    return `
      <section class="screen result ${decided ? (agentWon ? "agent-won" : "players-won") : ""}">
        ${decided && !agentWon ? confetti() : ""}
        <div class="reveal-card">
          <p class="eyebrow">${t("agentWas")}</p>
          <h1 class="big-name">🕵️ ${agentName}</h1>
          <p class="eyebrow">${t("wordWas")}</p>
          <div class="word small">${esc(game.word)}</div>
          ${
            game.crazy
              ? `<p class="eyebrow decoy-label">${t("decoyWas")}</p>
                 <div class="word small decoy">${esc(game.decoy)}</div>`
              : ""
          }
        </div>
        ${
          decided
            ? `<h2 class="headline">${agentWon ? t("agentWins") : t("playersWin")}</h2>
               <p class="instruction center muted">${
                 agentWon ? t("pointsFor", POINTS_AGENT_WIN, agentName) : t("pointsEveryone", POINTS_PLAYER_WIN)
               }</p>
               <div class="panel">
                 <div class="panel-head"><h2>${t("scoreboard")}</h2></div>
                 ${scoreboard(scored)}
               </div>
               <div class="bottom">
                 <button class="btn primary big" data-action="start">${t("nextMission")}</button>
                 <button class="btn ghost" data-action="home">${t("changePlayers")}</button>
               </div>`
            : `<h2 class="headline">${t("whoWon")}</h2>
               <div class="bottom outcome">
                 <button class="btn mint big" data-action="outcome" data-outcome="players">${t("playersWon")}<span>${t("pointsAllBut", POINTS_PLAYER_WIN, agentName)}</span></button>
                 <button class="btn accent big" data-action="outcome" data-outcome="agent">${t("nameWon", agentName)}<span>${t("pointsAgent", POINTS_AGENT_WIN)}</span></button>
               </div>`
        }
      </section>`;
  },
};

// Shared by players and the crazy-mode agent, so every word card looks the same.
function wordCard(word, tip) {
  return `<span class="role-sub">${t("secretWordIs")}</span>
    <span class="word">${esc(word)}</span>
    <span class="role-sub">${game.category.emoji} ${esc(game.category.name)}</span>
    <span class="role-tip">${t("clueTip", tip)}</span>`;
}

function topbar(label) {
  return `
    <div class="topbar">
      <button class="icon-btn" data-action="abort" aria-label="${t("quit")}">✕</button>
      <span class="topbar-label">${label}</span>
      <span class="topbar-spacer"></span>
    </div>`;
}

function scoreboard(entries) {
  const top = entries.length ? entries[0][1] : 0;
  return `
    <ol class="scores">
      ${entries
        .map(
          ([name, score]) => `
        <li>
          <span class="name">${score === top && top > 0 ? "👑 " : ""}${esc(name)}</span>
          <span class="bar"><span style="width:${top ? (score / top) * 100 : 0}%"></span></span>
          <span class="pts">${score}</span>
        </li>`,
        )
        .join("")}
    </ol>`;
}

function howToPlay() {
  return `
    <ol class="rules">
      ${t("howto", POINTS_AGENT_WIN, POINTS_PLAYER_WIN).map((li) => `<li>${li}</li>`).join("")}
    </ol>`;
}

function confetti() {
  const colors = ["#ffd23f", "#ff5d8f", "#3ddc97", "#5cc8ff", "#b28dff"];
  return `<div class="confetti" aria-hidden="true">${Array.from({ length: 40 }, (_, i) => {
    const left = randomInt(100);
    const delay = (randomInt(120) / 100).toFixed(2);
    const dur = (2.2 + randomInt(150) / 100).toFixed(2);
    const rot = randomInt(360);
    return `<i style="left:${left}%;background:${colors[i % colors.length]};animation-delay:${delay}s;animation-duration:${dur}s;--r:${rot}deg"></i>`;
  }).join("")}</div>`;
}

/* ---------- rendering ---------- */

const app = document.getElementById("app");

// Shrink a word until its longest token fits on one line, so it never breaks mid-word.
function fitWords() {
  for (const el of app.querySelectorAll(".word")) {
    let size = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollWidth > el.clientWidth && size > 16) {
      size *= 0.93;
      el.style.fontSize = `${size}px`;
    }
    if (el.scrollWidth > el.clientWidth) el.style.overflowWrap = "anywhere";
  }
}

function render({ scrollTop = true, focus } = {}) {
  app.innerHTML = views[ui.screen]();
  fitWords();
  if (scrollTop) window.scrollTo(0, 0);
  if (focus) document.getElementById(focus)?.focus();
}

/* ---------- actions ---------- */

const actions = {
  "remove-player"(el) {
    const name = store.players[Number(el.dataset.index)];
    store.players.splice(Number(el.dataset.index), 1);
    delete store.scores[name];
    saveStore();
    render({ scrollTop: false });
  },
  "toggle-cat"(el) {
    const id = el.dataset.id;
    const on = store.categories.includes(id);
    if (on && store.categories.length === 1) return; // keep at least one
    store.categories = on ? store.categories.filter((c) => c !== id) : [...store.categories, id];
    saveStore();
    render({ scrollTop: false });
  },
  lang(el) {
    store.lang = el.dataset.id;
    saveStore();
    applyLang();
    render({ scrollTop: false });
  },
  howto() {
    ui.howto = !ui.howto;
    render({ scrollTop: false });
  },
  "reset-scores"() {
    if (!confirm(t("confirmReset"))) return;
    store.scores = {};
    saveStore();
    render({ scrollTop: false });
  },
  start() {
    if (store.players.length < MIN_PLAYERS) return;
    newGame();
    render();
  },
  flip() {
    if (ui.flipped) return;
    ui.flipped = true;
    render({ scrollTop: false });
  },
  hide() {
    ui.flipped = false;
    if (game.revealIdx < game.players.length - 1) {
      game.revealIdx++;
    } else {
      ui.screen = "playing";
    }
    render();
  },
  reveal() {
    if (!confirm(t("confirmReveal"))) return;
    ui.screen = "result";
    render();
  },
  outcome(el) {
    finish(el.dataset.outcome);
    render({ scrollTop: false });
  },
  abort() {
    if (!confirm(t("confirmAbort"))) return;
    game = null;
    ui.screen = "home";
    render();
  },
  home() {
    game = null;
    ui.screen = "home";
    render();
  },
};

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-action]");
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (fn && el.type !== "checkbox") fn(el);
});

document.addEventListener("change", (e) => {
  if (e.target.dataset.action === "hint") {
    store.agentHint = e.target.checked;
    saveStore();
  } else if (e.target.dataset.action === "crazy") {
    store.crazy = e.target.checked;
    saveStore();
    // The category hint is meaningless when the agent sees a word anyway.
    document.getElementById("hint-setting").hidden = store.crazy;
  }
});

document.addEventListener("submit", (e) => {
  if (e.target.dataset.form !== "add-player") return;
  e.preventDefault();
  const input = e.target.elements.name;
  const name = input.value.trim().replace(/\s+/g, " ");
  const error = document.getElementById("player-error");
  if (!name) return;
  if (store.players.some((p) => p.toLocaleLowerCase(store.lang) === name.toLocaleLowerCase(store.lang))) {
    error.textContent = t("alreadyPlaying", name);
    return;
  }
  store.players.push(name);
  saveStore();
  render({ scrollTop: false, focus: "player-input" });
});

applyLang();
render();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
