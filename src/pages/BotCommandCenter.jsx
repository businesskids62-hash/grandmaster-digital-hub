import { useCallback, useEffect, useRef, useState } from "react";
import {
  BOOT_MS,
  MAX_STRIKES,
  SIGNAL_DEFS,
  START_BALANCE,
  applyBotCommand,
  advanceBoot,
  defaultState,
  demoReply,
  exportPayload,
  guardInspect,
  loadState,
  mulberry32,
  parseChatCommand,
  runBotTick,
  saveState,
  tickSignals,
} from "../hub/botEngine.js";
import "./BotCommandCenter.css";

const STATE_COLOR = {
  RUNNING: "var(--bc-green)",
  PAUSED: "var(--bc-amber)",
  BOOTING: "var(--bc-cyan)",
  STOPPED: "var(--bc-muted)",
};

const EVENT_COPY = {
  REBOOT: "Bot reboot sequence shuru — boot progress dekhein.",
  START: "Bot RUNNING. Demo trades ab khud khulenge.",
  PAUSE: "Bot PAUSED. Nayi trades ruk gayin, open positions mark-to-market hoti rahengi.",
  STOP: "Bot STOPPED. Koi nayi demo trade nahi khulegi.",
  RESET: "Simulation reset ho gayi. 12 second ke andar UNDO dabakar wapas la sakte hain.",
  GUARD_LOCKED: "Guard LOCKED hai — pehle cool-down mukammal karein.",
  ALREADY: "Yeh command is waqt lagu nahi hoti.",
  NOT_RUNNING: "PAUSE sirf RUNNING bot par chalta hai.",
  UNKNOWN: "Unknown command.",
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const money = (v) => `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function useBlips(enabled) {
  const ctxRef = useRef(null);
  const blip = useCallback(
    (freq = 520, dur = 0.08, type = "sine", gain = 0.035) => {
      if (!enabled) return;
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!ctxRef.current) ctxRef.current = new Ctx();
        const ctx = ctxRef.current;
        if (ctx.state === "suspended") void ctx.resume();
        const osc = ctx.createOscillator();
        const amp = ctx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        amp.gain.setValueAtTime(gain, ctx.currentTime);
        amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
        osc.connect(amp);
        amp.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + dur);
      } catch {
        /* audio is optional; never break the terminal */
      }
    },
    [enabled],
  );
  useEffect(
    () => () => {
      if (ctxRef.current && ctxRef.current.state !== "closed") void ctxRef.current.close();
      ctxRef.current = null;
    },
    [],
  );
  return blip;
}

function Spark({ history, hue }) {
  const min = Math.min(...history);
  const max = Math.max(...history);
  const span = max - min || 1;
  const pts = history.map((v, i) => [
    (i / (history.length - 1)) * 100,
    27 - ((v - min) / span) * 22,
  ]);
  const line = pts.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" ");
  return (
    <svg className="bc-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,30 ${line} 100,30`} fill={`hsl(${hue} 92% 60% / 0.15)`} />
      <polyline
        points={line}
        fill="none"
        stroke={`hsl(${hue} 92% 68%)`}
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function AccountMeter({ label, value, pct, color, delay }) {
  return (
    <div className="bc-meter bc-glowable" style={{ "--bc-meter-color": color, animationDelay: `${delay}ms` }}>
      <div className="bc-meter-label">{label}</div>
      <div className="bc-meter-value">{value}</div>
      <div className="bc-meter-bar">
        <i style={{ width: `${clamp(pct, 0, 100)}%` }} />
      </div>
    </div>
  );
}

