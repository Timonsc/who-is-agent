"use strict";

/* ---------- persistence ---------- */

const STORAGE_KEY = "whos-the-agent:v1";
const MIN_PLAYERS = 3;
const MAX_PLAYERS = 16;
const POINTS_AGENT_WIN = 2;
const POINTS_PLAYER_WIN = 1;

const defaultStore = () => ({
  players: [],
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

const categoryById = (id) => window.CATEGORIES.find((c) => c.id === id);

/* ---------- game state ---------- */

// screen: home | pass | playing | result
let ui = { screen: "home", flipped: false, howto: false };
let game = null;

function pickWord() {
  const cats = store.categories.map(categoryById);
  const usedSet = new Set(store.used);
  let pool = cats.flatMap((c) => c.words.map((w) => ({ cat: c, word: w }))).filter((x) => !usedSet.has(`${x.cat.id}:${x.word}`));
  if (!pool.length) {
    // Every word in the selected categories has been played: start fresh for them.
    const ids = new Set(store.categories);
    store.used = store.used.filter((key) => !ids.has(key.split(":")[0]));
    pool = cats.flatMap((c) => c.words.map((w) => ({ cat: c, word: w })));
  }
  const pick = pool[randomInt(pool.length)];
  store.used.push(`${pick.cat.id}:${pick.word}`);
  return pick;
}

// Crazy mode: the agent gets another word from the same category instead of a role card.
function pickDecoy(cat, word) {
  const usedSet = new Set(store.used);
  const others = cat.words.filter((w) => w !== word);
  const fresh = others.filter((w) => !usedSet.has(`${cat.id}:${w}`));
  const pool = fresh.length ? fresh : others;
  const decoy = pool[randomInt(pool.length)];
  store.used.push(`${cat.id}:${decoy}`);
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
          <p class="tagline">Everyone knows the secret word.<br />Except one of you.</p>
        </header>

        <div class="panel">
          <div class="panel-head">
            <h2>Players</h2>
            <span class="count ${canStart ? "ok" : ""}">${players.length}${canStart ? "" : ` / min ${MIN_PLAYERS}`}</span>
          </div>
          <ul class="players">
            ${players
              .map(
                (p, i) => `
              <li class="player-chip" style="--hue:${(i * 47) % 360}">
                <span class="avatar">${esc(p.slice(0, 1).toUpperCase())}</span>
                <span class="name">${esc(p)}</span>
                <button class="icon-btn" data-action="remove-player" data-index="${i}" aria-label="Remove ${esc(p)}">✕</button>
              </li>`,
              )
              .join("")}
          </ul>
          ${
            players.length < MAX_PLAYERS
              ? `<form class="add-player" data-form="add-player">
                  <input id="player-input" name="name" maxlength="16" autocomplete="off" autocapitalize="words"
                    enterkeyhint="done" placeholder="${players.length ? "Add another player" : "Add the first player"}" aria-label="Player name" />
                  <button class="btn small" type="submit">Add</button>
                </form>
                <p class="form-error" id="player-error" role="alert"></p>`
              : `<p class="muted">That's a full house (${MAX_PLAYERS} players).</p>`
          }
        </div>

        <div class="panel">
          <div class="panel-head"><h2>Categories</h2></div>
          <div class="chips">
            ${window.CATEGORIES.map(
              (c) => `
              <button class="chip ${store.categories.includes(c.id) ? "on" : ""}" data-action="toggle-cat" data-id="${c.id}" aria-pressed="${store.categories.includes(c.id)}">
                <span aria-hidden="true">${c.emoji}</span> ${esc(c.name)}
              </button>`,
            ).join("")}
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h2>Rules</h2></div>
          <label class="setting">
            <div>
              <div class="setting-title">Crazy mode 🤪</div>
              <div class="muted">The agent gets another word and doesn't know it</div>
            </div>
            <input type="checkbox" class="switch" data-action="crazy" ${store.crazy ? "checked" : ""} />
          </label>
          <label class="setting" id="hint-setting" ${store.crazy ? "hidden" : ""}>
            <div>
              <div class="setting-title">Agent sees the category</div>
              <div class="muted">Easier for the agent</div>
            </div>
            <input type="checkbox" class="switch" data-action="hint" ${store.agentHint ? "checked" : ""} />
          </label>
        </div>

        ${
          hasScores
            ? `<div class="panel">
                <div class="panel-head">
                  <h2>Scoreboard</h2>
                  <button class="link-btn" data-action="reset-scores">Reset</button>
                </div>
                ${scoreboard(scored)}
              </div>`
            : ""
        }

        <div class="panel howto">
          <button class="panel-head toggle" data-action="howto" aria-expanded="${ui.howto}">
            <h2>How to play</h2><span class="chev ${ui.howto ? "open" : ""}" aria-hidden="true">▾</span>
          </button>
          ${ui.howto ? howToPlay() : ""}
        </div>

        <div class="sticky-cta">
          <button class="btn primary big" data-action="start" ${canStart ? "" : "disabled"}>
            ${canStart ? "Start mission" : `Add ${MIN_PLAYERS - players.length} more player${MIN_PLAYERS - players.length === 1 ? "" : "s"}`}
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
        ${topbar(`Secret briefing ${game.revealIdx + 1}/${game.players.length}`)}
        <div class="pass-to">
          <p class="eyebrow">${ui.flipped ? "Only you can see this" : "Pass the phone to"}</p>
          <h1 class="big-name">${esc(name)}</h1>
        </div>
        <button class="card ${ui.flipped ? "flipped" : ""}" data-action="flip" aria-label="${ui.flipped ? "Your role" : "Tap to reveal your role"}">
          <span class="card-inner">
            <span class="card-face front">
              <span class="seal" aria-hidden="true">TOP<br />SECRET</span>
              <span class="card-hint">Tap to open</span>
            </span>
            <span class="card-face back">
              ${
                ui.flipped
                  ? game.crazy
                    ? wordCard(isAgent ? game.decoy : game.word, "One of you has a different word. It might be you.")
                    : isAgent
                    ? `<span class="role-emoji" aria-hidden="true">🕵️</span>
                       <span class="role">You are the<br /><strong>AGENT</strong></span>
                       <span class="role-sub">${
                         store.agentHint
                           ? `Category: <strong>${game.category.emoji} ${esc(game.category.name)}</strong>`
                           : "You get no hint. Good luck."
                       }</span>
                       <span class="role-tip">Blend in. Listen closely. Don't get caught.</span>`
                    : wordCard(game.word, "One of you is the agent.")
                  : ""
              }
            </span>
          </span>
        </button>
        <div class="bottom">
          ${
            ui.flipped
              ? `<button class="btn primary big" data-action="hide">${last ? "Hide & start the game" : `Hide & pass to ${esc(next)}`}</button>`
              : `<p class="muted center">Make sure nobody else is peeking 👀</p>`
          }
        </div>
      </section>`;
  },

  playing() {
    return `
      <section class="screen playing">
        ${topbar("Mission in progress")}
        <div class="speaker">
          <div class="badge-logo" aria-hidden="true">🤫</div>
          <h1 class="title">Phone down.<br />Game on!</h1>
          <p class="instruction"><strong>${esc(game.players[game.starter])}</strong> starts.</p>
        </div>
        <div class="bottom">
          <button class="btn primary big" data-action="reveal">Game over - reveal the agent</button>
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
          <p class="eyebrow">The agent was</p>
          <h1 class="big-name">🕵️ ${agentName}</h1>
          <p class="eyebrow">The secret word was</p>
          <div class="word small">${esc(game.word)}</div>
          ${
            game.crazy
              ? `<p class="eyebrow decoy-label">The agent's word was</p>
                 <div class="word small decoy">${esc(game.decoy)}</div>`
              : ""
          }
        </div>
        ${
          decided
            ? `<h2 class="headline">${agentWon ? "The agent wins!" : "The players win!"}</h2>
               <p class="instruction center muted">${
                 agentWon ? `+${POINTS_AGENT_WIN} for ${agentName}` : `+${POINTS_PLAYER_WIN} for everyone else`
               }</p>
               <div class="panel">
                 <div class="panel-head"><h2>Scoreboard</h2></div>
                 ${scoreboard(scored)}
               </div>
               <div class="bottom">
                 <button class="btn primary big" data-action="start">Next mission</button>
                 <button class="btn ghost" data-action="home">Change players</button>
               </div>`
            : `<h2 class="headline">Who won?</h2>
               <div class="bottom outcome">
                 <button class="btn mint big" data-action="outcome" data-outcome="players">Players won<span>+${POINTS_PLAYER_WIN} for everyone but ${agentName}</span></button>
                 <button class="btn accent big" data-action="outcome" data-outcome="agent">${agentName} won<span>+${POINTS_AGENT_WIN} for the agent</span></button>
               </div>`
        }
      </section>`;
  },
};

// Shared by players and the crazy-mode agent, so every word card looks the same.
function wordCard(word, tip) {
  return `<span class="role-sub">The secret word is</span>
    <span class="word">${esc(word)}</span>
    <span class="role-sub">${game.category.emoji} ${esc(game.category.name)}</span>
    <span class="role-tip">Give clues - but not too obvious. ${tip}</span>`;
}

function topbar(label) {
  return `
    <div class="topbar">
      <button class="icon-btn" data-action="abort" aria-label="Quit to menu">✕</button>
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
      <li><strong>Briefing.</strong> Pass the phone around. Everyone secretly sees the same word - except one player, the <em>agent</em>.</li>
      <li><strong>Clues.</strong> Phone down. Go around the table, each saying <em>one word</em> related to the secret word. Too obvious and the agent figures it out. Too vague and you look suspicious.</li>
      <li><strong>The agent</strong> doesn't know the word. Listen, bluff, and say something that fits in.</li>
      <li><strong>Vote.</strong> After two rounds, discuss, then everyone points at their suspect on 3.</li>
      <li><strong>Last chance.</strong> If the agent is caught, they can still win by guessing the secret word.</li>
      <li><strong>Crazy mode.</strong> The agent gets a different word from the same category and doesn't know they're the agent. Everyone, the agent included, has to work out whose word is the odd one out.</li>
      <li><strong>Points.</strong> Reveal the agent in the app and tap who won. Agent wins: +${POINTS_AGENT_WIN} for the agent. Agent caught: +${POINTS_PLAYER_WIN} for everyone else.</li>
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
  howto() {
    ui.howto = !ui.howto;
    render({ scrollTop: false });
  },
  "reset-scores"() {
    if (!confirm("Reset all scores to zero?")) return;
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
    if (!confirm("Is the game over? This reveals the agent and the word.")) return;
    ui.screen = "result";
    render();
  },
  outcome(el) {
    finish(el.dataset.outcome);
    render({ scrollTop: false });
  },
  abort() {
    if (!confirm("Quit this mission? No points will be awarded.")) return;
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
  if (store.players.some((p) => p.toLowerCase() === name.toLowerCase())) {
    error.textContent = `${name} is already playing.`;
    return;
  }
  store.players.push(name);
  saveStore();
  render({ scrollTop: false, focus: "player-input" });
});

render();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
