// SON MERMİ — Düello modu (2 oyuncu, tek silah, eşyalar)
const C = require('./common');
const { rand, pick, shuffle, log, clearTimers, later, fx, privateMsg, broadcast } = C;

// ---------------- Ayarlar ----------------
const TURN_MS = 30000;        // tur süresi
const SHOT_DELAY = 1900;      // atış animasyonu için bekleme
const LOAD_DELAY = 3200;      // yükleme gösterimi
const ROUND_DELAY = 3500;
const MAX_ITEMS = 6;
const ITEMS_PER_LOAD = 2;
const ROUND_HP = [3, 4, 5];   // 1., 2., 3. el can değerleri
const WINS_NEEDED = 2;

const ITEMS = {
  stetoskop: { name: 'Stetoskop', icon: '🩺', desc: 'Sıradaki haznenin dolu mu boş mu olduğunu dinlersin (sadece sen öğrenirsin).' },
  bandaj:    { name: 'Bandaj',    icon: '🩹', desc: '+1 can kazanırsın (en fazla başlangıç canın kadar).' },
  barut:     { name: 'Barut',     icon: '🧨', desc: 'Sıradaki atış doluysa 2 hasar verir.' },
  silindir:  { name: 'Silindir',  icon: '🔄', desc: 'Kalan hazneleri karıştırır. Herkesin bildiği her şey geçersiz olur.' },
  fal:       { name: 'Fal Kartı', icon: '🃏', desc: 'İleriki rastgele bir haznenin içeriğini öğrenirsin (sadece sen).' },
  ayna:      { name: 'Ayna',      icon: '🪞', desc: 'Rakibin sana yapacağı bir sonraki DOLU atış %50 ihtimalle ona seker.' },
  kanca:     { name: 'Kanca',     icon: '🪝', desc: 'Rakibin envanterinden rastgele bir eşya çalarsın.' },
};
const ITEM_KEYS = Object.keys(ITEMS);

// ---------------- Oyun akışı ----------------
function startMatch(room) {
  room.round = 0;
  room.wins = [0, 0];
  room.nextStarter = rand(0, 1);
  room.players.forEach(p => (p.rematch = false));
  startRound(room);
}

function startRound(room) {
  room.round++;
  room.phase = 'playing';
  room.maxHp = ROUND_HP[Math.min(room.round, ROUND_HP.length) - 1];
  room.hp = [room.maxHp, room.maxHp];
  room.items = [[], []];
  room.mirror = [false, false];
  room.turn = room.nextStarter;
  log(room, `— ${room.round}. EL başlıyor (${room.maxHp} can) —`);
  reload(room, false);
}

