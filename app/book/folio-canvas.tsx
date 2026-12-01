"use client";
import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore,type SetStateAction,type ReactNode,type CSSProperties} from 'react';
import {money,type Budget} from './model.mjs';
import {displayDate} from './repeat-entry';
import {folioView,folioCategories,sectionAmount,categoryOverage,parentId} from './folio-model.mjs';
import {boardLayout} from './board-model.mjs';
import {hydrateFolioRects,fitFolioRects,pushFolioRects,restoreFolioRects,mergeFolioPlacement,folioTracks,folioCardHeight,folioNameOnly,folioMinimumRows,folioRowLimit,folioBudgetMinSpan,type FolioRect,type FolioEdge} from './folio-layout.mjs';
import {useFolioDrag} from './use-folio-drag';
import {categoryKind,displayLabels,safeDisplay,signalData,signalDisplay,signalOptions,signalRects,usableCardColor,type Display} from './signal-model.mjs';
import {SignalChart,SignalFigures,SignalIcon,SignalStage,SignalWarning} from './signal-display';

const subscribe=(fn:()=>void)=>{const m=matchMedia('(max-width:640px)');m.addEventListener('change',fn);return()=>m.removeEventListener('change',fn);};
function longSignalMoney(data:ReturnType<typeof signalData>){
 return [data.approved,data.left,data.planned,data.committed,data.paid,data.exposure].some(amount=>amount!==null&&money(amount).length>11);
}
function valuesOnly(id:string,width:number,long:boolean){
 return width<145||id!=='budget'&&width<440&&long;
}
// Measure unwrapped text with the browser's real font and tracking. Fixed,
// hidden sibling probes inherit the same selectors without changing flow.
function intrinsicMoneyWidth(content:HTMLElement){
 const probes=[...content.querySelectorAll<HTMLElement>('.money')].map(n=>{const p=n.cloneNode(true) as HTMLElement;p.style.cssText='position:fixed;visibility:hidden;pointer-events:none;inset:0 auto auto 0;display:block;white-space:nowrap;overflow-wrap:normal;width:max-content;min-width:0;max-width:none;';n.after(p);return p;});
 if(!probes.length)return undefined;
 const width=Math.ceil(Math.max(...probes.map(p=>p.getBoundingClientRect().width)))+1;
 probes.forEach(p=>p.remove());return width;
}
function intrinsicWordWidth(content:HTMLElement,phone:boolean){
 const title=content.querySelector('h2');if(!title)return 0;
 const probe=title.cloneNode(true) as HTMLElement;
 probe.style.cssText='position:fixed;visibility:hidden;pointer-events:none;inset:0 auto auto 0;display:block;white-space:nowrap;overflow-wrap:normal;width:max-content;min-width:0;max-width:none;';
 probe.style.setProperty('font-size',phone?'10px':'12px','important');probe.style.fontWeight='550';
 title.after(probe);let width=0;
 for(const word of (title.textContent??'').split(/\s+/)){probe.textContent=word;width=Math.max(width,probe.getBoundingClientRect().width);}
 probe.remove();return Math.ceil(width)+1;
}
function intrinsicStageWidth(content:HTMLElement){
 const label=content.querySelector<HTMLElement>('.folio-tile-label .signal-stage');
 if(!label)return 0;
 const probe=label.cloneNode(true) as HTMLElement;
 probe.style.cssText='position:fixed;visibility:hidden;pointer-events:none;inset:0 auto auto 0;width:max-content;';
 label.after(probe);
 const width=Math.ceil(probe.getBoundingClientRect().width);
 probe.remove();
 return width;
}
type Stack={owner:string;ids:string[];fullWidth:string[];spans?:Record<string,number>;sources?:Record<string,{owner:string;section:string;name:string}>;render:(id:string,display:Display)=>ReactNode};
function intrinsicContentHeight(content:HTMLElement){
 const folded=content.parentElement?.classList.contains('folded');
 if(!folded&&!content.parentElement?.classList.contains('signal-overview'))return Math.max(content.scrollHeight,content.getBoundingClientRect().height);
 const probe=content.cloneNode(true) as HTMLElement;
 probe.style.cssText=`position:fixed;visibility:hidden;pointer-events:none;display:${folded?'block':'flex'};flex-direction:column;width:${content.getBoundingClientRect().width}px;height:auto;min-height:0;inset:0 auto auto 0;`;
 content.after(probe);const height=Math.max(probe.getBoundingClientRect().height,probe.scrollHeight);probe.remove();return height;
}
function stackDefaults(stack:Stack,columns:number,heights:Record<string,number>){
 let x=0,y=0,rowHeight=0;
 return stack.ids.map(id=>{const w=columns===12&&stack.spans?.[id]||(stack.fullWidth.includes(id)?columns:columns/2),h=heights[id]??1;if(x+w>columns){y+=rowHeight;x=0;rowHeight=0;}const rect={id,x,y,w,h,heightEdited:false};rowHeight=Math.max(rowHeight,h);x+=w;if(x===columns){x=0;y+=rowHeight;rowHeight=0;}return rect;});
}
export function cardTint(color?:string):CSSProperties {
 return usableCardColor(color) ? {backgroundColor:`color-mix(in srgb, ${color} 17%, var(--surface))`} : {};
}
export default function FolioCanvas({budget,customization,setBudget,onOpen,onEntry,onEntries,editing,stack}:{editing:boolean;budget:Budget;customization?:Budget['customization'];setBudget:(next:SetStateAction<Budget>)=>boolean;onOpen:(id:string)=>void;onEntry:(id:string)=>void;onEntries?:()=>void;stack?:Stack}){
 const phone=useSyncExternalStore(subscribe,()=>matchMedia('(max-width:640px)').matches,()=>false),profile=phone?'phone':'web',columns=phone?4:12,row=phone?64:80;
 const root=useRef<HTMLDivElement>(null),[width,setWidth]=useState(1000),[selected,setSelected]=useState('budget'),[preview,setPreview]=useState<FolioRect[]|null>(null),[notice,setNotice]=useState(''),[undo,setUndo]=useState<Record<string,(FolioRect[]|null)[]>>({});
 const cardsDialog=useRef<HTMLDialogElement>(null),[cardDraft,setCardDraft]=useState<string[]>([]),[cardError,setCardError]=useState('');
 const pendingFocus=useRef<string|null>(null);
 const layoutKey=stack?profile+':'+stack.owner:profile;
 const compactMinSpan=Math.min(columns,Math.max(1,Math.ceil(72/((width+16)/columns))));
 const categories=folioCategories(budget),hidden=stack?[]:folioView(budget).hidden??[];
 // Visibility and section membership scope Undo, including while the editor
 // is unmounted in a smart stack or Show cards is open.
 const historyKey=budget.id+':'+layoutKey+':'+(stack?.ids??categories.map(c=>c.id).filter(id=>!hidden.includes(id))).join(',');
 const [naturalMinimums,setNaturalMinimums]=useState<Record<string,number>>({}),[contentPixels,setContentPixels]=useState<Record<string,number>>({}),[moneyWidths,setMoneyWidths]=useState<Record<string,number>>({}),[wordWidths,setWordWidths]=useState<Record<string,number>>({});
 function compactSpan(id:string){const fallback=Math.max(0,...(categories.find(c=>c.id===id)?.name??'').split(/\s+/).map(word=>word.length))*(phone?10:12)*.65;return Math.min(columns,Math.max(compactMinSpan,Math.ceil(((wordWidths[id]??fallback)+50)/((width+16)/columns))));}
 const travel=categories.find(c=>categoryKind(c.name)==='travel')?.id;
 const defaults=stack?stackDefaults(stack,columns,naturalMinimums):signalRects(categories.map(c=>c.id),phone,naturalMinimums,travel),stored=folioView(budget).layouts?.[layoutKey];
 const {rects:candidate,unsaved}=hydrateFolioRects(stored,defaults),authored=preview??candidate,foldedIds=new Set<string>(),minWidths:Record<string,number>={};
 // Nominal PlexMono advance is only a first-render fallback. Actual widths
 // include tracking and the active browser font, including after fonts load.
 for(const r of candidate){
  let currencyWidth=moneyWidths[r.id]??0;
  if(!stack&&moneyWidths[r.id]===undefined){
   const data=signalData(budget,r.id);
   const amounts=r.id==='budget'?[budget.total,data.left??0,data.planned,data.committed,data.paid]:[data.exposure,...budget.expenses.filter(e=>e.categoryId===r.id).slice(0,4).map(e=>e.amount)];
   const advance=(r.id==='budget'?(phone?32:40):phone?18:24)*.6;
   currencyWidth=Math.ceil(Math.max(...amounts.map(n=>money(n).length))*advance);
  }
  const moneyWidth=34+(stack?Math.max(currencyWidth+(currencyWidth&&!stack.sources?18:0),wordWidths[r.id]??0):currencyWidth);
  let minWidth=Math.min(columns,Math.ceil((moneyWidth+16)/((width+16)/columns)));if(phone&&minWidth>2)minWidth=4;
  if(!stack&&r.id!=='budget'&&(preview||!unsaved.has(r.id))&&folioNameOnly(authored.find(a=>a.id===r.id)??r,minWidth))foldedIds.add(r.id);
  minWidths[r.id]=stack?Math.max(2,minWidth):r.id==='budget'?folioBudgetMinSpan(width,currencyWidth,phone):foldedIds.has(r.id)?compactSpan(r.id):Math.max(compactSpan(r.id),minWidth);
 }
 const isFolded=(r:FolioRect)=>!stack&&foldedIds.has(r.id);
 const rowMinimums={...naturalMinimums,...(!stack&&!preview?Object.fromEntries(defaults.filter(r=>unsaved.has(r.id)).map(r=>[r.id,r.h])):{})};
 const measures={minH:rowMinimums,minW:minWidths,folded:stack?new Set<string>():foldedIds},contentRects=fitFolioRects(authored.filter(r=>!hidden.includes(r.id)),measures,columns,preview?undefined:unsaved);
 const visible=[...contentRects].sort((a,b)=>a.y-b.y||a.x-b.x),pitch=(width+16)/columns;
 const bodyPixels:Record<string,number>=Object.fromEntries(contentRects.map(r=>{const source=authored.find(s=>s.id===r.id);return [r.id,folioCardHeight(contentPixels[r.id]??0,source?.h??0,naturalMinimums[r.id]??1,row,source?.heightEdited)];}));
 const tracks=folioTracks(visible,bodyPixels,row),rowStarts=[0];
 const maxRows=folioRowLimit(contentRects,phone);
 if(editing)while(tracks.length<maxRows)tracks.push(row);
 for(const height of tracks)rowStarts.push(rowStarts.at(-1)!+height+16);
 useEffect(()=>{const el=root.current;if(!el)return;const ro=new ResizeObserver(()=>setWidth(el.clientWidth));ro.observe(el);return()=>ro.disconnect();},[]);
 useLayoutEffect(()=>{
  const el=root.current;if(!el)return;let active=true;
  const measure=()=>{
   if(!active)return;
   const natural:Record<string,number>={},pixels:Record<string,number>={},currency:Record<string,number>={},words:Record<string,number>={};
   el.querySelectorAll<HTMLElement>('[data-folio-content]').forEach(n=>{
    const style=getComputedStyle(n.parentElement!);
    const insets=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom)+parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth);
    const intrinsic=intrinsicMoneyWidth(n);if(intrinsic!==undefined)currency[n.dataset.folioContent!]=intrinsic;
    words[n.dataset.folioContent!]=stack?intrinsicStageWidth(n):intrinsicWordWidth(n,phone);
    pixels[n.dataset.folioContent!]=intrinsicContentHeight(n)+insets;
    const narrowSummary=!stack&&!phone&&Number(n.parentElement?.dataset.folioColumns)<=2;
    natural[n.dataset.folioContent!]=folioMinimumRows(pixels[n.dataset.folioContent!],row,narrowSummary);
   });
   setNaturalMinimums(previous=>JSON.stringify(previous)===JSON.stringify(natural)?previous:natural);
   setContentPixels(previous=>JSON.stringify(previous)===JSON.stringify(pixels)?previous:pixels);
   setMoneyWidths(previous=>JSON.stringify(previous)===JSON.stringify(currency)?previous:currency);
   setWordWidths(previous=>JSON.stringify(previous)===JSON.stringify(words)?previous:words);
  };
  const observer=new ResizeObserver(measure);el.querySelectorAll('[data-folio-content]').forEach(n=>observer.observe(n));measure();
  void document.fonts.ready.then(measure);document.fonts.addEventListener('loadingdone',measure);
  return()=>{active=false;observer.disconnect();document.fonts.removeEventListener('loadingdone',measure);};
 },[budget,phone,row,width,preview,stack]);
 function persist(next:FolioRect[]|null){
  if(!next)return;
  if(JSON.stringify(next)===JSON.stringify(candidate.filter(r=>!hidden.includes(r.id))))return;
  if(root.current?.contains(document.activeElement)){pendingFocus.current=document.activeElement?.closest('.folio-grid-node')?.querySelector<HTMLElement>('[data-folio-content]')?.dataset.folioContent??null;}
  const ok=setBudget(b=>({...b,board:{...boardLayout(b),folio:{...folioView(b),layouts:{...folioView(b).layouts,[layoutKey]:[...next,...candidate.filter(r=>hidden.includes(r.id))]}}}}));
  setUndo(u=>({...u,[historyKey]:[...(u[historyKey]??[]).slice(-19),stored?structuredClone(stored):null]}));
  setNotice(ok?'Layout saved. Money is unchanged.':'Layout is not saved. Download a backup before leaving.');
 }
 useLayoutEffect(()=>{if(!pendingFocus.current)return;const node=[...root.current?.querySelectorAll<HTMLElement>('[data-folio-content]')??[]].find(n=>n.dataset.folioContent===pendingFocus.current);node?.parentElement?.focus({preventScroll:true});pendingFocus.current=null;});
 function undoLayout(){
  const history=undo[historyKey]??[];if(!history.length)return;const last=history[history.length-1];
  setBudget(b=>{const layouts={...folioView(b).layouts};if(last)layouts[layoutKey]=last;else delete layouts[layoutKey];return {...b,board:{...boardLayout(b),folio:{...folioView(b),layouts}}};});
  setUndo(u=>({...u,[historyKey]:history.slice(0,-1)}));
 }
 function saveCards(){
  const nextHidden=categories.filter(c=>!cardDraft.includes(c.id)).map(c=>c.id);
  if(JSON.stringify([...nextHidden].sort())===JSON.stringify([...hidden].sort())){cardsDialog.current?.close();return;}
  const layouts={...folioView(budget).layouts};
  for(const p of ['phone','web']){
   if(p!==profile&&!layouts[p])continue;
   const cols=p==='phone'?4:12,base=p===profile?candidate:hydrateFolioRects(layouts[p],signalRects(categories.map(c=>c.id),p==='phone',{},travel)).rects;
   const m=p===profile?measures:{minW:{},minH:{},folded:new Set<string>()};
   const seen=fitFolioRects(base.filter(r=>!hidden.includes(r.id)),m,cols);
   const all=base.map(r=>seen.find(s=>s.id===r.id)??r),rows=folioRowLimit(all,p==='phone');
   const next=restoreFolioRects(all,new Set(['budget',...cardDraft]),new Set(hidden),cols,rows);
   if(!next){setCardError('No room to show these cards. Make a little space in Edit layout, then try again.');return;}
   layouts[p]=mergeFolioPlacement(base,all,next);
  }
  const ok=setBudget(b=>({...b,board:{...boardLayout(b),folio:{...folioView(b),hidden:nextHidden,layouts}}}));
  setUndo({});setNotice(ok?'Shown cards saved. Money is unchanged.':'Could not save shown cards. Download a backup before leaving.');cardsDialog.current?.close();
 }
 function place(target:FolioRect){
  target={...target,w:Math.max(target.id==='budget'?minWidths.budget:stack?minWidths[target.id]??2:compactSpan(target.id),target.w)};
  const seen=contentRects.find(r=>r.id===target.id)!;
  if(['x','y','w','h'].every(k=>seen[k as keyof FolioRect]===target[k as keyof FolioRect]))return candidate.filter(r=>!hidden.includes(r.id));
  const next=pushFolioRects(contentRects,target,columns,maxRows);if(!next)return null;
  return mergeFolioPlacement(candidate.filter(r=>!hidden.includes(r.id)),contentRects,next,target.id);
 }
 const box=(r:FolioRect)=>({x:r.x*pitch,y:rowStarts[r.y]??0,w:r.w*pitch-16,h:bodyPixels[r.id]??row});
 const drag=useFolioDrag({scope:historyKey,editing,width,columns,pitch,rows:rowStarts,rowPitch:row+16,maxRows,revision:budget,box,minW:id=>id==='budget'?minWidths.budget:stack?minWidths[id]??2:compactSpan(id),minH:id=>naturalMinimums[id]??1,select:setSelected,preview:setPreview,place,save:persist,notice:setNotice});
 const {held,slot}=drag;
 const source=stack?.sources?.[selected]??(stack?.sources&&Object.values(stack.sources)[0]);
 const displayOwner=stack?(source?.owner??''):selected;
 const displaySource=source&&Object.keys(stack?.sources??{}).find(id=>stack?.sources?.[id]===source);
 const displayName=stack?source?.name:(selected==='budget'?'Budget':categories.find(c=>c.id===selected)?.name);
 const selectedRect=!stack&&visible.find(r=>r.id===selected);
 const displayConstrained=selectedRect&&valuesOnly(selected,selectedRect.w*pitch-16,longSignalMoney(signalData(budget,selected)));
 const display=displayConstrained?'values':signalDisplay(budget,profile,displayOwner,source?.section,displaySource);
 const displayChoices=displayConstrained?(['values'] as const):signalOptions(displayOwner,source?.section);
 function saveDisplay(choice:Display) {
  const id=displaySource??parentId(displayOwner);
  const ok=setBudget(b=>{const folio=folioView(b);return {...b,board:{...boardLayout(b),folio:{...folio,displays:{...folio.displays,[profile]:{...folio.displays?.[profile],[id]:choice}}}}};});
  setNotice(ok?'Display saved. Money is unchanged.':'Display is not saved. Download a backup before leaving.');
 }
 function handles(r:FolioRect){return editing&&selected===r.id?<>{(['n','e','s','w','nw','ne','sw','se'] as FolioEdge[]).map(edge=><span key={edge} className={`folio-edge ${edge}`} aria-hidden="true" onPointerDown={e=>drag.start(e,r,edge)} onTouchStart={e=>drag.start(e,r,edge,true)}/>)}{(box(r).w<104||box(r).h<104)&&<span className="folio-body-zone" aria-hidden="true" onPointerDown={e=>drag.start(e,r,'move')} onTouchStart={e=>drag.start(e,r,'move',true)}/>}</>:null;}
 return <section className={`folio-grid-section ${stack?'folio-stack-grid':''}`}><div className="folio-layout-toolbar">{editing?<><p>{phone?'Swipe to scroll. Hold the body to move. Tap a card, then drag a grip to resize.':'Drag the body to move. Drag an edge or corner to resize.'}<span>Neighbours take the nearest free space. No room? The card returns.</span><span className="sr-only">Keyboard: focus a card and use arrow keys to move; Shift and arrow keys resize. Escape cancels a drag.</span></p>{displayName&&<label className="signal-display-choice">Display for {displayName}<select value={display} disabled={!!displayConstrained} onChange={e=>saveDisplay(e.target.value as Display)}>{displayChoices.map(choice=><option key={choice} value={choice}>{displayConstrained?'Values — widen for charts':displayLabels[choice]}</option>)}</select></label>}<button className="outline-button" disabled={!undo[historyKey]?.length} onClick={undoLayout}>Undo layout</button>{!stack&&<button className="outline-button" onClick={()=>{setCardDraft(categories.filter(c=>!hidden.includes(c.id)).map(c=>c.id));setCardError('');cardsDialog.current?.showModal();}}>Show cards</button>}</>:null}</div>
 {!stack&&<dialog ref={cardsDialog} className="folio-cards-dialog" aria-labelledby="folio-cards-title"><div><h2 id="folio-cards-title">Show cards</h2><p>Choose what you see, not what your book contains.</p><label><span>Budget</span><input type="checkbox" checked disabled readOnly/></label>{categories.map(c=><label key={c.id}><span>{c.name}</span><input type="checkbox" checked={cardDraft.includes(c.id)} onChange={e=>setCardDraft(ids=>e.target.checked?[...ids,c.id]:ids.filter(id=>id!==c.id))}/></label>)}{cardError&&<p role="alert">{cardError}</p>}<div className="folio-cards-actions"><button className="outline-button" onClick={()=>cardsDialog.current?.close()}>Cancel</button><button className="outline-button" onClick={saveCards}>Done</button></div></div></dialog>}
 <div ref={root} className={`folio-grid ${editing?'editing':''}`} style={{gridTemplateColumns:`repeat(${columns},minmax(0,1fr))`,gridTemplateRows:tracks.map(n=>`${n}px`).join(' ')}} aria-label="Project budget and category map">
 {editing&&<div className="folio-grid-guides" aria-hidden="true" style={{gridTemplateColumns:`repeat(${columns},minmax(0,1fr))`,gridTemplateRows:tracks.map(n=>`${n}px`).join(' ')}}>{Array.from({length:columns*tracks.length},(_,i)=><span key={i}/>)}</div>}
 {slot&&<div className={`folio-drop-slot ${slot.valid?'':'invalid'}`} aria-hidden="true" style={{gridColumn:`${slot.rect.x+1} / span ${slot.rect.w}`,gridRow:`${slot.rect.y+1} / span ${slot.rect.h}`}}/>}
 {visible.map(r=>{const c=categories.find(c=>c.id===r.id),folded=isFolded(r),cardWidth=r.w*pitch-16,b=held?.id===r.id?held.box:null;return <FolioCard data-folio-columns={r.w} key={r.id} held={!!b} className={`folio-grid-node ${r.id==='budget'?'budget-grid-node':'category-grid-node'} ${folded?'folded':''} ${stack?'':'signal-overview'} ${c?'signal-category-'+categoryKind(c.name):''} ${selected===r.id?'selected':''} ${b?'held':''} ${b&&slot&&!slot.valid?'invalid':''}`} style={{...(stack?{}:cardTint(customization?.[parentId(r.id)]?.color)),gridColumn:`${r.x+1} / span ${r.w}`,gridRow:`${r.y+1} / span ${r.h}`,minHeight:b?.h??bodyPixels[r.id],...(b?{position:'absolute',gridColumn:'auto',gridRow:'auto',left:0,top:0,width:b.w,transform:`translate(${b.x}px,${b.y}px)`}:{})}} tabIndex={editing?0:undefined} onClickCapture={e=>{if(editing){e.preventDefault();e.stopPropagation();if(drag.suppressClick.current){drag.suppressClick.current=false;return;}setSelected(r.id);}}} onPointerDown={e=>{if(!editing)return;const b=e.currentTarget.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;drag.start(e,r,((y<14?'n':y>b.height-14?'s':'')+(x<14?'w':x>b.width-14?'e':'')) as FolioEdge||'move');}} onTouchStart={e=>drag.start(e,r,'move',true)} onKeyDown={e=>{if(!editing||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();setSelected(r.id);const target={...r};if(e.shiftKey){if(e.key==='ArrowLeft')target.w=Math.max(r.id==='budget'?minWidths.budget:stack?minWidths[r.id]??2:1,r.w-1);if(e.key==='ArrowRight')target.w=Math.min(columns-r.x,r.w+1);if(e.key==='ArrowUp')target.h=Math.max(naturalMinimums[r.id]??1,r.h-1);if(e.key==='ArrowDown')target.h++;}else{if(e.key==='ArrowLeft')target.x=Math.max(0,r.x-1);if(e.key==='ArrowRight')target.x=Math.min(columns-r.w,r.x+1);if(e.key==='ArrowUp')target.y=Math.max(0,r.y-1);if(e.key==='ArrowDown')target.y++;}persist(place(target));}}>
 <div data-folio-content={r.id}>
 {!stack&&r.id!=='budget'&&folded&&<span className="folio-measure-money money" aria-hidden="true">{money(Math.max(sectionAmount(budget,r.id,'spending'),...budget.expenses.filter(e=>e.categoryId===r.id).slice(0,3).map(e=>e.amount)))}</span>}
 {stack?stack.render(r.id,signalDisplay(budget,profile,stack.sources?.[r.id]?.owner??stack.owner,stack.sources?.[r.id]?.section,r.id)):<SignalCard budget={budget} id={r.id} name={c?.name} profile={profile} folded={folded} width={cardWidth} onOpen={()=>editing?setSelected(r.id):onOpen(r.id)} onEntry={id=>editing?setSelected(r.id):onEntry(id)} onEntries={onEntries}/>}
 </div>{handles(r)}</FolioCard>;})}
 </div><p className="folio-grid-notice" role="status">{notice||'Open a card to explore its nested sections. Moving a node changes only this layout.'}</p></section>;
}

