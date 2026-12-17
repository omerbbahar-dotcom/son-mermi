// SON MERMİ — istemci
const socket = io();
const $ = (id) => document.getElementById(id);
let ITEMS = {};
let S = null;            // son durum
let prevItems = [[], []];
let turnEnd = 0;

// ---------------- Ses (WebAudio ile üretilir, dosya gerekmez) ----------------
let ac = null;
function audio() { if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)(); return ac; }
function noise(dur, freq, vol) {
  const a = audio(), n = a.sampleRate * dur, buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = a.createGain(); g.gain.value = vol;
  src.connect(f).connect(g).connect(a.destination); src.start();
}
function tone(freq, dur, type = 'square', vol = .08, when = 0) {
  const a = audio(), o = a.createOscillator(), g = a.createGain(), t = a.currentTime + when;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
}
const SFX = {
  bang() { noise(.9, 1800, 1.2); tone(60, .4, 'sine', .6); },
  click() { tone(2400, .03, 'square', .15); tone(900, .05, 'square', .08, .04); },
  cock() { tone(500, .04, 'square', .1); tone(1400, .03, 'square', .1, .08); },
  spin() { for (let i = 0; i < 10; i++) tone(1800, .02, 'square', .05, i * .06 + i * i * .004); },
  load() { for (let i = 0; i < 5; i++) tone(700 + i * 40, .05, 'triangle', .1, i * .12); },
  item() { tone(660, .08, 'triangle', .1); tone(990, .12, 'triangle', .08, .07); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, .3, 'triangle', .12, i * .12)); },
  lose() { [400, 300, 200].forEach((f, i) => tone(f, .4, 'sawtooth', .07, i * .2)); },
  tick() { tone(1200, .02, 'square', .04); },
};

// ---------------- Giriş ----------------
const params = new URLSearchParams(location.search);
$('nameInput').value = localStorage.getItem('sm_name') || '';
if (params.get('oda')) $('codeInput').value = params.get('oda').toUpperCase();
function myName() { const n = $('nameInput').value.trim(); localStorage.setItem('sm_name', n); return n; }
let selMode = localStorage.getItem('sm_mode') || 'duel';
document.querySelectorAll('.mode-btn').forEach(b => {
  b.classList.toggle('selected', b.dataset.mode === selMode);
  b.onclick = () => {
    selMode = b.dataset.mode; localStorage.setItem('sm_mode', selMode);
    document.querySelectorAll('.mode-btn').forEach(x => x.classList.toggle('selected', x === b));
  };
});
$('createBtn').onclick = () => { audio(); socket.emit('create', { name: myName(), mode: selMode }); };
$('startBtn').onclick = () => socket.emit('start');
$('joinBtn').onclick = () => { audio(); socket.emit('join', { name: myName(), code: $('codeInput').value }); };
$('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('joinBtn').click(); });
$('copyBtn').onclick = () => {
  const url = `${location.origin}/?oda=${S ? S.code : ''}`;
  navigator.clipboard.writeText(url).then(() => { $('copyBtn').textContent = 'Kopyalandı ✓'; setTimeout(() => $('copyBtn').textContent = 'Davet linkini kopyala', 1500); });
};

function show(id) { document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id)); }

let CARDS = {};
socket.on('defs', (d) => { ITEMS = d.items; CARDS = d.cards; window.ITEMS_DEF = d.items; });
window.getS = () => S;
socket.on('errorMsg', (m) => { $('lobbyErr').textContent = m; });
socket.on('joined', ({ code }) => { $('roomCode').textContent = code; show('waiting'); history.replaceState(null, '', `/?oda=${code}`); });
socket.on('disconnect', () => toast('Sunucu bağlantısı koptu', true));

