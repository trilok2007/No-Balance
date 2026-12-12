# No Balance — Deployment Guide (Vercel & Firebase Hosting)

## Option A: Deploy to Vercel (Recommended if using Vercel)

`vercel.json` is pre-configured with Vite SPA rewrites, `Cross-Origin-Opener-Policy: same-origin-allow-popups` (for Google Sign-In popups), and strict no-cache headers for the PWA service worker & manifest.

### 1. Deploy the Repository on Vercel
1. Push your project to GitHub (or deploy via `npx vercel --prod`).
2. In Vercel, import the repository:
   - **Framework Preset**: Vite
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. *(Optional)* If you want to use a different Firebase project than `firebase-applet-config.json`, add `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, and `VITE_FIREBASE_APP_ID` in **Vercel → Settings → Environment Variables**.

### 2. Authorize Your Vercel Domain for Google Sign-In (Required!)
Once Vercel gives you a live URL (e.g., `your-app.vercel.app` or your custom domain):

1. Open **Firebase Console** → select your project (`gen-lang-client-0534696247` or your own project).
2. Go to **Authentication → Settings → Authorized domains → Add domain**.
3. Add your exact Vercel domain (e.g., `no-balance.vercel.app`, and any custom domain).
4. In **Google Cloud Console → APIs & Services → Credentials**, open your Web OAuth 2.0 Client ID and add your Vercel origin under **Authorized JavaScript origins**:
   - `https://your-app.vercel.app`
   - *(Keep `https://<project-id>.firebaseapp.com/__/auth/handler` under Authorized redirect URIs.)*

### 3. Enable APIs & Publish OAuth Consent Screen
1. In **Google Cloud Console → APIs & Services → Library**, verify both **Google Drive API** and **Google Sheets API** are enabled.
2. Under **Google Auth Platform → Audience** (OAuth consent screen):
   - Add your email (and any testers) under **Test users**, OR click **Publish App** if you want any Google user to sign in publicly.

---

## Option B: Deploy to Firebase Hosting (Free Spark Plan)

1. Install Firebase CLI and sign in:
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use --add
   ```
2. Build and deploy:
   ```bash
   npm install
   npm run build
   firebase deploy --only hosting
   ```

---

## Installing No Balance as a Mobile App (PWA)

- **Android (Chrome)**: Open your live `https://` Vercel URL in Chrome and tap the in-app **Install App** button (or Chrome menu **⋮ → Install app**).
- **iPhone / iPad (Safari)**: Open your live `https://` Vercel URL in Safari and tap **Share → Add to Home Screen → Add**.
