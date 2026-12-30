# Firebase setup (online multiplayer)

Online games use Firebase Realtime Database and Anonymous Authentication. The free **Spark** plan is plenty:
a 30-minute, 8-player game at 2-second updates transfers only a few MB.

## 1. Create the project (about 10 minutes)

1. Go to <https://console.firebase.google.com> → **Add project** → name it (e.g. `fugitive`). Analytics: off.
2. **Build → Authentication → Get started → Sign-in method → Anonymous → Enable.**
3. **Build → Realtime Database → Create database** → choose the location nearest your players → *Start in locked mode*.
4. Open the **Rules** tab, paste the contents of [`firebase/database.rules.json`](../firebase/database.rules.json), then **Publish**.
5. **Project settings (gear) → Your apps → Android**: package name `com.jaryl.fugitive`, then **Register app**.
   Download **google-services.json** and put it at `app/google-services.json`.
6. Rebuild. The home screen's "Online play isn't set up" notice disappears.

Optional, but recommended before publishing: add your release SHA-1/SHA-256 fingerprints under Project settings
(`keytool -list -v -keystore keystore/fugitive-upload.jks -alias upload`, plus the "App signing key" fingerprint shown in Play Console).

You can also deploy the rules from the command line:

```bash
cd firebase
npx firebase-tools login
npx firebase-tools use --add          # pick your project
npx firebase-tools deploy --only database
```

Release builds stop with an error if `google-services.json` is missing, because the app would install fine but be unable
to join lobbies. Pass `-Pfugitive.allowOfflineRelease` if you really want a practice-only build.

For saved stats and the leaderboard on the web, also enable **Google** under Sign-in method and add your site under
Authentication → Settings → **Authorized domains**.

## 2. Clean up abandoned lobbies

Lobbies delete themselves when the last player taps Leave. If everyone just closes the app, the lobby stays, including
the players' last locations and routes. List and remove those with your Firebase CLI login:

```bash
cd firebase
node cleanup-lobbies.mjs             # list lobbies idle for more than 48 h, change nothing
node cleanup-lobbies.mjs --delete    # delete them
```

## 3. Local testing without a Firebase account

```bash
cd firebase
npx firebase-tools emulators:start --only database,auth --project demo-fugitive
```

With the emulators running, `node rules.test.mjs` checks the security rules. Run it after every change to them.

For Android, add this line to `local.properties`: `fugitive.firebaseEmulatorHost=10.0.2.2` (the Android emulator's alias for your PC; use your
PC's LAN IP for a real phone on the same Wi-Fi). Debug builds connect to the emulators automatically with the
real security rules applied. Release builds never use the emulator.
