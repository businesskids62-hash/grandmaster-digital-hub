import React, { useState } from "react";

const SingularBotPanel = () => {
  const [value, setValue] = useState(50);
  const [signal, setSignal] = useState("WAIT");

  const handleAsk = () => {
    const next = Math.floor(Math.random() * 101);
    setValue(next);
    if (next > 70) setSignal("BUY");
    else if (next < 30) setSignal("SELL");
    else setSignal("WAIT");
  };

  const riskColors = { HIGH: "#ff4d5e", MEDIUM: "#f5b83d", LOW: "#3df08c" };
  const riskLevels = { HIGH: "HIGH", MEDIUM: "MEDIUM", LOW: "LOW" };

  return (
    <div className="sb-root">
      <div className="sb-shell">
        <header className="sb-top">
          <div className="sb-brand">
            <span className="sb-sigil" aria-hidden="true">G</span>
            <div>
              <div className="sb-title">SINGULAR BOARD</div>
              <div className="sb-sub">BEGINNER DEMO \u00b7 DEMO ONLY</div>
            </div>
          </div>
          <span className="sb-demo-pill">DEMO ONLY</span>
        </header>

        <section className="sb-card" aria-label="Singular trade bot meter">
          <div className="sb-meter-wrap">
            <div className="sb-dial-track"></div>
            <div className="sb-dial-fill"></div>
            <div className="sb-dial-center"><span className="sb-dial-value">{value}</span></div>
          </div>
          <div className="sb-verdict" style="color: {riskColors[riskLevels[signal]]}">{signal} \u2014 ABHI RUK JAO</div>
          <div className="sb-risk">
            <span className="sb-risk-label">RISK</span>
            <span className="sb-risk-text" style="color: {riskColors[riskLevels[signal]]}">{riskLevels[signal]}</span>
          </div>
        </section>

        <section className="sb-board">
          <div className="sb-box">
            <div className="sb-box-label">Aaj Ka Signal</div>
            <div className="sb-box-value" style="color: var(--mu)">{signal}</div>
            <div className="sb-box-sub">DEMO</div>
          </div>
          <div className="sb-box">
            <div className="sb-box-label">Meter Strength</div>
            <div className="sb-box-value">{value}</div>
            <div className="sb-box-sub">/ 100</div>
          </div>
          <div className="sb-box">
            <div className="sb-box-label">Risk Level</div>
            <div className="sb-box-value" style="color: var(--mu)">{riskLevels[signal]}</div>
            <div className="sb-box-sub">3</div>
          </div>
          <div className="sb-box sb-box-wide">
            <span className="sb-bot-avatar" aria-hidden="true">\u{1f916}</span>
            <div>
              <div className="sb-bot-caption">BOT KI BAAT \u2014 DEMO</div>
              <div className="sb-bot-text">Aaj market slow hai, ruk jao.</div>
            </div>
          </div>
        </section>

        <button type="button" className="sb-ask" onClick={handleAsk} aria-label="Bot se poocho \u2014 naya demo signal">
          BOT SE POOCHO
          <span className="sb-ask-demo">DEMO \u00b7 RANDOM VALUE</span>
        </button>
        <p className="sb-foot">
          DEMO ONLY \u2014 koi real market data, broker ya paisa connected nahi. Ye signal sirf education ke liye simulated hai. Real trading se pehle seekho aur risk samjho.
        </p>
      </div>
    </div>
  );
};

export default SingularBotPanel;