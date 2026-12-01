import type { Budget } from './model.mjs';
import { money } from './model.mjs';
import { comparisonRows, paidHistory, signalData, signalRing, signalSegments, type Display, type SignalData } from './signal-model.mjs';
import { displayDate } from './repeat-entry';
import './signal-display.css';

const paths: Record<string, React.ReactNode> = {
  budget: <path d="M20 8V5H6a3 3 0 0 0 0 6h15v9H6a3 3 0 0 1-3-3V8m18 6h-5a1.5 1.5 0 0 0 0 3h5"/>,
  home: <path d="m3 11 9-8 9 8v9H3Zm6 9v-7h6v7"/>,
  everyday: <path d="M2 4h3l3 11h11l3-8H6m3 12h.01m9 0h.01"/>,
  travel: <><rect x="5" y="3" width="14" height="15" rx="3"/><path d="M5 10h14m-10 4h.01m6 0h.01M8 18l-2 3m10-3 2 3"/></>,
  together: <path d="M12 21 4.5 13.5a5 5 0 1 1 7.5-6.6 5 5 0 1 1 7.5 6.6Z"/>,
  category: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
  planned: <circle cx="12" cy="12" r="9" strokeDasharray="3 3"/>,
  committed: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  paid: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2Zm3 8 2 2 4-4"/>,
  left: <path d="M3 8h18v8H3zM3 12h10"/>,
  warning: <path d="m12 3 10 17H2Zm0 6v4m0 3h.01"/>,
  error: <><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6m0-6-6 6"/></>,
  confirmed: <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
};

export function SignalIcon({ kind, size = 16 }: { kind: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[kind]}</svg>;
}

const labels: Record<string, string> = { planned:'Planned', paid:'Paid', committed:'Committed', left:'Left' };
const percent = (amount:number, basis:number) => (amount / basis * 100).toFixed(1) + '%';
export function SignalStage({ stage }: { stage: string }) {
  return <span className={`signal-stage signal-${stage}`}><SignalIcon kind={stage}/>{labels[stage]}</span>;
}

export function SignalFigures({ data, project, stacked }: { data:SignalData; project:boolean; stacked?:boolean }) {
  return <dl className={`signal-figures${stacked?' stacked':''}`}>
    {(['planned', 'committed', 'paid'] as const).filter(stage => project || data[stage] > 0).map(stage =>
      <div key={stage} className={`signal-readout signal-readout-${stage}`}><dt><SignalStage stage={stage}/></dt><dd><span className="money">{money(data[stage])}</span>{project&&<small className="signal-readout-note">{stage==='planned'?'Not deducted':stage==='committed'?'Still unpaid':'Recorded spend'}</small>}</dd></div>)}
  </dl>;
}

export function SignalWarning({ amount }: { amount: number }) {
  return <span className="signal-warning"><SignalIcon kind="warning"/>Over by <span className="money">{money(amount)}</span></span>;
}

function SignalAllocation({ data, project }: { data:SignalData; project:boolean }) {
  const allocation = signalSegments(data, project);
  if (!allocation) return null;
  const { segments, max, limit } = allocation;
  return <div className="signal-allocation">
    <div className="signal-allocation-track" aria-hidden="true">
      {segments.filter(([,amount]) => amount > 0).map(([stage,amount]) => <span className={`signal-${stage}`} key={stage} style={{ flexGrow:amount / max }}/>)}
      {limit !== null && <i style={{ left:`${limit * 100}%` }}/>}
    </div>
    <div className="signal-allocation-key">
      {segments.filter(([stage]) => limit === null || stage !== 'left').map(([stage,amount]) => <span key={stage} style={{ flexGrow: amount / max }}><SignalStage stage={stage}/><span>{percent(amount,max)}</span></span>)}
    </div>
    {limit !== null && data.approved !== null && <div className="signal-allocation-limit">
      <p className="signal-warning"><SignalIcon kind="warning"/><span>Red line: <span className="money">{money(data.approved)}</span> approved limit.</span></p>
      <p className="signal-meta">The bar beyond the line is over budget. Percentages are shares of the <span className="money">{money(max)}</span> total paid plus open commitments.</p>
    </div>}
  </div>;
}

export function SignalDial({ amount, basis, project = false }: { amount:number; basis:number; project?:boolean }) {
  const ratio = Math.max(0,Math.min(1,amount / basis)), label = project ? 'left' : 'paid';
  const ticks=project?40:60, radius=project?46:61, center=project?60:90;
  const circumference=2*Math.PI*radius;
  return <div className={`signal-instrument-dial${project?' signal-left-dial':' signal-paid-dial'}`} role="img" aria-label={`${percent(amount,basis)} ${label} of ${money(basis)} ${project?'Approved':'paid plus committed'}`}>
    <svg viewBox={`0 0 ${center*2} ${center*2}`} aria-hidden="true">
      {!project&&<circle cx={center} cy={center} r="88" className="signal-dial-face"/>}
      {Array.from({length:ticks},(_,i)=>{const angle=(i*360/ticks-90)*Math.PI/180,inner=project?55:i%5===0?72:77,outer=project?58:82;return <line key={i} x1={center+Math.cos(angle)*inner} y1={center+Math.sin(angle)*inner} x2={center+Math.cos(angle)*outer} y2={center+Math.sin(angle)*outer} className={i%5===0?'signal-dial-tick major':'signal-dial-tick'}/>;})}
      <circle cx={center} cy={center} r={radius} className="signal-dial-track"/>
      <circle cx={center} cy={center} r={radius} className="signal-dial-value" strokeDasharray={`${ratio*circumference} ${circumference}`} transform={`rotate(-90 ${center} ${center})`}/>
      {!project&&<path d="M87 31 90 15 93 31Z" className="signal-dial-pointer" transform={`rotate(${ratio*360} 90 90)`}/>}
    </svg>
    <div aria-hidden="true"><strong>{(amount/basis*100).toFixed(1)}<small>%</small></strong><span>{label}</span></div>
  </div>;
}