function reload(room, announce = true) {
  clearTimers(room);
  const total = rand(2, 6);
  const live = rand(1, total - 1);
  room.chambers = shuffle([...Array(live).fill('live'), ...Array(total - live).fill('blank')]);
  room.idx = 0;
  room.liveTotal = live;
  room.known = [{}, {}];
  room.barut = false;
  room.busy = true;
  room.turnEndsAt = null;

  const given = [[], []];
  for (let pi = 0; pi < 2; pi++) {
    for (let k = 0; k < ITEMS_PER_LOAD && room.items[pi].length < MAX_ITEMS; k++) {
      const it = pick(ITEM_KEYS);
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
  room.busy = false;
  room.turnEndsAt = Date.now() + TURN_MS;
  clearTimeout(room.turnTimer);
  const turnAtStart = room.turn;
  room.turnTimer = setTimeout(() => {
    if (room.phase === 'playing' && !room.busy && room.turn === turnAtStart) {
      log(room, `${room.players[turnAtStart].name} süreyi doldurdu — silah kendine patladı!`);
      shoot(room, turnAtStart, 'self', true);
    }
  }, TURN_MS);
  broadcast(room);
}

function shoot(room, pi, target, forced = false) {
  if (room.phase !== 'playing' || room.busy || room.turn !== pi) return;
  clearTimeout(room.turnTimer);
  const opp = 1 - pi;
  const bullet = room.chambers[room.idx];
  const live = bullet === 'live';
  room.idx++;
  let dmg = live ? (room.barut ? 2 : 1) : 0;
  room.barut = false;

  let victim = target === 'self' ? pi : opp;
  let reflected = false;
  if (live && victim === opp && room.mirror[opp]) {
    room.mirror[opp] = false;
    if (Math.random() < 0.5) { victim = pi; reflected = true; }
    else log(room, `Ayna kırıldı ama mermi sekmedi! (${room.players[opp].name})`);
  }
  room.hp[victim] = Math.max(0, room.hp[victim] - dmg);

  const sName = room.players[pi].name, vName = room.players[victim].name;
  if (reflected) log(room, `🪞 Mermi aynadan sekti! ${sName} kendini vurdu (-${dmg}).`);
  else if (live) log(room, `💥 ${sName} ${victim === pi ? 'kendine' : 'rakibine'} sıktı: DOLU! (-${dmg})`);
  else log(room, `${sName} ${target === 'self' ? 'kendine' : 'rakibine'} sıktı: boş. *tık*`);

  fx(room, { type: 'shot', shooter: pi, target: target === 'self' ? pi : opp, victim, live, dmg, reflected, forced });
  room.busy = true;
  room.turnEndsAt = null;

  // Sıra kimde? Kendine boş sıkan sırayı korur.
  if (!(target === 'self' && !live)) room.turn = opp;
  broadcast(room);

  later(room, SHOT_DELAY, () => {
    if (room.hp[victim] <= 0) return endRound(room, 1 - victim);
    if (room.idx >= room.chambers.length) return reload(room);
    startTurn(room);
  });
}

function endRound(room, winner) {
  clearTimers(room);
  room.wins[winner]++;
  room.nextStarter = 1 - winner; // kaybeden başlar
  log(room, `🏆 ${room.players[winner].name} bu eli kazandı! (${room.wins[0]} - ${room.wins[1]})`);
  if (room.wins[winner] >= WINS_NEEDED) {
    room.phase = 'matchEnd';
    room.winner = winner;
    log(room, `👑 ${room.players[winner].name} DÜELLOYU KAZANDI!`);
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
  const opp = 1 - pi;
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
      room.known = [{}, {}];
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
      log(room, `🃏 ${me} bir fal kartı çekti...`);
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
      if (room.items[opp].length === 0) return err('Rakibin çalınacak eşyası yok.');
      inv.splice(slot, 1);
      const k = rand(0, room.items[opp].length - 1);
      const stolen = room.items[opp].splice(k, 1)[0];
      inv.push(stolen);
      log(room, `🪝 ${me} rakibinden ${ITEMS[stolen].icon} ${ITEMS[stolen].name} çaldı!`);
      break;
    }
  }
  fx(room, { type: 'item', player: pi, item: key });
  broadcast(room);
}

// ---------------- Durum gönderimi (her oyuncu sadece kendi bilgisini görür) ----------------
function view(room, pi) {
  const remaining = room.chambers ? room.chambers.length - room.idx : 0;
  const rest = room.chambers ? room.chambers.slice(room.idx) : [];
  const knownRel = rest.map((_, r) => (room.known && room.known[pi] ? room.known[pi][room.idx + r] || null : null));
  const spent = room.chambers ? room.chambers.slice(0, room.idx) : [];
  return {
    mode: "duel",
    code: room.code,
    phase: room.phase,
    you: pi,
    players: room.players.map(p => p ? { name: p.name, connected: !!p.socketId, rematch: !!p.rematch } : null),
    round: room.round || 0,
    wins: room.wins || [0, 0],
    hp: room.hp || [0, 0],
    maxHp: room.maxHp || 0,
    turn: room.turn,
    busy: !!room.busy,
    items: room.items || [[], []],
    mirror: room.mirror || [false, false],
    barut: !!room.barut,
    total: room.chambers ? room.chambers.length : 0,
    remaining,
    liveLeft: rest.filter(b => b === 'live').length,
    blankLeft: rest.filter(b => b === 'blank').length,
    spent,
    known: knownRel,
    turnLeft: room.turnEndsAt ? Math.max(0, room.turnEndsAt - Date.now()) : null,
    turnMs: TURN_MS,
    winner: room.winner,
    log: room.log.slice(-14),
  };
}

// Oyun sırasında biri ayrılırsa kalan hükmen kazanır
function onLeave(room, pi) {
  if (room.phase !== 'playing' && room.phase !== 'roundEnd') return;
  clearTimers(room);
  const other = 1 - pi;
  room.phase = 'matchEnd';
  room.winner = other;
  room.wins[other] = WINS_NEEDED;
  fx(room, { type: 'matchEnd', winner: other, forfeit: true });
}

module.exports = {
  key: 'duel', name: 'Düello', seats: 2, minPlayers: 2, autoStart: true,
  ITEMS, startMatch, shoot, useItem, view, onLeave,
};
