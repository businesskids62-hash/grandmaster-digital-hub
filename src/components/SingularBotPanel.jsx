import React, { useState, useEffect, useRef, useCallback } from "react";

// ─── constants ───────────────────────────────────────────────────────────────
const BRIDGE = "http://127.0.0.1:8000";
const POLL_MS = 2000;
const PIP = 0.10;
const SIM_SL = 150 * PIP;
const SIM_TP = 300 * PIP;

// ─── money formatter ─────────────────────────────────────────────────────────
const money = (n) =>
  n == null ? "–" : "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ─── initial simulation state (created fresh per mount) ──────────────────────
function makeSimState() {
  return {
    px: 2650,
    bal: 10000,
    equity: 10000,
    botState: "STOPPED",
    trade: null,
    conf: 50,
    sig: "—",
    candles: [],
    hi: 2650,
    lo: 2650,
  };
}

// ─── candle sparkline SVG ────────────────────────────────────────────────────
function CandleChart({ candles }) {
  if (!candles || candles.length === 0) {
    return (
      <svg viewBox="0 0 300 130" preserveAspectRatio="none" style={{ width: "100%", height: 150, display: "block", marginTop: 8 }} aria-label="XAUUSD candles">
        <text x="150" y="70" textAnchor="middle" fill="var(--mu)" fontSize="12">No candle data yet</text>
      </svg>
    );
  }
  const mn = Math.min(...candles.map((x) => x.l));
  const mx = Math.max(...candles.map((x) => x.h));
  const rng = (mx - mn) || 1;
  const Y = (v) => 124 - ((v - mn) / rng) * 118;
  const w = 300 / Math.max(30, candles.length);
  return (
    <svg viewBox="0 0 300 130" preserveAspectRatio="none" style={{ width: "100%", height: 150, display: "block", marginTop: 8 }} aria-label="XAUUSD candles">
      {candles.map((x, i) => {
        const cx = i * w + w / 2;
        const col = x.c >= x.o ? "var(--ok)" : "var(--bad)";
        const top = Y(Math.max(x.o, x.c));
        const bot = Y(Math.min(x.o, x.c));
        return (
          <g key={i}>
            <line x1={cx} x2={cx} y1={Y(x.h)} y2={Y(x.l)} stroke={col} strokeWidth={1} />
            <rect x={cx - w * 0.3} y={top} width={w * 0.6} height={Math.max(1.5, bot - top)} fill={col} />
          </g>
        );
      })}
    </svg>
  );
}

//
// ─── main component ───────────────────────────────────────────────────────────
  
  
  
  const ay = 100 + 80 * Math.sin(a);
  const arcD = `M20 100 A80 80 0 0 1 ${ax} ${ay}`;
  return (
    <svg viewBox="0 0 200 112" style={{ height: 130, width: "100%" }} aria-label="Singular meter">
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--ln)" strokeWidth="14" />
      <path d={arcD} fill="none" stroke="var(--gold)" strokeWidth="14" />
      <line x1="100" y1="100" x2={nx} y2={ny} stroke="var(--tx)" strokeWidth="3" />
      <circle cx="100" cy="100" r="6" fill="var(--tx)" />
    </svg>
  );
}

