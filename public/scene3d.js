// SON MERMİ — 3D sahne (Three.js). Oyun mantığı sunucuda; burası sadece görüntü.
// İstemci (client.js) window.Scene3D.update(S) ve window.Scene3D.fx(f, S) çağırır.
import * as THREE from '/vendor/three/three.module.js';

const TABLE_Y = 0.85;      // masa yüzeyi yüksekliği
const TABLE_R = 1.45;      // keçe yarıçapı
const SEAT_R = 2.2;        // oyuncuların masaya uzaklığı
const HEAD_Y = 1.62;
const PLAYER_COLORS = [0xd2302c, 0x3a8ee0, 0x4fbf6a, 0xe0b04a];

// ---------------------------------------------------------------- temel kurulum
const canvas = document.getElementById('scene3d');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070504);
scene.fog = new THREE.Fog(0x070504, 5, 13);

const camera = new THREE.PerspectiveCamera(58, 1, 0.05, 50);
const CAM_POS = new THREE.Vector3(0, 1.85, 3.3);
const CAM_LOOK = new THREE.Vector3(0, 1.0, -0.4);
camera.position.copy(CAM_POS);

function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    // dar ekranda yan koltuklar da görünsün: yatay açıyı ~80° tut, gerekirse kamerayı geri çek
    const vfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(40)) / aspect);
    camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(vfov), 52, 76);
    CAM_POS.set(0, 1.85 + Math.max(0, 1.3 - aspect) * .6, 3.3 + Math.max(0, 1.3 - aspect) * 1.6);
    camera.updateProjectionMatrix();
  }
}

// ---------------------------------------------------------------- dokular (canvas ile üretilir)
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const feltTex = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#1d3a28'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? 0 : 60},${Math.random() * 40 + 40},${Math.random() * 30 + 20},.08)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  const gr = g.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,.45)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(224,176,74,.35)'; g.lineWidth = 4;
  g.beginPath(); g.arc(w / 2, h / 2, w * .36, 0, Math.PI * 2); g.stroke();
  g.font = 'bold 34px Georgia'; g.fillStyle = 'rgba(224,176,74,.28)'; g.textAlign = 'center';
  g.fillText('SON MERMİ', w / 2, h / 2 + 12);
});
const woodTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = '#3a2416'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 3) { g.fillStyle = `rgba(${20 + Math.random() * 30},${10 + Math.random() * 15},5,.35)`; g.fillRect(0, y, w, 1 + Math.random() * 2); }
});
woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
const glowTex = canvasTex(128, 128, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(.25, 'rgba(255,190,80,.9)'); gr.addColorStop(1, 'rgba(255,80,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
});
const smokeTex = canvasTex(128, 128, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(200,200,200,.5)'); gr.addColorStop(1, 'rgba(200,200,200,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
});

// ---------------------------------------------------------------- oda
scene.add(new THREE.HemisphereLight(0x9a8a7a, 0x120c08, 0.8));
const fill = new THREE.DirectionalLight(0xffe2c0, 0.9);   // karakterlerin yüzünü aydınlatan dolgu ışığı
fill.position.set(0, 2.6, 3.2);
fill.target.position.set(0, 1.4, -2);
scene.add(fill, fill.target);
const lamp = new THREE.SpotLight(0xffd9a0, 42, 9, 0.78, 0.55, 1.6);
lamp.position.set(0, 3.3, 0.1);
lamp.target.position.set(0, TABLE_Y, 0);
lamp.castShadow = true;
lamp.shadow.mapSize.set(1024, 1024);
lamp.shadow.bias = -0.0004;
scene.add(lamp, lamp.target);
const rim = new THREE.PointLight(0xa01a10, 6, 8, 2);
rim.position.set(0, 2.2, -4.2);
scene.add(rim);

// lamba gövdesi
const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.32, 24, 1, true),
  new THREE.MeshStandardMaterial({ color: 0x1b1d1a, metalness: .6, roughness: .5, side: THREE.DoubleSide }));
shade.position.set(0, 3.25, 0.1);
const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe6b0 }));
bulb.position.set(0, 3.12, 0.1);
const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 2, 6), new THREE.MeshBasicMaterial({ color: 0x111111 }));
cord.position.set(0, 4.4, 0.1);
scene.add(shade, bulb, cord);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: .9 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
scene.add(floor);
const walls = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 6, 32, 1, true),
  new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 1, side: THREE.BackSide }));
walls.position.y = 3;
scene.add(walls);

