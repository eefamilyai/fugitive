import { Component, type ErrorInfo, type ReactNode } from "react";
import { getPrefs } from "../prefs";

/** Without this, one rendering error leaves a blank page. The lobby is remembered, so reloading leads back to the game. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("screen crashed", error, info.componentStack); }
  render() {
    if (!this.state.failed) return this.props.children;
    const lobby = getPrefs().lastLobby;
    return (
      <div className="page"><div className="container center" style={{ paddingTop: 96 }}>
        <div style={{ fontSize: 56 }}>🛠️</div>
        <h2>Something went wrong</h2>
        <p className="muted">{lobby ? `Reload, then tap Rejoin to get back into ${lobby}.` : "Reload to carry on."}</p>
        <button className="btn primary block" onClick={() => location.assign("/")}>Reload</button>
      </div></div>
    );
  }
}
