# Morning Edition AI

1. In Firebase: enable Google sign-in and Firestore, then publish `firestore.rules`.
2. In the same Google Cloud project: enable the Google Calendar API and Google Tasks API, and add both read-only scopes to the OAuth consent screen.
3. Copy `.env.example` to `.env.local` and fill it in.
4. `npm install && npm run dev`, then open http://localhost:3000.

In AI Studio: set the same values as secrets and add your app's domain to Firebase Auth's authorized domains.
AI Studio's own Workspace/Firebase setup may generate different config; if so, point `initializeApp` at it.

Notes
- Audio is not stored (too large for Firestore). Open a past briefing and choose "Record audio".
- The calendar token lasts about an hour and is not kept across reloads; click Connect again.
- Any Google account can sign in and use your Gemini quota. Add an email allowlist in `lib/server.js` before sharing.