// ---------------- Durum ----------------
socket.on('state', (st) => {
  S = st;
  if (st.phase === 'lobby') { renderLobby(); show('waiting'); hideOverlay(); return; }
  show('game');
  if (st.turnLeft != null) turnEnd = performance.now() + st.turnLeft; else turnEnd = 0;
  $('duelTable').classList.toggle('hidden', st.mode !== 'duel');
  $('bluffTable').classList.toggle('hidden', st.mode !== 'bluff');
  if (st.mode === 'bluff') renderBluff(); else render();
  if (window.Scene3D) try { Scene3D.update(S); } catch (e) { console.error(e); }
});

function renderLobby() {
  $('roomCode').textContent = S.code;
  $('waitMode').textContent = S.modeName;
  const n = S.players.filter(Boolean).length;
  $('waitTitle').textContent = S.autoStart ? 'Rakip bekleniyor...' : `Masada ${n}/${S.seats} oyuncu`;
  $('seatList').innerHTML = S.players.map((p, i) => p
    ? `<div>${p.host ? '👑 ' : ''}${esc(p.name)}${i === S.you ? ' (sen)' : ''}</div>`
    : '<div class="empty">boş sandalye</div>').join('');
  const rp = $('roundPick');
  rp.innerHTML = '';
  for (let n = 1; n <= 5; n++) {
    const b = document.createElement('button');
    b.textContent = n;
    b.className = n === S.rounds ? 'on' : '';
    b.disabled = !S.isHost;
    b.onclick = () => socket.emit('setRounds', n);
    rp.appendChild(b);
  }
  $('roundHint').textContent = (S.rounds === 1 ? 'Tek raund: masada son kalan kazanır.' : `${S.rounds} raund oynanır, en çok kazanan şampiyon.`)
    + (S.isHost ? '' : ' (Oda sahibi seçer)');
  $('startBtn').classList.toggle('hidden', S.autoStart || !S.isHost);
  $('startBtn').disabled = n < S.minPlayers;
  $('startHint').textContent = S.autoStart ? '' : S.isHost
    ? (n < S.minPlayers ? `Başlamak için en az ${S.minPlayers} oyuncu gerekli.` : 'Hazır olunca başlat.')
    : 'Oda sahibinin başlatması bekleniyor...';
}

function render() {
  const me = S.you, P = S.players;
  const myTurn = S.phase === 'playing' && S.turn === me;
  const iAlive = P[me] && P[me].alive;
  const canAct = myTurn && !S.busy && iAlive;
  const multi = P.length > 2;

  // Rakip panelleri
  const row = $('oppRow');
  row.innerHTML = '';
  P.forEach((p, i) => {
    if (i === me) return;
    const d = document.createElement('div');
    d.className = 'player-panel opp' + (!p.alive ? ' dead' : '') + (S.phase === 'playing' && S.turn === i && p.alive ? ' active' : '');
    d.innerHTML = `<div class="pinfo"><div class="pname">${!p.alive ? '💀 ' : ''}${esc(p.name)}${!p.connected ? ' 🔌' : ''}</div>
        <div class="wins">${pips(p.wins, S.rounds)}</div></div>
      <div class="hp">${p.alive ? hearts(p.hp, S.maxHp) : ''}</div>
      <div class="status">${p.mirror ? '🪞 Ayna hazır' : ''}</div>
      <div class="items"></div>`;
    renderItems(d.querySelector('.items'), p.items, prevItems[i] || [], false);
    row.appendChild(d);
  });

  // Benim panelim
  const mine = P[me];
  $('myName').textContent = mine.name + ' (sen)';
  $('myWins').innerHTML = pips(mine.wins, S.rounds);
  $('myHp').innerHTML = mine.alive ? hearts(mine.hp, S.maxHp) : '💀';
  $('myStatus').textContent = mine.mirror ? '🪞 Ayna hazır' : '';
  $('mePanel').classList.toggle('active', myTurn && iAlive);
  renderItems($('myItems'), mine.items, prevItems[me] || [], canAct);
  prevItems = P.map(p => p.items.slice());

  $('roundLabel').innerHTML = roundText() + `<br>${P.filter(p => p.alive).length} OYUNCU AYAKTA`;

  const tl = $('turnLabel');
  tl.textContent = S.phase !== 'playing' ? '' : !iAlive ? '💀 Elendin — masayı izliyorsun'
    : S.busy ? '...' : myTurn ? (multi ? 'SIRA SENDE — hedefini seç' : 'SIRA SENDE') : `${esc(P[S.turn].name)} düşünüyor...`;
  tl.classList.toggle('mine', canAct);
  $('shootSelf').disabled = !canAct;

  // Hedef düğmeleri: her canlı rakip için bir tane
  const tg = $('shootTargets');
  tg.innerHTML = '';
  P.forEach((p, i) => {
    if (i === me || !p.alive) return;
    const b = document.createElement('button');
    b.className = 'btn shoot opp';
    b.textContent = multi ? `🔫 ${p.name}` : 'Rakibe sık';
    b.disabled = !canAct;
    b.onclick = () => { SFX.cock(); socket.emit('shoot', i); lockButtons(); };
    tg.appendChild(b);
  });
  $('barutBadge').classList.toggle('hidden', !S.barut);

  renderCylinder();
  $('counts').innerHTML = `
    <div class="c"><span class="dot live"></span> ${S.liveLeft} dolu</div>
    <div class="c"><span class="dot blank"></span> ${S.blankLeft} boş</div>
    <div class="c" style="color:var(--dim)">${S.remaining}/${S.total} hazne</div>`;

  renderLog();
  if (S.phase === 'matchEnd') showMatchEnd();
}

