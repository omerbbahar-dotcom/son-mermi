// Ortak yardımcılar: odalar, zamanlayıcılar, yayın
const C = module.exports;

C.io = null;            // server.js tarafından atanır
C.rooms = new Map();

C.rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
C.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
C.shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
C.clean = (s, n) => String(s || '').replace(/[<>]/g, '').trim().slice(0, n);

C.makeCode = () => {
  const chars = 'ABCDEFGHJKLMNPRSTUVYZ23456789';
  let c;
  do { c = Array.from({ length: 4 }, () => C.pick(chars)).join(''); } while (C.rooms.has(c));
  return c;
};

// Raund skoru: N raund oynanır, en çok kazanan şampiyon; eşitlikte uzatma raundu
C.MIN_ROUNDS = 1;
C.MAX_ROUNDS = 5;
C.matchWinner = (room) => {
  if (room.round < (room.rounds || 1)) return null;
  const best = Math.max(...room.wins);
  const leaders = room.wins.map((w, i) => (w === best && room.players[i].socketId ? i : -1)).filter(i => i >= 0);
  return leaders.length === 1 ? leaders[0] : null;
};
C.scoreText = (room) => room.players.map((p, i) => `${p.name} ${room.wins[i]}`).join(' • ');

C.log = (room, text) => {
  room.log.push({ t: Date.now(), text });
  if (room.log.length > 40) room.log.shift();
};
C.clearTimers = (room) => {
  clearTimeout(room.turnTimer); clearTimeout(room.flowTimer);
  room.turnTimer = room.flowTimer = null;
};
C.later = (room, ms, fn) => {
  clearTimeout(room.flowTimer);
  room.flowTimer = setTimeout(() => { room.flowTimer = null; if (C.rooms.has(room.code)) fn(); }, ms);
};
C.fx = (room, data) => C.io.to(room.code).emit('fx', data);
C.privateMsg = (room, pi, text, extra = {}) => {
  const p = room.players[pi];
  if (p && p.socketId) C.io.to(p.socketId).emit('fx', { type: 'private', text, ...extra });
};

// Lobi görünümü (oyun başlamadan önce)
C.lobbyView = (room, pi) => ({
  mode: room.mode.key,
  modeName: room.mode.name,
  code: room.code,
  phase: 'lobby',
  you: pi,
  isHost: room.players[pi] && room.players[pi].socketId === room.host,
  seats: room.mode.seats,
  minPlayers: room.mode.minPlayers,
  autoStart: room.mode.autoStart,
  rounds: room.rounds || 3,
  players: room.players.map(p => (p ? { name: p.name, host: p.socketId === room.host } : null)),
  log: room.log.slice(-14),
});

C.broadcast = (room) => {
  room.players.forEach((p, pi) => {
    if (!p || !p.socketId) return;
    const v = room.phase === 'lobby' ? C.lobbyView(room, pi) : room.mode.view(room, pi);
    C.io.to(p.socketId).emit('state', v);
  });
};
