"use client";
import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type SetStateAction,type PointerEvent as ReactPointerEvent,type TouchEvent as ReactTouchEvent} from 'react';
import {incomeTotals,money,totals,type Budget,type Expense} from './model.mjs';
import {folioCategories,folioView,parentId,sectionEntries,sourceId,categoryOverage} from './folio-model.mjs';
import {boardLayout} from './board-model.mjs';
import {boardAllowedSizes,boardColumns,boardGap,boardGridState,boardMaxWidth,boardRows,boardSizes,boardUnit,incomeCardId,nearestBoardSize,packBoard,saveBoardGrid,stepBoardSize,type BoardGrid as Grid,type BoardSize} from './board-grid.mjs';
import {categoryKind,plannedCardId,signalData} from './signal-model.mjs';
import {SignalIcon} from './signal-display';
import {cardTint,FolioCard} from './folio-canvas';
import './board-grid.css';

export type BoardIncome={people:{id:string;name:string;role:string}[];onIncome:()=>void};
type Props={budget:Budget;customization?:Budget['customization'];setBudget:(next:SetStateAction<Budget>)=>boolean;editing:boolean;income:BoardIncome;onOpen:(id:string)=>void;onPlanned:()=>void;onEntry:(id:string)=>void;onEntries:()=>void;onQuickAdd:(id:string)=>void};
type Row={key:string;label:string;note?:string;amount?:string;swatch?:string;onClick?:()=>void};
type Face={name:string;icon:string;label:string;value:string;over?:boolean;ratio?:number[];foot?:string;count?:number;rows:Row[];empty:string;more?:{count:number;label:string;onClick:()=>void}};
type Drag={id:string;mode:'move'|'size';x:number;y:number;scroll:number;lastX:number;lastY:number;armed:boolean;moved:boolean;next:Grid|null;cleanup:()=>void;timer?:ReturnType<typeof setTimeout>;frame?:number};

const HOLD=200;
// Money shrinks to its frame instead of clipping: CSS divides the frame by the character count.
const fit=(text:string)=>({'--n':text.length}) as CSSProperties;
// Rows a card can list are a property of its frame, not of its content.
const rowsFor=(size:BoardSize,unit:number)=>size==='large'?Math.max(2,Math.floor((unit*4+boardGap*3-176)/44)):size==='medium'?Math.max(2,Math.floor((unit*2+boardGap-32)/44)):0;

