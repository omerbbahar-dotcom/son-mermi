// SON MERMİ — ÜFÜRME ŞOV modu (2–4 oyuncu, iskambil blöfü + kişisel tabanca)
const C = require('./common');
const { rand, pick, shuffle, log, clearTimers, later, fx, privateMsg, broadcast } = C;

const TURN_MS = 40000;
const DEAL_DELAY = 2600;
const PLAY_DELAY = 900;
const REVEAL_DELAY = 2600;
const TRIGGER_DELAY = 2600;
const ROUND_DELAY = 3500;
const HAND_SIZE = 5;
const CHAMBERS = 6;

// İskambil: As, Papaz, Kız, Vale (her biri 6 kart, karışık renkler) + 2 Joker
const CARDS = {
  A:  { name: 'As',    letter: 'A' },
  K:  { name: 'Papaz', letter: 'K' },
  Q:  { name: 'Kız',   letter: 'Q' },
  J:  { name: 'Vale',  letter: 'J' },
  JK: { name: 'Joker', letter: '★', wild: true },
};
const RANKS = ['A', 'K', 'Q', 'J'];
const SUIT_SYMBOLS = ['♠', '♥', '♦', '♣'];
const plural = (n, key) => `${n} ${CARDS[key].name}`;
const cardText = (c) => (c.r === 'JK' ? '🃏' : `${CARDS[c.r].letter}${c.s}`);
function makeDeck() {
  const deck = [];
  for (const r of RANKS) for (let k = 0; k < 6; k++) deck.push({ r, s: SUIT_SYMBOLS[k % 4] });
  deck.push({ r: 'JK', s: '' }, { r: 'JK', s: '' });
  return shuffle(deck);
}

const alivePlayers = (b) => b.alive.map((a, i) => (a ? i : -1)).filter(i => i >= 0);

function startMatch(room) {
  // ayrılmış oyuncuları at, koltukları sıkıştır
  room.players = room.players.filter(p => p && p.socketId);
  room.players.forEach(p => (p.rematch = false));
  const n = room.players.length;
  room.winner = null;
  room.round = 0;
  room.wins = Array(n).fill(0);
  room.nextStarter = rand(0, n - 1);
  room.b = { handNo: 0 };
  log(room, `— ÜFÜRME ŞOV: ${n} oyuncu, ${room.rounds} raund. Herkesin tabancasında 1 mermi var. —`);
  startRound(room);
}

// Her raundda tabancalar yeniden doldurulur; masada son kalan raundu alır
function startRound(room) {
  const n = room.players.length;
  room.round++;
  room.phase = 'playing';
  const b = room.b;
  b.alive = room.players.map(p => !!p.socketId);
  b.hands = Array.from({ length: n }, () => []);
  b.gun = Array.from({ length: n }, () => ({ pos: rand(0, CHAMBERS - 1), pulls: 0 }));
  b.table = null; b.lastPlay = null; b.busy = true; b.turnEndsAt = null; b.pile = 0;
  const starter = b.alive[room.nextStarter] ? room.nextStarter : nextAlive(room, room.nextStarter);
  log(room, room.round > room.rounds
    ? '— UZATMA RAUNDU! Eşitlik bozulana kadar —'
    : `— ${room.round}/${room.rounds}. RAUND: tabancalar yeniden dolduruldu —`);
  if (room.round > 1) fx(room, { type: 'roundStart', round: room.round, rounds: room.rounds });
  newHand(room, starter);
}

function newHand(room, starter) {
  clearTimers(room);
  const b = room.b;
  b.handNo++;
  const deck = makeDeck();
  b.hands = b.hands.map((_, i) => (b.alive[i] ? deck.splice(0, HAND_SIZE) : []));
  b.table = pick(RANKS);
  b.lastPlay = null;
  b.pile = 0;
  b.turn = starter;
  b.busy = true;
  b.turnEndsAt = null;
  log(room, `🃏 Yeni el dağıtıldı. Masa kartı: ${CARDS[b.table].name} (${CARDS[b.table].letter})`);
  fx(room, { type: 'deal', table: b.table, handNo: b.handNo });
  broadcast(room);
  later(room, DEAL_DELAY, () => startTurn(room));
}