// ─── main component ───────────────────────────────────────────────────────────
const SingularBotPanel = () => {
  const [bridgeUp, setBridgeUp] = useState(false);
  const [bridgeData, setBridgeData] = useState(null);
  const [sim, setSim] = useState(makeSimState);
  const inflight = useRef(false);
  const intervalRef = useRef(null);
  const simRef = useRef(sim);
  simRef.current = sim;

  // ── fetch bridge status ──
  const fetchStatus = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      const res = await fetch(BRIDGE + "/status", { cache: "no-store", signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error("bad status");
      const data = await res.json();
      setBridgeData(data);
      setBridgeUp(true);
    } catch {
      setBridgeData(null);
      setBridgeUp(false);
    } finally {
      inflight.current = false;
    }
  }, []);

  // ── simulation tick ──
  const simTick = useCallback(() => {
    if (bridgeUp) return; // never simulate while bridge is live
    setSim((prev) => {
      const s = { ...prev };
      s.px = Math.max(1000, s.px + (Math.random() - 0.5) * 1.2);
      s.hist = [...s.hist, s.px].slice(-60);
      s.hi = Math.max(s.hi, s.px);
      s.lo = Math.min(s.lo, s.px);
      // build candle
      let cur = s.cur ? { ...s.cur } : { o: s.px, h: s.px, l: s.px, c: s.px, n: 0 };
      cur.h = Math.max(cur.h, s.px);
      cur.l = Math.min(cur.l, s.px);
      cur.c = s.px;
      cur.n += 1;
      let candles = s.candles;
      if (cur.n >= 5) {
        candles = [...s.candles, cur].slice(-40);
        cur = null;
      }
      s.cur = cur;
      s.candles = candles;
      // SL/TP check
      let trade = s.trade;
      let bal = s.bal;
      if (trade) {
        const pl = trade.side === "BUY" ? s.px - trade.entry : trade.entry - s.px;
        if (pl <= -SIM_SL || pl >= SIM_TP) {
          bal = s.bal + pl;
          trade = null;
        }
      }
      // signal
      const h = s.hist.slice(-10);
      let sig = "WAIT", conf = 0;
      if (h.length >= 10) {
        const d = h[9] - h[0];
        conf = Math.min(100, Math.round(Math.abs(d) * 20));
        sig = conf < 50 ? "WAIT" : d > 0 ? "BUY" : "SELL";
      }
      // auto-open if running and no trade
      if (s.botState === "RUNNING" && !trade && sig !== "WAIT") {
        trade = { side: sig, entry: s.px };
      }
      return { ...s, trade, bal, candles, cur: s.cur };
    });
  }, [bridgeUp]);

  // ── polling & sim interval ──
  useEffect(() => {
    fetchStatus();
    const pollId = setInterval(fetchStatus, POLL_MS);
    const simId = setInterval(simTick, 1000);
    return () => {
      clearInterval(pollId);
      clearInterval(simId);
    };
  }, [fetchStatus, simTick]);

  // ── bridge action ──
  const act = useCallback(async (cmd) => {
    if (bridgeUp) {
      try {
        const res = await fetch(BRIDGE + "/" + cmd, { method: "POST" });
        if (!res.ok) throw new Error("bad");
        const data = await res.json();
        setBridgeData(data);
        return;
      } catch {
        setBridgeData(null);
        setBridgeUp(false);
      }
    }
    // simulation fallback
    setSim((prev) => {
      const s = { ...prev };
      if (cmd === "start") s.botState = "RUNNING";
      else if (cmd === "pause" && s.botState === "RUNNING") s.botState = "PAUSED";
      else if (cmd === "stop") {
        if (s.trade) {
          const pl = s.trade.side === "BUY" ? s.px - s.trade.entry : s.trade.entry - s.px;
          s.bal = s.bal + pl;
          s.trade = null;
        }
        s.botState = "STOPPED";
      }
      return s;
    });
  }, [bridgeUp]);

  // ── unified view ──
  const isSim = !bridgeUp || !bridgeData;
  let view;
  if (!isSim && bridgeData) {
    const cs = bridgeData.candles || [];
    view = {
      src: "mt5",
      px: bridgeData.price,
      bal: bridgeData.balance,
      equity: bridgeData.equity,
      botState: bridgeData.status || "STOPPED",
      trade: bridgeData.open_trade || null,
      sig: bridgeData.signal || "WAIT",
      conf: bridgeData.confidence || 0,
      candles: cs,
      hi: cs.length ? Math.max(...cs.map((x) => x.h)) : null,
      lo: cs.length ? Math.min(...cs.map((x) => x.l)) : null,
      msg: bridgeData.msg || "",
      connected: !!bridgeData.connected,
      symbol: bridgeData.symbol || "XAUUSD",
    };
  } else {
    const h = sim.hist.slice(-10);
    let sig = "WAIT", conf = 0;
    if (h.length >= 10) {
      const d = h[9] - h[0];
      conf = Math.min(100, Math.round(Math.abs(d) * 20));
      sig = conf < 50 ? "WAIT" : d > 0 ? "BUY" : "SELL";
    }
    const simPL = sim.trade
      ? (sim.trade.side === "BUY" ? sim.px - sim.trade.entry : sim.trade.entry - sim.px)
      : 0;
    view = {
      src: "sim",
      px: sim.px,
      bal: sim.bal,
      equity: null,
      botState: sim.botState,
      trade: sim.trade ? { side: sim.trade.side, price: sim.trade.entry, profit: simPL } : null,
      sig,
      conf,
      candles: [...sim.candles, ...(sim.cur ? [sim.cur] : [])].slice(-30),
      hi: sim.hi,
      lo: sim.lo,
      msg: "Bridge Offline - Showing Simulated Demo",
      connected: false,
      symbol: "XAUUSD",
    };
  }

  const statusColor = view.botState === "RUNNING" ? "var(--ok)" : view.botState === "PAUSED" ? "var(--gold)" : "var(--bad)";
  const pxStr = view.px == null ? "–" : Number(view.px).toFixed(isSim ? 2 : 3);

  return (
    <div style={{ maxWidth: 760, margin: "0 auto", padding: 14, color: "var(--tx)", fontFamily: '"Trebuchet MS", Verdana, sans-serif' }}>

      {/* DEMO banner */}
      <div style={{ background: "var(--bad)", color: "#fff", textAlign: "center", padding: "7px", fontWeight: 700, borderRadius: 8, fontSize: 14, marginBottom: 8 }}>
        DEMO ONLY – No Real Money
      </div>

      {/* Bridge status note */}
      <p style={{ color: "var(--mu)", fontSize: 13, textAlign: "center", margin: "0 0 10px", minHeight: 18 }}>
        {!bridgeUp
          ? "Bridge Offline - Showing Simulated Demo"
          : view.connected
            ? `Price feed: MT5 DEMO · ${view.symbol}${view.msg ? " · " + view.msg : ""}`
            : `Bridge online, MT5 not connected: ${view.msg}`}
      </p>

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <div>
          <h2 style={{ font: "700 18px Georgia,serif", margin: 0 }}>Waseem_Grandmaster_Singular</h2>
          <p style={{ color: "var(--mu)", fontSize: 13, margin: "2px 0 0" }}>Single bot · XAUUSD only</p>
        </div>
        <span style={{ border: "1px solid var(--ln)", borderRadius: 99, padding: "4px 12px", fontSize: 14 }}>
          Hub backend: <b style={{ color: bridgeUp ? "var(--ok)" : "var(--bad)" }}>{bridgeUp ? "Online" : "Offline"}</b>
        </span>
      </div>

      {/* Status card */}
      <div style={{ background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 12, padding: 14, marginBottom: 12 }}>
        <div style={{ color: "var(--mu)", fontSize: 13 }}>Status</div>
        <div style={{ font: "700 30px Georgia,serif", color: statusColor }}>{view.botState}</div>
      </div>

      {/* Control buttons */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 12 }}>
        <button onClick={() => act("start")} style={{ fontWeight: 700, padding: "16px 0", border: "2px solid var(--ok)", borderRadius: 10, background: "var(--ok)", color: "#06210f", cursor: "pointer", fontSize: 16 }}>START</button>
        <button onClick={() => act("pause")} style={{ fontWeight: 700, padding: "16px 0", border: "2px solid var(--ln)", borderRadius: 10, background: "var(--sf)", color: "var(--tx)", cursor: "pointer", fontSize: 16 }}>PAUSE</button>
        <button onClick={() => act("stop")} style={{ fontWeight: 700, padding: "16px 0", border: "2px solid var(--bad)", borderRadius: 10, background: "var(--bad)", color: "#fff", cursor: "pointer", fontSize: 16 }}>STOP</button>
      </div>

      {/* Price + candle card */}
      <div style={{ background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 12, padding: 14, marginBottom: 12 }}>
        <div style={{ color: "var(--mu)", fontSize: 13 }}>
          {isSim ? "XAUUSD price (SIMULATED – demo only)" : "XAUUSD price (MT5 DEMO)"}
        </div>
        <div style={{ font: "700 34px Georgia,serif", color: "var(--ok)", margin: "4px 0" }}>{pxStr}</div>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid var(--ln)" }}>
          <span style={{ color: "var(--mu)" }}>High / Low</span>
          <b>{view.hi == null ? "–" : view.hi.toFixed(2) + " / " + view.lo.toFixed(2)}</b>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "7px 0" }}>
          <span style={{ color: "var(--mu)" }}>Candle timer</span>
          <b>{isSim
            ? "0:" + (5 - (sim.cur ? sim.cur.n : 0))
            : "0:" + String(60 - new Date().getSeconds()).padStart(2, "0")}
          </b>
        </div>
        <CandleChart candles={view.candles} />
      </div>

      {/* Gauge / meter card */}
      <div style={{ background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 12, padding: 14, marginBottom: 12 }}>
        <div style={{ color: "var(--mu)", fontSize: 13, marginBottom: 4 }}>Singular Meter · DEMO ONLY</div>
        <Gauge conf={view.conf} />
        <div style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid var(--ln)" }}>
          <span style={{ color: "var(--mu)" }}>Signal</span>
          <b style={{ color: view.sig === "BUY" ? "var(--ok)" : view.sig === "SELL" ? "var(--bad)" : "var(--mu)" }}>{view.sig}</b>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "7px 0" }}>
          <span style={{ color: "var(--mu)" }}>Confidence</span>
          <b>{view.conf} / 100</b>
        </div>
      </div>

      {/* Balance + trade card */}
      <div style={{ background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 12, padding: 14, marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid var(--ln)" }}>
          <span style={{ color: "var(--mu)" }}>Balance (demo)</span>
          <b>{money(view.bal)}</b>
        </div>
        {view.equity != null && (
          <div style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid var(--ln)" }}>
            <span style={{ color: "var(--mu)" }}>Equity</span>
            <b>{money(view.equity)}</b>
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", padding: "7px 0" }}>
          <span style={{ color: "var(--mu)" }}>Open Trade</span>
          <b>
            {view.trade
              ? `${view.trade.side} 0.01 @ ${Number(view.trade.price).toFixed(2)} (${view.trade.profit >= 0 ? "+" : ""}${Number(view.trade.profit).toFixed(2)})`
              : "None"}
          </b>
        </div>
      </div>

      {/* Rules footer */}
      <div style={{ background: "var(--sf)", border: "1px solid var(--ln)", borderRadius: 12, padding: 14, color: "var(--mu)", fontSize: 13 }}>
        Rules: max 1 open trade · lot 0.01 · SL 150 pips · TP 300 pips · no martingale · no grid.
      </div>

    </div>
  );
};

export default SingularBotPanel;