// FLIP only the neighbours, never the card under the finger. Reading the
// current painted box lets a new push interrupt an in-flight transition.
function SignalCard({budget,id,name,profile,width,folded,onOpen,onEntry,onEntries}:{budget:Budget;id:string;name?:string;profile:string;width:number;folded:boolean;onOpen:()=>void;onEntry:(id:string)=>void;onEntries?:()=>void}) {
 const project=id==='budget',data=signalData(budget,id),title=project?'Budget':name??'Category';
 const choice=signalDisplay(budget,profile,id);
 const long=longSignalMoney(data);
 const display=valuesOnly(id,width,long)?'values':safeDisplay(budget,id,choice);
 const entries=budget.expenses.filter(e=>e.categoryId===id);
 const overage=project?Math.max(0,-(data.left??0)):categoryOverage(budget,id);
 return <>
  <button className="folio-grid-open signal-card-heading" onClick={onOpen}>
   <h2><SignalIcon kind={project?'budget':categoryKind(name)} size={20}/><span>{title}</span></h2>
   {!folded&&(project?<span className="signal-meta">Approved <span className="money">{data.approved===null?'Not set yet':money(data.approved)}</span></span>:<span className="signal-display-name">{displayLabels[display]}</span>)}
  </button>
  {!folded&&<>
   <div className={`signal-headline${long?' signal-long-money':''}${project&&overage?' signal-headline-over':''}`}>
    {project&&overage?<><span className="signal-warning"><SignalIcon kind="warning"/>{data.approved===0?'Unbudgeted':'Over by'}</span><strong className="money">{money(overage)}</strong></>:<>
     <span className="signal-meta">{project?'Left':'Paid'}</span>
     <strong className="money">{project?data.left===null?'Unavailable':money(data.left):money(data.paid)}</strong>
    </>}
   </div>
   {!project&&overage>0&&<SignalWarning amount={overage}/>}
   {project&&data.approved===null&&data.exposure>0&&<span className="signal-warning"><SignalIcon kind="warning"/>Unbudgeted</span>}
   {project&&data.approved===0&&!data.count&&<p className="signal-meta">0 entries</p>}
   <div className="signal-chart" key={display}><SignalChart budget={budget} owner={id} display={display}/></div>
   {project?<><SignalFigures data={data} project stacked={long||width<215}/><p className="signal-footer">Planned is separate. It does not reduce Left.</p></>:<>
    {display==='values'&&width>=215&&entries.length>0?<div className="folio-grid-previews signal-previews">{entries.slice(0,3).map(e=><button className="folio-preview" key={e.id} onClick={()=>onEntry(e.id)}><span>{e.description}</span><strong className="money">{money(e.amount)}</strong><small><SignalStage stage={e.status}/> · {displayDate(e.date)}{e.notes?' · Note':''}</small></button>)}</div>:<SignalFigures data={{...data,paid:0}} project={false}/>}
    {entries.length===0&&onEntries?<button className="folio-grid-open-tail" onClick={onEntries}>0 entries · Go to Entries</button>:<button className="folio-grid-open-tail" aria-label={`Open ${title} smart stack`} onClick={onOpen}>{entries.length} {entries.length===1?'entry':'entries'} · {budget.name}</button>}
   </>}
  </>}
 </>;
}

function FolioCard({held,style,...props}:React.ComponentProps<'article'>&{held:boolean;style:CSSProperties}){
 const ref=useRef<HTMLElement>(null),previous=useRef<{x:number;y:number}|null>(null),animation=useRef<Animation|null>(null);
 useLayoutEffect(()=>{const el=ref.current;if(!el)return;const x=el.offsetLeft,y=el.offsetTop,old=previous.current,matrix=new DOMMatrix(getComputedStyle(el).transform);previous.current=held?{x:x+matrix.m41,y:y+matrix.m42}:{x,y};if(held||!old||matchMedia('(prefers-reduced-motion: reduce)').matches){animation.current?.cancel();return;}if(old.x!==x||old.y!==y){const dx=old.x-x+(animation.current?.playState==='running'?matrix.m41:0),dy=old.y-y+(animation.current?.playState==='running'?matrix.m42:0);animation.current?.cancel();animation.current=el.animate([{transform:`translate(${dx}px,${dy}px)`,opacity:.82},{transform:'translate(0,0)',opacity:1}],{duration:280,easing:'cubic-bezier(.16,1,.3,1)'});}});
 return <article ref={ref} style={style} {...props}/>;
}
