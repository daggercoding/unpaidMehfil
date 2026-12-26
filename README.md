# UnpaidMehfil

> *Music without the bill* — an offline-first Progressive Web App (PWA) music player built with **React + Vite**, **Tailwind CSS**, **`lucide-react`**, **`idb`**, and **`vite-plugin-pwa`**. Zero backend, zero login, zero ads.

## Features

- **Online Discovery**: Browse trending tracks and search via the free public [Audius API](https://api.audius.co).
- **Lightweight Playlists + On-Demand Offline Cache**: IndexedDB stores playlists and track metadata separately from binary audio blobs so backups stay tiny and deleting cached downloads never removes songs from playlists.
- **Local Audio Import**: Import MP3/M4A files directly from your device (including iPhone Files app) for offline playback.
- **Smart Audio Engine**: Single persistent `<audio>` element that plays cached IndexedDB blobs first (with Object URL cleanup) and falls back to online streaming, plus iOS Lock Screen & Bluetooth `MediaSession` controls.
- **Theme System**: Built-in **Dark**, **Light**, and **Custom** themes (with background, surface, accent, and ambient glow pickers plus automatic contrast adjustment).
- **Backup & Restore**: Export and import playlists & track links as JSON.

## Local Development

```bash
npm install
npm run dev
```

Build and preview the production PWA locally:

```bash
npm run build
npm run preview
```

## Deploy to Cloudflare Pages

1. Push this repository to GitHub or GitLab.
2. In the **Cloudflare Dashboard**, go to **Workers & Pages → Create → Pages → Connect to Git**.
3. Select your repository and use these build settings:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. Click **Save and Deploy**.

Your PWA will serve over HTTPS automatically, enabling instant offline app-shell caching and iOS Safari **Share → Add to Home Screen** installation.
