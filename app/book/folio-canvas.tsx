"use client";
import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore,type SetStateAction} from 'react';
import {money,totals,type Budget} from './model.mjs';
import {displayDate} from './repeat-entry';
import {folioView,folioCategories,sectionAmount,sectionLabel} from './folio-model.mjs';
import {boardLayout} from './board-model.mjs';
import {defaultFolioRects,hydrateFolioRects,fitFolioContent,settleFolio,nearestFolioRow,alignFolioTracks,applyFolioEdit,folioCardHeight,folioBudgetColumns,type FolioRect} from './folio-layout.mjs';

type Gesture={id:string;x:number;y:number;rect:FolioRect;before:FolioRect[];rows:number[];profile:string;width:number;kind:'move'|'resize';authored:FolioRect[];cancelled?:boolean};

const subscribe=(fn:()=>void)=>{const m=matchMedia('(max-width:640px)');m.addEventListener('change',fn);return()=>m.removeEventListener('change',fn);};
export default function FolioCanvas({budget,setBudget,onOpen,onEntry,editing}:{editing:boolean;budget:Budget;setBudget:(next:SetStateAction<Budget>)=>boolean;onOpen:(id:string)=>void;onEntry:(id:string)=>void}){
 const phone=useSyncExternalStore(subscribe,()=>matchMedia('(max-width:640px)').matches,()=>false),profile=phone?'phone':'web',columns=phone?4:12,row=phone?64:80;
 const root=useRef<HTMLDivElement>(null),[width,setWidth]=useState(1000),[selected,setSelected]=useState('budget'),[preview,setPreview]=useState<{rects:FolioRect[];authored:FolioRect[]}|null>(null),[notice,setNotice]=useState(''),[undo,setUndo]=useState<Record<string,(FolioRect[]|null)[]>>({});
 const historyKey=budget.id+':'+profile;
 const [minimums,setMinimums]=useState<Record<string,number>>({}),[naturalMinimums,setNaturalMinimums]=useState<Record<string,number>>({}),[contentPixels,setContentPixels]=useState<Record<string,number>>({});
 const categories=folioCategories(budget),t=totals(budget),defaults=defaultFolioRects(categories.map(c=>c.id),phone,naturalMinimums),stored=folioView(budget).layouts?.[profile];
 const candidate=hydrateFolioRects(stored,defaults,columns),foldedIds=new Set(candidate.filter(r=>r.id!=='budget'&&r.w===1).map(r=>r.id)),minWidths:Record<string,number>={};
 const longestBudget=Math.max(...[budget.total,t.left,sectionAmount(budget,'budget','planned'),t.committed,t.spent].map(n=>money(n).length));
 let rects=candidate;
 for(const item of candidate){const r=rects.find(r=>r.id===item.id)!;const min=minimums[r.id]??1;const amounts=r.id==='budget'?[budget.total,t.left,sectionAmount(budget,'budget','planned'),t.committed,t.spent]:[sectionAmount(budget,r.id,'spending'),...budget.expenses.filter(e=>e.categoryId===r.id).slice(0,3).map(e=>e.amount)];const moneyWidth=Math.max(...amounts.map(n=>money(n).length))*(phone?(r.id==='budget'?11:10):12)+(r.id==='budget'?60:34);let minWidth=foldedIds.has(r.id)?Math.min(columns,Math.ceil(((phone?74:88)+16)/((width+16)/columns))):Math.min(columns,Math.ceil((moneyWidth+16)/((width+16)/columns)));if(phone&&(minWidth>2||width<300&&r.id==='budget'))minWidth=4;minWidths[r.id]=minWidth;const w=Math.max(r.w,minWidth);if(r.h<min||w!==r.w)rects=settleFolio(rects,{...r,w,h:Math.max(r.h,min)},columns);}
 const isFolded=(r:FolioRect)=>foldedIds.has(r.id)&&r.w<=Math.max(1,minWidths[r.id]??1);
 rects=fitFolioContent(rects,minimums,columns,new Set(rects.filter(isFolded).map(r=>r.id)));
 const visible=preview?.rects??rects,pitch=(width+16)/columns;
 const gesture=useRef<Gesture|null>(null);
 const previewAuthored=preview?.authored??stored;
 const [held,setHeld]=useState<{id:string;dx:number;dy:number}|null>(null);
 useEffect(()=>{const el=root.current;if(!el)return;const ro=new ResizeObserver(()=>setWidth(el.clientWidth));ro.observe(el);return()=>ro.disconnect();},[]);
 useLayoutEffect(()=>{const el=root.current;if(!el)return;const measure=()=>{const next:Record<string,number>={},natural:Record<string,number>={},pixels:Record<string,number>={};el.querySelectorAll<HTMLElement>('[data-folio-content]').forEach(n=>{const card=n.parentElement!,style=getComputedStyle(card),handles=card.querySelector<HTMLElement>('.folio-grid-handles');const insets=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom)+parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth);const extra=handles?handles.getBoundingClientRect().height+16:0;pixels[n.dataset.folioContent!]=n.getBoundingClientRect().height+insets+extra;next[n.dataset.folioContent!]=Math.max(1,Math.ceil((Math.max(n.scrollHeight,n.getBoundingClientRect().height)+insets+extra+16)/(row+16)));natural[n.dataset.folioContent!]=Math.max(1,Math.ceil((Math.max(n.scrollHeight,n.getBoundingClientRect().height)+insets+16)/(row+16)));});setMinimums(previous=>JSON.stringify(previous)===JSON.stringify(next)?previous:next);setNaturalMinimums(previous=>JSON.stringify(previous)===JSON.stringify(natural)?previous:natural);setContentPixels(previous=>JSON.stringify(previous)===JSON.stringify(pixels)?previous:pixels);};const observer=new ResizeObserver(measure);el.querySelectorAll('[data-folio-content]').forEach(n=>observer.observe(n));measure();return()=>observer.disconnect();},[budget,phone,row,width,editing,selected]);
 useLayoutEffect(()=>{
  const grid=root.current;if(!grid)return;
  // Let intrinsic content solve the shared tracks, then align their boundaries.
  // Integer row/column metadata and the 64/80px manual sizing steps stay intact.
  grid.style.gridTemplateRows='none';
  const tracks=getComputedStyle(grid).gridTemplateRows.split(' ').map(parseFloat).filter(Number.isFinite);
  grid.style.gridTemplateRows=alignFolioTracks(tracks).map(n=>`${n}px`).join(' ');
 },[budget,phone,width,editing,selected,preview,contentPixels,minimums,naturalMinimums]);
 function cardHeight(r:FolioRect){
  return folioCardHeight(contentPixels[r.id]??0,previewAuthored?.find(s=>s.id===r.id)?.h??0,naturalMinimums[r.id]??1,row);
 }
 function persist(changed:FolioRect,before=rects,logical=candidate){
  const next=applyFolioEdit(logical,before,changed,columns);if(next===logical)return;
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
 function command(kind:string){const r=rects.find(x=>x.id===selected);if(!r)return;const next={...r};if(kind==='left')next.x--;if(kind==='right')next.x++;if(kind==='up')next.y--;if(kind==='down')next.y++;if(kind==='wider')next.w=Math.min(columns,next.w+1);if(kind==='narrower')next.w=Math.max(r.id==='budget'?2:1,(candidate.find(item=>item.id===r.id)?.w??r.w)-1);if(kind==='taller')next.h++;if(kind==='shorter')next.h=Math.max(minimums[r.id]??1,next.h-1);persist(next);}
 function gestureRect(g:Gesture,dx:number,dy:number):FolioRect{
  const at=(index:number)=>g.rows[index]??index*(row+16);
  return g.kind==='move'
   ? {...g.rect,x:Math.round(g.rect.x+dx/pitch),y:nearestFolioRow(g.rows,at(g.rect.y)+dy,row+16)}
   : {...g.rect,w:Math.max(g.id==='budget'?2:minWidths[g.id]??1,Math.min(columns,Math.round(g.rect.w+dx/pitch))),h:Math.max(1,nearestFolioRow(g.rows,at(g.rect.y+g.rect.h)+dy,row+16)-g.rect.y)};
 }
 function handles(r:FolioRect){return editing&&selected===r.id?<div className="folio-grid-handles">{(['move','resize'] as const).map(kind=><button key={kind} className={`outline-button folio-grid-${kind}`} aria-label={`${kind==='move'?'Move':'Resize'} ${r.id==='budget'?'Budget':categories.find(c=>c.id===r.id)?.name}`}
  onPointerDown={e=>{
   const grid=root.current;if(e.button!==0||!e.isPrimary||!grid)return;
   const rows=[0];for(const height of getComputedStyle(grid).gridTemplateRows.split(' ').map(parseFloat).filter(Number.isFinite))rows.push(rows.at(-1)!+height+16);
   e.currentTarget.setPointerCapture(e.pointerId);gesture.current={id:r.id,x:e.clientX,y:e.clientY,rect:r,before:rects,authored:candidate,kind,rows,profile,width};
  }}
  onPointerMove={e=>{
   const g=gesture.current;if(!g||g.cancelled)return;if(g.profile!==profile||g.width!==width){cancel();return;}
   const dx=e.clientX-g.x,dy=e.clientY-g.y;
   if(g.kind==='move')setHeld({id:g.id,dx,dy});else{const changed=gestureRect(g,dx,dy);setPreview({rects:settleFolio(g.before,changed,columns),authored:applyFolioEdit(g.authored,g.before,changed,columns)});}
  }}
  onPointerUp={e=>{
   const g=gesture.current;gesture.current=null;setHeld(null);setPreview(null);
   if(!g||g.cancelled||g.profile!==profile||g.width!==width)return;
   persist(gestureRect(g,e.clientX-g.x,e.clientY-g.y),g.before,g.authored);
  }}
  onPointerCancel={cancel} onLostPointerCapture={()=>{gesture.current=null;setHeld(null);setPreview(null);}}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d={kind==='move'?'M5 8h14M5 12h14M5 16h14':'m5 19 14-14M10 5h9v9M5 10v9h9'}/></svg></button>)}</div>:null;}
 return <section className="folio-grid-section"><div className="folio-layout-toolbar">{editing&&<><label>Node <select value={selected} onChange={e=>setSelected(e.target.value)}><option value="budget">Budget</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><div>{[['left','Move left'],['right','Move right'],['up','Move up'],['down','Move down'],['wider','Wider'],['narrower','Narrower'],['taller','Taller'],['shorter','Shorter']].map(([key,label])=><button className="outline-button" key={key} disabled={key==='narrower'&&(candidate.find(r=>r.id===selected)?.w??1)<=(selected==='budget'?2:1)} onClick={()=>command(key)}>{label}</button>)}<button className="outline-button" disabled={!undo[historyKey]?.length} onClick={undoLayout}>Undo layout</button></div></>}</div>
 <div ref={root} className={`folio-grid ${editing?'editing':''}`} style={{gridTemplateColumns:`repeat(${columns},minmax(0,1fr))`}} aria-label="Project budget and category map">
 {visible.map(r=>{const c=categories.find(c=>c.id===r.id),folded=isFolded(r),small=r.w*pitch-16<200;return <article key={r.id} className={`folio-grid-node ${r.id==='budget'?'budget-grid-node':'category-grid-node'} ${folded?'folded':''} ${r.id!=='budget'&&!folded&&r.w*pitch-16>=480?'wide-summary':''} ${selected===r.id||!editing&&r.id===categories[0]?.id?'selected':''} ${held?.id===r.id?'held':''}`} style={{gridColumn:`${r.x+1} / span ${r.w}`,gridRow:`${r.y+1} / span ${r.h}`,minHeight:cardHeight(r),transform:held?.id===r.id?`translate(${held.dx}px,${held.dy}px)`:undefined}} onPointerDown={()=>{if(editing)setSelected(r.id);}}>
 <div data-folio-content={r.id}>
 {r.id==='budget'?<button className="folio-grid-open" onClick={()=>editing?setSelected(r.id):onOpen('budget')}><h2>Budget</h2><p className="folio-grid-meta">Approved <span className="money">{budget.budgetSet===false?'Not set yet':money(budget.total)}</span></p><dl className={folioBudgetColumns(r.w*pitch-16,longestBudget,phone)===1?'narrow':''}>{['left','planned','committed','paid'].map(s=><div key={s}><dt>{s==='left'?(budget.budgetSet!==false&&t.left<0?'Over by':'Left'):sectionLabel(s)}</dt><dd className="money">{s==='left'&&budget.budgetSet===false?'Not set':money(s==='left'?Math.abs(t.left):sectionAmount(budget,'budget',s))}</dd></div>)}</dl></button>:<><button className="folio-grid-open" onClick={()=>editing?setSelected(r.id):onOpen(r.id)}>{folded&&<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 7h7l2 2h9v11H3ZM3 7V4h6l3 3"/></svg>}<h2>{c?.name}</h2>{!folded&&<><strong className="money">{money(sectionAmount(budget,r.id,'spending'))}</strong><p className="folio-grid-meta">Paid + committed</p></>}</button>{!folded&&!small&&<div className="folio-grid-previews">{budget.expenses.filter(e=>e.categoryId===r.id).slice(0,3).map(e=><button className="folio-preview" key={e.id} onClick={()=>editing?setSelected(r.id):onEntry(e.id)}><span>{e.description}</span><strong className="money">{money(e.amount)}</strong><small>{e.status[0].toUpperCase()+e.status.slice(1)} · {displayDate(e.date)}{e.notes?' · Note':''}</small></button>)}</div>}{!folded&&<button className="folio-grid-open-tail" aria-label={`Open ${c?.name} smart stack`} onClick={()=>editing?setSelected(r.id):onOpen(r.id)}>Open · {budget.expenses.filter(e=>e.categoryId===r.id).length} {budget.expenses.filter(e=>e.categoryId===r.id).length===1?'entry':'entries'} →</button>}</>}
 </div>{handles(r)}</article>;})}
 </div><p className="folio-grid-notice" role="status">{notice||'Open a card to explore its nested sections. Moving a node changes only this layout.'}</p></section>;
}
