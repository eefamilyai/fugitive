// Security-rule tests. Needs the local emulators, no packages:
//   npx firebase-tools emulators:start --only database,auth --project demo-fugitive
//   node rules.test.mjs
import assert from "node:assert/strict";

const DB = "http://127.0.0.1:9000", NS = "demo-fugitive-default-rtdb";
const AUTH = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts";
const run = Date.now().toString(36);

const post = async (url, body) => (await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
const guest = async () => { const r = await post(`${AUTH}:signUp?key=x`, { returnSecureToken: true }); return { uid: r.localId, token: r.idToken }; };
const google = async (name) => {
  const id = encodeURIComponent(JSON.stringify({ sub: `${name}-${run}`, email: `${name}-${run}@example.com`, email_verified: true, name }));
  const r = await post(`${AUTH}:signInWithIdp?key=x`, { postBody: `id_token=${id}&providerId=google.com`, requestUri: "http://localhost", returnSecureToken: true, returnIdpCredential: true });
  return { uid: r.localId, token: r.idToken };
};
const send = async (who, method, path, body) => (await fetch(`${DB}/${path}.json?ns=${NS}${who ? `&auth=${who.token}` : ""}`, { method, body: body === undefined ? undefined : JSON.stringify(body) })).status;
const put = (who, path, body) => send(who, "PUT", path, body);
const get = (who, path) => send(who, "GET", path);

let passed = 0;
const check = async (what, status, allowed) => { assert.equal((await status) === 200, allowed, `${what}: expected ${allowed ? "allowed" : "denied"}`); passed++; };
const ok = (what, status) => check(what, status, true);
const no = (what, status) => check(what, status, false);

const [ann, bob, gia, gus] = [await guest(), await guest(), await google("gia"), await google("gus")];
const stats = (games, wins, catches = 0) => ({ games, wins, losses: games - wins, catches, survivedMs: 1000, distanceMeters: 5.5, topSpeedMps: 2 });
const row = (who, s, more = {}) => ({ ...s, uid: who.uid, name: "Gia", avatar: "🦊", ...more });

// Stats and leaderboard
await no("signed-out reads leaderboard", get(null, "leaderboard"));
await ok("guest reads leaderboard", get(ann, "leaderboard"));
await no("guest saves stats", put(ann, `users/${ann.uid}/stats`, stats(1, 1)));
await no("guest writes a leaderboard row", put(ann, `leaderboard/${ann.uid}`, row(ann, stats(1, 1))));
await no("first save claims 50 wins", put(gia, `users/${gia.uid}/stats`, stats(50, 50)));
await no("leaderboard row before any stats", put(gia, `leaderboard/${gia.uid}`, row(gia, stats(1, 1))));
await ok("first game", put(gia, `users/${gia.uid}`, { stats: stats(1, 1, 2), games: { g1: { won: true, at: 5 } } }));
await ok("second game keeps the first marker", put(gia, `users/${gia.uid}`, { stats: stats(2, 1, 2), games: { g1: { won: true, at: 5 }, g2: { won: false, at: 6 } } }));
await no("skipping ahead", put(gia, `users/${gia.uid}/stats`, stats(9, 9)));
await no("totals that don't add up", put(gia, `users/${gia.uid}/stats`, { ...stats(3, 1), losses: 0 }));
await no("text instead of a number", put(gia, `users/${gia.uid}/stats`, { ...stats(3, 2, 2), distanceMeters: "far" }));
await no("row that beats the saved stats", put(gia, `leaderboard/${gia.uid}`, row(gia, stats(2, 2, 2))));
await no("row with extra fields", put(gia, `leaderboard/${gia.uid}`, row(gia, stats(2, 1, 2), { html: "x" })));
await ok("matching row", put(gia, `leaderboard/${gia.uid}`, row(gia, stats(2, 1, 2))));
await no("someone else's row", put(gus, `leaderboard/${gia.uid}`, row(gia, stats(2, 1, 2))));
await no("someone else's totals", get(gus, `users/${gia.uid}`));
await ok("delete my row", put(gia, `leaderboard/${gia.uid}`, null));
await ok("delete my totals", put(gia, `users/${gia.uid}`, null));

// Lobbies
const code = Array.from({ length: 6 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 31)]).join("");
const L = `lobbies/${code}`, member = (n) => ({ name: n, avatar: "🦊", online: true, joinedAt: 1, lastActive: Date.now() });
await ok("host creates", put(ann, `${L}/info`, { hostId: ann.uid, phase: "LOBBY", locked: false }));
await ok("host joins", put(ann, `${L}/members/${ann.uid}`, member("Ann")));
await no("outsider reads the lobby", get(bob, L));
await no("outsider reads locations", get(bob, `${L}/locations`));
await no("outsider takes over as host", put(bob, `${L}/info/hostId`, bob.uid));
await ok("bob joins", put(bob, `${L}/members/${bob.uid}`, member("Bob")));
await ok("bob readies up", put(bob, `${L}/members/${bob.uid}/ready`, true));
await no("bob readies ann up", put(bob, `${L}/members/${ann.uid}/ready`, true));
await no("bob takes over from an active host", put(bob, `${L}/info/hostId`, bob.uid));
await no("bob changes the rules", put(bob, `${L}/config`, { modeId: "classic" }));
await ok("bob shares his location", put(bob, `${L}/locations/${bob.uid}`, { lat: 1, lng: 2 }));
await no("bob fakes ann's location", put(bob, `${L}/locations/${ann.uid}`, { lat: 1, lng: 2 }));
await no("bob chats as ann", put(bob, `${L}/chat/m1`, { by: ann.uid, text: "hi" }));
await ok("ann goes offline", put(ann, `${L}/members/${ann.uid}/online`, false));
await ok("bob takes over from an offline host", put(bob, `${L}/info/hostId`, bob.uid));
await no("ann deletes the lobby she no longer hosts", put(ann, L, null));
await ok("new host deletes the lobby", put(bob, L, null));
console.log(`${passed} rule checks passed`);
