import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Avatar, Button, Card, Dialog, Notice, SectionHeader } from "../ui/components";
import { deleteMyStats, EMPTY_TOTALS, rate, watchLeaderboard, watchMyStats, type LeaderEntry, type Totals } from "../backend/stats";
import { currentAccount, deleteAccount, onlineAvailable, signIn as ensureSignedIn, signInWithGoogle, signOutAccount, watchAccount } from "../backend/firebase";
import { clock, distance, speed } from "../util/format";

export function StatsScreen() {
  const nav = useNavigate();
  if (onlineAvailable()) return <OnlineStats />;
  return (
    <div className="page"><div className="container">
      <div className="topbar"><Button kind="ghost" small onClick={() => nav("/")}>← Back</Button><div className="grow"><h2>Stats & leaderboard</h2></div></div>
      <Notice title="Online play isn't set up on this server" icon="☁️" body="Stats and the leaderboard need the Firebase web config in config.json." />
    </div></div>
  );
}

function OnlineStats() {
  const nav = useNavigate();
  // Start unknown (not "signed out") so a returning Google user never sees the sign-in card flash.
  const [acct, setAcct] = useState<ReturnType<typeof currentAccount> | undefined>(undefined);
  const known = acct !== undefined;
  const [mine, setMine] = useState<Totals>(EMPTY_TOTALS);
  const [board, setBoard] = useState<LeaderEntry[] | null>(null);
  const [boardError, setBoardError] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => watchAccount((a) => setAcct(a ?? null)), []);
  // The leaderboard is only readable once signed in, so give new visitors a guest session first.
  useEffect(() => {
    if (!known) return;
    let live = true, stop = () => {};
    setBoardError(false);
    ensureSignedIn()
      .then(() => { if (live) stop = watchLeaderboard(20, setBoard, () => setBoardError(true)); })
      .catch(() => { if (live) setBoardError(true); });
    return () => { live = false; stop(); };
  }, [known, acct?.uid]);
  useEffect(() => {
    setMine(EMPTY_TOTALS);
    return acct?.google ? watchMyStats(acct.uid, setMine) : undefined;
  }, [acct?.uid, acct?.google]);

  async function signIn() {
    setBusy(true); setError(null);
    try { await signInWithGoogle(); }
    catch (e: any) { setError(e?.message ?? "Sign-in failed"); }
    finally { setBusy(false); }
  }

  async function erase() {
    setConfirmDelete(false); setBusy(true); setError(null);
    try { await deleteAccount(deleteMyStats); }
    catch (e: any) { setError(e?.message ?? "Couldn't delete your account"); }
    finally { setBusy(false); }
  }

  return (
    <div className="page"><div className="container">
      <div className="topbar">
        <Button kind="ghost" small onClick={() => nav("/")}>← Back</Button>
        <div className="grow"><h2>Stats & leaderboard</h2></div>
      </div>

      {error && <Notice title={error} icon="⚠️" color="var(--danger)" />}

      {!known ? (
        <p className="muted center">Loading your account…</p>
      ) : !acct?.google ? (
        <Card>
          <div className="card-title"><span className="icon">🏅</span><div><h2>Save your progress</h2>
            <div className="muted">Sign in with Google to keep wins, catches and stats across games and devices. Guests play without saving.</div></div></div>
          <Button block disabled={busy} loading={busy} onClick={signIn}>Sign in with Google</Button>
        </Card>
      ) : (
        <Card>
          <div className="row">
            {acct.photo ? <img src={acct.photo} alt="" width={40} height={40} style={{ borderRadius: 20 }} /> : <Avatar emoji="🙂" color={0} size={40} />}
            <div className="grow"><strong>{acct.name ?? "Signed in"}</strong><div className="muted small">Stats are saved to this account</div></div>
            <Button kind="ghost" small onClick={() => signOutAccount()}>Sign out</Button>
          </div>
        </Card>
      )}

      {acct?.google && (
        <>
          <SectionHeader title="Your stats" />
          <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
            <Stat label="Games" value={mine.games} />
            <Stat label="Wins" value={mine.wins} />
            <Stat label="Win rate" value={`${Math.round(rate(mine) * 100)}%`} />
            <Stat label="Catches" value={mine.catches} />
            <Stat label="Time survived" value={clock(mine.survivedMs)} />
            <Stat label="Distance" value={distance(mine.distanceMeters)} />
            <Stat label="Top speed" value={speed(mine.topSpeedMps)} />
          </div>
          <div><Button kind="ghost" small color="var(--danger)" disabled={busy} onClick={() => setConfirmDelete(true)}>Delete my account and stats</Button></div>
        </>
      )}

      <SectionHeader title="Leaderboard" />
      <p className="muted small">Ranked by wins, then win rate, then catches.</p>
      {boardError ? <p className="muted">Couldn't load the leaderboard. Check your connection.</p>
        : !board ? <p className="muted">Loading…</p>
        : board.length === 0 && <p className="muted">No ranked games yet. Finish one while signed in and you'll appear here.</p>}
      {(board ?? []).map((r, i) => (
        <div key={r.uid} className="list-row" style={{ background: r.uid === acct?.uid ? "color-mix(in srgb, var(--signal) 12%, var(--n2))" : undefined }}>
          <span className="grotesk" style={{ width: 26, fontWeight: 700 }}>{i + 1}</span>
          <Avatar emoji={r.avatar} color={0} />
          <div className="grow"><strong>{r.name}</strong><div className="muted small">{r.games} {r.games === 1 ? "game" : "games"} · {Math.round(rate(r) * 100)}% win rate</div></div>
          <div style={{ textAlign: "right" }}><div className="grotesk" style={{ fontWeight: 700 }}>{r.wins} {r.wins === 1 ? "win" : "wins"}</div><div className="tiny muted">{r.catches} {r.catches === 1 ? "catch" : "catches"}</div></div>
        </div>
      ))}
      {confirmDelete && <Dialog title="Delete your account and stats?" onClose={() => setConfirmDelete(false)}
        actions={<><Button kind="ghost" onClick={() => setConfirmDelete(false)}>Keep them</Button><Button kind="ghost" color="var(--danger)" onClick={erase}>Delete</Button></>}>
        <p className="muted">Your totals and leaderboard entry are removed for good. Google will ask you to confirm it's you.</p></Dialog>}
    </div></div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <Card style={{ minWidth: 140, flex: "1 1 140px" }}>
      <div className="label-caps">{label}</div>
      <h3 style={{ margin: "4px 0 0" }}>{value}</h3>
    </Card>
  );
}
