# apklong

Admin-only Android App Store & APK sharing web app built with React, Vite, Tailwind CSS, and Firebase (Firestore + Auth). Configured for **GitHub Pages** static hosting and **GitHub Releases** APK distribution.

## GitHub Pages Hosting Setup

1. Push this project to your GitHub repository (`main` branch).
2. In your GitHub repository, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. The included workflow (`.github/workflows/deploy.yml`) automatically runs `npm run build:gh-pages` and deploys `dist/` with SPA fallback (`404.html`) on every push to `main`.
4. Add your GitHub Pages domain (for example, `your-username.github.io`) to **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works on the live site.

## Uploading APKs on GitHub Pages

GitHub Pages serves static files only (no Node upload server), so host `.apk` binaries on **GitHub Releases**:

1. Open your repo → **Releases → Draft a new release**.
2. Attach your `.apk` file and publish the release.
3. Copy the direct `.apk` link (`https://github.com/<user>/<repo>/releases/download/<tag>/app.apk`).
4. Sign in to **apklong → Admin Console**, select the local `.apk` file to calculate its exact size and SHA-256 checksum in the browser, paste the GitHub Releases URL (plus direct HTTPS icon/screenshot URLs), and publish.

## Android APK Build on GitHub (Automatic)

Every push to `main` also runs `.github/workflows/build-android-apk.yml`, which wraps `dist/` with **Capacitor 7**, applies the `apklong` launcher icon, builds `apklong.apk`, and publishes it automatically in two places:

1. **Releases → latest**: Direct download link (`https://github.com/<user>/<repo>/releases/download/latest/apklong.apk`).
2. **Actions → Build Android APK**: Downloadable `apklong-android-apk` artifact.

> Note: Make sure GitHub repository **Settings → Actions → General → Workflow permissions** is set to **Read and write permissions** if Releases publishing asks for permission.

## Local Development

```bash
npm install
npm run dev
```

Build static bundle for GitHub Pages:

```bash
npm run build:gh-pages
```