export default function BoardGrid({budget,customization,setBudget,editing,income,onOpen,onPlanned,onEntry,onEntries,onQuickAdd}:Props){
 const wrap=useRef<HTMLDivElement>(null),root=useRef<HTMLDivElement>(null),[width,setWidth]=useState(1040);
 const [preview,setPreview]=useState<Grid|null>(null),[held,setHeld]=useState<{id:string;mode:'move'|'size';dx:number;dy:number}|null>(null),[selected,setSelected]=useState('budget'),[notice,setNotice]=useState(''),[undo,setUndo]=useState<(Grid|null)[]>([]);
 const cardsDialog=useRef<HTMLDialogElement>(null),[cardDraft,setCardDraft]=useState<string[]>([]);
 const active=useRef<Drag|null>(null),suppressClick=useRef(false);
 useLayoutEffect(()=>{const el=wrap.current;if(!el)return;const read=()=>setWidth(el.clientWidth);read();const observer=new ResizeObserver(read);observer.observe(el);return()=>observer.disconnect();},[]);
 const columns=boardColumns(width),unit=boardUnit(width,columns),pitch=unit+boardGap;
 const saved=boardGridState(budget,columns),grid=preview??saved,hidden=folioView(budget).hidden??[];
 // Cards nobody sized re-fit around the ones a person did, so a move or a resize never leaves an empty slot it can close.
 const resolve=(order:string[],picked:Record<string,BoardSize>):Grid=>boardGridState(saveBoardGrid(budget,{order,sizes:picked}),columns);
 const pickedNow=saved.picked??{};
 const categories=folioCategories(budget),shown=(g:Grid)=>g.order.filter(id=>!hidden.includes(id));
 const layout=packBoard(shown(grid),grid.sizes,columns),rows=boardRows(layout);
 const cardName=(id:string)=>id==='budget'?'Budget':id===plannedCardId?'Planned':id===incomeCardId?'Income':categories.find(c=>c.id===id)?.name??'Category';
 const sizeName=(size:BoardSize)=>boardSizes[size].label;

 function commit(next:Grid,message:string){
  if(JSON.stringify([next.order,next.sizes])===JSON.stringify([saved.order,saved.sizes]))return;
  const ok=setBudget(b=>saveBoardGrid(b,next));
  // Undo restores what was stored, so undoing the first edit returns the Board to automatic sizes.
  setUndo(history=>[...history.slice(-19),folioView(budget).grid??null]);
  setNotice(ok?`${message} Money is unchanged.`:'Layout is not saved. Download a backup before leaving.');
 }
 function undoLayout(){if(!undo.length)return;const last=undo.at(-1);setBudget(b=>saveBoardGrid(b,last));setUndo(history=>history.slice(0,-1));setNotice('Layout change undone. Money is unchanged.');}
 function resize(id:string,size:BoardSize){if(size!==saved.sizes[id])commit(resolve(saved.order,{...pickedNow,[id]:size}),`${cardName(id)} is now ${sizeName(size)}.`);}
 function saveCards(){
  const nextHidden=saved.order.filter(id=>id!=='budget'&&!cardDraft.includes(id));
  if(JSON.stringify([...nextHidden].sort())!==JSON.stringify([...hidden].sort())){
   const ok=setBudget(b=>({...b,board:{...boardLayout(b),folio:{...folioView(b),hidden:nextHidden}}}));
   setUndo([]);setNotice(ok?'Shown cards saved. Money is unchanged.':'Could not save shown cards. Download a backup before leaving.');
  }
  cardsDialog.current?.close();
 }

 function finish(cancel=false){
  const g=active.current;if(!g)return;g.cleanup();active.current=null;
  if(g.moved){suppressClick.current=true;if(cancel||!g.next)setNotice('Adjustment cancelled.');else commit(g.next,g.mode==='move'?`${cardName(g.id)} moved.`:`${cardName(g.id)} is now ${sizeName(g.next.sizes[g.id])}.`);}
  else if(g.mode==='size'&&!cancel){suppressClick.current=true;resize(g.id,stepBoardSize(g.id,saved.sizes[g.id]));}
  setPreview(null);setHeld(null);
 }
 useEffect(()=>()=>{const g=active.current;if(g){g.cleanup();active.current=null;}},[editing,columns,budget.id]);
 const scope=`${editing}:${columns}:${budget.id}`,[scoped,setScoped]=useState(scope);
 if(scoped!==scope){setScoped(scope);setPreview(null);setHeld(null);if(!editing){setNotice('');setUndo([]);}}

 // A quick swipe belongs to the page. Only a completed hold, or the corner
 // handle, claims the touch stream; that needs a non-passive touchmove.
 // A card lands where the preview shows: every place is compared after the other cards have re-fitted around it (the six nearest on a Board of more than twelve cards, to stay fast).
 const spot=(grid:Grid,id:string)=>packBoard(shown(grid),grid.sizes,columns).find(item=>item.i===id)!;
 function arrange(id:string,at:number):Grid{
  const visible=shown(saved),rest=visible.filter(other=>other!==id);
  return at===visible.indexOf(id)?saved:resolve([...rest.slice(0,at),id,...rest.slice(at),...saved.order.filter(other=>hidden.includes(other))],{...pickedNow,[id]:saved.sizes[id]});
 }
 function dropped(id:string,x:number,y:number):Grid{
  const visible=shown(saved),from=visible.indexOf(id),rest=visible.filter(other=>other!==id),far=(at:{x:number;y:number},index:number)=>Math.abs(at.x-x)+Math.abs(at.y-y)+Math.abs(index-from)/1000;
  const near=visible.map((_,at)=>({at,cost:far(packBoard([...rest.slice(0,at),id,...rest.slice(at)],saved.sizes,columns).find(item=>item.i===id)!,at)})).sort((a,b)=>a.cost-b.cost).slice(0,visible.length<=12?visible.length:6);
  let best=saved,bestCost=Infinity;
  for(const {at} of near){const next=arrange(id,at),cost=far(spot(next,id),at);if(cost<bestCost){best=next;bestCost=cost;}}
  return best;
 }
 function start(event:ReactPointerEvent<HTMLElement>|ReactTouchEvent<HTMLElement>,id:string,mode:'move'|'size',touch=false){
  if(!editing||(!touch&&('pointerType' in event&&event.pointerType==='touch'||'button' in event&&event.button!==0)))return;
  if(touch&&'touches' in event&&event.touches.length!==1)return;
  const point='touches' in event?event.touches[0]:event,box=root.current?.getBoundingClientRect();if(!point||!box)return;
  event.stopPropagation();if(!touch)event.preventDefault();
  finish(true);suppressClick.current=false;setSelected(id);
  const origin=packBoard(shown(saved),saved.sizes,columns).find(item=>item.i===id);if(!origin)return;
  const g:Drag={id,mode,x:point.clientX,y:point.clientY,lastX:point.clientX,lastY:point.clientY,scroll:scrollY,armed:!touch||mode==='size',moved:false,next:null,cleanup};
  active.current=g;
  function cleanup(){
   clearTimeout(g.timer);if(g.frame)cancelAnimationFrame(g.frame);
   window.removeEventListener('pointermove',pointerMove);window.removeEventListener('pointerup',release);window.removeEventListener('pointercancel',abort);
   window.removeEventListener('touchmove',touchMove);window.removeEventListener('touchend',release);window.removeEventListener('touchcancel',abort);window.removeEventListener('keydown',key);
  }
  function change(x:number,y:number){
   g.lastX=x;g.lastY=y;if(!g.armed)return;
   const dx=x-g.x,dy=y-g.y+scrollY-g.scroll;if(!g.moved&&Math.hypot(dx,dy)<6)return;
   g.moved=true;
   if(mode==='move'){
    const tx=Math.max(0,Math.min(columns-origin!.w,Math.round(origin!.x+dx/pitch))),ty=Math.max(0,Math.round(origin!.y+dy/pitch));
    g.next=dropped(id,tx,ty);
   }else{const size=nearestBoardSize(id,origin!.w+dx/pitch,origin!.h+dy/pitch,columns);g.next=size===saved.sizes[id]?saved:resolve(saved.order,{...pickedNow,[id]:size});}
   setPreview(g.next);setHeld({id,mode,dx:origin!.x*pitch+dx,dy:origin!.y*pitch+dy});
  }
  function pointerMove(e:globalThis.PointerEvent){change(e.clientX,e.clientY);}
  function touchMove(e:globalThis.TouchEvent){
   if(e.touches.length!==1){finish(true);return;}const p=e.touches[0];
   if(!g.armed){if(Math.hypot(p.clientX-g.x,p.clientY-g.y)>8){g.cleanup();active.current=null;}return;}
   e.preventDefault();change(p.clientX,p.clientY);
  }
  function release(){finish(false);}function abort(){finish(true);}function key(e:KeyboardEvent){if(e.key==='Escape')abort();}
  window.addEventListener('keydown',key);
  if(touch){
   if(mode==='move')g.timer=setTimeout(()=>{if(active.current!==g)return;g.armed=true;setHeld({id,mode,dx:origin.x*pitch,dy:origin.y*pitch});setNotice('Card picked up. Drag to move; release to place.');},HOLD);
   function tick(){if(active.current!==g)return;if(g.armed&&g.moved){const bottom=innerHeight-110,delta=g.lastY<95?-Math.min(9,(95-g.lastY)/5):g.lastY>bottom?Math.min(9,(g.lastY-bottom)/5):0;if(delta){const before=scrollY;window.scrollBy(0,delta);if(scrollY!==before)change(g.lastX,g.lastY);}}g.frame=requestAnimationFrame(tick);}
   g.frame=requestAnimationFrame(tick);window.addEventListener('touchmove',touchMove,{passive:false});window.addEventListener('touchend',release);window.addEventListener('touchcancel',abort);
  }else{window.addEventListener('pointermove',pointerMove);window.addEventListener('pointerup',release);window.addEventListener('pointercancel',abort);}
 }
 function keyboard(e:React.KeyboardEvent,id:string){
  if(!editing||e.target!==e.currentTarget||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();setSelected(id);const forward=e.key==='ArrowRight'||e.key==='ArrowDown';
  if(e.shiftKey){const allowed=boardAllowedSizes(id),next=allowed[allowed.indexOf(saved.sizes[id])+(forward?1:-1)];if(next)resize(id,next);return;}
  const visible=shown(saved),index=visible.indexOf(id),before=spot(saved,id);
  let next=saved;
  for(let at=index+(forward?1:-1);at>=0&&at<visible.length;at+=forward?1:-1){const tried=arrange(id,at),now=spot(tried,id);if(now.x!==before.x||now.y!==before.y){next=tried;break;}}
  if(next===saved){setNotice(index===(forward?visible.length-1:0)?`${cardName(id)} is already ${forward?'last':'first'}.`:`${cardName(id)} has no other place ${forward?'later':'earlier'}.`);return;}
  commit(next,`${cardName(id)} moved ${forward?'later':'earlier'}.`);
 }

 function face(id:string,limit:number):Face{
  if(id==='budget'){
   const data=signalData(budget,'budget'),over=data.left!==null&&data.left<0,approved=data.approved??0;
   const rows:Row[]=[{key:'paid',label:'Paid',amount:money(data.paid),swatch:'paid'},{key:'committed',label:'Committed',amount:money(data.committed),swatch:'committed'},{key:'planned',label:'Planned',amount:money(data.planned),swatch:'planned'},{key:'approved',label:'Approved',amount:data.approved===null?'Not set':money(data.approved)},{key:'forecast',label:'Forecast',amount:money(totals(budget).forecast)}];
   return {name:'Budget',icon:'budget',label:over?'Over by':'Left to spend',value:data.left===null?'Not set':money(Math.abs(data.left)),over,ratio:approved>0?[data.paid/approved,data.committed/approved]:undefined,foot:data.approved===null?'Set an approved budget':`of ${money(data.approved)} approved`,rows:limit<5?rows.filter(row=>row.key!=='approved'):rows,empty:''};
  }
  if(id===plannedCardId){
   const entries=sectionEntries(budget,'budget','planned'),total=signalData(budget,'budget').planned;
   const split=categories.map(c=>({key:c.id,label:c.name,amount:sectionEntries(budget,c.id,'planned').reduce((sum,e)=>sum+e.amount,0)})).filter(row=>row.amount>0);
   const loose=entries.filter(e=>!categories.some(c=>c.id===e.categoryId)).reduce((sum,e)=>sum+e.amount,0);if(loose>0)split.push({key:'uncategorised',label:'Uncategorised',amount:loose});
   return {name:'Planned',icon:'planned',label:'Not deducted',value:money(total),foot:`${entries.length} ${entries.length===1?'entry':'entries'}`,...listed(split.map(row=>({...row,amount:money(row.amount)})),limit,onPlanned,'in Planned'),empty:'No planned estimates yet'};
  }
  if(id===incomeCardId){
   const totalsNow=incomeTotals(budget);
   return {name:'Income',icon:'income',label:'Received',value:money(totalsNow.received),foot:totalsNow.expected>0?`${money(totalsNow.expected)} expected`:`${totalsNow.count} ${totalsNow.count===1?'entry':'entries'}`,...listed(budget.profile==='Just me'?[{key:'you',label:'You',note:'Owner'}]:income.people.map(person=>({key:person.id,label:person.name,note:person.role})),limit,income.onIncome,'in Income'),empty:''};
  }
  const category=categories.find(c=>c.id===id)!,sum=totals(budget,id),overage=categoryOverage(budget,id),entries=budget.expenses.filter(e=>e.categoryId===id);
  const stage={planned:'Planned',committed:'Committed',paid:'Paid'} as Record<string,string>;
  return {name:category.name,icon:categoryKind(category.name),label:overage>0?'Over by':'Left to spend',value:money(overage>0?overage:sum.left),over:overage>0,ratio:category.amount>0?[sum.spent/category.amount,sum.committed/category.amount]:undefined,foot:`of ${money(category.amount)}`,count:entries.length,...listed(entries.map((e:Expense)=>({key:e.id,label:e.description,note:stage[e.status],amount:money(e.amount),onClick:()=>onEntry(e.id)})),limit,onEntries,'in Insights'),empty:'No entries yet'};
 }
 function listed(rows:Row[],limit:number,onClick:()=>void,where:string){
  if(rows.length<=limit)return {rows};
  return {rows:rows.slice(0,limit-1),more:{count:rows.length-limit+1,onClick,label:where}};
 }
 function content(id:string,size:BoardSize){
  const f=face(id,id==='budget'?(size==='large'?5:4):rowsFor(size,unit)),category=categories.some(c=>c.id===id),compact=size==='icon'||size==='pill';
  const primary=()=>id==='budget'?onOpen('budget'):id===plannedCardId?onPlanned():id===incomeCardId?income.onIncome():onOpen(id);
  const summary=`${f.label} ${f.value}`;
  const foot=size==='small'&&f.count?`${f.count} ${f.count===1?'entry':'entries'} · ${f.foot}`:f.foot??'';
  const head=<div className="bg-head">
   <button type="button" className="bg-primary folio-grid-open" aria-label={category&&!compact?`Open ${f.name}`:undefined} data-source-id={id===plannedCardId?sourceId('budget','planned')+':source':undefined} onClick={primary}>
    <span className="bg-glyph"><SignalIcon kind={f.icon} size={18}/></span>
    <span className="bg-title"><h2 style={size==='pill'?fit(f.name):undefined}>{f.name}</h2>{size==='pill'&&<strong className={`bg-pill-value money${f.over?' bg-over':''}`} style={fit(f.value)} aria-hidden="true">{f.value}</strong>}</span>
    {compact&&<span className="sr-only">. {summary}</span>}{category&&compact&&<span className="sr-only">. Open</span>}
   </button>
   {category&&!compact&&<button type="button" className="bg-add" onClick={()=>onQuickAdd(id)} aria-label={`Log a spend in ${f.name}`} title="Add a spend"><SignalIcon kind="plus" size={18}/></button>}
  </div>;
  if(size==='icon')return <div className="bg-face bg-icon" title={f.name}>{head}</div>;
  if(size==='pill')return <div className="bg-face bg-pill">{head}</div>;
  const figure=<div className="bg-figure">
   <span className={`bg-label${f.over?' bg-over':''}`}>{f.over&&<SignalIcon kind="warning" size={14}/>}{f.label}</span>
   <strong className={`bg-value money${f.over?' bg-over':''}`} style={fit(f.value)}>{f.value}</strong>
   {f.ratio&&<span className="bg-bar" role="img" aria-label="Paid and committed as portions of the allowance"><span className="bg-bar-paid" style={{width:`${Math.min(100,Math.max(0,f.ratio[0]*100))}%`}}/><span className="bg-bar-committed" style={{width:`${Math.min(100-Math.min(100,f.ratio[0]*100),Math.max(0,f.ratio[1]*100))}%`}}/></span>}
   {f.foot&&<span className="bg-foot money" style={fit(foot.replace('·','··'))}>{foot}</span>}
  </div>;
  const list=size==='small'?null:<div className="bg-rows">
   {f.rows.map(row=>row.onClick?<button type="button" className={`bg-row${row.note?" bg-row-noted":""}`} key={row.key} onClick={row.onClick}><span className="bg-row-name"><span>{row.label}</span>{row.note&&<small>{row.note}</small>}</span>{row.amount&&<strong className="money" style={fit(row.amount)}>{row.amount}</strong>}</button>
    :<div className={`bg-row${row.note?" bg-row-noted":""}`} key={row.key}><span className="bg-row-name">{row.swatch&&<i className={`bg-swatch bg-swatch-${row.swatch}`} aria-hidden="true"/>}<span>{row.label}</span>{row.note&&<small>{row.note}</small>}</span>{row.amount&&<strong className="money" style={fit(row.amount)}>{row.amount}</strong>}</div>)}
   {!f.rows.length&&!f.more&&f.empty&&<p className="bg-empty">{f.empty}</p>}
   {f.more&&<button type="button" className="bg-more" onClick={f.more.onClick}>{f.more.count} more {f.more.label}</button>}
  </div>;
  return <div className={`bg-face bg-${size}`}><div className="bg-lead">{head}{figure}</div>{list}</div>;
 }

 const slot=held&&layout.find(item=>item.i===held.id);
 const style={'--board-columns':columns,'--board-rows':rows,'--board-unit':unit+'px','--board-max':boardMaxWidth(columns)+'px'} as CSSProperties;
 return <section className="folio-grid-section board-grid-section">
  {editing&&<div className="folio-layout-toolbar board-grid-toolbar"><p>{columns===4?'Hold a card to move it. Drag the corner to change its size.':'Drag a card to move it. Drag the corner to change its size.'}<span>Cards snap to fixed sizes and close any gaps.</span><span className="sr-only">Keyboard: focus a card and use arrow keys to move it; Shift and arrow keys change its size. Escape cancels a drag.</span></p><button className="outline-button" disabled={!undo.length} onClick={undoLayout}>Undo layout</button><button className="outline-button" onClick={()=>{setCardDraft(saved.order.filter(id=>!hidden.includes(id)));cardsDialog.current?.showModal();}}>Show cards</button></div>}
  <dialog ref={cardsDialog} className="folio-cards-dialog" aria-labelledby="folio-cards-title"><div><h2 id="folio-cards-title">Show cards</h2><p>Choose what you see, not what your book contains.</p><label><span>Budget</span><input type="checkbox" checked disabled readOnly/></label>{saved.order.filter(id=>id!=='budget').map(id=><label key={id}><span>{cardName(id)}</span><input type="checkbox" checked={cardDraft.includes(id)} onChange={e=>setCardDraft(ids=>e.target.checked?[...ids,id]:ids.filter(other=>other!==id))}/></label>)}<div className="folio-cards-actions"><button className="outline-button" onClick={()=>cardsDialog.current?.close()}>Cancel</button><button className="outline-button" onClick={saveCards}>Done</button></div></div></dialog>
  <div ref={wrap} className="board-grid-wrap">
   <div ref={root} className={`folio-grid board-grid ${editing?'editing':''}`} style={style} data-board-columns={columns} aria-label="Project budget and category map">
    {slot&&held?.mode==='move'&&<div className="folio-drop-slot board-grid-slot" aria-hidden="true" style={{gridColumn:`${slot.x+1} / span ${slot.w}`,gridRow:`${slot.y+1} / span ${slot.h}`}}/>}
    {layout.map(item=>{
     const id=item.i,size=grid.sizes[id],lifted=held?.id===id&&held.mode==='move';
     const kind=id==='budget'?'board-card-budget':id===plannedCardId?'board-card-planned':id===incomeCardId?'board-card-income':'board-card-category';
     const move:CSSProperties=lifted?{transform:`translate(${held.dx-item.x*pitch}px,${held.dy-item.y*pitch}px)`}:{};
     return <FolioCard key={id} held={!!lifted} className={`board-card board-card-${size} ${kind} ${editing&&selected===id?'selected':''} ${lifted?'held':''}`} data-board-size={size} data-board-card={id} data-folio-columns={item.w}
      style={{...cardTint(customization?.[parentId(id)]?.color,id==='budget'),gridColumn:`${item.x+1} / span ${item.w}`,gridRow:`${item.y+1} / span ${item.h}`,...move}}
      tabIndex={editing?0:undefined} aria-label={editing?`${cardName(id)}, ${sizeName(size)} card`:undefined}
      onClickCapture={e=>{if(!editing)return;e.preventDefault();e.stopPropagation();if(suppressClick.current){suppressClick.current=false;return;}setSelected(id);}}
      onPointerDown={e=>start(e,id,'move')} onTouchStart={e=>start(e,id,'move',true)} onKeyDown={e=>keyboard(e,id)}>
      <div data-folio-content={id} className="board-card-body" inert={editing}>{content(id,size)}</div>
      {editing&&<button type="button" className="board-card-handle" aria-label={`Change size of ${cardName(id)}. Now ${sizeName(size)}.`} onPointerDown={e=>start(e,id,'size')} onTouchStart={e=>start(e,id,'size',true)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();resize(id,stepBoardSize(id,saved.sizes[id]));}}}><span aria-hidden="true"/></button>}
      {editing&&held?.id===id&&held.mode==='size'&&<span className="board-card-size" aria-hidden="true">{sizeName(size)}</span>}
     </FolioCard>;
    })}
   </div>
  </div>
  <p className="folio-grid-notice" role="status">{notice}</p>
 </section>;
}