function forcedCall(b, pi) {
  if (!b.lastPlay || b.lastPlay.player === pi) return false;
  if (b.hands[pi].length === 0) return true;
  return alivePlayers(b).every(i => i === pi || b.hands[i].length === 0);
}

function startTurn(room) {
  const b = room.b;
  b.busy = false;
  b.turnEndsAt = Date.now() + TURN_MS;
  clearTimeout(room.turnTimer);
  const t = b.turn, hand = b.handNo;
  room.turnTimer = setTimeout(() => {
    if (room.phase !== 'playing' || b.busy || b.turn !== t || b.handNo !== hand) return;
    log(room, `⏱️ ${room.players[t].name} süreyi doldurdu.`);
    if (forcedCall(b, t)) call(room, t);
    else play(room, t, [rand(0, b.hands[t].length - 1)]);
  }, TURN_MS);
  broadcast(room);
}

function advance(room) {
  const b = room.b, n = room.players.length;
  // önce elinde kart olan sıradaki oyuncu
  for (let k = 1; k <= n; k++) {
    const i = (b.turn + k) % n;
    if (b.alive[i] && b.hands[i].length > 0 && i !== b.lastPlay.player) { b.turn = i; return startTurn(room); }
  }
  // kimsede kart kalmadı → sıradaki canlı oyuncu "Yalan!" demek zorunda
  for (let k = 1; k <= n; k++) {
    const i = (b.turn + k) % n;
    if (b.alive[i] && i !== b.lastPlay.player) { b.turn = i; return startTurn(room); }
  }
}

function play(room, pi, idxs) {
  const b = room.b;
  if (room.phase !== 'playing' || b.busy || b.turn !== pi) return;
  if (!Array.isArray(idxs)) return;
  idxs = [...new Set(idxs.map(Number))].filter(i => Number.isInteger(i) && i >= 0 && i < b.hands[pi].length);
  if (idxs.length < 1 || idxs.length > 3) return privateMsg(room, pi, '1 ile 3 arası kart seçmelisin.', { error: true });
  if (forcedCall(b, pi)) return privateMsg(room, pi, 'Kimsede kart kalmadı — "Yalan!" demek zorundasın.', { error: true });
  clearTimeout(room.turnTimer);
  const cards = idxs.sort((a, c) => c - a).map(i => b.hands[pi].splice(i, 1)[0]);
  b.lastPlay = { player: pi, cards };
  b.pile += cards.length;
  b.busy = true;
  b.turnEndsAt = null;
  log(room, `${room.players[pi].name} ${cards.length} kart attı: "${plural(cards.length, b.table)}".`);
  fx(room, { type: 'play', player: pi, count: cards.length });
  broadcast(room);
  later(room, PLAY_DELAY, () => advance(room));
}

function call(room, pi) {
  const b = room.b;
  if (room.phase !== 'playing' || b.busy || b.turn !== pi) return;
  if (!b.lastPlay || b.lastPlay.player === pi) return;
  clearTimeout(room.turnTimer);
  const accused = b.lastPlay.player;
  const cards = b.lastPlay.cards;
  const truthful = cards.every(c => c.r === b.table || CARDS[c.r].wild);
  const loser = truthful ? pi : accused;
  b.busy = true;
  b.turnEndsAt = null;
  log(room, `🗣️ ${room.players[pi].name}: "YALAN!"`);
  log(room, `Kartlar açıldı: ${cards.map(cardText).join(' ')} → ${truthful
    ? `${room.players[accused].name} doğruyu söylüyordu!` : `${room.players[accused].name} üfürüyordu!`}`);
  fx(room, { type: 'reveal', caller: pi, accused, cards, truthful, loser });
  broadcast(room);
  later(room, REVEAL_DELAY, () => trigger(room, loser));
}