// masa
const table = new THREE.Group();
const felt = new THREE.Mesh(new THREE.CylinderGeometry(TABLE_R, TABLE_R, 0.06, 64),
  [new THREE.MeshStandardMaterial({ map: woodTex, roughness: .6 }), new THREE.MeshStandardMaterial({ map: feltTex, roughness: .95 }), new THREE.MeshStandardMaterial({ color: 0x1a120c })]);
felt.position.y = TABLE_Y - 0.03; felt.receiveShadow = true;
const rail = new THREE.Mesh(new THREE.TorusGeometry(TABLE_R + 0.05, 0.08, 16, 64),
  new THREE.MeshStandardMaterial({ map: woodTex, roughness: .45, metalness: .1 }));
rail.rotation.x = Math.PI / 2; rail.position.y = TABLE_Y; rail.castShadow = true; rail.receiveShadow = true;
const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.45, TABLE_Y - 0.06, 24), new THREE.MeshStandardMaterial({ map: woodTex, roughness: .7 }));
leg.position.y = (TABLE_Y - 0.06) / 2; leg.castShadow = true;
table.add(felt, rail, leg);
scene.add(table);

// sıra göstergesi: masanın kenarında parlayan yay
const turnArc = new THREE.Mesh(new THREE.RingGeometry(TABLE_R - 0.16, TABLE_R - 0.06, 48, 1, -0.45, 0.9),
  new THREE.MeshBasicMaterial({ color: 0xe0b04a, transparent: true, opacity: .7, side: THREE.DoubleSide, depthWrite: false }));
turnArc.rotation.x = -Math.PI / 2; turnArc.position.y = TABLE_Y + 0.005;
turnArc.visible = false;
scene.add(turnArc);

// ---------------------------------------------------------------- yardımcılar
const seatAngle = (rel, n) => (rel * Math.PI * 2) / n;               // 0 = kamera tarafı, 1 = sol
const seatPos = (rel, n, r = SEAT_R, y = 0) => new THREE.Vector3(-Math.sin(seatAngle(rel, n)) * r, y, Math.cos(seatAngle(rel, n)) * r);
let N = 2, ME = 0;
const relOf = (i) => (i - ME + N) % N;
const headPos = (i) => (relOf(i) === 0 ? camera.position.clone().add(new THREE.Vector3(0, -0.05, -0.1)) : seatPos(relOf(i), N, SEAT_R - 0.05, HEAD_Y));

const tweens = [];
function tween(dur, fn, done) { tweens.push({ t0: performance.now(), dur, fn, done }); }
const ease = (p) => (p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);
function moveTo(obj, pos, quat, dur, done) {
  const p0 = obj.position.clone(), q0 = obj.quaternion.clone();
  tween(dur, (p) => { obj.position.lerpVectors(p0, pos, ease(p)); if (quat) obj.quaternion.slerpQuaternions(q0, quat, ease(p)); }, done);
}
function lookQuat(from, to, roll = 0) {
  const o = new THREE.Object3D(); o.position.copy(from); o.lookAt(to); if (roll) o.rotateZ(roll); return o.quaternion.clone();
}

