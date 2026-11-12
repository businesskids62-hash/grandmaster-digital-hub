import React, { useCallback, useState } from "react";
import {
  classifyMeter,
  loadState,
  saveState,
  randomValue,
} from "../hub/singularBoard.js";
import "./SingularBoard.css";

const RADIUS = 84;
const CIRC = 2 * Math.PI * RADIUS;

function TrafficLight({ level }) {
  return (
    <span className="sb-traffic" aria-hidden="true">
      <i className={`sb-light${level === "HIGH" ? " on-red" : ""}`} />
      <i className={`sb-light${level === "MEDIUM" ? " on-yellow" : ""}`} />
      <i className={`sb-light${level === "LOW" ? " on-green" : ""}`} />
    </span>
  );
}

export default function SingularBoard() {
  const [state, setState] = useState(() =>
    loadState(typeof window !== "undefined" ? window.localStorage : { getItem: () => null }),
  );
  const meter = classifyMeter(state.value);

  const askBot = useCallback(() => {
    const next = { value: randomValue() };
    setState(next);
    if (typeof window !== "undefined") saveState(window.localStorage, next);
  }, []);

  const dashoffset = CIRC * (1 - meter.value / 100);

  return (
    <div className="sb-root">
      <div className="sb-warning" role="note">
        <span className="sb-warning-icon" aria-hidden="true">⚠️</span>
        <span>
          Ye real trading advice NAHI hai. Sirf seekhne ke liye DEMO hai. Real paisa lagane se pehle seekho.
        </span>
      </div>

      <div className="sb-shell">
        <header className="sb-top">
          <div className="sb-brand">
            <span className="sb-sigil" aria-hidden="true">G</span>
            <div>
              <div className="sb-title">SINGULAR BOARD</div>
              <div className="sb-sub">BEGINNER DEMO · SEEKHNE KE LIYE</div>
            </div>
          </div>
          <span className="sb-demo-pill">DEMO ONLY</span>
        </header>

        <section className="sb-card" aria-label="Singular trade bot meter">
          <div className="sb-meter-wrap">
            <div
              className="sb-dial"
              role="img"
              aria-label={`Demo meter ${meter.value} out of 100. Signal ${meter.signal}. Risk ${meter.riskLevel}.`}
            >
              <svg viewBox="0 0 200 200">
                <circle className="sb-dial-track" cx="100" cy="100" r={RADIUS} />
                <circle
                  className="sb-dial-fill"
                  cx="100"
                  cy="100"
                  r={RADIUS}
                  stroke={meter.color}
                  strokeDasharray={CIRC}
                  strokeDashoffset={dashoffset}
                />
              </svg>
              <div className="sb-dial-center">
                <span className="sb-dial-value" style={{ color: meter.color }}>{meter.value}</span>
                <span className="sb-dial-max">/ 100</span>
              </div>
            </div>

            <div className="sb-verdict" style={{ color: meter.color }}>
              {meter.verdict}
              <span className="sb-verdict-en">DEMO EDUCATIONAL SIGNAL</span>
            </div>

            <div className="sb-risk">
              <span className="sb-risk-label">RISK</span>
              <TrafficLight level={meter.riskLevel} />
              <span className="sb-risk-text" style={{ color: meter.riskColor }}>
                {meter.riskUrdu} / {meter.riskLevel}
              </span>
            </div>
          </div>
        </section>

        <section className="sb-board" aria-label="Singular board for beginners">
          <div className="sb-box">
            <div className="sb-box-label">Aaj Ka Signal</div>
            <div className="sb-box-value" style={{ color: meter.color }}>{meter.signal}</div>
            <div className="sb-box-sub">DEMO</div>
          </div>
          <div className="sb-box">
            <div className="sb-box-label">Meter Strength</div>
            <div className="sb-box-value">{meter.value}</div>
            <div className="sb-box-sub">/ 100</div>
          </div>
          <div className="sb-box">
            <div className="sb-box-label">Risk Level</div>
            <div className="sb-box-value" style={{ color: meter.riskColor }}>{meter.riskUrdu}</div>
            <div className="sb-box-sub">{meter.riskLevel}</div>
          </div>
          <div className="sb-box sb-box-wide">
            <span className="sb-bot-avatar" aria-hidden="true">🤖</span>
            <div>
              <div className="sb-bot-caption">BOT KI BAAT · DEMO</div>
              <div className="sb-bot-text">{meter.botLine}</div>
            </div>
          </div>
        </section>

        <button type="button" className="sb-ask" onClick={askBot} aria-label="Bot se poocho — naya demo signal">
          BOT SE POOCHO
          <span className="sb-ask-demo">DEMO · RANDOM VALUE</span>
        </button>

        <p className="sb-foot">
          DEMO ONLY · koi real market data, broker ya paisa connected nahi. Ye signal sirf education ke liye
          simulated hai. Real trading se pehle seekho aur risk samjho.
        </p>
      </div>
    </div>
  );
}