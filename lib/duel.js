// SON MERMİ — RULET modu (2–4 oyuncu, tek silah, eşyalar)
const C = require('./common');
const { rand, shuffle, log, clearTimers, later, fx, privateMsg, broadcast } = C;

// ---------------- Ayarlar ----------------
const TURN_MS = 30000;        // tur süresi
const SHOT_DELAY = 1900;      // atış animasyonu için bekleme
const LOAD_DELAY = 3200;      // yükleme gösterimi
const ROUND_DELAY = 3500;
const MAX_ITEMS = 6;

// Oyuncu sayısına göre denge ayarları
function settings(n) {
  if (n === 2) return { winsNeeded: 2, hp: [3, 4, 5], chambers: [3, 6], itemsPerLoad: 2 };
  if (n === 3) return { winsNeeded: 1, hp: [4], chambers: [4, 7], itemsPerLoad: 2 };
  return { winsNeeded: 1, hp: [3], chambers: [5, 8], itemsPerLoad: 1 };
}

// Eşyalar ve çıkma ağırlıkları (güçlü eşyalar daha nadir)
const ITEMS = {
  stetoskop: { name: 'Stetoskop', icon: '🩺', weight: 22, desc: 'Sıradaki haznenin dolu mu boş mu olduğunu dinlersin (sadece sen öğrenirsin).' },
  fal:       { name: 'Fal Kartı', icon: '🔮', weight: 18, desc: 'İleriki rastgele bir haznenin içeriğini öğrenirsin (sadece sen).' },
  silindir:  { name: 'Silindir',  icon: '🔄', weight: 16, desc: 'Kalan hazneleri karıştırır. Herkesin bildiği her şey geçersiz olur.' },
  bandaj:    { name: 'Bandaj',    icon: '🩹', weight: 14, desc: '+1 can kazanırsın (en fazla başlangıç canın kadar).' },
  barut:     { name: 'Barut',     icon: '🧨', weight: 12, desc: 'Sıradaki atış doluysa 2 hasar verir.' },
  kanca:     { name: 'Kanca',     icon: '🪝', weight: 10, desc: 'Eşyası olan rastgele bir rakipten rastgele bir eşya çalarsın.' },
  ayna:      { name: 'Ayna',      icon: '🪞', weight: 8,  desc: 'Sana yapılacak bir sonraki DOLU atış %50 ihtimalle atana seker.' },
};
const ITEM_KEYS = Object.keys(ITEMS);
const WEIGHT_SUM = ITEM_KEYS.reduce((s, k) => s + ITEMS[k].weight, 0);
function randomItem() {
  let r = Math.random() * WEIGHT_SUM;
  for (const k of ITEM_KEYS) { r -= ITEMS[k].weight; if (r < 0) return k; }
  return ITEM_KEYS[0];
}

const aliveList = (room) => room.alive.map((a, i) => (a ? i : -1)).filter(i => i >= 0);
function nextAlive(room, from) {
  const n = room.players.length;
  for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (room.alive[i]) return i; }
  return from;
}

// ---------------- Oyun akışı ----------------
function startMatch(room) {
  room.players = room.players.filter(p => p && p.socketId);
  room.players.forEach(p => (p.rematch = false));
  const n = room.players.length;
  room.cfg = settings(n);
  room.round = 0;
  room.wins = Array(n).fill(0);
  room.winner = null;
  room.nextStarter = rand(0, n - 1);
  log(room, `— RULET: ${n} oyuncu. ${room.cfg.winsNeeded > 1 ? `${room.cfg.winsNeeded} eli kazanan` : 'Masada son kalan'} kazanır. —`);
  startRound(room);
}

function startRound(room) {
  const n = room.players.length;
  room.round++;
  room.phase = 'playing';
  room.maxHp = room.cfg.hp[Math.min(room.round, room.cfg.hp.length) - 1];
  room.alive = room.players.map(p => !!p.socketId);
  room.hp = room.alive.map(a => (a ? room.maxHp : 0));
  room.items = Array.from({ length: n }, () => []);
  room.mirror = Array(n).fill(false);
  room.turn = room.alive[room.nextStarter] ? room.nextStarter : nextAlive(room, room.nextStarter);
  log(room, `— ${room.round}. EL başlıyor (${room.maxHp} can) —`);
  reload(room, false);
}

function reload(room, announce = true) {
  clearTimers(room);
  const n = room.players.length;
  const [minC, maxC] = room.cfg.chambers;
  const total = rand(minC, maxC);
  // dolu oranı %35–60 arası: ne çok güvenli ne de çok ölümcül
  const ratio = 0.35 + Math.random() * 0.25;
  const live = Math.min(total - 1, Math.max(1, Math.round(total * ratio)));
  room.chambers = shuffle([...Array(live).fill('live'), ...Array(total - live).fill('blank')]);
  room.idx = 0;
  room.known = Array.from({ length: n }, () => ({}));
  room.barut = false;
  room.busy = true;
  room.turnEndsAt = null;

  const given = Array.from({ length: n }, () => []);
  for (let pi = 0; pi < n; pi++) {
    if (!room.alive[pi]) continue;
    for (let k = 0; k < room.cfg.itemsPerLoad && room.items[pi].length < MAX_ITEMS; k++) {
      const it = randomItem();
      room.items[pi].push(it);
      given[pi].push(it);
    }
  }
  log(room, `${announce ? 'Silah yeniden dolduruldu: ' : 'Silah dolduruldu: '}${live} dolu, ${total - live} boş.`);
  fx(room, { type: 'load', live, blank: total - live, given });
  broadcast(room);
  later(room, LOAD_DELAY, () => startTurn(room));
}

