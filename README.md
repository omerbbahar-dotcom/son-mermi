# SON MERMİ

Tarayıcıda oynanan online rus ruleti oyunu. İki mod:

- **Rulet** — 2–4 oyuncu, tek silah, dolu/boş mermi sayısı bilinir, eşyalarla oynanır.
- **Üfürme Şov** — 2–4 oyuncu, iskambil kartlarıyla blöf; üfürüğü yakalanan kendi tabancasının tetiğini çeker.

## Kendi bilgisayarında çalıştırma

```
npm install
npm start
```

Sonra tarayıcıda `http://localhost:3000` adresini aç.

## İnternete açma (Render, ücretsiz)

1. Bu klasörü bir GitHub deposuna yükle.
2. https://render.com adresinde GitHub hesabınla giriş yap.
3. **New → Blueprint** seç ve depoyu göster. `render.yaml` dosyası ayarları kendisi yapar.
4. Kurulum bitince Render bir adres verir (ör. `https://son-mermi.onrender.com`). Bu linki arkadaşlarına gönder.

Not: Ücretsiz planda sunucu 15 dakika kimse girmezse uyur. İlk girişte uyanması 30–60 saniye sürebilir.

## Masaüstü uygulaması (Windows .exe)

`desktop/` klasörü, online oyunu kendi penceresinde açan bir Electron uygulamasıdır.

```
cd desktop
npm install
npm run build
```

Çıktı: `desktop/dist/SonMermi.exe` (tek dosya, kurulum gerektirmez).

## Dosyalar

- `server.js` — bağlantılar, odalar, lobi
- `lib/duel.js` — Rulet kuralları
- `lib/bluff.js` — Üfürme Şov kuralları
- `lib/common.js` — ortak yardımcılar
- `public/` — arayüz (HTML, CSS, istemci kodu)
