import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AGENTS,
  appendStep,
  buildCandles,
  fmtPrice,
  loadState,
  meterOf,
  saveState,
  seedForDate,
  utcClock,
  vwapOf,
} from "../hub/singleDashboard.js";
import "./SingleDashboard.css";

const WARNING = "DEMO ONLY - Ye real trading / real live price NAHI hai. Sirf seekhne ke liye.";

function Modal({ title, onClose, children }) {
  return (
    <div className="sd-overlay" onClick={onClose}>
      <div
        className="sd-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sd-modal-top">
          <div className="sd-modal-title">{title}</div>
          <button type="button" className="sd-close" onClick={onClose} aria-label="Band karo">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function CandleChart({ candles }) {
  const W = 600;
  const H = 240;
  const PAD = 8;
  const min = Math.min(...candles.map((c) => c.l));
  const max = Math.max(...candles.map((c) => c.h));
  const y = (p) => PAD + (1 - (p - min) / (max - min || 1)) * (H - PAD * 2);
  const step = (W - PAD * 2) / candles.length;
  const bw = Math.max(2, step * 0.6);
  return (
    <svg
      className="sd-chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`DEMO candle chart, ${candles.length} candles, seeded random walk, no real market`}
    >
      {candles.map((c, i) => {
        const x = PAD + i * step + step / 2;
        const up = c.c >= c.o;
        const col = up ? "#3df08c" : "#ff4d5e";
        const top = y(Math.max(c.o, c.c));
        const hgt = Math.max(1.5, Math.abs(y(c.o) - y(c.c)));
        return (
          <g key={i}>
            <line x1={x} x2={x} y1={y(c.h)} y2={y(c.l)} stroke={col} strokeWidth="1" />
            <rect className="sd-candle" x={x - bw / 2} y={top} width={bw} height={hgt} fill={col} />
          </g>
        );
      })}
    </svg>
  );
}

export default function SingleDashboard() {
  const [state, setState] = useState(() =>
    loadState(typeof window !== "undefined" ? window.localStorage : { getItem: () => null }),
  );
  const [modal, setModal] = useState(null);
  const [clock, setClock] = useState(() => utcClock());
  const [tele, setTele] = useState(null);

  useEffect(() => {
    const id = setInterval(() => setClock(utcClock()), 1000);
    return () => clearInterval(id);
  }, []);

  const candles = useMemo(() => buildCandles(seedForDate()), []);
  const price = candles[candles.length - 1].c;
  const vwap = vwapOf(candles);
  const meter = meterOf(candles);

  const update = useCallback((next) => {
    setState(next);
    if (typeof window !== "undefined") saveState(window.localStorage, next);
  }, []);

  const startMission = useCallback(() => {
    const now = new Date();
    const base = { ...state, missionActive: true, startedAt: state.startedAt || now.toISOString() };
    update(appendStep(base, "MISSION STARTED", now));
  }, [state, update]);

  const openTelemetry = useCallback(() => {
    setTele(null);
    setModal({ type: "telemetry" });
    const t0 = Date.now();
    requestAnimationFrame(() => {
      const mem = typeof performance !== "undefined" ? performance.memory : null;
      setTele({
        cores: typeof navigator !== "undefined" ? navigator.hardwareConcurrency ?? null : null,
        memoryMB: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null,
        latencyMs: Date.now() - t0,
      });
    });
  }, []);

  const trade = useCallback(
    (side) => {
      const now = new Date();
      update(appendStep(state, `DEMO ${side} CLICK`, now));
      setModal({ type: "trade", side, meter, price: fmtPrice(price), time: utcClock(now) });
    },
    [state, update, meter, price],
  );

  const close = useCallback(() => setModal(null), []);

  return (
    <div className="sd-root">
      <div className="sd-warning" role="note">
        <span className="sd-warning-icon" aria-hidden="true">⚠️</span>
        <span>{WARNING}</span>
      </div>

      <div className="sd-shell">
        <header className="sd-top">
          <div className="sd-brand">
            GRANDMASTER DIGITAL HUB <span className="sd-subbrand">| SINGLE DASHBOARD - PRO MAX</span>
          </div>
          <div className="sd-top-meta">
            <span className="sd-wa">WhatsApp: +92 333 3019520</span>
            <span className="sd-clock" aria-label="Live UTC clock">{clock} UTC</span>
          </div>
        </header>

        <section className="sd-card" aria-label="Mission control">
          <h2 className="sd-h">1 · MISSION CONTROL</h2>
          <div className="sd-mc-grid">
            <button type="button" className="sd-btn sd-btn-gold" onClick={startMission}>START MISSION</button>
            <button type="button" className="sd-btn" onClick={() => setModal({ type: "agents" })}>AGENTS</button>
            <button type="button" className="sd-btn" onClick={openTelemetry}>TELEMETRY</button>
            <button type="button" className="sd-btn" onClick={() => setModal({ type: "timeline" })}>TIMELINE</button>
          </div>
          {state.missionActive && state.startedAt && (
            <div className="sd-mission-on">Mission Started - {utcClock(new Date(state.startedAt))}</div>
          )}
        </section>

        <section className="sd-card" aria-label="ASP terminal demo">
          <h2 className="sd-h">
            2 · ASP TERMINAL <span className="sd-demo-pill">DEMO</span>
          </h2>
          <div className="sd-trade-grid">
            <button type="button" className="sd-btn sd-buy" onClick={() => trade("BUY")}>BUY - LONG</button>
            <button type="button" className="sd-btn sd-sell" onClick={() => trade("SELL")}>SELL - SHORT</button>
          </div>
          <CandleChart candles={candles} />
          <div className="sd-display">
            Price: <b>{fmtPrice(price)}</b> (DEMO) <span className="sd-sep">|</span> VWAP: <b>{fmtPrice(vwap)}</b> (DEMO)
          </div>
          <div className="sd-chart-note">
            DEMO deterministic random walk · seed {seedForDate()} · {candles.length} candles · koi real market nahi
          </div>
        </section>

        <p className="sd-foot">
          DEMO ONLY · koi real trade, real live price, broker ya paisa connected nahi. BUY/SELL sirf educational
          demo modal kholte hain. Real trading se pehle seekho aur risk samjho.
        </p>
      </div>

      {modal?.type === "agents" && (
        <Modal title="AGENTS - 6 BOTS (DEMO)" onClose={close}>
          <ul className="sd-agents">
            {AGENTS.map((a) => (
              <li key={a.name} className="sd-agent">
                <div className="sd-agent-top">
                  <span className="sd-agent-name">{a.name}</span>
                  <span className="sd-demo-pill">DEMO</span>
                </div>
                <div className="sd-agent-kaam">{a.kaam}</div>
              </li>
            ))}
          </ul>
        </Modal>
      )}

      {modal?.type === "telemetry" && (
        <Modal title="REAL BROWSER TELEMETRY" onClose={close}>
          <div className="sd-tele">
            <div className="sd-tele-row"><span>CPU</span><b>{tele?.cores ?? "N/A"} cores (navigator.hardwareConcurrency)</b></div>
            <div className="sd-tele-row"><span>Memory</span><b>{tele ? (tele.memoryMB != null ? `${tele.memoryMB} MB used JS heap` : "N/A (browser restricted)") : "measuring…"}</b></div>
            <div className="sd-tele-row"><span>Latency</span><b>{tele?.latencyMs != null ? `${tele.latencyMs} ms (frame delay, Date.now diff)` : "measuring…"}</b></div>
          </div>
          <p className="sd-modal-note">Ye real browser values hain — market data ya server telemetry nahi.</p>
        </Modal>
      )}

      {modal?.type === "timeline" && (
        <Modal title="MISSION TIMELINE (localStorage)" onClose={close}>
          {state.timeline.length === 0 ? (
            <p className="sd-modal-note">Abhi koi step nahi. START MISSION dabao.</p>
          ) : (
            <ul className="sd-timeline">
              {[...state.timeline].reverse().map((s, i) => (
                <li key={`${s.ts}-${i}`}>
                  <span className="sd-tl-time">{s.ts.slice(11, 19)} UTC</span>
                  <span className="sd-tl-label">{s.label}</span>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}

      {modal?.type === "trade" && (
        <Modal title={`DEMO ${modal.side} ORDER`} onClose={close}>
          <div className="sd-trade-msg">
            DEMO ONLY - Real trade nahi hua. Meter= {modal.meter}, Price= {modal.price}, Time= {modal.time}
          </div>
        </Modal>
      )}
    </div>
  );
}