function startTurn(room) {
  if (!room.alive[room.turn]) room.turn = nextAlive(room, room.turn);
  room.busy = false;
  room.turnEndsAt = Date.now() + TURN_MS;
  clearTimeout(room.turnTimer);
  const turnAtStart = room.turn;
  room.turnTimer = setTimeout(() => {
    if (room.phase === 'playing' && !room.busy && room.turn === turnAtStart) {
      log(room, `${room.players[turnAtStart].name} süreyi doldurdu — silah kendine patladı!`);
      shoot(room, turnAtStart, turnAtStart, true);
    }
  }, TURN_MS);
  broadcast(room);
}

function shoot(room, pi, target, forced = false) {
  if (room.phase !== 'playing' || room.busy || room.turn !== pi) return;
  target = Number(target);
  if (!Number.isInteger(target) || !room.alive[target]) return;
  clearTimeout(room.turnTimer);
  const live = room.chambers[room.idx] === 'live';
  room.idx++;
  const dmg = live ? (room.barut ? 2 : 1) : 0;
  room.barut = false;
  const self = target === pi;

  let victim = target;
  let reflected = false;
  if (live && !self && room.mirror[target]) {
    room.mirror[target] = false;
    if (Math.random() < 0.5) { victim = pi; reflected = true; }
    else log(room, `🪞 ${room.players[target].name}: ayna kırıldı ama mermi sekmedi!`);
  }
  room.hp[victim] = Math.max(0, room.hp[victim] - dmg);

  const sName = room.players[pi].name, tName = room.players[target].name;
  const where = self ? 'kendine' : `→ ${tName}`;
  if (reflected) log(room, `🪞 Mermi aynadan sekti! ${sName} kendini vurdu (-${dmg}).`);
  else if (live) log(room, `💥 ${sName} ${where} sıktı: DOLU! (-${dmg})`);
  else log(room, `${sName} ${where} sıktı: boş. *tık*`);

  let died = false;
  if (room.hp[victim] <= 0) {
    room.alive[victim] = false;
    room.items[victim] = [];
    room.mirror[victim] = false;
    died = true;
    log(room, `☠️ ${room.players[victim].name} masadan düştü!`);
  }

  fx(room, { type: 'shot', shooter: pi, target, victim, live, dmg, reflected, forced, died });
  room.busy = true;
  room.turnEndsAt = null;

  // Kendine boş sıkan sırayı korur; diğer her durumda sıra sonraki canlı oyuncuya geçer.
  if (!(self && !live)) room.turn = nextAlive(room, pi);
  broadcast(room);

  later(room, SHOT_DELAY, () => {
    const alive = aliveList(room);
    if (alive.length <= 1) return endRound(room, alive[0]);
    if (room.idx >= room.chambers.length) return reload(room);
    startTurn(room);
  });
}

function endRound(room, winner) {
  clearTimers(room);
  if (winner == null) winner = 0;
  room.wins[winner]++;
  // en son elenen ya da kazananın solundaki başlar
  room.nextStarter = nextAlive({ players: room.players, alive: room.players.map(p => !!p.socketId) }, winner);
  const score = room.players.map((p, i) => `${p.name} ${room.wins[i]}`).join(' • ');
  log(room, `🏆 ${room.players[winner].name} bu eli kazandı! (${score})`);
  if (room.wins[winner] >= room.cfg.winsNeeded) {
    room.phase = 'matchEnd';
    room.winner = winner;
    log(room, `👑 ${room.players[winner].name} RULETİ KAZANDI!`);
    fx(room, { type: 'matchEnd', winner });
    broadcast(room);
    return;
  }
  room.phase = 'roundEnd';
  room.busy = true;
  fx(room, { type: 'roundEnd', winner });
  broadcast(room);
  later(room, ROUND_DELAY, () => startRound(room));
}