function trigger(room, pi) {
  const b = room.b;
  const g = b.gun[pi];
  const chance = Math.round(100 / (CHAMBERS - g.pulls));
  const live = g.pulls === g.pos;
  g.pulls++;
  const name = room.players[pi].name;
  if (live) {
    b.alive[pi] = false;
    b.hands[pi] = [];
    log(room, `💥 ${name} tetiği çekti (%${chance})... GÜM! ${name} masadan düştü.`);
  } else log(room, `${name} tetiği çekti (%${chance})... *tık* Hayatta!`);
  fx(room, { type: 'trigger', player: pi, live, chance });
  broadcast(room);
  later(room, TRIGGER_DELAY, () => {
    const alive = alivePlayers(b);
    if (alive.length <= 1) return endMatch(room, alive[0]);
    newHand(room, b.alive[pi] ? pi : nextAlive(room, pi));
  });
}

function nextAlive(room, from) {
  const n = room.players.length;
  for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (room.b.alive[i]) return i; }
  return from;
}

function endMatch(room, winner) {
  clearTimers(room);
  if (winner == null) return finish(room, null);
  room.wins[winner]++;
  log(room, `🏆 ${room.players[winner].name} bu raundu masadan sağ kalktı! (${C.scoreText(room)})`);
  const champ = C.matchWinner(room);
  if (champ != null) return finish(room, champ);
  room.phase = 'roundEnd';
  room.b.busy = true;
  room.b.turnEndsAt = null;
  room.nextStarter = nextAlive({ players: room.players, b: { alive: room.players.map(p => !!p.socketId) } }, winner);
  fx(room, { type: 'roundEnd', winner });
  broadcast(room);
  later(room, ROUND_DELAY, () => startRound(room));
}

function finish(room, winner) {
  clearTimers(room);
  room.phase = 'matchEnd';
  room.winner = winner ?? null;
  if (winner != null) log(room, `👑 ${room.players[winner].name} ÜFÜRME ŞOV ŞAMPİYONU!`);
  fx(room, { type: 'matchEnd', winner: room.winner });
  broadcast(room);
}

function onLeave(room, pi) {
  if (room.phase !== 'playing' && room.phase !== 'roundEnd') return;
  const connected = room.players.map((p, i) => (p.socketId ? i : -1)).filter(i => i >= 0);
  if (connected.length <= 1) return finish(room, connected[0]);
  if (room.phase !== 'playing') return;
  const b = room.b;
  if (!b.alive[pi]) return;
  b.alive[pi] = false;
  b.hands[pi] = [];
  const alive = alivePlayers(b);
  if (alive.length <= 1) return endMatch(room, alive[0]);
  // akış bozulmasın diye yeni el
  log(room, 'El yeniden dağıtılıyor...');
  newHand(room, nextAlive(room, pi));
}

function view(room, pi) {
  const b = room.b;
  return {
    mode: 'bluff',
    code: room.code,
    phase: room.phase,
    you: pi,
    players: room.players.map((p, i) => ({
      name: p.name, connected: !!p.socketId, rematch: !!p.rematch,
      alive: b.alive[i], cards: b.hands[i].length, pulls: b.gun[i].pulls, wins: room.wins[i],
    })),
    hand: b.hands[pi] || [],
    table: b.table,
    lastPlay: b.lastPlay ? { player: b.lastPlay.player, count: b.lastPlay.cards.length } : null,
    pile: b.pile || 0,
    turn: b.turn,
    busy: !!b.busy,
    forcedCall: room.phase === 'playing' && b.turn === pi && forcedCall(b, pi),
    canCall: !!(b.lastPlay && b.lastPlay.player !== pi),
    chambers: CHAMBERS,
    round: room.round,
    rounds: room.rounds || 1,
    turnLeft: b.turnEndsAt ? Math.max(0, b.turnEndsAt - Date.now()) : null,
    turnMs: TURN_MS,
    winner: room.winner,
    log: room.log.slice(-14),
  };
}

module.exports = {
  key: 'bluff', name: 'Üfürme Şov', seats: 4, minPlayers: 2, autoStart: false,
  CARDS, startMatch, play, call, view, onLeave,
};
