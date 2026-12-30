import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { money, type Budget, type Expense } from "./model.mjs";
import { TabCheckIcon } from "./tabcheck-icons";
import "./tabcheck-tokens.css";
import "./tabcheck-today.css";
import {
  buildBubbleOverviewLayout,
  buildLevel1Cluster,
  buildLevel2Stream,
  buildLevel3Focus,
  buildWidgetSnapshotData,
  type CategoryNode,
  type ComingUpSnapshot,
  type Level1Cluster,
  type LeftToSpendSnapshot,
  type SpendingDaysSnapshot,
  type TodayBucket,
  type TodayView,
} from "./tabcheck-today-model.mjs";

type SummaryBucket = TodayBucket;

export type TabCheckTodayProps = {
  budget: Budget;
  view: TodayView;
  resetSignal?: number;
  initialDeepLink?: { level: 0 | 2; categoryId?: string; bucket?: SummaryBucket } | null;
  toCheckCount: number;
  onOpenToCheck: () => void;
  onOpenCapture: () => void;
  onOpenPlan: () => void;
  onOpenIncome?: () => void;
  onOpenPlanned?: () => void;
  onOpenRecurring?: () => void;
  onOpenPaid?: () => void;
  onOpenCommitted?: () => void;
  onEditExpense: (expense: Expense) => void;
  onMoveExpense: (expense: Expense, targetCategoryId: string) => void;
  onDeleteExpense: (expense: Expense) => void;
  onStartBudget?: () => void;
  heading?: ReactNode;
  askYourAi?: ReactNode;
  extras?: ReactNode;
};

type Nav =
  | { level: 0 }
  | { level: 1; categoryId: string }
  | { level: 2; categoryId: string; bucket: TodayBucket }
  | { level: 3; categoryId: string; bucket: TodayBucket; expenseId: string };

const fromLink = (l: TabCheckTodayProps["initialDeepLink"]): Nav =>
  l && l.level === 2 && l.categoryId && l.bucket
    ? { level: 2, categoryId: l.categoryId, bucket: l.bucket }
    : { level: 0 };

const parentOf = (n: Nav): Nav => {
  switch (n.level) {
    case 3:
      return { level: 2, categoryId: n.categoryId, bucket: n.bucket };
    case 2:
      return { level: 1, categoryId: n.categoryId };
    default:
      return { level: 0 };
  }
};

const signed = (n: number) => (n < 0 ? `\u2212${money(Math.abs(n))}` : money(n));
const clampPct = (n: number) => Math.max(0, Math.min(100, n));
const DEFAULT_BUBBLE_CANVAS = { width: 350, height: 470 };