const roundText = () => (S.round > S.rounds ? 'UZATMA RAUNDU' : `RAUND ${S.round}/${S.rounds}`);
const scoreHtml = () => S.players.map(p => `${esc(p.name)} <b>${p.wins}</b>`).join(' &nbsp;•&nbsp; ');
const pips = (n, max) => Array.from({ length: Math.max(1, max || 1) }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
const hearts = (hp, max) => Array.from({ length: max }, (_, i) => `<span class="${i < hp ? '' : 'lost'}">⚡</span>`).join('');
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function renderItems(el, items, prev, usable) {
  el.innerHTML = '';
  const prevCount = {};
  prev.forEach(k => (prevCount[k] = (prevCount[k] || 0) + 1));
  items.forEach((key, slot) => {
    const it = ITEMS[key] || { icon: '?', name: key, desc: '' };
    const d = document.createElement('div');
    d.className = 'item' + (usable ? ' usable' : '');
    if (prevCount[key]) prevCount[key]--; else d.classList.add('new');
    d.textContent = it.icon;
    d.onmouseenter = (e) => showTip(e, it);
    d.onmousemove = moveTip;
    d.onmouseleave = hideTip;
    if (usable) d.onclick = () => { hideTip(); socket.emit('useItem', slot); };
    el.appendChild(d);
  });
  if (items.length === 0) el.innerHTML = '<div class="item empty"></div>';
}

// ---------------- Silindir ----------------
let cylRot = 0;
function renderCylinder() {
  const svg = $('cylinder');
  const N = S.total || 6;
  const idx = S.total - S.remaining;
  const R = 62;
  let html = `<circle r="100" fill="#2b2b2e" stroke="#555" stroke-width="3"/>
              <circle r="92" fill="url(#steel)"/>
              <defs><radialGradient id="steel"><stop offset="0" stop-color="#4a4a50"/><stop offset="1" stop-color="#1f1f23"/></radialGradient></defs>
              <circle r="16" fill="#151517" stroke="#666" stroke-width="2"/>`;
  for (let k = 0; k < N; k++) {
    const ang = (k / N) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(ang) * R, y = Math.sin(ang) * R;
    let fill = '#0c0c0d', stroke = '#777', extra = '';
    if (k < idx) {
      // atılmış: içeriği herkes biliyor
      const t = S.spent[k];
      fill = '#050505'; stroke = '#333';
      extra = `<circle cx="${x}" cy="${y}" r="7" fill="${t === 'live' ? '#5a1513' : '#4a4740'}"/>`;
    } else {
      const kn = S.known[k - idx];
      if (kn === 'live') { fill = '#b3251f'; stroke = '#ff6b5e'; }
      else if (kn === 'blank') { fill = '#9a958a'; stroke = '#ddd'; }
      if (k === idx) stroke = '#e0b04a';
      if (kn) extra = `<text x="${x}" y="${y + 6}" text-anchor="middle" font-size="18" fill="#fff" font-weight="bold">${kn === 'live' ? '!' : '○'}</text>`;
      else extra = `<text x="${x}" y="${y + 6}" text-anchor="middle" font-size="16" fill="#555">?</text>`;
    }
    html += `<circle cx="${x}" cy="${y}" r="20" fill="${fill}" stroke="${stroke}" stroke-width="${k === idx ? 4 : 2}"/>${extra}`;
  }
  svg.innerHTML = html;
  // geçerli hazne en üstte (iğnenin altında) olsun
  cylRot = -(idx / N) * 360;
  svg.style.transform = `rotate(${cylRot}deg)`;
}

// ---------------- Eylemler ----------------
$('shootSelf').onclick = () => { SFX.cock(); socket.emit('shoot', S.you); lockButtons(); };
function lockButtons() { document.querySelectorAll('#duelTable .btn.shoot').forEach(b => (b.disabled = true)); }
document.addEventListener('keydown', (e) => {
  if (document.activeElement.tagName === 'INPUT' || !S || S.phase !== 'playing' || S.mode !== 'duel') return;
  if (e.key === '1') $('shootSelf').click();
  if (e.key === '2') { const t = document.querySelector('#shootTargets .btn'); if (t) t.click(); }
});

// ---------------- Efektler ----------------
socket.on('fx', (f) => {
  if (!S && f.type !== 'private') return;
  if (window.Scene3D) try { Scene3D.fx(f, S); } catch (e) { console.error(e); }
  const me = S ? S.you : 0;
  switch (f.type) {
    case 'shot': {
      setTimeout(() => {
        if (f.live) {
          SFX.bang();
          flash(f.victim === me ? 'hit' : 'white');
          if (f.victim === me) shake();
          bigText(f.reflected ? 'SEKTİ!' : (f.dmg > 1 ? 'GÜM! x2' : 'GÜM!'), 'live');
          if (f.died) setTimeout(() => toast(f.victim === me ? '💀 Masadan düştün!' : `💀 ${S.players[f.victim].name} masadan düştü!`), 700);
        } else {
          SFX.click();
          bigText('tık', 'blank');
        }
      }, 600);
      break;
    }
    case 'load': {
      SFX.load();
      const shells = [...Array(f.live).fill('live'), ...Array(f.blank).fill('blank')];
      const given = f.given[me].map(k => (ITEMS[k] ? ITEMS[k].icon : '?')).join(' ');
      overlay(`<h2>SİLAH DOLDURULUYOR</h2>
        <div class="shells">${shells.map((s, i) => `<div class="shell ${s}" style="animation-delay:${i * .12}s"></div>`).join('')}</div>
        <div class="sub"><b style="color:var(--red2)">${f.live} dolu</b> &nbsp;•&nbsp; <b>${f.blank} boş</b></div>
        ${given ? `<div class="sub">Yeni eşyaların:</div><div class="given">${given}</div>` : ''}`, 2900);
      setTimeout(SFX.spin, 2200);
      break;
    }
    case 'item':
      if (f.item === 'silindir') SFX.spin(); else SFX.item();
      if (f.player !== me) toast(`${ITEMS[f.item].icon} ${ITEMS[f.item].name}`);
      break;
    case 'private':
      toast(f.text, f.error);
      if (!f.error) SFX.item();
      break;
    case 'roundEnd': {
      const won = f.winner === me;
      setTimeout(() => {
        won ? SFX.win() : SFX.lose();
        overlay(`<h2 style="color:${won ? 'var(--gold)' : 'var(--red2)'}">${won ? 'RAUNDU KAZANDIN' : `RAUNDU ${esc(S.players[f.winner].name).toUpperCase()} ALDI`}</h2>
          <div class="sub">${scoreHtml()}</div><div class="sub">Sıradaki raund hazırlanıyor...</div>`, 3000);
      }, 1200);
      break;
    }
    case 'matchEnd':
      setTimeout(() => (f.winner === me ? SFX.win() : SFX.lose()), f.forfeit ? 0 : 1200);
      break;
    default:
      bluffFx(f, me);
  }
});

function showMatchEnd() {
  const won = S.winner === S.you;
  const winner = S.winner != null ? S.players[S.winner] : null;
  const others = S.players.filter((p, i) => i !== S.you && p.connected);
  const iAsked = S.players[S.you].rematch;
  const waiting = S.players.filter(p => p.connected && p.rematch).length;
  const total = S.players.filter(p => p.connected).length;
  const html = `<h2 style="color:${won ? 'var(--gold)' : 'var(--red2)'}">${won ? '👑 RULETİ KAZANDIN' : '💀 KAYBETTİN'}</h2>
    <div class="sub">${winner ? `Kazanan: <b>${esc(winner.name)}</b>` : ''}${S.rounds > 1 ? '<br>' + scoreHtml() : ''}</div>
    ${others.length ? `<button class="btn big" id="rematchBtn" ${iAsked ? 'disabled' : ''}>${iAsked ? `Diğerleri bekleniyor (${waiting}/${total})` : `Rövanş (${waiting}/${total})`}</button>`
      : '<div class="sub">Herkes ayrıldı. Oda lobiye dönüyor...</div>'}
    <button class="btn" onclick="location.href='/'">Ana menü</button>`;
  setTimeout(() => {
    if (S.phase !== 'matchEnd') return;
    overlay(html);
    const b = $('rematchBtn');
    if (b) b.onclick = () => socket.emit('rematch');
  }, $('rematchBtn') ? 0 : $('overlay').classList.contains('hidden') ? 1400 : 0);
}

let overlayTimer;
function overlay(html, ms) {
  clearTimeout(overlayTimer);
  $('overlayBox').innerHTML = html;
  $('overlay').classList.remove('hidden');
  if (ms) overlayTimer = setTimeout(hideOverlay, ms);
}
function hideOverlay() { $('overlay').classList.add('hidden'); }

function flash(kind) {
  const f = $('flash');
  f.className = ''; void f.offsetWidth;
  f.className = kind === 'hit' ? 'hit' : 'hit white';
}
function shake() { const t = document.querySelector('.table:not(.hidden)'); t.classList.remove('shake'); void t.offsetWidth; t.classList.add('shake'); }
function bigText(text, cls) {
  const d = document.createElement('div');
  d.className = 'shot-text ' + cls; d.textContent = text;
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 1700);
}
let toastTimer;
function toast(text, err) {
  const t = $('toast');
  t.textContent = text; t.className = 'toast' + (err ? ' error' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
}
function showTip(e, it) { const t = $('tooltip'); t.innerHTML = `<b>${it.icon} ${it.name}</b>${it.desc}`; t.classList.remove('hidden'); moveTip(e); }
function moveTip(e) { const t = $('tooltip'); t.style.left = Math.min(e.clientX + 14, innerWidth - 260) + 'px'; t.style.top = (e.clientY - t.offsetHeight - 10) + 'px'; }
function hideTip() { $('tooltip').classList.add('hidden'); }

// ---------------- Süre çubuğu ----------------
let lastSec = 0;
(function loop() {
  const bar = S && S.mode === 'bluff' ? $('bTimerBar') : $('timerBar');
  if (S && turnEnd && S.phase === 'playing' && !S.busy) {
    const left = Math.max(0, turnEnd - performance.now());
    bar.style.width = (left / S.turnMs * 100) + '%';
    bar.classList.toggle('low', left < 8000);
    const sec = Math.ceil(left / 1000);
    if (sec !== lastSec && sec <= 5 && sec > 0 && S.turn === S.you) SFX.tick();
    lastSec = sec;
  } else bar.style.width = '0';
  requestAnimationFrame(loop);
})();

// ---------------- Sohbet ----------------
$('chatForm').onsubmit = (e) => {
  e.preventDefault();
  const v = $('chatInput').value.trim();
  if (v) socket.emit('chat', v);
  $('chatInput').value = '';
};
socket.on('chat', ({ from, name, msg }) => {
  const d = document.createElement('div');
  if (S && from !== S.you) d.className = 'them';
  d.innerHTML = `<b>${esc(name)}:</b> ${esc(msg)}`;
  $('chatMsgs').appendChild(d);
  $('chatMsgs').scrollTop = 1e9;
});

// =====================================================================
// ÜFÜRME ŞOV
// =====================================================================
function renderLog() {
  $('log').innerHTML = S.log.map(l => `<div>${esc(l.text)}</div>`).join('');
  $('log').scrollTop = 1e9;
}
// İskambil kartı: card = { r: 'A'|'K'|'Q'|'J'|'JK', s: '♠'|'♥'|'♦'|'♣' } ya da sadece rütbe (masa kartı)
const cardHtml = (card, extra = '') => {
  const r = typeof card === 'string' ? card : card.r;
  const s = typeof card === 'string' ? '' : card.s;
  const def = CARDS[r] || { name: '?', letter: '?' };
  if (def.wild) return `<div class="card pc joker ${extra}"><div class="corner">★</div><div class="rank">🃏</div><small>JOKER</small><div class="corner br">★</div></div>`;
  const red = s === '♥' || s === '♦';
  const color = s ? (red ? 'red' : 'black') : 'table';
  const suit = s || '♠♥♦♣';
  return `<div class="card pc ${color} ${extra}">
    <div class="corner">${def.letter}<br>${s}</div>
    <div class="rank">${def.letter}</div><div class="suit"${s ? '' : ' style="font-size:16px;letter-spacing:2px"'}>${suit}</div>
    <small>${esc(def.name.toUpperCase())}</small>
    <div class="corner br">${def.letter}<br>${s}</div></div>`;
};

let selected = new Set();
let lastHandSig = '';
SFX.card = () => { noise(.08, 4000, .25); };

function renderBluff() {
  const me = S.you, P = S.players;
  const myTurn = S.phase === 'playing' && S.turn === me;
  const canAct = myTurn && !S.busy;
  const iAlive = P[me] && P[me].alive;

  // Oyuncu koltukları
  $('bSeats').innerHTML = P.map((p, i) => {
    const chance = Math.round(100 / (S.chambers - p.pulls));
    const meter = Array.from({ length: S.chambers }, (_, k) => `<i class="${k < p.pulls ? 'used' : ''}"></i>`).join('');
    const cls = ['seat', i === me ? 'me' : '', !p.alive ? 'dead' : '', S.phase === 'playing' && S.turn === i && p.alive ? 'active' : ''].join(' ');
    return `<div class="${cls}" id="seat${i}">
      <div class="sname">${!p.alive ? '💀 ' : ''}${esc(p.name)}${i === me ? ' (sen)' : ''}${!p.connected ? ' 🔌' : ''}</div>
      <div class="scards">${p.alive ? Array.from({ length: p.cards }, () => '<div class="mini-card"></div>').join('') : ''}</div>
      <div class="gun-meter" title="Çekilen tetik sayısı">${meter}</div>
      <div class="chance ${chance >= 50 ? 'hot' : ''}">${p.alive ? `sıradaki tetik: %${chance}` : 'öldü'}</div>
      ${S.rounds > 1 ? `<div class="swins">${pips(p.wins, S.rounds)}</div>` : ''}
    </div>`;
  }).join('');

  $('bRoundLabel').textContent = [S.rounds > 1 ? roundText() : '', S.table ? 'MASA KARTI: ' + CARDS[S.table].name.toUpperCase() : ''].filter(Boolean).join('   •   ');

  // Masa kartı & ortadaki kartlar
  $('bTableCard').outerHTML = S.table
    ? cardHtml(S.table, 'big').replace('class="card', 'id="bTableCard" class="card')
    : '<div class="card big back" id="bTableCard"></div>';
  $('bPile').innerHTML = Array.from({ length: Math.min(S.pile, 12) }, (_, i) =>
    `<div class="card back" style="left:${30 + ((i * 37) % 30)}px;top:${10 + ((i * 17) % 20)}px;transform:rotate(${((i * 53) % 50) - 25}deg)"></div>`).join('');
  $('bLastPlay').innerHTML = S.lastPlay
    ? `<b>${esc(P[S.lastPlay.player].name)}</b>: "${S.lastPlay.count} ${CARDS[S.table].name}"` : '';

  // El
  const sig = S.hand.map(c => c.r + c.s).join(',') + '|' + S.pile;
  if (sig !== lastHandSig) { selected.clear(); lastHandSig = sig; }
  const hand = $('bHand');
  hand.classList.toggle('locked', !canAct || S.forcedCall);
  hand.innerHTML = S.hand.map((k, i) => cardHtml(k, selected.has(i) ? 'sel' : '').replace('<div class="card', `<div data-i="${i}" class="card`)).join('')
    || `<div class="hint">${iAlive ? 'Elinde kart kalmadı.' : ''}</div>`;
  hand.querySelectorAll('.card').forEach(el => {
    el.onclick = () => {
      if (!canAct || S.forcedCall) return;
      const i = Number(el.dataset.i);
      if (selected.has(i)) selected.delete(i);
      else if (selected.size < 3) selected.add(i);
      else return toast('En fazla 3 kart atabilirsin.', true);
      SFX.card();
      renderBluff();
    };
  });

  // Etiket ve düğmeler
  const tl = $('bTurnLabel');
  tl.textContent = S.phase !== 'playing' ? '' : !iAlive ? '💀 Öldün — masayı izliyorsun'
    : S.busy ? '...' : myTurn ? (S.forcedCall ? 'Kimsede kart kalmadı — "YALAN!" demek zorundasın' : 'SIRA SENDE — kart at ya da "YALAN!" de')
    : `${esc(P[S.turn].name)} düşünüyor...`;
  tl.classList.toggle('mine', myTurn && iAlive);
  $('bPlay').disabled = !canAct || S.forcedCall || selected.size === 0;
  $('bPlay').textContent = selected.size ? `${selected.size} kart at: "${selected.size} ${S.table ? CARDS[S.table].name : ''}"` : 'Kart seç';
  $('bCall').disabled = !canAct || !S.canCall;
  const mine = P[me];
  $('bMyGun').textContent = mine && mine.alive ? `🔫 Tabancan: ${mine.pulls}/${S.chambers} tetik çekildi • sıradaki %${Math.round(100 / (S.chambers - mine.pulls))}` : '';

  renderLog();
  if (S.phase === 'matchEnd') showBluffEnd();
}

$('bPlay').onclick = () => {
  if (!selected.size) return;
  socket.emit('playCards', [...selected]);
  selected.clear();
  $('bPlay').disabled = $('bCall').disabled = true;
};
$('bCall').onclick = () => { socket.emit('callLiar'); $('bPlay').disabled = $('bCall').disabled = true; };

function seatShake(i) { const el = $('seat' + i); if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

function bluffFx(f, me) {
  const P = S ? S.players : [];
  const nm = (i) => (P[i] ? esc(P[i].name) : '?');
  switch (f.type) {
    case 'roundStart':
      toast(f.round > f.rounds ? 'UZATMA RAUNDU!' : `RAUND ${f.round}/${f.rounds}`);
      break;
    case 'deal':
      SFX.load();
      overlay(`<h2>YENİ EL</h2><div class="sub">Masa kartı</div>${cardHtml(f.table, 'big')}
        <div class="sub">Sadece <b>${CARDS[f.table].name}</b> ve 🃏 Joker doğru sayılır. Gerisi üfürük!</div>`, 2300);
      break;
    case 'play':
      for (let k = 0; k < f.count; k++) setTimeout(SFX.card, k * 110);
      break;
    case 'reveal': {
      SFX.cock();
      bigText('YALAN!', 'live');
      setTimeout(() => {
        const cards = f.cards.map((c, i) => cardHtml(c, (c.r === S.table || CARDS[c.r].wild) ? 'good' : 'bad')
          .replace('class="card', `style="animation-delay:${i * .25}s" class="card`)).join('');
        overlay(`<h2>${nm(f.caller)}: "YALAN!"</h2>
          <div class="sub">${nm(f.accused)} kartlarını açıyor...</div>
          <div class="reveal-cards">${cards}</div>
          <h2 style="font-size:26px;color:${f.truthful ? '#6ad08a' : 'var(--red2)'}">${f.truthful ? 'DOĞRU SÖYLÜYORDU!' : 'ÜFÜRÜK YAKALANDI!'}</h2>
          <div class="sub"><b>${nm(f.loser)}</b> tetiği çekecek.</div>`, 2400);
      }, 700);
      break;
    }
    case 'trigger': {
      overlay(`<h2 style="font-size:28px">🎯 ${nm(f.player)}</h2>
        <div class="sub">Ölme ihtimali: <b style="color:var(--red2)">%${f.chance}</b></div>`);
      setTimeout(() => {
        if (f.live) {
          SFX.bang();
          flash(f.player === me ? 'hit' : 'white');
          shake();
          bigText('GÜM!', 'live');
          overlay(`<div class="trigger-gun">💀</div><h2 style="color:var(--red2)">${f.player === me ? 'ÖLDÜN' : nm(f.player) + ' ÖLDÜ'}</h2>`, 1500);
        } else {
          SFX.click();
          bigText('tık', 'blank');
          seatShake(f.player);
          overlay(`<div class="trigger-gun">😮‍💨</div><h2>${f.player === me ? 'KURTULDUN' : nm(f.player) + ' KURTULDU'}</h2>`, 1400);
        }
      }, 1100);
      break;
    }
  }
}

function showBluffEnd() {
  const won = S.winner === S.you;
  const winner = S.winner != null ? S.players[S.winner] : null;
  const others = S.players.filter((p, i) => i !== S.you && p.connected);
  const iAsked = S.players[S.you].rematch;
  const waiting = S.players.filter(p => p.connected && p.rematch).length;
  const total = S.players.filter(p => p.connected).length;
  const html = `<h2 style="color:${won ? 'var(--gold)' : 'var(--red2)'}">${won ? '👑 ŞAMPİYON SENSİN' : '💀 KAYBETTİN'}</h2>
    <div class="sub">${winner ? `Kazanan: <b>${esc(winner.name)}</b>` : ''}${S.rounds > 1 ? '<br>' + scoreHtml() : ''}</div>
    ${others.length ? `<button class="btn big" id="rematchBtn" ${iAsked ? 'disabled' : ''}>${iAsked ? `Diğerleri bekleniyor (${waiting}/${total})` : `Tekrar oyna (${waiting}/${total})`}</button>`
      : '<div class="sub">Herkes ayrıldı. Oda lobiye dönüyor...</div>'}
    <button class="btn" onclick="location.href='/'">Ana menü</button>`;
  setTimeout(() => {
    if (S.phase !== 'matchEnd') return;
    overlay(html);
    const b = $('rematchBtn');
    if (b) b.onclick = () => socket.emit('rematch');
  }, $('rematchBtn') ? 0 : $('overlay').classList.contains('hidden') ? 1200 : 2600);
}
