import { useCallback, useEffect, useState } from "react";

function EmptyState({ title, detail }) {
  return (
    <div className="gm-empty">
      <strong>{title}</strong>
      <p>{detail}</p>
    </div>
  );
}

export default function SmartMeters() {
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/paper/metrics", { cache: "no-store" });
      const payload = await res.json().catch(() => null);
      if (!res.ok || payload?.ok === false) {
        throw new Error(payload?.error || `Request failed (${res.status})`);
      }
      setMetrics(payload?.data ?? payload ?? null);
    } catch (e) {
      setError(e?.message || "Paper metrics are unavailable.");
      setMetrics(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const hasData = Boolean(metrics && (metrics.tradeCount > 0 || metrics.currentEquity !== null));

  return (
    <div className="smartmeters-root">
      <style>{`
        .smartmeters-root{display:flex;flex-direction:column;gap:14px}
        .smartmeters-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
        .smartmeters-metric{border:1px solid var(--border);border-radius:11px;background:#ffffff03;padding:11px 12px}
        .smartmeters-metric-value{font-size:18px;font-weight:850;margin-top:7px;overflow-wrap:anywhere}
      `}</style>

      <section className="gm-card">
        <div className="gm-card-head">
          <div>
            <h2>SmartMeters — simulated paper metrics</h2>
            <p>
              These numbers come only from server-computed paper trading. There is no
              real profit, no real account, and no broker connection.
            </p>
          </div>
          <button type="button" className="gm-btn" onClick={load} disabled={loading}>
            {loading ? "Loading…" : "Refresh"}
          </button>
        </div>

        {error && <div className="gm-notice danger">{error}</div>}

        {!hasData && !loading && !error && (
          <EmptyState
            title="No paper activity yet"
            detail="Open a paper trade to populate simulated metrics. Unrealized PnL stays unavailable until a trusted price feed is configured."
          />
        )}

        {hasData && (
          <>
            <div className="smartmeters-grid">
              <div className="smartmeters-metric">
                <div className="gm-muted gm-small">Realized PnL (simulated)</div>
                <div className="smartmeters-metric-value">
                  {metrics.realizedPnl === null ? "—" : metrics.realizedPnl}
                </div>
              </div>
              <div className="smartmeters-metric">
                <div className="gm-muted gm-small">Unrealized PnL</div>
                <div className="smartmeters-metric-value">
                  {metrics.unrealizedPnl === null ? "Unavailable" : metrics.unrealizedPnl}
                </div>
              </div>
              <div className="smartmeters-metric">
                <div className="gm-muted gm-small">Daily drawdown</div>
                <div className="smartmeters-metric-value">
                  {metrics.dailyDrawdownPct === null ? "—" : `${metrics.dailyDrawdownPct.toFixed(2)}%`}
                </div>
              </div>
              <div className="smartmeters-metric">
                <div className="gm-muted gm-small">Tokens used</div>
                <div className="smartmeters-metric-value">
                  {metrics.tokensTotal === null
                    ? metrics.tokensUsed
                    : `${metrics.tokensUsed} / ${metrics.tokensTotal}`}
                </div>
              </div>
            </div>
            <p className="gm-muted gm-small" style={{ marginTop: 10 }}>
              Risk level: {metrics.riskLevel}. Win rate:{" "}
              {metrics.winRate === null ? "—" : `${(metrics.winRate * 100).toFixed(1)}%`}.
              Open positions: {metrics.openCount}. Total trades: {metrics.tradeCount}.
            </p>
          </>
        )}
      </section>

      <div className="gm-notice">
        <strong>Boundary:</strong> paper trading only. Auto Paper requires owner
        opt-in. Real broker credentials and MT5 execution are banned.
      </div>
    </div>
  );
}