function useBubbleCanvas(level: number) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [canvas, setCanvas] = useState(DEFAULT_BUBBLE_CANVAS);
  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    const update = () => {
      const target = (host.classList.contains("tc-bubbles") ? host : host.querySelector(".tc-bubbles")) ?? host;
      const measuredWidth = Math.max(260, Math.round(target.clientWidth) || DEFAULT_BUBBLE_CANVAS.width);
      const idealHeight = Math.round((measuredWidth * DEFAULT_BUBBLE_CANVAS.height) / DEFAULT_BUBBLE_CANVAS.width);
      const canvasEl = host.querySelector(".tc-canvas") ?? target;
      const top = canvasEl.getBoundingClientRect().top;
      const dock = document.querySelector(".mobile-nav");
      const dockVisible = dock instanceof HTMLElement && getComputedStyle(dock).display !== "none";
      const floor = dockVisible ? dock.getBoundingClientRect().top : window.innerHeight;
      const available = Math.max(320, Math.round(floor - top - 8));
      const height = Math.min(idealHeight, available);
      const width = height < idealHeight
        ? Math.max(260, Math.round((height * DEFAULT_BUBBLE_CANVAS.width) / DEFAULT_BUBBLE_CANVAS.height))
        : measuredWidth;
      setCanvas((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(host);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [level]);
  return { ref, canvas };
}

const bubbleMoney = (n: number) => {
  const whole = Math.abs(n - Math.round(n)) < 0.001;
  const formatted = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(Math.abs(n));
  return n < 0 ? `\u2212${formatted}` : formatted;
};

// Node x/y are treated as bubble centers; CSS translates by -50%.
const place = (n: { x: number; y: number; diameter: number }, w: number, h: number): CSSProperties =>
  ({
    left: `${(n.x / w) * 100}%`,
    top: `${(n.y / h) * 100}%`,
    width: `${(n.diameter / w) * 100}%`,
    "--tc-d": (n.diameter / w) * 100,
  }) as CSSProperties;

function Icon({ name, size }: { name: string; size: number }) {
  return <TabCheckIcon name={name as never} size={size} />;
}

/* ───────────── Cards ───────────── */

function LeftCard({ s, onStart }: { s: LeftToSpendSnapshot; onStart: () => void }) {
  if (!s.budgetSet) {
    return (
      <article className="tc-card tc-left tc-left--empty" data-testid="board-hero" aria-label="Left to spend">
        <h2 className="tc-card__title">Left to spend</h2>
        <p className="tc-left__none">No budget</p>
        <button type="button" className="tc-start" onClick={onStart}>
          Start
        </button>
      </article>
    );
  }
  const neg = s.overBudget || s.left < 0;
  return (
    <article className="tc-card tc-left" data-testid="board-hero" aria-label="Left to spend">
      <h2 className="tc-card__title">Left to spend</h2>
      <p className="tc-left__amount board-hero-value" data-neg={neg || undefined}>
        {neg ? `\u2212${money(Math.abs(s.left))}` : money(s.left)}
      </p>
      <div className="tc-left__meta">
        <span>
          {money(s.dailyAllowance)} a day until {s.periodEndLabel}
        </span>
        <span>
          {s.daysLeft} {s.daysLeft === 1 ? "day" : "days"} left
        </span>
      </div>
      <div
        className="tc-pace"
        role="img"
        aria-label={`Used ${s.usedPct}% of budget, ${s.elapsedPct}% of period elapsed`}
      >
        <span className="tc-pace__fill" style={{ width: `${clampPct(s.usedPct)}%` }} />
        <span className="tc-pace__tick" style={{ left: `${clampPct(s.elapsedPct)}%` }} />
      </div>
      <div className="tc-left__foot">
        <span>
          Used {money(s.used)} · {s.usedPct}%
        </span>
        <span>Today {s.elapsedPct}%</span>
        <span>of {money(s.budget)}</span>
      </div>
    </article>
  );
}

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

function SpendingCard({ s }: { s: SpendingDaysSnapshot }) {
  return (
    <article className="tc-card tc-days" aria-label="Spending days">
      <div className="tc-days__grid-wrap">
        <div className="tc-days__wd" aria-hidden="true">
          {WEEKDAYS.map((w, i) => (
            <span key={i}>{w}</span>
          ))}
        </div>
        <ol className="tc-heat" aria-label={`${s.monthLabel} ${s.year}`}>
          {Array.from({ length: s.startWeekdayMon0 }, (_, i) => (
            <li key={`b${i}`} className="tc-heat__cell" data-blank="" aria-hidden="true" />
          ))}
          {s.days.map((d) => (
            <li
              key={d.iso}
              className="tc-heat__cell"
              data-level={d.level}
              data-today={d.isToday || undefined}
              data-future={d.isFuture || undefined}
              title={`${d.iso}: ${money(d.amount)}`}
              aria-label={`${s.monthLabel} ${d.day}: ${money(d.amount)}`}
            />
          ))}
        </ol>
      </div>
      <div className="tc-days__side">
        <h2 className="tc-card__title">
          <Icon name="nav-plan" size={18} />
          <span>Spending days</span>
        </h2>
        <p className="tc-days__big">
          {s.daysWithSpending} of {s.elapsedDays}
        </p>
        <p className="tc-days__cap">days with spending</p>
        <div className="tc-legend" aria-hidden="true">
          <span>Less</span>
          {[1, 2, 3, 4].map((l) => (
            <i key={l} className="tc-heat__cell tc-legend__sw" data-level={l} />
          ))}
          <span>More</span>
        </div>
      </div>
    </article>
  );
}

function ComingUpCard({ s }: { s: ComingUpSnapshot }) {
  return (
    <article className="tc-card tc-coming" aria-label="Coming up">
      <header className="tc-coming__head">
        <h2 className="tc-card__title">
          <Icon name="cat-bills" size={18} />
          <span>Coming up</span>
        </h2>
        <span className="tc-coming__cap">
          {money(s.totalAmount)} by {s.untilLabel}
        </span>
      </header>
      {s.items.length === 0 ? (
        <p className="tc-quiet">Nothing coming up this period.</p>
      ) : (
        <ol className="tc-timeline">
          {s.items.map((it) => (
            <li key={it.id} className="tc-timeline__item" data-status={it.status}>
              <span className="tc-timeline__dot" aria-hidden="true" />
              <span className="tc-timeline__main">
                <span className="tc-timeline__desc">{it.description}</span>
                <span className="tc-timeline__sub">
                  {it.dateLabel} · {it.status === "planned" ? "Planned" : "Committed"}
                </span>
              </span>
              <span className="tc-timeline__amt">{money(it.amount)}</span>
            </li>
          ))}
        </ol>
      )}
    </article>
  );
}

/* ───────────── Bubbles ───────────── */

function Cluster({
  cluster,
  inactive,
  onBucket,
  onNeighbor,
}: {
  cluster: Level1Cluster;
  inactive?: boolean;
  onBucket?: (b: TodayBucket) => void;
  onNeighbor?: (categoryId: string) => void;
}) {
  const { width: w, height: h, center } = cluster;
  const tab = inactive ? -1 : undefined;
  return (
    <div className="tc-canvas" style={{ aspectRatio: `${w} / ${h}`, width: w, maxWidth: "100%" }} aria-hidden={inactive || undefined}>
      {cluster.neighbors.map((n) => {
        const body = (
          <>
            {n.diameter >= 70 ? <Icon name={n.iconKey} size={16} /> : null}
            <span className="tc-bubble__label">{n.label}</span>
          </>
        );
        if (inactive) {
          return (
            <div key={n.categoryId} className="tc-bubble tc-bubble--neighbor" style={place(n, w, h)}>
              {body}
            </div>
          );
        }
        return (
          <button
            key={n.categoryId}
            type="button"
            tabIndex={tab}
            className="tc-bubble tc-bubble--neighbor"
            style={place(n, w, h)}
            aria-label={n.label}
            onClick={() => onNeighbor?.(n.categoryId)}
          >
            {body}
          </button>
        );
      })}
      <div className="tc-bubble tc-bubble--center" style={place(center, w, h)}>
        <Icon name={center.iconKey} size={24} />
        <span className="tc-bubble__label">{center.label}</span>
        <span className="tc-bubble__amount">{bubbleMoney(center.amount)}</span>
      </div>
      {cluster.bubbles.map((b) => {
        const neg = b.bucket === "left" && (b.amount < 0 || !!b.overBudget);
        const body = (
          <>
            <span className="tc-bubble__label">{b.label}</span>
            <span className="tc-bubble__amount">{bubbleMoney(b.amount)}</span>
            <span className="tc-bubble__cap">{b.caption}</span>
          </>
        );
        if (inactive) {
          return (
            <div
              key={b.bucket}
              className="tc-bubble tc-bubble--sum"
              data-bucket={b.bucket}
              data-quiet={b.quiet || undefined}
              data-neg={neg || undefined}
              style={place(b, w, h)}
            >
              {body}
            </div>
          );
        }
        return (
          <button
            key={b.bucket}
            type="button"
            tabIndex={tab}
            className="tc-bubble tc-bubble--sum"
            data-bucket={b.bucket}
            data-quiet={b.quiet || undefined}
            data-neg={neg || undefined}
            style={place(b, w, h)}
            aria-label={`${b.label} ${signed(b.amount)}, ${b.caption}`}
            onClick={() => onBucket?.(b.bucket)}
          >
            {body}
          </button>
        );
      })}
    </div>
  );
}

function Bubbles(props: TabCheckTodayProps) {
  const {
    budget,
    toCheckCount,
    resetSignal,
    initialDeepLink,
    heading,
    onOpenToCheck,
    onOpenIncome,
    onOpenPlanned,
    onOpenRecurring,
    onOpenPaid,
    onOpenCommitted,
    onEditExpense,
    onMoveExpense,
    onDeleteExpense,
  } = props;
  const openAnchor = (id: string) => {
    if (id === "anchor-income") onOpenIncome?.();
    else if (id === "anchor-planned") onOpenPlanned?.();
    else if (id === "anchor-recurring") onOpenRecurring?.();
    else if (id === "anchor-paid") onOpenPaid?.();
    else if (id === "anchor-committed") onOpenCommitted?.();
  };

  const [nav, setNav] = useState<Nav>(() => fromLink(initialDeepLink));
  const [moving, setMoving] = useState(false);
  const [seenReset, setSeenReset] = useState(resetSignal);
  const [seenLink, setSeenLink] = useState(initialDeepLink);

  if (resetSignal !== seenReset) {
    setSeenReset(resetSignal);
    setNav({ level: 0 });
    setMoving(false);
  }
  if (initialDeepLink !== seenLink) {
    setSeenLink(initialDeepLink);
    if (initialDeepLink) setNav(fromLink(initialDeepLink));
  }

  const catId = "categoryId" in nav ? nav.categoryId : null;
  const bucket = "bucket" in nav ? nav.bucket : null;
  const expenseId = "expenseId" in nav ? nav.expenseId : null;

  const { ref: canvasRef, canvas } = useBubbleCanvas(nav.level);

  const overview = useMemo(
    () => buildBubbleOverviewLayout(budget, toCheckCount, canvas),
    [budget, toCheckCount, canvas],
  );
  const cluster = useMemo(
    () => (catId ? buildLevel1Cluster(budget, catId, canvas) : null),
    [budget, catId, canvas],
  );
  const stream = useMemo(
    () => (catId && bucket ? buildLevel2Stream(budget, catId, bucket) : null),
    [budget, catId, bucket],
  );
  const focus = useMemo(
    () => (catId && bucket && expenseId ? buildLevel3Focus(budget, catId, bucket, expenseId) : null),
    [budget, catId, bucket, expenseId],
  );
  const moveTargets = useMemo(
    () =>
      overview.nodes.filter(
        (n): n is CategoryNode => n.kind === "category" && n.categoryId !== catId,
      ),
    [overview, catId],
  );

  const effectiveNav: Nav =
    nav.level === 0 ? nav
    : !cluster ? { level: 0 }
    : (nav.level === 2 || nav.level === 3) && !stream ? { level: 1, categoryId: nav.categoryId }
    : nav.level === 3 && !focus ? { level: 2, categoryId: nav.categoryId, bucket: nav.bucket }
    : nav;

  // Escape: one level up.
  useEffect(() => {
    if (effectiveNav.level === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      setMoving(false);
      setNav((n) => parentOf(n));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [effectiveNav.level]);

  const up = () => {
    setMoving(false);
    setNav((n) => parentOf(n));
  };

  const openCategory = (categoryId: string) => setNav({ level: 1, categoryId });

  /* Level 0 */
  if (effectiveNav.level === 0 || !cluster) {
    const { width: w, height: h } = overview;
    return (
      <div ref={canvasRef} className="tc-bubbles" data-level="0">
        {heading}
        <div className="tc-canvas" style={{ aspectRatio: `${w} / ${h}`, width: w, maxWidth: "100%" }}>
          {overview.nodes.map((n) => {
            const style = place(n, w, h);
            switch (n.kind) {
              case "hero": {
                const neg = n.overBudget;
                return (
                  <div key={n.id} className="tc-bubble tc-bubble--hero" data-neg={neg || undefined} style={style}>
                    <span className="tc-bubble__label">{n.label}</span>
                    <span className="tc-bubble__amount">
                      {n.budgetSet ? bubbleMoney(n.amount) : "No budget"}
                    </span>
                    <span className="tc-bubble__cap">{n.sublabel}</span>
                  </div>
                );
              }
              case "category":
                return (
                  <button
                    key={n.id}
                    type="button"
                    className="tc-bubble tc-bubble--cat"
                    data-neg={n.overBudget || undefined}
                    style={style}
                    aria-label={`${n.label} ${signed(n.amount)}`}
                    onClick={() => openCategory(n.categoryId)}
                  >
                    {n.diameter >= 70 ? <Icon name={n.iconKey} size={n.diameter < 84 ? 16 : 20} /> : null}
                    <span className="tc-bubble__label">{n.label}</span>
                    <span className="tc-bubble__amount">{bubbleMoney(n.amount)}</span>
                  </button>
                );
              case "tocheck":
                return (
                  <button
                    key={n.id}
                    type="button"
                    className="tc-bubble tc-bubble--tocheck"
                    style={style}
                    aria-label={`${n.label}, ${n.badgeCount} waiting`}
                    onClick={onOpenToCheck}
                  >
                    <span className="tc-bubble__label">{n.label}</span>
                    {n.badgeCount > 0 && <span className="tc-badge">{n.badgeCount}</span>}
                  </button>
                );
              default:
                return (
                  <button
                    key={n.id}
                    type="button"
                    className="tc-bubble tc-bubble--anchor"
                    style={style}
                    aria-label={`${n.label} ${signed(n.amount)}`}
                    onClick={() => openAnchor(n.id)}
                  >
                    <span className="tc-bubble__label">{n.label}</span>
                    <span className="tc-bubble__amount">{bubbleMoney(n.amount)}</span>
                  </button>
                );
            }
          })}
        </div>
      </div>
    );
  }

  /* Level 1 */
  if (effectiveNav.level === 1) {
    return (
      <div ref={canvasRef} className="tc-bubbles" data-level="1">
        {heading}
        <div className="tc-bar">
          <button type="button" className="tc-back" aria-label="Back" onClick={up}>
            ‹
          </button>
        </div>
        <Cluster
          cluster={cluster}
          onBucket={(b) => setNav({ level: 2, categoryId: effectiveNav.categoryId, bucket: b })}
          onNeighbor={openCategory}
        />
      </div>
    );
  }

  /* Level 2 */
  if (effectiveNav.level === 2 && stream) {
    const all = [stream.headerCapsule, ...stream.rows];
    const spine = stream.showLines && all.length > 1;
    return (
      <div ref={canvasRef} className="tc-bubbles tc-layer" data-level="2">
        <div className="tc-backdrop" aria-hidden="true">
          <Cluster cluster={cluster} inactive />
        </div>
        <div className="tc-layer__body">
          <header className="tc-bar">
            <button type="button" className="tc-back" aria-label="Back" onClick={up}>
              ‹
            </button>
            <div className="tc-bar__titles">
              <h2 className="tc-bar__title">
                {stream.categoryName} · {stream.bucketLabel}
              </h2>
              <p className="tc-bar__sub">{money(stream.totalAmount)} · by date</p>
            </div>
          </header>
          <div
            className="tc-stream"
            style={
              {
                "--tc-first": `${all[0].height / 2}px`,
                "--tc-last": `${all[all.length - 1].height / 2}px`,
              } as CSSProperties
            }
          >
            {spine && <span className="tc-spine" aria-hidden="true" />}
            <ul className="tc-stream__list">
              {all.map((c) => {
                const body = (
                  <>
                    <span
                      className="tc-capsule"
                      data-kind={c.kind}
                      style={{ height: c.height }}
                      aria-hidden="true"
                    >
                      <Icon name={c.iconKey} size={22} />
                    </span>
                    <span className="tc-row__main">
                      {c.kind === "expense" && (
                        <span className="tc-row__sub">
                          {c.dateLabel ? `${c.dateLabel} · ` : ""}
                          {stream.bucketLabel}
                        </span>
                      )}
                      <span className="tc-row__label">{c.label}</span>
                    </span>
                    <span className="tc-row__amt">{signed(c.amount)}</span>
                  </>
                );
                return (
                  <li key={c.id}>
                    {c.kind === "expense" ? (
                      <button
                        type="button"
                        className="tc-row"
                        onClick={() =>
                          setNav({ level: 3, categoryId: effectiveNav.categoryId, bucket: effectiveNav.bucket, expenseId: c.id })
                        }
                      >
                        {body}
                      </button>
                    ) : (
                      <div className="tc-row" data-static="">
                        {body}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {stream.isEmpty && stream.emptyMessage && <p className="tc-quiet tc-stream__empty">{stream.emptyMessage}</p>}
          </div>
        </div>
      </div>
    );
  }

  /* Level 3 */
  if (effectiveNav.level === 3 && focus) {
    const e = focus.expense;
    const amount = focus.cumulativeAfter - focus.cumulativeBefore;
    const total = Math.max(focus.categoryBudget, focus.cumulativeAfter, 1);
    const beforePct = clampPct((focus.cumulativeBefore / total) * 100);
    const thisPct = clampPct((amount / total) * 100);
    return (
      <div ref={canvasRef} className="tc-bubbles tc-layer" data-level="3">
        <div className="tc-backdrop" data-heavy="" aria-hidden="true">
          <Cluster cluster={cluster} inactive />
        </div>
        <div className="tc-layer__body">
          <header className="tc-bar">
            <button type="button" className="tc-back" aria-label="Back" onClick={up}>
              ‹
            </button>
          </header>
          <section className="tc-focus" role="dialog" aria-label="Entry detail">
            <div className="tc-focus__head">
              <span className="tc-capsule" data-kind="expense" style={{ height: 56 }} aria-hidden="true">
                <Icon name={focus.iconKey} size={22} />
              </span>
              <div className="tc-focus__who">
                <span className="tc-focus__cat">{focus.categoryName}</span>
                <span className="tc-focus__sub">
                  {focus.statusLabel} · {focus.rankLabel}
                </span>
              </div>
            </div>
            <h2 className="tc-focus__title">{e.description}</h2>
            <p className="tc-focus__amount">{money(e.amount)}</p>
            <dl className="tc-tiles">
              <div className="tc-tile">
                <dt>Date</dt>
                <dd>{focus.dateLabel}</dd>
              </div>
              <div className="tc-tile">
                <dt>Status</dt>
                <dd>{focus.statusLabel}</dd>
              </div>
              <div className="tc-tile">
                <dt>Category</dt>
                <dd>{focus.categoryName}</dd>
              </div>
              <div className="tc-tile">
                <dt>Share of {focus.bucketLabel.toLowerCase()}</dt>
                <dd>{focus.bucketSharePct}%</dd>
              </div>
            </dl>
            <div
              className="tc-cum"
              role="img"
              aria-label={`Before ${money(focus.cumulativeBefore)}, this entry ${money(amount)}, left ${signed(focus.categoryLeft)}`}
            >
              <div className="tc-cum__bar">
                <span className="tc-cum__before" style={{ width: `${beforePct}%` }} />
                <span className="tc-cum__this" style={{ width: `${thisPct}%` }} />
              </div>
              <div className="tc-cum__legend">
                <span>
                  <b>Before</b> {money(focus.cumulativeBefore)}
                </span>
                <span>
                  <b>This entry</b> {money(amount)}
                </span>
                <span data-neg={focus.categoryLeft < 0 || undefined}>
                  <b>Left</b> {signed(focus.categoryLeft)}
                </span>
              </div>
            </div>
            <div className="tc-actions">
              <button type="button" className="tc-btn" onClick={() => onEditExpense(e)}>
                Edit
              </button>
              <button
                type="button"
                className="tc-btn"
                aria-expanded={moving}
                onClick={() => setMoving((m) => !m)}
              >
                Move
              </button>
              <button
                type="button"
                className="tc-btn tc-btn--danger"
                onClick={() => {
                  onDeleteExpense(e);
                  setMoving(false);
                  setNav({ level: 2, categoryId: effectiveNav.categoryId, bucket: effectiveNav.bucket });
                }}
              >
                Delete
              </button>
            </div>
            {moving && (
              <ul className="tc-picker" aria-label="Move to category">
                {moveTargets.map((c) => (
                  <li key={c.categoryId}>
                    <button
                      type="button"
                      className="tc-picker__item"
                      onClick={() => {
                        onMoveExpense(e, c.categoryId);
                        setMoving(false);
                        setNav({ level: 2, categoryId: effectiveNav.categoryId, bucket: effectiveNav.bucket });
                      }}
                    >
                      <Icon name={c.iconKey} size={20} />
                      <span>{c.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    );
  }

  return null;
}

/* ───────────── Root ───────────── */

export default function TabCheckToday(props: TabCheckTodayProps) {
  const { budget, view, toCheckCount, onStartBudget, onOpenPlan, heading, extras, askYourAi } = props;
  const widgetData = useMemo(
    () => buildWidgetSnapshotData(budget, undefined, toCheckCount),
    [budget, toCheckCount],
  );
  const extrasBlock = (extras || askYourAi) ? (
    <div className="tc-extras">
      {askYourAi}
      {extras}
    </div>
  ) : null;

  return (
    <section className="tc-today" data-view={view}>
      {view === "cards" ? (
        <>
          {heading}
          <div className="tc-cards">
            <LeftCard s={widgetData.leftToSpend} onStart={onStartBudget ?? onOpenPlan} />
            <SpendingCard s={widgetData.spendingDays} />
            <ComingUpCard s={widgetData.comingUp} />
          </div>
          {extrasBlock}
        </>
      ) : (
        <>
          <Bubbles {...props} />
          {extrasBlock}
        </>
      )}
    </section>
  );
}
