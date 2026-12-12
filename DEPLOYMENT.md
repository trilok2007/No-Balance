# No Balance — Firebase Hosting & Google Cloud Deployment Guide

This guide explains how to deploy **No Balance** on the free **Firebase Spark plan** with Google Sign-In, Google Drive API (`drive.file`), Google Sheets API (`spreadsheets`), and Android/iOS PWA support.

---

## 1. Connect Firebase Project

1. Install the Firebase CLI if needed:
   ```bash
   npm install -g firebase-tools
   ```
2. Sign in to your Google account:
   ```bash
   firebase login
   ```
3. Initialize or link your existing Firebase project (`gen-lang-client-0534696247` or your own Spark-plan project):
   ```bash
   firebase use --add
   ```
   Select your project ID and give it an alias (for example `default`). The included `firebase.json` is already configured for SPA routing and PWA service worker headers.

## 2. Enable Google Drive API & Google Sheets API

1. Open [Google Cloud Console](https://console.cloud.google.com/) and select the same project linked to Firebase.
2. Go to **APIs & Services → Library**.
3. Search for and enable **Google Drive API**.
4. Search for and enable **Google Sheets API**.

## 3. Configure Google OAuth Consent Screen & Credentials

1. In Google Cloud Console, go to **APIs & Services → OAuth consent screen** (or **Google Auth Platform → Branding / Audience**).
2. Set App Name to **No Balance**, add your support email, and add the scopes:
   - `https://www.googleapis.com/auth/drive.file`
   - `https://www.googleapis.com/auth/spreadsheets`
3. While in **Testing** mode, add your Google account(s) under **Test users** (or publish to Production when ready for public users).

## 4. Configure Authorized Domains & Origins

1. In **Firebase Console → Authentication → Settings → Authorized domains**, ensure your Firebase Hosting domains are listed:
   - `<your-project-id>.web.app`
   - `<your-project-id>.firebaseapp.com`
2. In **Google Cloud Console → APIs & Services → Credentials**, open your Web OAuth 2.0 Client ID and verify:
   - **Authorized JavaScript origins**:
     - `https://<your-project-id>.web.app`
     - `https://<your-project-id>.firebaseapp.com`
     - `http://localhost:3000` (for local development)
   - **Authorized redirect URIs**:
     - `https://<your-project-id>.firebaseapp.com/__/auth/handler`
     - `https://<your-project-id>.web.app/__/auth/handler`

## 5. Build and Deploy to Firebase Hosting (Spark Free Plan)

```bash
npm install
npm run build
firebase deploy --only hosting
```

Your app will be live 24/7 over HTTPS at `https://<your-project-id>.web.app` with no paid infrastructure required.

## 6. Install No Balance as an App on Android (Chrome)

1. Open your deployed HTTPS URL in **Google Chrome** on Android.
2. Tap the in-app **Install App** button (or tap Chrome's menu **⋮ → Install app / Add to Home screen**).
3. Launch **No Balance** from your home screen—it opens in standalone full-screen mode without the browser address bar.

On **iPhone / iPad (Safari)**: tap **Share → Add to Home Screen → Add**.
