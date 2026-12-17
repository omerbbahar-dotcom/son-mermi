// SON MERMİ — oyun içi sesli sohbet (WebRTC, oyuncular arası doğrudan bağlantı)
// Sunucu sadece bağlantı mesajlarını iletir (voice:*). Ses sunucudan geçmez.
(() => {
  const el = (id) => document.getElementById(id);
  const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };

  let local = null;           // mikrofon akışı
  let muted = false;
  const peers = new Map();    // id -> { pc, name, audio, level, muted }
  let actx = null;
  const meters = new Map();   // id ('me' dahil) -> analyser

  function ctx() {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  function meter(id, stream) {
    try {
      const src = ctx().createMediaStreamSource(stream);
      const an = actx.createAnalyser(); an.fftSize = 512;
      src.connect(an);
      meters.set(id, { an, buf: new Uint8Array(an.fftSize), talking: false });
    } catch (e) { /* ölçüm olmadan da ses çalışır */ }
  }

  function newPeer(id, name, initiator) {
    if (peers.has(id)) return peers.get(id);
    const pc = new RTCPeerConnection(ICE);
    const p = { pc, name, audio: new Audio(), muted: false, makingOffer: false, polite: !initiator };
    p.audio.autoplay = true;
    peers.set(id, p);
    local.getTracks().forEach(t => pc.addTrack(t, local));
    pc.onicecandidate = (e) => { if (e.candidate) socket.emit('voice:signal', { to: id, data: { candidate: e.candidate } }); };
    pc.ontrack = (e) => {
      const stream = e.streams[0] || new MediaStream([e.track]);
      p.audio.srcObject = stream;
      p.audio.play().catch(() => {});
      meter(id, stream);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') { pc.restartIce && pc.restartIce(); }
      renderList();
    };
    pc.onnegotiationneeded = async () => {
      if (!initiator) return;
      try { p.makingOffer = true; await pc.setLocalDescription(); socket.emit('voice:signal', { to: id, data: { sdp: pc.localDescription } }); }
      catch (e) { console.warn('ses teklifi', e); }
      finally { p.makingOffer = false; }
    };
    renderList();
    return p;
  }
  function dropPeer(id) {
    const p = peers.get(id); if (!p) return;
    try { p.pc.close(); } catch (e) {}
    p.audio.srcObject = null;
    peers.delete(id); meters.delete(id);
    renderList();
  }

  async function join() {
    if (local) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { hint('Bu tarayıcı mikrofonu desteklemiyor (https gerekir).', true); return; }
    el('voiceJoin').disabled = true;
    try {
      local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    } catch (e) {
      el('voiceJoin').disabled = false;
      hint(e && e.name === 'NotAllowedError' ? 'Mikrofon izni verilmedi. Adres çubuğundaki kilit simgesinden izin verebilirsin.' : 'Mikrofon bulunamadı ya da açılamadı.', true);
      return;
    }
    ctx(); meter('me', local);
    muted = false; applyMute();
    socket.emit('voice:join');
    hint('Bağlandın. Konuşurken adın yeşil yanar. M tuşu: sustur / aç.');
    renderButtons(); renderList();
  }
  function leave(silent) {
    if (!local) return;
    if (!silent) socket.emit('voice:leave');
    [...peers.keys()].forEach(dropPeer);
    local.getTracks().forEach(t => t.stop());
    local = null; meters.delete('me');
    hint('Mikrofon izni istenir. Ses doğrudan oyuncular arasında gider.');
    renderButtons(); renderList();
  }
  function applyMute() {
    if (local) local.getAudioTracks().forEach(t => (t.enabled = !muted));
    socket.emit('voice:mute', muted);
    renderButtons(); renderList();
  }
  function hint(t, warn) { if (warn) el('voiceLobbyInfo').textContent = '⚠️ ' + t; const h = el('voiceHint'); h.textContent = t; h.style.color = warn ? '#ff8a7a' : ''; h.style.opacity = warn ? 1 : ''; }

  // ---- sinyal mesajları
  socket.on('voice:peers', (list) => { if (local) list.forEach(({ id, name }) => newPeer(id, name, true)); });
  socket.on('voice:new', ({ id, name }) => { if (local) newPeer(id, name, false); });
  socket.on('voice:left', ({ id }) => dropPeer(id));
  socket.on('voice:mute', ({ id, muted: m }) => { const p = peers.get(id); if (p) { p.muted = m; renderList(); } });
  socket.on('voice:signal', async ({ from, name, data }) => {
    if (!local) return;
    const p = peers.get(from) || newPeer(from, name, false);
    const pc = p.pc;
    try {
      if (data.sdp) {
        const collision = data.sdp.type === 'offer' && (p.makingOffer || pc.signalingState !== 'stable');
        if (collision && !p.polite) return;
        await pc.setRemoteDescription(data.sdp);
        if (data.sdp.type === 'offer') {
          await pc.setLocalDescription();
          socket.emit('voice:signal', { to: from, data: { sdp: pc.localDescription } });
        }
      } else if (data.candidate) {
        await pc.addIceCandidate(data.candidate).catch(() => {});
      }
    } catch (e) { console.warn('ses sinyali', e); }
  });
  // sunucu bağlantısı koparsa (oda gider) sesi de kapat
  socket.on('disconnect', () => leave(true));

  // ---- arayüz
  function renderButtons() {
    el('voiceJoin').classList.toggle('hidden', !!local);
    el('voiceJoin').disabled = false;
    el('voiceMute').classList.toggle('hidden', !local);
    el('voiceLeave').classList.toggle('hidden', !local);
    el('voiceMute').classList.toggle('on', muted);
    el('voiceJoinLobby').classList.toggle('hidden', !!local);
    el('voiceLobbyInfo').textContent = local ? '🎙️ Sesli sohbettesin' + (muted ? ' (susturuldu)' : '') + ' — oyunda sağdaki panelden yönetebilirsin.' : '';
    el('voiceMute').innerHTML = muted ? '🎙️ Mikrofonu aç <small>(M)</small>' : '🔇 Sustur <small>(M)</small>';
  }
  const escH = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function renderList() {
    const box = el('voiceList');
    if (!local) { box.innerHTML = '<div class="empty">Sesli sohbete katılmadın.</div>'; return; }
    const myName = (window.getS && getS() && getS().players[getS().you] && getS().players[getS().you].name) || 'Sen';
    const rows = [`<div class="vp${muted ? ' muted' : ''}" data-id="me">🎙️ ${escH(myName)} (sen)<span class="st">${muted ? '🔇' : ''}</span></div>`];
    peers.forEach((p, id) => {
      const st = p.pc.connectionState;
      const s = st === 'connected' ? (p.muted ? '🔇' : '🔊') : st === 'failed' ? '⚠️ bağlanamadı' : '…';
      rows.push(`<div class="vp${p.muted ? ' muted' : ''}" data-id="${id}">👤 ${escH(p.name)}<span class="st">${s}</span></div>`);
    });
    box.innerHTML = rows.join('');
  }

  // konuşan göstergesi
  (function tick() {
    meters.forEach((m, id) => {
      m.an.getByteTimeDomainData(m.buf);
      let sum = 0; for (let i = 0; i < m.buf.length; i++) { const v = (m.buf[i] - 128) / 128; sum += v * v; }
      const rms = Math.sqrt(sum / m.buf.length);
      const talking = rms > 0.04 && !(id === 'me' && muted);
      m.level = rms;
      if (talking !== m.talking) {
        m.talking = talking;
        const row = document.querySelector(`#voiceList .vp[data-id="${id}"]`);
        if (row) row.classList.toggle('talking', talking);
      }
    });
    requestAnimationFrame(tick);
  })();

  el('voiceJoin').onclick = join;
  el('voiceJoinLobby').onclick = join;
  el('voiceLeave').onclick = () => leave(false);
  el('voiceMute').onclick = () => { muted = !muted; applyMute(); };
  window.addEventListener('keydown', (e) => {
    if (!local || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (/^(INPUT|TEXTAREA)$/.test(document.activeElement && document.activeElement.tagName)) return;
    if (e.key === 'm' || e.key === 'M') { muted = !muted; applyMute(); }
  });
  renderButtons(); renderList();

  window.Voice = { join, leave, peers, meters, get local() { return local; } };
})();
