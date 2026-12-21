"use client";

import type { CSSProperties, ReactNode } from "react";
import { localDate, money, round, totals, type Budget } from "./model.mjs";
import { boardPace } from "./board-pace.mjs";
import { SignalIcon } from "./signal-display";
import { AnimatedLeft, SpendDelta, useSpendPulse } from "./quick-add-feedback";
import { quickAddMoney } from "./quick-add-model.mjs";
import "./board-hero.css";

const fit = (text: string) => ({ "--n": text.length }) as CSSProperties;

function heroFitText(value: string, left: number, pulse: ReturnType<typeof useSpendPulse>) {
  if (!pulse || pulse.left !== left) return value;
  const start = quickAddMoney(round(left - pulse.delta));
  return start.length > value.length ? start : value;
}

function PaceRing({ spentPct, daysPct, showTick, over, label, center, centerValue, centerUnit }: {
  spentPct: number;
  daysPct: number;
  showTick: boolean;
  over: boolean;
  label: string;
  center: string;
  centerValue: string;
  centerUnit: string;
}) {
  const size = 112;
  const stroke = 8;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, spentPct));
  const dash = (clamped / 100) * circumference;
  const tickAngle = (Math.min(100, Math.max(0, daysPct)) / 100) * 360 - 90;
  const tickRad = (tickAngle * Math.PI) / 180;
  const inner = radius - 7;
  const outer = radius + 7;
  const cx = size / 2;
  const cy = size / 2;
  const stacked = Boolean(centerValue && centerUnit);
  return (
    <div className={`board-hero-ring-wrap${over ? " is-over" : ""}`}>
      <svg className={`board-hero-ring${over ? " is-over" : ""}`} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label}>
        <circle className="board-hero-ring-track" cx={cx} cy={cy} r={radius} fill="none" strokeWidth={stroke} />
        <circle
          className="board-hero-ring-spent"
          cx={cx}
          cy={cy}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeDasharray={`${dash} ${circumference}`}
          strokeLinecap={clamped > 0 ? "round" : "butt"}
          transform={`rotate(-90 ${cx} ${cy})`}
        />
        {showTick && (
          <line
            className="board-hero-ring-tick"
            aria-hidden="true"
            x1={cx + inner * Math.cos(tickRad)}
            y1={cy + inner * Math.sin(tickRad)}
            x2={cx + outer * Math.cos(tickRad)}
            y2={cy + outer * Math.sin(tickRad)}
          />
        )}
      </svg>
      <div className="board-hero-ring-label" aria-hidden="true">
        {stacked ? (
          <>
            <strong className="board-hero-ring-value">{centerValue}</strong>
            <span className="board-hero-ring-unit">{centerUnit}</span>
          </>
        ) : (
          <span className="board-hero-ring-status">{center}</span>
        )}
      </div>
    </div>
  );
}

export default function BoardHero({ budget, askYourAi }: { budget: Budget; askYourAi?: ReactNode }) {
  const figures = totals(budget);
  const spent = figures.spent + figures.committed;
  const approved = budget.budgetSet === false ? 0 : budget.total;
  const left = budget.budgetSet === false ? 0 : figures.left;
  const pace = boardPace({
    today: localDate(),
    period: budget,
    approved,
    spent,
    left,
    budgetSet: budget.budgetSet !== false,
  });
  const unset = !pace.budgetReady;
  const over = pace.over;
  const pulse = useSpendPulse();
  const showPulse = !unset && !over;
  const value = unset ? "Not set" : over ? money(Math.abs(left)) : money(left);
  const subtitle = unset
    ? "Set an approved budget"
    : `of ${money(approved)} · ${money(spent)} spent`;

  return (
    <section className="board-hero" data-testid="board-hero" aria-label="Left to spend and pace">
      <div className="board-hero-main">
        <div className="board-hero-copy">
          <p className="board-hero-label">{over && <SignalIcon kind="warning" />}Left to spend</p>
          <div className="board-hero-value-row">
            <strong className={`board-hero-value money${over ? " is-over" : ""}`} style={fit(showPulse ? heroFitText(value, left, pulse) : value)}>
              {showPulse ? <AnimatedLeft value={left} /> : value}
            </strong>
            {showPulse && <SpendDelta />}
          </div>
          <p className="board-hero-sub money" style={fit(subtitle)}>{subtitle}</p>
        </div>
        <PaceRing
          spentPct={pace.ringPct}
          daysPct={pace.daysPct}
          showTick={pace.showTodayTick}
          over={over}
          label={pace.ariaLabel}
          center={pace.ringCenter}
          centerValue={pace.ringCenterValue}
          centerUnit={pace.ringCenterUnit}
        />
      </div>
      <div className="board-hero-actions">
        {pace.showOverPill && (
          <span className="board-hero-pill board-hero-pill-over">
            <SignalIcon kind="warning" />
            {pace.overPill}
          </span>
        )}
        {pace.showPacePill && <span className="board-hero-pill board-hero-pill-pace">{pace.pacePill}</span>}
        {askYourAi}
      </div>
      {pace.verdict && <p className="board-hero-verdict">{pace.verdict}</p>}
    </section>
  );
}
