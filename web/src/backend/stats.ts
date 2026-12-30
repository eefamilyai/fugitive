// Player stats & leaderboard. Only signed-in (Google) players are recorded; guests play untracked.
// Each signed-in player writes just their own rows:
//   users/{uid}/stats            private running totals (+ the games already counted)
//   leaderboard/{uid}            public summary, read by everyone so rankings can be shown
import { getDatabase, limitToLast, onValue, orderByChild, query, ref, runTransaction, serverTimestamp, set } from "firebase/database";
import { currentAccount } from "./firebase";
import { getApp } from "firebase/app";

export interface Totals {
  games: number; wins: number; losses: number; catches: number;
  survivedMs: number; distanceMeters: number; topSpeedMps: number;
}
export const EMPTY_TOTALS: Totals = { games: 0, wins: 0, losses: 0, catches: 0, survivedMs: 0, distanceMeters: 0, topSpeedMps: 0 };

export interface LeaderEntry extends Totals { uid: string; name: string; avatar: string }

/** A single finished game for one player, as computed by the engine. */
export interface GameRecord {
  gameKey: string;       // unique per game (lobby code + round + start time)
  won: boolean;
  catches: number;
  survivedMs: number;
  distanceMeters: number;
  topSpeedMps: number;
}

const db = () => getDatabase(getApp());

/**
 * Records one finished game for the signed-in player. Safe to call again for the same game: the game marker and the
 * totals change in one transaction, and the public row is a copy of the totals, so a retry repairs it.
 */
export async function recordGame(rec: GameRecord, name: string, avatar: string): Promise<boolean> {
  const acct = currentAccount();
  if (!acct?.google) return false; // guests don't save stats
  const mine = ref(db(), `users/${acct.uid}`);
  const key = safeKey(rec.gameKey);
  // Keep the node cached while the transaction runs, so its first attempt already sees the saved totals.
  let stop = () => {};
  await new Promise<void>((resolve, reject) => { stop = onValue(mine, () => resolve(), reject); });
  try {
    const tx = await runTransaction(mine, (cur: { stats?: Totals; games?: Record<string, unknown> } | null) => {
      if (cur?.games?.[key]) return undefined; // already counted
      return { ...cur, games: { ...cur?.games, [key]: { won: rec.won, at: serverTimestamp() } }, stats: add({ ...EMPTY_TOTALS, ...cur?.stats }, rec) };
    });
    const totals = tx.snapshot.child("stats").val() as Totals | null;
    if (totals) await set(ref(db(), `leaderboard/${acct.uid}`), { ...EMPTY_TOTALS, ...totals, uid: acct.uid, name: name.slice(0, 30), avatar });
    return tx.committed;
  } finally { stop(); }
}

/** Permanently removes everything saved for the signed-in player: totals, game markers and the leaderboard row. */
export async function deleteMyStats(): Promise<void> {
  const acct = currentAccount();
  if (!acct?.google) return;
  await set(ref(db(), `leaderboard/${acct.uid}`), null);
  await set(ref(db(), `users/${acct.uid}`), null);
}

function add<T extends Totals>(t: T, r: GameRecord): T {
  return {
    ...t,
    games: t.games + 1,
    wins: t.wins + (r.won ? 1 : 0),
    losses: t.losses + (r.won ? 0 : 1),
    catches: t.catches + r.catches,
    survivedMs: t.survivedMs + r.survivedMs,
    distanceMeters: t.distanceMeters + r.distanceMeters,
    topSpeedMps: Math.max(t.topSpeedMps, r.topSpeedMps),
  };
}

/** Firebase keys can't contain . $ # [ ] / — make a safe key from the game id. */
const safeKey = (s: string) => s.replace(/[.#$\[\]/]/g, "_");

/** Personal totals for the signed-in user (live). */
export function watchMyStats(uid: string, cb: (t: Totals) => void): () => void {
  return onValue(ref(db(), `users/${uid}/stats`), (snap) => cb({ ...EMPTY_TOTALS, ...(snap.val() ?? {}) }));
}

/** Top players, ranked by wins, then win rate, then catches. Live. */
export function watchLeaderboard(limit: number, cb: (rows: LeaderEntry[]) => void, onError: () => void): () => void {
  // Server-side: only the top `limit` by wins are downloaded (needs the ".indexOn" rule on wins).
  const q = query(ref(db(), "leaderboard"), orderByChild("wins"), limitToLast(limit));
  return onValue(q, (snap) => {
    const rows = Object.values((snap.val() ?? {}) as Record<string, LeaderEntry>)
      .filter((x) => x && x.games > 0)
      .sort((a, b) => b.wins - a.wins || rate(b) - rate(a) || b.catches - a.catches || a.uid.localeCompare(b.uid));
    cb(rows);
  }, onError);
}

export const rate = (t: Totals) => (t.games ? t.wins / t.games : 0);
