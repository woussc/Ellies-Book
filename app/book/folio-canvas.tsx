"use client";
import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore,type SetStateAction} from 'react';
import {money,totals,type Budget} from './model.mjs';
import {displayDate} from './repeat-entry';
import {folioView,folioCategories,sectionAmount,sectionLabel,categoryOverage} from './folio-model.mjs';
import {boardLayout} from './board-model.mjs';
import {defaultFolioRects,hydrateFolioRects,fitFolioRects,editorFolioRects,commitFolioEdit,nearestFolioRow,folioTracks,folioCardHeight,folioBudgetColumns,folioBudgetMinSpan,type FolioRect,type FolioDelta} from './folio-layout.mjs';

type Gesture={id:string;x:number;y:number;rect:FolioRect;rows:number[];profile:string;width:number;minWidth:number;minHeight:number;budget:Budget;commit:(delta:FolioDelta)=>FolioRect[]|null;kind:'move'|'resize';cancelled?:boolean};

const subscribe=(fn:()=>void)=>{const m=matchMedia('(max-width:640px)');m.addEventListener('change',fn);return()=>m.removeEventListener('change',fn);};
// Measure unwrapped text with the browser's real font and tracking. Fixed,
// hidden sibling probes inherit the same selectors without changing flow.
function intrinsicMoneyWidth(content:HTMLElement){
 const probes=[...content.querySelectorAll<HTMLElement>('.money')].map(n=>{const p=n.cloneNode(true) as HTMLElement;p.style.cssText='position:fixed;visibility:hidden;pointer-events:none;inset:0 auto auto 0;display:block;white-space:nowrap;overflow-wrap:normal;width:max-content;min-width:0;max-width:none;';n.after(p);return p;});
 if(!probes.length)return undefined;
 const width=Math.ceil(Math.max(...probes.map(p=>p.getBoundingClientRect().width)))+1;
 probes.forEach(p=>p.remove());return width;
}
export default function FolioCanvas({budget,setBudget,onOpen,onEntry,editing}:{editing:boolean;budget:Budget;setBudget:(next:SetStateAction<Budget>)=>boolean;onOpen:(id:string)=>void;onEntry:(id:string)=>void}){
 const phone=useSyncExternalStore(subscribe,()=>matchMedia('(max-width:640px)').matches,()=>false),profile=phone?'phone':'web',columns=phone?4:12,row=phone?64:80;
 const root=useRef<HTMLDivElement>(null),[width,setWidth]=useState(1000),[selected,setSelected]=useState('budget'),[preview,setPreview]=useState<FolioRect[]|null>(null),[notice,setNotice]=useState(''),[undo,setUndo]=useState<Record<string,(FolioRect[]|null)[]>>({});
 const historyKey=budget.id+':'+profile;
 const [minimums,setMinimums]=useState<Record<string,number>>({}),[naturalMinimums,setNaturalMinimums]=useState<Record<string,number>>({}),[contentPixels,setContentPixels]=useState<Record<string,number>>({}),[moneyWidths,setMoneyWidths]=useState<Record<string,number>>({}),[handlePixels,setHandlePixels]=useState(0);
 const categories=folioCategories(budget),t=totals(budget),defaults=defaultFolioRects(categories.map(c=>c.id),phone,naturalMinimums),stored=folioView(budget).layouts?.[profile];
 const {rects:candidate,unsaved}=hydrateFolioRects(stored,defaults),authored=preview??candidate,foldedIds=new Set(authored.filter(r=>r.id!=='budget'&&r.w===1).map(r=>r.id)),minWidths:Record<string,number>={};
 const longestBudget=Math.max(...[budget.total,t.left,sectionAmount(budget,'budget','planned'),t.committed,t.spent].map(n=>money(n).length));
 // Nominal PlexMono advance is only a first-render fallback. Actual widths
 // include tracking and the active browser font, including after fonts load.
 for(const r of candidate){const amounts=r.id==='budget'?[budget.total,t.left,sectionAmount(budget,'budget','planned'),t.committed,t.spent]:[sectionAmount(budget,r.id,'spending'),...budget.expenses.filter(e=>e.categoryId===r.id).slice(0,3).map(e=>e.amount)];const advance=(phone?18:r.id==='budget'?20:22)*.6,currencyWidth=moneyWidths[r.id]??Math.ceil(Math.max(...amounts.map(n=>money(n).length))*advance),moneyWidth=currencyWidth+(r.id==='budget'?60:34);let minWidth=foldedIds.has(r.id)?Math.min(columns,Math.ceil(((phone?74:88)+16)/((width+16)/columns))):Math.min(columns,Math.ceil((moneyWidth+16)/((width+16)/columns)));if(phone&&minWidth>2)minWidth=4;minWidths[r.id]=r.id==='budget'?folioBudgetMinSpan(width,currencyWidth,phone):minWidth;}
 const isFolded=(r:FolioRect)=>foldedIds.has(r.id)&&r.w<=Math.max(1,minWidths[r.id]??1);
 const measures={minH:naturalMinimums,minW:minWidths,folded:foldedIds},contentRects=fitFolioRects(authored,measures,columns,preview?undefined:unsaved);
 const visible=editing?editorFolioRects(contentRects,selected,(minimums[selected]??1)-(naturalMinimums[selected]??1)):contentRects,pitch=(width+16)/columns;
 const bodyPixels:Record<string,number>=Object.fromEntries(contentRects.map(r=>[r.id,folioCardHeight(contentPixels[r.id]??0,authored.find(s=>s.id===r.id)?.h??0,naturalMinimums[r.id]??1,row)]));
 // Only folded row peers share body height. Full cards remain intrinsic.
 for(const r of contentRects)if(foldedIds.has(r.id))bodyPixels[r.id]=Math.max(...contentRects.filter(p=>foldedIds.has(p.id)&&p.y===r.y).map(p=>bodyPixels[p.id]));
 if(editing&&bodyPixels[selected]!==undefined)bodyPixels[selected]+=handlePixels;
 const tracks=folioTracks(visible,bodyPixels,row),rowStarts=[0];
 for(const height of tracks)rowStarts.push(rowStarts.at(-1)!+height+16);
 const gesture=useRef<Gesture|null>(null);
 const [held,setHeld]=useState<{id:string;dx:number;dy:number}|null>(null);
 useEffect(()=>{const el=root.current;if(!el)return;const ro=new ResizeObserver(()=>setWidth(el.clientWidth));ro.observe(el);return()=>ro.disconnect();},[]);
 useLayoutEffect(()=>{const el=root.current;if(!el)return;let active=true;const measure=()=>{if(!active)return;const next:Record<string,number>={},natural:Record<string,number>={},pixels:Record<string,number>={},currency:Record<string,number>={};let chrome=0;el.querySelectorAll<HTMLElement>('[data-folio-content]').forEach(n=>{const card=n.parentElement!,style=getComputedStyle(card),handles=card.querySelector<HTMLElement>('.folio-grid-handles');const insets=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom)+parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth);const extra=handles?handles.getBoundingClientRect().height+16:0;chrome=Math.max(chrome,extra);const intrinsic=intrinsicMoneyWidth(n);if(intrinsic!==undefined)currency[n.dataset.folioContent!]=intrinsic;pixels[n.dataset.folioContent!]=Math.max(n.scrollHeight,n.getBoundingClientRect().height)+insets;next[n.dataset.folioContent!]=Math.max(1,Math.ceil((pixels[n.dataset.folioContent!]+extra+16)/(row+16)));natural[n.dataset.folioContent!]=Math.max(1,Math.ceil((pixels[n.dataset.folioContent!]+16)/(row+16)));});setMinimums(previous=>JSON.stringify(previous)===JSON.stringify(next)?previous:next);setNaturalMinimums(previous=>JSON.stringify(previous)===JSON.stringify(natural)?previous:natural);setContentPixels(previous=>JSON.stringify(previous)===JSON.stringify(pixels)?previous:pixels);setMoneyWidths(previous=>JSON.stringify(previous)===JSON.stringify(currency)?previous:currency);setHandlePixels(Math.ceil(chrome/8)*8);};const observer=new ResizeObserver(measure);el.querySelectorAll('[data-folio-content]').forEach(n=>observer.observe(n));measure();void document.fonts.ready.then(measure);document.fonts.addEventListener('loadingdone',measure);return()=>{active=false;observer.disconnect();document.fonts.removeEventListener('loadingdone',measure);};},[budget,phone,row,width,editing,selected,preview]);
 function persist(next:FolioRect[]|null){
  if(!next)return;
  const ok=setBudget(b=>({...b,board:{...boardLayout(b),folio:{...folioView(b),layouts:{...folioView(b).layouts,[profile]:next}}}}));
  setUndo(u=>({...u,[historyKey]:[...(u[historyKey]??[]).slice(-19),stored?structuredClone(stored):null]}));
  setNotice(ok?'Layout saved. Money is unchanged.':'Layout is not saved. Download a backup before leaving.');
 }
 function undoLayout(){
  const history=undo[historyKey]??[];if(!history.length)return;const last=history[history.length-1];
  setBudget(b=>{const layouts={...folioView(b).layouts};if(last)layouts[profile]=last;else delete layouts[profile];return {...b,board:{...boardLayout(b),folio:{...folioView(b),layouts}}};});
  setUndo(u=>({...u,[historyKey]:history.slice(0,-1)}));
 }
 function cancel(){if(gesture.current)gesture.current.cancelled=true;setHeld(null);setPreview(null);}
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')cancel();};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);},[]);
 function command(kind:string){const r=contentRects.find(x=>x.id===selected);if(!r)return;const delta:FolioDelta={};if(kind==='left')delta.x=Math.max(0,r.x-1);if(kind==='right')delta.x=Math.min(columns-r.w,r.x+1);if(kind==='up')delta.y=Math.max(0,r.y-1);if(kind==='down')delta.y=r.y+1;if(kind==='wider')delta.w=Math.min(columns,r.w+1);if(kind==='narrower')delta.w=r.id==='budget'?Math.max(minWidths.budget,r.w-1):Math.max(1,(candidate.find(item=>item.id===r.id)?.w??r.w)-1);if(kind==='taller')delta.h=r.h+1;if(kind==='shorter')delta.h=Math.max(naturalMinimums[r.id]??1,r.h-1);const next=commitFolioEdit(candidate,measures,columns,r.id,delta,unsaved);persist(next===candidate?null:next);}
 function gestureDelta(g:Gesture,dx:number,dy:number):FolioDelta{
  const at=(index:number)=>g.rows[index]??g.rows.at(-1)!+(index-g.rows.length+1)*(row+16);
  return g.kind==='move'
   ? {x:Math.max(0,Math.min(columns-g.rect.w,Math.round(g.rect.x+dx/pitch))),y:nearestFolioRow(g.rows,at(g.rect.y)+dy,row+16)}
   : {w:Math.max(g.id==='budget'?2:g.minWidth,Math.min(columns,Math.round(g.rect.w+dx/pitch))),h:Math.max(g.minHeight,nearestFolioRow(g.rows,at(g.rect.y+g.rect.h)+dy,row+16)-g.rect.y)};
 }
 function handles(r:FolioRect){return editing&&selected===r.id?<div className="folio-grid-handles">{(['move','resize'] as const).map(kind=><button key={kind} className={`outline-button folio-grid-${kind}`} aria-label={`${kind==='move'?'Move':'Resize'} ${r.id==='budget'?'Budget':categories.find(c=>c.id===r.id)?.name}`}
  onPointerDown={e=>{
   const grid=root.current;if(e.button!==0||!e.isPrimary||!grid)return;
   const content=contentRects.find(item=>item.id===r.id);if(!content)return;
   // Keep the edit basis from pointer-down. Preview unfolding changes live
   // minimums; feeding those back into the release would erase the user's edit.
   const commit=(delta:FolioDelta)=>{const next=commitFolioEdit(candidate,measures,columns,r.id,delta,unsaved);return next===candidate?null:next;};
   e.currentTarget.setPointerCapture(e.pointerId);gesture.current={id:r.id,x:e.clientX,y:e.clientY,rect:content,kind,rows:rowStarts,profile,width,minWidth:minWidths[r.id]??1,minHeight:naturalMinimums[r.id]??1,budget,commit};
  }}
  onPointerMove={e=>{
   const g=gesture.current;if(!g||g.cancelled)return;if(g.profile!==profile||g.width!==width||g.budget!==budget){cancel();return;}
   const dx=e.clientX-g.x,dy=e.clientY-g.y;
   if(g.kind==='move')setHeld({id:g.id,dx,dy});else setPreview(g.commit(gestureDelta(g,dx,dy)));
  }}
  onPointerUp={e=>{
   const g=gesture.current;gesture.current=null;setHeld(null);setPreview(null);
   if(!g||g.cancelled||g.profile!==profile||g.width!==width||g.budget!==budget)return;
   persist(g.commit(gestureDelta(g,e.clientX-g.x,e.clientY-g.y)));
  }}
  onPointerCancel={cancel} onLostPointerCapture={()=>{gesture.current=null;setHeld(null);setPreview(null);}}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d={kind==='move'?'M5 8h14M5 12h14M5 16h14':'m5 19 14-14M10 5h9v9M5 10v9h9'}/></svg></button>)}</div>:null;}
 return <section className="folio-grid-section"><div className="folio-layout-toolbar">{editing&&<><label>Node <select value={selected} onChange={e=>setSelected(e.target.value)}><option value="budget">Budget</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><div>{[['left','Move left'],['right','Move right'],['up','Move up'],['down','Move down'],['wider','Wider'],['narrower','Narrower'],['taller','Taller'],['shorter','Shorter']].map(([key,label])=><button className="outline-button" key={key} disabled={key==='narrower'&&(selected==='budget'?(contentRects.find(r=>r.id===selected)?.w??4)<=minWidths.budget:(candidate.find(r=>r.id===selected)?.w??1)<=1)} onClick={()=>command(key)}>{label}</button>)}<button className="outline-button" disabled={!undo[historyKey]?.length} onClick={undoLayout}>Undo layout</button></div></>}</div>
 <div ref={root} className={`folio-grid ${editing?'editing':''}`} style={{gridTemplateColumns:`repeat(${columns},minmax(0,1fr))`,gridTemplateRows:tracks.map(n=>`${n}px`).join(' ')}} aria-label="Project budget and category map">
 {visible.map(r=>{const c=categories.find(c=>c.id===r.id),folded=isFolded(r),small=r.w*pitch-16<200;return <article key={r.id} className={`folio-grid-node ${r.id==='budget'?'budget-grid-node':'category-grid-node'} ${folded?'folded':''} ${r.id!=='budget'&&!folded&&r.w*pitch-16>=480?'wide-summary':''} ${selected===r.id||!editing&&r.id===categories[0]?.id?'selected':''} ${held?.id===r.id?'held':''}`} style={{gridColumn:`${r.x+1} / span ${r.w}`,gridRow:`${r.y+1} / span ${r.h}`,minHeight:bodyPixels[r.id],transform:held?.id===r.id?`translate(${held.dx}px,${held.dy}px)`:undefined}} onPointerDown={()=>{if(editing)setSelected(r.id);}}>
 <div data-folio-content={r.id}>
 {r.id==='budget'?<button className="folio-grid-open" onClick={()=>editing?setSelected(r.id):onOpen('budget')}><h2>Budget</h2><p className="folio-grid-meta">Approved <span className="money">{budget.budgetSet===false?'Not set yet':money(budget.total)}</span></p><dl className={folioBudgetColumns(r.w*pitch-16,longestBudget,phone,moneyWidths.budget)===1?'narrow':''}>{['left','planned','committed','paid'].map(s=><div key={s}><dt>{s==='left'?(budget.budgetSet!==false&&t.left<0?'Over by':'Left'):sectionLabel(s)}</dt><dd className="money">{s==='left'&&budget.budgetSet===false?'Not set':money(s==='left'?Math.abs(t.left):sectionAmount(budget,'budget',s))}</dd></div>)}</dl></button>:<><button className="folio-grid-open" onClick={()=>editing?setSelected(r.id):onOpen(r.id)}>{folded&&<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 7h7l2 2h9v11H3ZM3 7V4h6l3 3"/></svg>}<h2>{c?.name}</h2>{!folded&&<><strong className="money">{money(sectionAmount(budget,r.id,'spending'))}</strong><p className="folio-grid-meta">Paid + committed</p>{categoryOverage(budget,r.id)>0&&<span className="folio-overage folio-grid-overage">Over by <span className="money">{money(categoryOverage(budget,r.id))}</span></span>}</>}</button>{!folded&&!small&&<div className="folio-grid-previews">{budget.expenses.filter(e=>e.categoryId===r.id).slice(0,3).map(e=><button className="folio-preview" key={e.id} onClick={()=>editing?setSelected(r.id):onEntry(e.id)}><span>{e.description}</span><strong className="money">{money(e.amount)}</strong><small>{e.status[0].toUpperCase()+e.status.slice(1)} · {displayDate(e.date)}{e.notes?' · Note':''}</small></button>)}</div>}{!folded&&<button className="folio-grid-open-tail" aria-label={`Open ${c?.name} smart stack`} onClick={()=>editing?setSelected(r.id):onOpen(r.id)}>Open · {budget.expenses.filter(e=>e.categoryId===r.id).length} {budget.expenses.filter(e=>e.categoryId===r.id).length===1?'entry':'entries'} →</button>}</>}
 </div>{handles(r)}</article>;})}
 </div><p className="folio-grid-notice" role="status">{notice||'Open a card to explore its nested sections. Moving a node changes only this layout.'}</p></section>;
}