function useItem(room, pi, slot) {
  if (room.phase !== 'playing' || room.busy || room.turn !== pi) return;
  const inv = room.items[pi];
  const key = inv[slot];
  if (!key) return;
  const me = room.players[pi].name;
  const err = (t) => privateMsg(room, pi, t, { error: true });

  switch (key) {
    case 'stetoskop': {
      const b = room.chambers[room.idx];
      room.known[pi][room.idx] = b;
      inv.splice(slot, 1);
      log(room, `🩺 ${me} silahı dinledi...`);
      privateMsg(room, pi, `Sıradaki hazne: ${b === 'live' ? 'DOLU 🔴' : 'BOŞ ⚪'}`, { reveal: b });
      break;
    }
    case 'bandaj': {
      if (room.hp[pi] >= room.maxHp) return err('Canın zaten dolu.');
      room.hp[pi]++;
      inv.splice(slot, 1);
      log(room, `🩹 ${me} yarasını sardı (+1 can).`);
      break;
    }
    case 'barut': {
      if (room.barut) return err('Barut zaten eklendi.');
      room.barut = true;
      inv.splice(slot, 1);
      log(room, `🧨 ${me} silaha ekstra barut koydu. Sıradaki dolu atış 2 hasar!`);
      break;
    }
    case 'silindir': {
      const rest = shuffle(room.chambers.slice(room.idx));
      room.chambers.splice(room.idx, rest.length, ...rest);
      room.known = room.known.map(() => ({}));
      inv.splice(slot, 1);
      log(room, `🔄 ${me} silindiri çevirdi! Kalan hazneler karıştı.`);
      break;
    }
    case 'fal': {
      const remaining = room.chambers.length - room.idx;
      const j = remaining > 1 ? rand(room.idx + 1, room.chambers.length - 1) : room.idx;
      const b = room.chambers[j];
      room.known[pi][j] = b;
      inv.splice(slot, 1);
      log(room, `🔮 ${me} geleceğe baktı...`);
      privateMsg(room, pi, `${j - room.idx + 1}. sıradaki hazne: ${b === 'live' ? 'DOLU 🔴' : 'BOŞ ⚪'}`, { reveal: b });
      break;
    }
    case 'ayna': {
      if (room.mirror[pi]) return err('Aynan zaten hazır.');
      room.mirror[pi] = true;
      inv.splice(slot, 1);
      log(room, `🪞 ${me} önüne bir ayna koydu.`);
      break;
    }
    case 'kanca': {
      const victims = aliveList(room).filter(i => i !== pi && room.items[i].length > 0);
      if (!victims.length) return err('Rakiplerin çalınacak eşyası yok.');
      inv.splice(slot, 1);
      const v = victims[rand(0, victims.length - 1)];
      const stolen = room.items[v].splice(rand(0, room.items[v].length - 1), 1)[0];
      inv.push(stolen);
      log(room, `🪝 ${me}, ${room.players[v].name} oyuncusundan ${ITEMS[stolen].icon} ${ITEMS[stolen].name} çaldı!`);
      break;
    }
  }
  fx(room, { type: 'item', player: pi, item: key });
  broadcast(room);
}

// ---------------- Durum gönderimi (her oyuncu sadece kendi bilgisini görür) ----------------
function view(room, pi) {
  const ch = room.chambers || [];
  const rest = ch.slice(room.idx || 0);
  const knownRel = rest.map((_, r) => (room.known && room.known[pi] ? room.known[pi][room.idx + r] || null : null));
  return {
    mode: 'duel',
    code: room.code,
    phase: room.phase,
    you: pi,
    players: room.players.map((p, i) => ({
      name: p.name, connected: !!p.socketId, rematch: !!p.rematch,
      alive: !!(room.alive && room.alive[i]),
      hp: room.hp ? room.hp[i] : 0,
      items: room.items ? room.items[i] : [],
      mirror: !!(room.mirror && room.mirror[i]),
      wins: room.wins ? room.wins[i] : 0,
    })),
    round: room.round || 0,
    winsNeeded: room.cfg ? room.cfg.winsNeeded : 1,
    maxHp: room.maxHp || 0,
    turn: room.turn,
    busy: !!room.busy,
    barut: !!room.barut,
    total: ch.length,
    remaining: rest.length,
    liveLeft: rest.filter(b => b === 'live').length,
    blankLeft: rest.filter(b => b === 'blank').length,
    spent: ch.slice(0, room.idx || 0),
    known: knownRel,
    turnLeft: room.turnEndsAt ? Math.max(0, room.turnEndsAt - Date.now()) : null,
    turnMs: TURN_MS,
    winner: room.winner,
    log: room.log.slice(-14),
  };
}

// Oyun sırasında biri ayrılırsa elenir; tek kişi kalırsa o kazanır
function onLeave(room, pi) {
  if (room.phase !== 'playing' && room.phase !== 'roundEnd') return;
  const connected = room.players.map((p, i) => (p.socketId ? i : -1)).filter(i => i >= 0);
  if (connected.length <= 1) {
    clearTimers(room);
    const w = connected[0];
    room.phase = 'matchEnd';
    room.winner = w ?? null;
    if (w != null) room.wins[w] = Math.max(room.wins[w], room.cfg.winsNeeded);
    fx(room, { type: 'matchEnd', winner: room.winner, forfeit: true });
    return;
  }
  if (room.phase !== 'playing' || !room.alive[pi]) return;
  room.alive[pi] = false;
  room.items[pi] = [];
  room.hp[pi] = 0;
  const alive = aliveList(room);
  if (alive.length <= 1) return endRound(room, alive[0]);
  if (room.turn === pi && !room.busy) startTurn(room); // sıra ondaysa sonraki oyuncuya geç
}

module.exports = {
  key: 'duel', name: 'Rulet', seats: 4, minPlayers: 2, autoStart: false,
  ITEMS, startMatch, shoot, useItem, view, onLeave,
};
