// SON MERMİ — sunucu: bağlantılar, odalar, lobi. Oyun kuralları lib/ altındaki modlarda.
const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const C = require('./lib/common');
const duel = require('./lib/duel');
const bluff = require('./lib/bluff');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
C.io = io;
app.use(express.static(path.join(__dirname, 'public')));
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules', 'three', 'build'), { maxAge: '7d' }));
app.get('/health', (_req, res) => res.json({ ok: true, rooms: C.rooms.size }));
const PORT = process.env.PORT || 3000;

const MODES = { duel, bluff };
const { rooms, clean, log, clearTimers, broadcast } = C;

function backToLobby(room) {
  clearTimers(room);
  room.phase = 'lobby';
  const stay = room.players.filter(p => p && p.socketId);
  stay.forEach(p => (p.rematch = false));
  room.players = Array.from({ length: room.mode.seats }, (_, i) => stay[i] || null);
  if (!stay.some(p => p.socketId === room.host) && stay[0]) room.host = stay[0].socketId;
  room.b = null; room.chambers = null; room.hp = null; room.items = null; room.round = 0; room.wins = [0, 0];
  log(room, 'Oda lobiye döndü. Yeni oyuncular katılabilir.');
  broadcast(room);
}

io.on('connection', (socket) => {
  socket.emit('defs', { items: duel.ITEMS, cards: bluff.CARDS });
  let room = null;
  const seat = () => (room ? room.players.findIndex(p => p && p.socketId === socket.id) : -1);

  function join(r, name) {
    room = r;
    const pi = r.players.findIndex(p => !p);
    r.players[pi] = { name, socketId: socket.id, rematch: false };
    socket.join(r.code);
    socket.emit('joined', { code: r.code });
  }

  socket.on('create', ({ name, mode }) => {
    if (room) return;
    const M = MODES[mode] || duel;
    name = clean(name, 16) || 'Yabancı';
    const r = { code: C.makeCode(), mode: M, players: Array(M.seats).fill(null), phase: 'lobby', log: [], host: socket.id, rounds: 3 };
    rooms.set(r.code, r);
    join(r, name);
    log(r, `${name} ${M.name} odasını kurdu.`);
    broadcast(r);
  });

  socket.on('join', ({ name, code }) => {
    if (room) return;
    name = clean(name, 16) || 'Yabancı';
    code = clean(code, 4).toUpperCase();
    const r = rooms.get(code);
    if (!r) return socket.emit('errorMsg', 'Böyle bir oda yok.');
    if (r.phase !== 'lobby') return socket.emit('errorMsg', 'Bu odada oyun zaten başlamış.');
    if (r.players.every(p => p)) return socket.emit('errorMsg', 'Oda dolu.');
    while (r.players.some(p => p && p.name === name)) name += '²';
    join(r, name);
    log(r, `${name} masaya oturdu.`);
    if (r.mode.autoStart && r.players.every(p => p)) r.mode.startMatch(r);
    else broadcast(r);
  });

  socket.on('start', () => {
    if (!room || room.phase !== 'lobby' || room.host !== socket.id) return;
    const n = room.players.filter(Boolean).length;
    if (n < room.mode.minPlayers) return socket.emit('fx', { type: 'private', text: `En az ${room.mode.minPlayers} oyuncu gerekli.`, error: true });
    room.mode.startMatch(room);
  });

  socket.on('setRounds', (n) => {
    if (!room || room.phase !== 'lobby' || room.host !== socket.id) return;
    n = Number(n);
    if (!Number.isInteger(n) || n < C.MIN_ROUNDS || n > C.MAX_ROUNDS) return;
    room.rounds = n;
    log(room, `Raund sayısı: ${n}`);
    broadcast(room);
  });

  // Rulet eylemleri
  socket.on('shoot', (target) => { if (room && room.mode === duel && Number.isInteger(target)) duel.shoot(room, seat(), target); });
  socket.on('useItem', (slot) => { if (room && room.mode === duel) duel.useItem(room, seat(), Number(slot)); });
  // Blöf eylemleri
  socket.on('playCards', (idxs) => { if (room && room.mode === bluff) bluff.play(room, seat(), idxs); });
  socket.on('callLiar', () => { if (room && room.mode === bluff) bluff.call(room, seat()); });

  // ---- Sesli sohbet (WebRTC): ses oyuncular arasında doğrudan akar, sunucu yalnızca bağlantıyı kurar
  const voiceName = () => { const pi = seat(); return pi >= 0 ? room.players[pi].name : '?'; };
  function voiceLeave() {
    if (!room || !room.voice || !room.voice.has(socket.id)) return;
    room.voice.delete(socket.id);
    socket.to(room.code).emit('voice:left', { id: socket.id });
  }
  socket.on('voice:join', () => {
    if (!room || seat() < 0) return;
    room.voice = room.voice || new Map();
    if (room.voice.has(socket.id)) return;
    const peers = [...room.voice].map(([id, v]) => ({ id, name: v.name }));
    room.voice.set(socket.id, { name: voiceName() });
    socket.emit('voice:peers', peers);           // yeni gelen, mevcut herkese teklif gönderir
    socket.to(room.code).emit('voice:new', { id: socket.id, name: voiceName() });
  });
  socket.on('voice:leave', voiceLeave);
  socket.on('voice:signal', ({ to, data } = {}) => {
    if (!room || !room.voice || !room.voice.has(socket.id) || !room.voice.has(to)) return;
    if (JSON.stringify(data || '').length > 20000) return;
    io.to(to).emit('voice:signal', { from: socket.id, name: voiceName(), data });
  });
  socket.on('voice:mute', (muted) => {
    if (!room || !room.voice || !room.voice.has(socket.id)) return;
    socket.to(room.code).emit('voice:mute', { id: socket.id, muted: !!muted });
  });

  socket.on('rematch', () => {
    if (!room || room.phase !== 'matchEnd') return;
    const pi = seat();
    if (pi < 0) return;
    room.players[pi].rematch = true;
    const connected = room.players.filter(p => p && p.socketId);
    if (connected.length >= room.mode.minPlayers && connected.every(p => p.rematch)) {
      log(room, '— RÖVANŞ! —');
      room.mode.startMatch(room);
    } else broadcast(room);
  });

  socket.on('disconnect', () => {
    if (!room) return;
    voiceLeave();
    const r = room;
    const pi = seat();
    if (pi < 0) return;
    const name = r.players[pi].name;
    if (r.phase === 'lobby') r.players[pi] = null;
    else { r.players[pi].socketId = null; r.players[pi].left = true; }
    const connected = r.players.filter(p => p && p.socketId);
    if (connected.length === 0) { clearTimers(r); rooms.delete(r.code); return; }
    if (r.host === socket.id) r.host = connected[0].socketId;
    log(r, `${name} masadan kaçtı!`);
    r.mode.onLeave(r, pi);
    broadcast(r);
    if (r.phase === 'matchEnd') {
      setTimeout(() => {
        if (!rooms.has(r.code) || r.phase !== 'matchEnd') return;
        if (r.players.filter(p => p && p.socketId).length < r.mode.minPlayers) backToLobby(r);
        else if (r.players.filter(p => p && p.socketId).every(p => p.rematch)) r.mode.startMatch(r);
      }, 4000);
    }
  });
});

server.listen(PORT, () => console.log(`SON MERMİ çalışıyor: http://localhost:${PORT}`));