export default function BotCommandCenter() {
  const [state, setState] = useState(() => loadState(window.localStorage));
  const stateRef = useRef(state);
  const rngRef = useRef(mulberry32(state.sim.seed));
  const [flash, setFlash] = useState({ text: "System ready. DEMO mode active — koi real order yahan nahi hota.", color: "var(--bc-muted)" });
  const [clock, setClock] = useState(() => new Date());
  const [input, setInput] = useState("");
  const [undoSnapshot, setUndoSnapshot] = useState(null);
  const undoTimer = useRef(null);
  const logRef = useRef(null);
  const blip = useBlips(state.sim.sound);

  const commit = useCallback((next) => {
    stateRef.current = next;
    saveState(window.localStorage, next);
    setState(next);
  }, []);

  useEffect(() => {
    rngRef.current = mulberry32(state.sim.seed);
  }, [state.sim.seed]);

  useEffect(() => {
    const id = setInterval(() => {
      const next = structuredClone(stateRef.current);
      tickSignals(next, rngRef.current);
      advanceBoot(next, Date.now());
      runBotTick(next, rngRef.current, Date.now());
      commit(next);
    }, state.sim.speedMs);
    return () => clearInterval(id);
  }, [state.sim.speedMs, commit]);

  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [state.chat.length]);

  useEffect(() => () => clearTimeout(undoTimer.current), []);

  const setSim = (key, value) => {
    const next = structuredClone(stateRef.current);
    next.sim[key] = value;
    commit(next);
  };

  const runCommand = (cmd) => {
    const prev = stateRef.current;
    const res = applyBotCommand(structuredClone(prev), cmd, Date.now());
    if (!res.ok) {
      setFlash({ text: EVENT_COPY[res.event] || EVENT_COPY.UNKNOWN, color: "var(--bc-red)" });
      blip(160, 0.12, "square");
      return;
    }
    if (cmd === "RESET") {
      setUndoSnapshot(prev);
      clearTimeout(undoTimer.current);
      undoTimer.current = setTimeout(() => setUndoSnapshot(null), 12000);
    }
    commit(res.state);
    setFlash({ text: EVENT_COPY[res.event], color: cmd === "STOP" ? "var(--bc-red)" : "var(--bc-green)" });
    blip(cmd === "STOP" ? 220 : cmd === "PAUSE" ? 340 : 660, 0.1, cmd === "STOP" ? "sawtooth" : "sine");
  };

  const undoReset = () => {
    if (!undoSnapshot) return;
    clearTimeout(undoTimer.current);
    commit(undoSnapshot);
    setUndoSnapshot(null);
    setFlash({ text: "Reset undo ho gaya — pichhli simulation wapas aa gayi.", color: "var(--bc-cyan)" });
    blip(520);
  };

  const randomize = () => {
    setSim("seed", (Math.random() * 4294967296) >>> 0);
    setFlash({ text: "Naya random seed lag gaya — feed ka character badal gaya.", color: "var(--bc-magenta)" });
    blip(760, 0.09, "triangle");
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(exportPayload(stateRef.current), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "grandmaster-bot-demo-export.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setFlash({ text: "DEMO snapshot export ho gaya (json). Isme koi secret nahi hai.", color: "var(--bc-cyan)" });
    blip(880, 0.08, "triangle");
  };

  const submitChat = (event) => {
    event.preventDefault();
    const text = input.trim();
    if (!text) return;
    const next = structuredClone(stateRef.current);
    const at = Date.now();
    next.chat = [...next.chat.slice(-79), { id: `u${at.toString(36)}`, role: "user", kind: "user", text, at }];
    const guard = guardInspect(next, text, at);
    let reply;
    let kind = "assistant";
    if (guard.blocked) {
      reply = guard.reply;
      kind = "guard";
      blip(140, 0.16, "square");
      setFlash({ text: `Angry-trading guard: strike ${next.guard.strikes}/${MAX_STRIKES}.`, color: "var(--bc-red)" });
    } else {
      const cmd = parseChatCommand(text);
      if (cmd && !["STATUS", "HELP"].includes(cmd)) {
        const res = applyBotCommand(next, cmd, at);
        reply = res.ok
          ? `DEMO AI: /${cmd.toLowerCase()} accept. Bot ab ${next.bot.state} hai.`
          : `DEMO AI: /${cmd.toLowerCase()} abhi possible nahi (${res.event}). Bot state ya guard lock check karein.`;
        if (res.ok) blip(660);
      } else {
        reply = demoReply(next, text);
        blip(480, 0.06);
      }
    }
    next.chat = [...next.chat, { id: `a${at.toString(36)}`, role: "assistant", kind, text: reply, at }];
    commit(next);
    setInput("");
  };

  const { bot, sim, account, guard } = state;
  const locked = guard.lockedUntil > clock.getTime();
  const lockMin = Math.max(0, Math.ceil((guard.lockedUntil - clock.getTime()) / 60000));
  const dialC = 2 * Math.PI * 56;
  const bootPct = bot.state === "BOOTING" ? clamp(((clock.getTime() - bot.bootStartedAt) / BOOT_MS) * 100, 0, 100) : 0;

  return (
    <div
      className={`bc-root bc-scroll${sim.glow ? "" : " bc-no-glow"}`}
      style={{ "--bc-grid-opacity": sim.grid ? 1 : 0 }}
      data-surface="bot-command"
    >
      <header className="bc-top">
        <div className="bc-brand">
          <div className="bc-sigil bc-glowable" aria-hidden="true">G</div>
          <div>
            <div className="bc-brand-name">GRANDMASTER BOT COMMAND</div>
            <div className="bc-brand-sub">AI PARTNER DEVELOPMENT COMMAND CENTER</div>
          </div>
        </div>
        <span className="bc-demo-pill bc-glowable">DEMO ONLY</span>
        <span className="bc-led" style={{ "--bc-led-color": STATE_COLOR[bot.state] }}>
          <i aria-hidden="true" /> {bot.state}
        </span>
        <span className="bc-clock">{clock.toLocaleTimeString("en-GB")}</span>
        <button
          type="button"
          className="bc-icon-btn"
          aria-pressed={sim.sound}
          aria-label={sim.sound ? "Mute all terminal sounds" : "Unmute terminal sounds"}
          onClick={() => setSim("sound", !sim.sound)}
        >
          {sim.sound ? "SOUND ON" : "MUTED"}
        </button>
        {undoSnapshot && (
          <button type="button" className="bc-btn bc-btn-cyan" onClick={undoReset}>
            UNDO RESET
          </button>
        )}
      </header>

      <div className="bc-body">
        <section className="bc-strip" aria-label="Demo account meters">
          <AccountMeter label="BALANCE" value={money(account.balance)} pct={(account.balance / (START_BALANCE * 2)) * 100} color="var(--bc-gold)" delay={0} />
          <AccountMeter label="EQUITY" value={money(account.equity)} pct={(account.equity / (START_BALANCE * 2)) * 100} color="var(--bc-cyan)" delay={40} />
          <AccountMeter label="MARGIN" value={money(account.margin)} pct={account.equity > 0 ? (account.margin / account.equity) * 100 : 0} color="var(--bc-magenta)" delay={80} />
          <AccountMeter label="FREE MARGIN" value={money(account.freeMargin)} pct={account.equity > 0 ? (account.freeMargin / account.equity) * 100 : 0} color="var(--bc-green)" delay={120} />
          <AccountMeter label="P/L" value={money(account.pnl)} pct={50 + clamp(account.pnl / 40, -50, 50)} color={account.pnl >= 0 ? "var(--bc-green)" : "var(--bc-red)"} delay={160} />
          <AccountMeter label="DRAWDOWN" value={`${account.drawdownPct.toFixed(2)}%`} pct={account.drawdownPct} color="var(--bc-red)" delay={200} />
        </section>

        <section className="bc-controls" aria-label="Live simulation controls">
          <div className="bc-controls-title">SIMULATION CONTROLS · LIVE</div>
          <div className="bc-field">
            <label htmlFor="bc-vol">VOLATILITY <output>{sim.volatility}</output></label>
            <input id="bc-vol" type="range" min="0" max="100" value={sim.volatility} onChange={(e) => setSim("volatility", Number(e.target.value))} />
          </div>
          <div className="bc-field">
            <label htmlFor="bc-speed">TICK SPEED <output>{sim.speedMs}ms</output></label>
            <input id="bc-speed" type="range" min="200" max="4000" step="100" value={sim.speedMs} onChange={(e) => setSim("speedMs", Number(e.target.value))} />
          </div>
          <div className="bc-field">
            <label htmlFor="bc-smooth">SMOOTHING <output>{sim.smoothing}</output></label>
            <input id="bc-smooth" type="range" min="0" max="100" value={sim.smoothing} onChange={(e) => setSim("smoothing", Number(e.target.value))} />
          </div>
          <div className="bc-field">
            <label htmlFor="bc-trend">TREND BIAS</label>
            <select id="bc-trend" value={sim.trend} onChange={(e) => setSim("trend", Number(e.target.value))}>
              <option value={-1}>BEARISH</option>
              <option value={0}>NEUTRAL</option>
              <option value={1}>BULLISH</option>
            </select>
          </div>
          <div className="bc-field">
            <label>DISPLAY</label>
            <div className="bc-toggle-row">
              <button type="button" className="bc-icon-btn" aria-pressed={sim.glow} onClick={() => setSim("glow", !sim.glow)}>GLOW</button>
              <button type="button" className="bc-icon-btn" aria-pressed={sim.grid} onClick={() => setSim("grid", !sim.grid)}>GRID</button>
            </div>
          </div>
          <div className="bc-field">
            <label>ACTIONS</label>
            <div className="bc-actions">
              <button type="button" className="bc-btn bc-btn-cyan" onClick={randomize}>RANDOMIZE</button>
              <button type="button" className="bc-btn bc-btn-gold" onClick={exportJson}>EXPORT JSON</button>
            </div>
          </div>
        </section>

        <div className="bc-grid">
          <section className="bc-card" aria-label="Bot controls">
            <div className="bc-card-title">
              <span>GRANDMASTER BOT v7</span>
              <span style={{ color: STATE_COLOR[bot.state] }}>{bot.state}</span>
            </div>
            <div className="bc-dial-wrap">
              <div className="bc-dial">
                <svg width="148" height="148" viewBox="0 0 148 148" aria-hidden="true">
                  <circle cx="74" cy="74" r="56" fill="none" stroke="rgba(142,166,200,0.16)" strokeWidth="10" />
                  <circle
                    cx="74" cy="74" r="56" fill="none"
                    stroke={STATE_COLOR[bot.state]} strokeWidth="10" strokeLinecap="round"
                    strokeDasharray={dialC}
                    strokeDashoffset={dialC * (1 - bot.load / 100)}
                    style={{ transition: "stroke-dashoffset 0.6s ease, stroke 0.4s ease" }}
                  />
                </svg>
                <div className="bc-dial-center" style={{ "--bc-state-color": STATE_COLOR[bot.state] }}>
                  <div className="bc-dial-state">{bot.state}</div>
                  <div className="bc-dial-load">LOAD {Math.round(bot.load)}%</div>
                </div>
              </div>
            </div>
            {bot.state === "BOOTING" && (
              <div className="bc-boot" role="progressbar" aria-valuenow={Math.round(bootPct)} aria-valuemin="0" aria-valuemax="100" aria-label="Boot progress">
                <i style={{ width: `${bootPct}%` }} />
              </div>
            )}
            <div className="bc-bot-meta">
              <span>UPTIME {Math.floor(bot.uptimeSec / 60)}m {bot.uptimeSec % 60}s</span>
              <span>BOOTS {bot.boots}</span>
            </div>
            <div className="bc-cmd-grid">
              <button type="button" className="bc-btn bc-btn-cyan" disabled={bot.state === "BOOTING" || locked} onClick={() => runCommand("REBOOT")}>REBOOT BOT</button>
              <button type="button" className="bc-btn bc-btn-green" disabled={bot.state === "RUNNING" || bot.state === "BOOTING" || locked} onClick={() => runCommand("START")}>START</button>
              <button type="button" className="bc-btn bc-btn-amber" disabled={bot.state !== "RUNNING"} onClick={() => runCommand("PAUSE")}>PAUSE</button>
              <button type="button" className="bc-btn bc-btn-red" disabled={bot.state === "STOPPED"} onClick={() => runCommand("STOP")}>STOP</button>
              <button type="button" className="bc-btn" onClick={() => runCommand("RESET")}>RESET</button>
            </div>
            <div className="bc-flash" style={{ "--bc-flash-color": flash.color }} role="status">{flash.text}</div>
            <div className="bc-trades" aria-label="Open demo positions">
              {account.open.length === 0 ? (
                <div className="bc-hint">Koi open demo position nahi. START dabao to bot virtual trades kholega.</div>
              ) : (
                account.open.map((t) => {
                  const price = state.signals[t.symbol].price;
                  const pnl = (price - t.entry) * t.units * (t.side === "BUY" ? 1 : -1);
                  return (
                    <div className="bc-trade-row" key={t.id}>
                      <b>{t.symbol.toUpperCase()} {t.side}</b>
                      <span>{t.units} units</span>
                      <span className={pnl >= 0 ? "bc-up" : "bc-down"}>{money(pnl)}</span>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="bc-card" aria-label="Simulated signal board">
            <div className="bc-card-title">
              <span>SIGNAL BOARD</span>
              <span style={{ color: "var(--bc-muted)", letterSpacing: "0.14em" }}>SIMULATED FEED</span>
            </div>
            {SIGNAL_DEFS.map((def, i) => {
              const s = state.signals[def.id];
              return (
                <div className="bc-signal" key={def.id} style={{ "--bc-hue": def.hue, animationDelay: `${i * 50}ms` }}>
                  <div>
                    <div className="bc-signal-name">{def.label}</div>
                    <div className="bc-signal-sub">STRENGTH {Math.round(s.strength)}</div>
                  </div>
                  <Spark history={s.history} hue={def.hue} />
                  <div className="bc-signal-right">
                    <div className="bc-signal-price">{s.price.toFixed(def.decimals)}</div>
                    <div className={`bc-signal-chg ${s.changePct >= 0 ? "bc-up" : "bc-down"}`}>
                      {s.changePct >= 0 ? "+" : ""}{s.changePct.toFixed(2)}%
                    </div>
                  </div>
                  <div className="bc-strength" role="meter" aria-valuenow={Math.round(s.strength)} aria-valuemin="0" aria-valuemax="100" aria-label={`${def.label} strength`}>
                    <i style={{ width: `${s.strength}%` }} />
                  </div>
                </div>
              );
            })}
          </section>

          <section className="bc-card bc-chat-card" aria-label="Command chat">
            <div className="bc-card-title">
              <span>COMMAND CHAT</span>
              <span style={{ color: "var(--bc-muted)" }}>LOCAL DEMO AI</span>
            </div>
            <div className="bc-strikes" aria-label={`Angry trading guard strikes ${guard.strikes} of ${MAX_STRIKES}`}>
              <span>GUARD</span>
              {Array.from({ length: MAX_STRIKES }, (_, i) => (
                <i key={i} className={`bc-strike-dot${i < guard.strikes ? " on" : ""}`} />
              ))}
            </div>
            {locked && <div className="bc-lock-note">LOCKED — cool-down {lockMin} min baaki. Break lein, paani piyein.</div>}
            <div className="bc-chat-log" ref={logRef} role="log" aria-live="polite">
              {state.chat.map((m) => (
                <div key={m.id} className={`bc-msg bc-msg-${m.kind || m.role}`}>{m.text}</div>
              ))}
            </div>
            <form className="bc-chat-form" onSubmit={submitChat}>
              <input
                className="bc-chat-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Sawal likhein ya /help …"
                aria-label="Chat message"
                maxLength={500}
              />
              <button type="submit" className="bc-btn bc-btn-gold">SEND</button>
            </form>
            <div className="bc-hint">
              Commands: /start /pause /stop /reboot /reset /status /help. Gusse me trade ki baat par guard 10 baar mana karega, phir 30 min lock.
            </div>
          </section>
        </div>

        <p className="bc-hint" style={{ padding: "0 2px" }}>
          DEMO ONLY · virtual credits · simulated feed · not financial advice. Koi broker, payment ya real-money rasta is surface se connected nahi.
        </p>
      </div>
    </div>
  );
}