function textSprite(lines, w = 512, h = 160) {
  const tex = canvasTex(w, h, () => {});
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const s = new THREE.Sprite(mat);
  s.scale.set(1.0, 1.0 * h / w, 1);
  s.userData.draw = (ls) => {
    const c = tex.image, g = c.getContext('2d');
    g.clearRect(0, 0, w, h);
    ls.forEach((l, k) => {
      g.font = `${l.bold ? 'bold ' : ''}${l.size || 48}px "Segoe UI", "Segoe UI Emoji", sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.85)';
      const y = (h / (ls.length + 1)) * (k + 1);
      g.strokeText(l.text, w / 2, y);
      g.fillStyle = l.color || '#e8dcc4'; g.fillText(l.text, w / 2, y);
    });
    tex.needsUpdate = true;
  };
  s.userData.draw(lines);
  return s;
}
const emojiCache = new Map();
function emojiSprite(emoji, size = 0.18) {
  const tex = emojiCache.get(emoji) || canvasTex(128, 128, (g) => { g.font = '100px "Segoe UI Emoji", "Apple Color Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(emoji, 64, 70); });
  emojiCache.set(emoji, tex);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(size, size, 1);
  return s;
}

// ---------------------------------------------------------------- tabanca modeli
const metalMat = new THREE.MeshStandardMaterial({ color: 0x9a9da3, metalness: .9, roughness: .28 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2b2e, metalness: .8, roughness: .38 });
const gripMat = new THREE.MeshStandardMaterial({ color: 0x5a2e16, roughness: .55 });
function makeRevolver() {
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
  add(new THREE.CylinderGeometry(.022, .024, .34, 16), metalMat, 0, .035, .22, Math.PI / 2);   // namlu (+z yönünde)
  add(new THREE.BoxGeometry(.03, .022, .34), darkMat, 0, .062, .22);                         // namlu üstü
  add(new THREE.BoxGeometry(.012, .03, .012), darkMat, 0, .08, .38);                         // arpacık
  add(new THREE.BoxGeometry(.062, .1, .15), darkMat, 0, .02, -.01);                          // gövde
  const drum = add(new THREE.CylinderGeometry(.064, .064, .1, 18), metalMat, 0, .022, .02, Math.PI / 2); // silindir
  for (let k = 0; k < 6; k++) {                                                              // hazne delikleri
    const a = (k / 6) * Math.PI * 2;
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(.013, .013, .102, 8), new THREE.MeshBasicMaterial({ color: 0x050505 }));
    hole.position.set(Math.cos(a) * .038, 0, Math.sin(a) * .038);
    drum.add(hole);
  }
  add(new THREE.BoxGeometry(.05, .17, .075), gripMat, 0, -.085, -.1, -.38);                  // kabza
  add(new THREE.TorusGeometry(.036, .007, 8, 16, Math.PI), darkMat, 0, -.03, .03, 0, Math.PI / 2, Math.PI); // tetik korkuluğu
  add(new THREE.BoxGeometry(.008, .04, .012), darkMat, 0, -.035, .025, .3);                  // tetik
  add(new THREE.BoxGeometry(.02, .04, .03), darkMat, 0, .08, -.085, -.5);                    // horoz
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, .035, .4); g.add(muzzle);
  g.userData = { muzzle, drum };
  g.scale.setScalar(1.35);
  return g;
}

// ---------------------------------------------------------------- karakterler
const HATS = ['none', 'top', 'bowler', 'cap'];
function makeFigure(idx) {
  const color = PLAYER_COLORS[idx % PLAYER_COLORS.length];
  const g = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: 0x1f1c1a, roughness: .8 });
  const mask = new THREE.MeshStandardMaterial({ color: 0xd9cfbd, roughness: .45, emissive: 0x000000 });
  const accent = new THREE.MeshStandardMaterial({ color, roughness: .5, emissive: color, emissiveIntensity: .15 });
  const eyeMat = new THREE.MeshBasicMaterial({ color });

  const chairMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: .7 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(.6, .07, .55), chairMat); seat.position.set(0, .52, -.05);
  const back = new THREE.Mesh(new THREE.BoxGeometry(.62, .95, .07), chairMat); back.position.set(0, 1.0, -.33);
  [seat, back].forEach(m => { m.castShadow = true; m.receiveShadow = true; g.add(m); });

  const upper = new THREE.Group(); // gövde + baş (vurulunca/ölünce bu döner)
  upper.position.set(0, .6, -.05);
  g.add(upper);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.25, .42, 6, 16), suit); body.position.set(0, .5, 0); body.castShadow = true;
  const tie = new THREE.Mesh(new THREE.BoxGeometry(.06, .26, .02), accent); tie.position.set(0, .55, .24);
  const head = new THREE.Group(); head.position.set(0, HEAD_Y - .6, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(.19, 24, 18), mask); skull.scale.set(1, 1.18, 1); skull.castShadow = true;
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(.028, 10, 8), eyeMat); eyeL.position.set(-.068, .03, .165);
  const eyeR = eyeL.clone(); eyeR.position.x = .068;
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(.09, .012, .01), new THREE.MeshBasicMaterial({ color: 0x1a1210 })); mouth.position.set(0, -.08, .18);
  head.add(skull, eyeL, eyeR, mouth);
  const hat = HATS[idx % HATS.length];
  const hatMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: .6 });
  if (hat === 'top') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(.27, .27, .02, 24), hatMat); brim.position.y = .2;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(.17, .18, .28, 24), hatMat); crown.position.y = .34;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(.182, .182, .05, 24), accent); band.position.y = .23;
    head.add(brim, crown, band);
  } else if (hat === 'bowler') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(.25, .25, .02, 24), hatMat); brim.position.y = .17;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(.18, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), hatMat); dome.position.y = .17;
    head.add(brim, dome);
  } else if (hat === 'cap') {
    const dome = new THREE.Mesh(new THREE.SphereGeometry(.2, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), accent); dome.position.y = .1;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(.24, .015, .14), accent); visor.position.set(0, .11, .2);
    head.add(dome, visor);
  }
  const armMat = suit;
  const armL = new THREE.Mesh(new THREE.CapsuleGeometry(.07, .4, 4, 8), armMat); armL.position.set(-.3, .45, .22); armL.rotation.x = -1.1;
  const armR = armL.clone(); armR.position.x = .3;
  const handMat = mask;
  const handL = new THREE.Mesh(new THREE.SphereGeometry(.07, 12, 10), handMat); handL.position.set(-.3, .26, .5);
  const handR = handL.clone(); handR.position.x = .3;
  upper.add(body, tie, head, armL, armR, handL, handR);

  const label = textSprite([{ text: '', bold: true }]);
  label.position.set(0, HEAD_Y + .52, 0);
  label.scale.set(1.1, 0.34, 1);
  g.add(label);
  g.userData = { upper, head, eyeMat, mask, color, label, dead: false, labelKey: '' };
  return g;
}

// ---------------------------------------------------------------- iskambil kartları
const RANK_LETTER = { A: 'A', K: 'K', Q: 'Q', J: 'J', JK: '★' };
const RANK_NAME = { A: 'AS', K: 'PAPAZ', Q: 'KIZ', J: 'VALE', JK: 'JOKER' };
const cardFaceCache = new Map();
function cardFaceTex(r, s) {
  const key = r + (s || '');
  if (cardFaceCache.has(key)) return cardFaceCache.get(key);
  const t = canvasTex(256, 368, (g, w, h) => {
    const joker = r === 'JK';
    g.fillStyle = joker ? '#2a1d3a' : '#fbf7ee';
    g.beginPath(); g.roundRect(0, 0, w, h, 18); g.fill();
    g.strokeStyle = joker ? '#9a6ad0' : '#c9bc9c'; g.lineWidth = 6; g.stroke();
    const red = s === '♥' || s === '♦';
    const col = joker ? '#e0c8ff' : (s ? (red ? '#c0201a' : '#151515') : '#222');
    g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 40px Georgia'; g.fillText(RANK_LETTER[r], 30, 34);
    g.font = '34px "Segoe UI Symbol", sans-serif'; if (s) g.fillText(s, 30, 74);
    g.save(); g.translate(w - 30, h - 34); g.rotate(Math.PI); g.font = 'bold 40px Georgia'; g.fillText(RANK_LETTER[r], 0, 0); g.restore();
    if (joker) { g.font = '120px "Segoe UI Emoji", sans-serif'; g.fillText('🃏', w / 2, h / 2 - 10); }
    else {
      g.font = 'bold 150px Georgia'; g.fillText(RANK_LETTER[r], w / 2, h / 2 - 20);
      g.font = '70px "Segoe UI Symbol", sans-serif'; g.fillText(s || '♠♥', w / 2, h / 2 + 90);
    }
    g.font = 'bold 22px "Segoe UI"'; g.fillStyle = joker ? '#c9a8ef' : '#7a6a4a'; g.fillText(RANK_NAME[r], w / 2, h - 22);
  });
  cardFaceCache.set(key, t);
  return t;
}
const cardBackTex = canvasTex(256, 368, (g, w, h) => {
  g.fillStyle = '#5a1a18'; g.beginPath(); g.roundRect(0, 0, w, h, 18); g.fill();
  g.strokeStyle = '#d8b36a'; g.lineWidth = 6; g.strokeRect(14, 14, w - 28, h - 28);
  g.strokeStyle = 'rgba(216,179,106,.35)'; g.lineWidth = 2;
  for (let k = -h; k < w + h; k += 18) { g.beginPath(); g.moveTo(k, 20); g.lineTo(k + h, h - 20); g.stroke(); g.beginPath(); g.moveTo(k + h, 20); g.lineTo(k, h - 20); g.stroke(); }
  g.fillStyle = '#5a1a18'; g.beginPath(); g.arc(w / 2, h / 2, 46, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#d8b36a'; g.font = 'bold 40px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SM', w / 2, h / 2 + 2);
});
const edgeMat = new THREE.MeshStandardMaterial({ color: 0xeee6d4, roughness: .6 });
const backMat = new THREE.MeshStandardMaterial({ map: cardBackTex, roughness: .55 });
const CARD_GEO = new THREE.BoxGeometry(0.16, 0.23, 0.004);
function makeCard(card) {
  const face = card ? new THREE.MeshStandardMaterial({ map: cardFaceTex(card.r, card.s), roughness: .5 }) : backMat;
  const m = new THREE.Mesh(CARD_GEO, [edgeMat, edgeMat, edgeMat, edgeMat, face, backMat]); // +z ön yüz, -z arka yüz
  m.castShadow = true;
  return m;
}

// ---------------------------------------------------------------- sahne durumu
const figures = [];          // oyuncu indeksine göre karakter (benimki null)
let mode = null;
let lastKey = '';
const dynamic = new THREE.Group(); scene.add(dynamic); // moda özgü nesneler
let rGun = null;             // Rulet: ortak tabanca
let bGuns = [];              // Üfürme: kişisel tabancalar
let oppHands = [];           // Üfürme: rakiplerin elindeki kapalı kartlar
let pileGroup = null, tableCard = null, tableCardKey = '';
let itemSprites = [];
let shake = 0;
let busyGun = false;
let S = null;

function clearDynamic() {
  dynamic.clear();
  figures.forEach(f => f && scene.remove(f));
  figures.length = 0;
  rGun = null; bGuns = []; oppHands = []; pileGroup = null; tableCard = null; tableCardKey = ''; itemSprites = [];
}

function build(st) {
  clearDynamic();
  mode = st.mode; N = st.players.length; ME = st.you;
  st.players.forEach((p, i) => {
    if (i === ME) { figures.push(null); return; }
    const f = makeFigure(i);
    const pos = seatPos(relOf(i), N);
    f.position.copy(pos);
    f.lookAt(0, 0, 0);
    scene.add(f);
    figures.push(f);
  });
  if (mode === 'duel') {
    rGun = makeRevolver();
    rGun.position.set(0, TABLE_Y + .05, 0);
    rGun.quaternion.copy(restQuat(new THREE.Vector3(0, TABLE_Y + .05, 0), 0));
    dynamic.add(rGun);
  } else {
    st.players.forEach((p, i) => {
      const g = makeRevolver();
      const pos = seatPos(relOf(i), N, relOf(i) === 0 ? 1.0 : 1.05, TABLE_Y + .05);
      g.position.copy(pos);
      g.quaternion.copy(restQuat(pos, i));
      g.userData.rest = { pos: pos.clone(), quat: g.quaternion.clone() };
      dynamic.add(g);
      bGuns.push(g);
    });
    pileGroup = new THREE.Group(); pileGroup.position.set(0, TABLE_Y + .005, 0); dynamic.add(pileGroup);
  }
}

// tabancanın masada yatarken duruşu: yana dönük, kenara paralel
function restQuat(pos, seed) {
  const tangent = new THREE.Vector3(-pos.z, 0, pos.x);
  if (tangent.lengthSq() < 1e-4) tangent.set(1, 0, 0.3 * (seed % 2 ? 1 : -1));
  return lookQuat(pos, pos.clone().add(tangent), Math.PI / 2);
}

function setFigureState(i, p) {
  const f = figures[i]; if (!f) return;
  const u = f.userData;
  const dead = !p.alive && S.phase !== 'lobby';
  if (dead !== u.dead) {
    u.dead = dead;
    const from = u.upper.rotation.x, to = dead ? -1.0 : 0;
    const y0 = u.upper.position.y, y1 = dead ? .45 : .6;
    tween(700, (k) => { u.upper.rotation.x = from + (to - from) * ease(k); u.upper.position.y = y0 + (y1 - y0) * ease(k); });
    u.eyeMat.color.setHex(dead ? 0x222222 : u.color);
  }
  const lines = [{ text: p.name + (p.connected ? '' : ' 🔌'), bold: true, size: 50, color: dead ? '#777' : '#f2e6cc' }];
  if (mode === 'duel') lines.push({ text: dead ? '💀' : '⚡'.repeat(Math.max(0, p.hp)) + (p.mirror ? ' 🪞' : ''), size: 44 });
  else lines.push({ text: dead ? '💀' : `🔫 %${Math.round(100 / (S.chambers - p.pulls))}`, size: 42, color: '#ffb0a0' });
  const key = JSON.stringify(lines);
  if (key !== u.labelKey) { u.labelKey = key; u.label.userData.draw(lines); }
}

function update(st) {
  S = st;
  if (!st || st.phase === 'lobby') return;
  const key = st.mode + '|' + st.players.length + '|' + st.you + '|' + st.players.map(p => p.name).join(',');
  if (key !== lastKey) { lastKey = key; build(st); }
  st.players.forEach((p, i) => setFigureState(i, p));

  // sıra göstergesi
  const turnAlive = st.phase === 'playing' && st.players[st.turn] && st.players[st.turn].alive;
  turnArc.visible = !!turnAlive;
  if (turnAlive) { const a = seatAngle(relOf(st.turn), N); turnArc.rotation.set(-Math.PI / 2, 0, -(a + Math.PI / 2)); }

  if (mode === 'duel') updateRulet(st); else updateBluff(st);
}

// ---------------------------------------------------------------- RULET
function gunRestFor(i) {
  const pos = seatPos(relOf(i), N, relOf(i) === 0 ? 0.75 : 0.55, TABLE_Y + .05);
  return { pos, quat: restQuat(pos, i) };
}
function updateRulet(st) {
  // rakiplerin eşyaları masada önlerinde
  itemSprites.forEach(s => dynamic.remove(s));
  itemSprites = [];
  st.players.forEach((p, i) => {
    if (i === ME || !p.alive) return;
    const n = p.items.length;
    p.items.forEach((key, k) => {
      const it = (window.ITEMS_DEF || {})[key];
      if (!it) return;
      const s = emojiSprite(it.icon, .2);
      const a = seatAngle(relOf(i), N) + (k - (n - 1) / 2) * 0.13;
      s.position.set(-Math.sin(a) * 1.12, TABLE_Y + .1, Math.cos(a) * 1.12);
      dynamic.add(s); itemSprites.push(s);
    });
  });
  // tabanca, sırası gelen oyuncunun önüne kayar
  if (rGun && !busyGun && st.phase === 'playing' && st.players[st.turn]) {
    const r = gunRestFor(st.turn);
    if (rGun.position.distanceTo(r.pos) > .02) moveTo(rGun, r.pos, r.quat, 600);
  }
}

function fireEffect(gun, live) {
  const muzzle = gun.userData.muzzle;
  const wp = new THREE.Vector3(); muzzle.getWorldPosition(wp);
  // silindir döner
  const drum = gun.userData.drum, z0 = drum.rotation.y;
  tween(180, (k) => { drum.rotation.y = z0 + k * Math.PI / 3; });
  if (!live) return;
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  flash.position.copy(wp); flash.scale.setScalar(.1);
  scene.add(flash);
  const light = new THREE.PointLight(0xffb060, 60, 6, 2); light.position.copy(wp); scene.add(light);
  tween(160, (k) => { flash.scale.setScalar(.1 + k * .9); flash.material.opacity = 1 - k; light.intensity = 60 * (1 - k); },
    () => { scene.remove(flash); scene.remove(light); });
  for (let k = 0; k < 6; k++) {
    const sm = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: .6 }));
    sm.position.copy(wp); sm.scale.setScalar(.08); scene.add(sm);
    const drift = new THREE.Vector3((Math.random() - .5) * .3, .3 + Math.random() * .3, (Math.random() - .5) * .3);
    tween(1200 + k * 120, (p) => { sm.position.copy(wp).addScaledVector(drift, p); sm.scale.setScalar(.08 + p * .5); sm.material.opacity = .5 * (1 - p); }, () => scene.remove(sm));
  }
  // geri tepme
  const q = gun.quaternion.clone();
  const back = new THREE.Vector3(0, 0, -1).applyQuaternion(q).multiplyScalar(.06);
  const p0 = gun.position.clone();
  tween(220, (k) => { const s = Math.sin(k * Math.PI); gun.position.copy(p0).addScaledVector(back, s); gun.rotateX(0); });
}

function hitReact(i, died) {
  if (i === ME) { shake = .12; return; }
  const f = figures[i]; if (!f) return;
  const u = f.userData;
  u.mask.emissive.setHex(0x880000);
  tween(500, (k) => u.mask.emissive.setRGB(.55 * (1 - k), 0, 0));
  if (!died) {
    tween(450, (k) => { u.upper.rotation.x = -Math.sin(k * Math.PI) * .35; });
  }
}

function ruletShot(f) {
  if (!rGun) return;
  busyGun = true;
  const shooter = f.shooter, target = f.target;
  const tHead = headPos(target);
  let hold;
  if (shooter === target) {
    // kendine: tabanca başının yanında, şakağa doğru
    if (relOf(shooter) === 0) hold = camera.position.clone().add(new THREE.Vector3(.48, -.26, -1.3));
    else { const h = headPos(shooter); const side = new THREE.Vector3(-h.z, 0, h.x).normalize().multiplyScalar(.32); hold = h.clone().add(side).add(new THREE.Vector3(0, -.02, 0)).add(h.clone().setY(0).normalize().multiplyScalar(-.15)); }
  } else {
    const s = relOf(shooter) === 0 ? camera.position.clone().add(new THREE.Vector3(.28, -.42, -1.1)) : seatPos(relOf(shooter), N, SEAT_R - .55, 1.3);
    hold = s.clone().lerp(tHead, .12);
  }
  const aimQ = lookQuat(hold, tHead);
  moveTo(rGun, hold, aimQ, 450);
  setTimeout(() => {
    fireEffect(rGun, f.live);
    if (f.live) hitReact(f.victim, f.died);
  }, 600);
  setTimeout(() => {
    busyGun = false;
    if (S && S.players[S.turn]) { const r = gunRestFor(S.turn); moveTo(rGun, r.pos, r.quat, 600); }
  }, 1500);
}

function floatIcon(i, emoji) {
  const pos = relOf(i) === 0 ? new THREE.Vector3(0, TABLE_Y + .3, 1.2) : seatPos(relOf(i), N, SEAT_R - .3, HEAD_Y + .2);
  const s = emojiSprite(emoji, .3); s.position.copy(pos); scene.add(s);
  tween(1400, (k) => { s.position.y = pos.y + k * .5; s.material.opacity = 1 - k * k; }, () => scene.remove(s));
}

// ---------------------------------------------------------------- ÜFÜRME ŞOV
function handAnchor(i) { return seatPos(relOf(i), N, SEAT_R - .62, 1.15); }
function updateBluff(st) {
  // rakiplerin elleri (kapalı yelpaze)
  oppHands.forEach(h => dynamic.remove(h));
  oppHands = [];
  st.players.forEach((p, i) => {
    if (i === ME || !p.alive || !p.cards) return;
    const grp = new THREE.Group();
    grp.position.copy(handAnchor(i));
    grp.lookAt(0, 1.15, 0);
    for (let k = 0; k < p.cards; k++) {
      const c = makeCard(null);
      const a = (k - (p.cards - 1) / 2) * .22;
      c.position.set(Math.sin(a) * .12, Math.cos(a) * .12 - .1, k * .003);
      c.rotation.set(0, Math.PI, a);
      grp.add(c);
    }
    dynamic.add(grp); oppHands.push(grp);
  });
  // ortadaki kart yığını
  if (pileGroup) {
    const want = Math.min(st.pile || 0, 18);
    while (pileGroup.children.length > want) pileGroup.remove(pileGroup.children[pileGroup.children.length - 1]);
    while (pileGroup.children.length < want) {
      const k = pileGroup.children.length;
      const c = makeCard(null);
      c.rotation.set(Math.PI / 2, 0, (Math.sin(k * 12.9898) * 43758.5453 % 1) * 2.2);
      c.position.set(Math.sin(k * 2.3) * .08, k * .005, Math.cos(k * 3.1) * .08);
      pileGroup.add(c);
    }
  }
  // masa kartı: ortada süzülen büyük kart
  const tk = st.table || '';
  if (tk !== tableCardKey) {
    tableCardKey = tk;
    if (tableCard) dynamic.remove(tableCard);
    tableCard = null;
    if (tk) {
      const face = new THREE.MeshStandardMaterial({ map: cardFaceTex(tk, ''), roughness: .5, emissive: 0x222018 });
      tableCard = new THREE.Mesh(new THREE.BoxGeometry(.2, .29, .006), [edgeMat, edgeMat, edgeMat, edgeMat, face, face]);
      tableCard.position.set(0, TABLE_Y + .3, .1);
      tableCard.castShadow = true;
      dynamic.add(tableCard);
    }
  }
  // ölü oyuncunun tabancası masada kalır
}

function bluffPlay(f) {
  const from = f.player === ME ? new THREE.Vector3(0, 1.1, 1.5) : handAnchor(f.player);
  for (let k = 0; k < f.count; k++) {
    const c = makeCard(null);
    c.position.copy(from);
    scene.add(c);
    const to = new THREE.Vector3((Math.random() - .5) * .12, TABLE_Y + .06 + k * .01, (Math.random() - .5) * .12);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, Math.random() * 3));
    setTimeout(() => moveTo(c, to, q, 380, () => setTimeout(() => scene.remove(c), 150)), k * 110);
  }
}

let revealGroup = null;
function bluffReveal(f) {
  if (revealGroup) scene.remove(revealGroup);
  revealGroup = new THREE.Group();
  revealGroup.position.set(0, TABLE_Y + .45, .35);
  revealGroup.lookAt(camera.position.x, TABLE_Y + .45, camera.position.z);
  scene.add(revealGroup);
  const n = f.cards.length;
  f.cards.forEach((card, k) => {
    const c = makeCard(card);
    c.scale.setScalar(1.25);
    c.position.set((k - (n - 1) / 2) * .24, 0, 0);
    c.rotation.y = Math.PI; // arka yüz bize dönük başlar
    revealGroup.add(c);
    setTimeout(() => tween(420, (p) => { c.rotation.y = Math.PI * (1 - ease(p)); }), 700 + k * 250);
    const good = card.r === 'JK' || (S && card.r === S.table);
    setTimeout(() => {
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(.23, .32), new THREE.MeshBasicMaterial({ color: good ? 0x6ad08a : 0xff4a3d, transparent: true, opacity: .45, depthWrite: false }));
      ring.position.set(c.position.x, 0, -.01); revealGroup.add(ring);
    }, 1150 + k * 250);
  });
  const g = revealGroup;
  setTimeout(() => { if (revealGroup === g) { scene.remove(g); revealGroup = null; } }, 2500);
}

function bluffTrigger(f) {
  const gun = bGuns[f.player]; if (!gun) return;
  let hold, aim;
  if (relOf(f.player) === 0) { hold = camera.position.clone().add(new THREE.Vector3(.48, -.26, -1.3)); aim = camera.position.clone(); }
  else { const h = headPos(f.player); const side = new THREE.Vector3(-h.z, 0, h.x).normalize().multiplyScalar(.3); hold = h.clone().add(side).add(h.clone().setY(0).normalize().multiplyScalar(-.12)); aim = h; }
  moveTo(gun, hold, lookQuat(hold, aim), 700);
  setTimeout(() => {
    fireEffect(gun, f.live);
    if (f.live) hitReact(f.player, true);
  }, 1100);
  setTimeout(() => { const r = gun.userData.rest; moveTo(gun, r.pos, r.quat, 700); }, 2000);
}

// ---------------------------------------------------------------- efekt yönlendirme
function fx(f) {
  if (!S || S.phase === 'lobby') return;
  if (mode === 'duel') {
    if (f.type === 'shot') ruletShot(f);
    if (f.type === 'item') floatIcon(f.player, ((window.ITEMS_DEF || {})[f.item] || {}).icon || '✨');
    if (f.type === 'load' && rGun) { const d = rGun.userData.drum, z0 = d.rotation.y; tween(1200, (k) => { d.rotation.y = z0 + ease(k) * Math.PI * 6; }); }
  } else {
    if (f.type === 'play') bluffPlay(f);
    if (f.type === 'reveal') bluffReveal(f);
    if (f.type === 'trigger') bluffTrigger(f);
  }
}

// ---------------------------------------------------------------- döngü
let mx = 0, my = 0;
window.addEventListener('mousemove', (e) => { mx = (e.clientX / innerWidth - .5); my = (e.clientY / innerHeight - .5); });
const look = new THREE.Vector3();
function loop(now) {
  requestAnimationFrame(loop);
  if (!canvas.offsetParent) return; // oyun ekranı görünmüyorsa çizme
  resize();
  for (let k = tweens.length - 1; k >= 0; k--) {
    const t = tweens[k];
    const p = Math.min(1, (now - t.t0) / t.dur);
    t.fn(p);
    if (p >= 1) { tweens.splice(k, 1); t.done && t.done(); }
  }
  // kamera: fareyle hafif bakınma + sarsıntı
  look.copy(CAM_LOOK).add(new THREE.Vector3(mx * 1.1, -my * .5, 0));
  camera.position.copy(CAM_POS);
  if (shake > 0.001) { camera.position.add(new THREE.Vector3((Math.random() - .5) * shake, (Math.random() - .5) * shake, 0)); shake *= .9; }
  camera.lookAt(look);
  // canlılık: lamba titremesi, karakterlerin nefesi, masa kartının süzülmesi
  const t = now / 1000;
  lamp.intensity = 42 + Math.sin(t * 7.3) * .6 + (Math.random() < .004 ? -12 : 0);
  figures.forEach((f, i) => { if (f && !f.userData.dead) { f.userData.head.rotation.y = Math.sin(t * .7 + i) * .12; f.userData.upper.position.y = .6 + Math.sin(t * 1.6 + i) * .006; } });
  if (tableCard) { tableCard.position.y = TABLE_Y + .3 + Math.sin(t * 1.4) * .02; tableCard.rotation.y = Math.sin(t * .6) * .35; }
  turnArc.material.opacity = .45 + Math.sin(t * 4) * .25;
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);

window.Scene3D = { update, fx, ready: true };
if (window.getS && window.getS()) update(window.getS());
