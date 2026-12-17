// SON MERMİ — masaüstü uygulaması. Online sunucudaki oyunu kendi penceresinde açar.
const { app, BrowserWindow, net, shell, session } = require('electron');
const path = require('path');

const GAME_URL = process.env.SON_MERMI_URL || 'https://son-mermi.onrender.com';
let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'SON MERMİ',
    backgroundColor: '#0b0a09',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  win.setMenu(null);
  win.once('ready-to-show', () => win.show());

  // Oyun dışındaki linkler normal tarayıcıda açılsın
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(GAME_URL) && !url.startsWith('file://')) { e.preventDefault(); shell.openExternal(url); }
  });

  // Kısayollar: F11 tam ekran, F5 yenile, Ctrl+Shift+I geliştirici araçları
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.key === 'F5') { win.webContents.reload(); e.preventDefault(); }
    if (input.control && input.shift && input.key.toLowerCase() === 'i') win.webContents.toggleDevTools();
  });

  // Sunucu bağlantısı koparsa yükleme ekranına dön ve tekrar dene
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMain) => {
    if (isMain && url.startsWith(GAME_URL) && code !== -3) connect();
  });

  connect();
}

// Ücretsiz sunucu uyuyorsa uyanmasını bekle, sonra oyunu aç
async function connect() {
  await win.loadFile(path.join(__dirname, 'loading.html'));
  const started = Date.now();
  for (let attempt = 1; ; attempt++) {
    if (win.isDestroyed()) return;
    try {
      const res = await net.fetch(`${GAME_URL}/health`, { cache: 'no-store' });
      if (res.ok) break;
    } catch (_) { /* henüz uyanmadı ya da internet yok */ }
    const secs = Math.round((Date.now() - started) / 1000);
    win.webContents.executeJavaScript(`window.setStatus && setStatus(${attempt}, ${secs})`).catch(() => {});
    await new Promise(r => setTimeout(r, 3000));
  }
  if (!win.isDestroyed()) win.loadURL(GAME_URL);
}

app.whenReady().then(() => {
  // Sesli sohbet: mikrofon iznini yalnızca oyun sitesine ver
  const fromGame = (url) => typeof url === 'string' && url.startsWith(GAME_URL);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, details) => {
    cb(perm === 'media' && fromGame(details.requestingUrl || wc.getURL()) && !(details.mediaTypes || []).includes('video'));
  });
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => perm === 'media' && fromGame(origin || (wc && wc.getURL())));
  createWindow();
});
app.on('window-all-closed', () => app.quit());