function Ring({ amount, basis, project }: { amount:number; basis:number; project:boolean }) {
  const label = project ? 'left' : 'paid';
  return <div className={`signal-ring signal-${label}`}>
    <SignalDial amount={amount} basis={basis} project={project}/>
    <p>of <span className="money">{money(basis)}</span><br/>{project?'Approved':'paid + committed'}</p>
  </div>;
}

function Comparison({ budget, owner, section }: { budget:Budget; owner:string; section?:string }) {
  const rows = comparisonRows(budget,owner,section);
  const max = rows.reduce((largest,row) => Math.max(largest,row.amount),0);
  if (!max) return null;
  return <figure className="signal-comparison" aria-label={`${section ?? 'Paid'} comparison`}>
    {rows.slice(0,4).map(row => <div key={row.id}>
      <div><span>{row.label}</span><span className="money">{money(row.amount)}</span></div>
      <div className="signal-comparison-track" aria-hidden="true"><span className={`signal-${row.stage}`} style={{ width:`${row.amount / max * 100}%` }}/></div>
    </div>)}
    <figcaption>{section ? 'Amount' : 'Paid'} · scale <span className="money">{money(0)}</span>–<span className="money">{money(max)}</span>{rows.length>4 && ` · 4 of ${rows.length}`}</figcaption>
  </figure>;
}

const historyDate = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const historyMonth = new Intl.DateTimeFormat('en-US',{month:'short',timeZone:'UTC'});

function History({ budget, owner, showPeriod }: { budget:Budget; owner:string; showPeriod:boolean }) {
  const history = paidHistory(budget,owner);
  if (!history) return null;
  const { start, end, points, amount } = history, first = Date.parse(start), last = Date.parse(end);
  const spansYears = start.slice(0,4) !== end.slice(0,4);
  const period = `${displayDate(start)} – ${displayDate(end)}`;
  const x = (date:string) => (Date.parse(date) - first) / (last - first) * 320;
  const y = (value:number) => 90 - value / amount * 82;
  const path = points.reduce((line, point) => `${line} H ${x(point.date)} V ${y(point.amount)}`, 'M 0 90') + ' H 320';
  return <figure className={`signal-history${showPeriod?' signal-history-pulled':''}`} aria-label={`Cumulative Paid in USD · ${period}`}>
    <div className="signal-history-scale"><span>Paid · USD</span><strong className="money">{money(amount)}</strong></div>
    <span className="signal-history-zero money">{money(0)}</span>
    <svg viewBox="0 0 320 92" preserveAspectRatio="none" role="img" aria-label={points.map(point => `${displayDate(point.date)}: ${money(point.amount)}`).join('; ')}>
      <path className="signal-history-axis" d="M0 0V90H320"/>
      <path className="signal-history-line" d={path}/>
    </svg>
    <figcaption>
      <div className="signal-history-dates">{[start,end].map(date => <time key={date} dateTime={date} title={displayDate(date)}>
        <span className="signal-history-short" aria-hidden="true">{spansYears ? `${historyMonth.format(Date.parse(date))} ’${date.slice(2,4)}` : historyDate.format(Date.parse(date))}</span>
        {spansYears && <span className="signal-history-medium" aria-hidden="true">{historyDate.format(Date.parse(date))} ’{date.slice(2,4)}</span>}
        <span className="signal-history-full" aria-hidden="true">{displayDate(date)}</span>
        <span className="sr-only">{displayDate(date)}</span>
      </time>)}</div>
      {showPeriod && <span className="signal-history-period">{period}</span>}
    </figcaption>
  </figure>;
}

export function SignalChart({ budget, owner, section, display }: { budget:Budget; owner:string; section?:string; display:Display }) {
  const project = owner === 'budget', data = signalData(budget,owner,section);
  const ring = display === 'ring' ? signalRing(data,project) : null;
  if (display === 'allocation' || display === 'split' || display === 'ring' && project && data.left !== null && data.left < 0)
    return <SignalAllocation data={data} project={project}/>;
  if (ring) return <Ring {...ring} project={project}/>;
  if (display === 'comparison') return <Comparison budget={budget} owner={owner} section={section}/>;
  if (display === 'history') return <History budget={budget} owner={owner} showPeriod={!!section}/>;
  return null;
}
