"use client";
import {useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore,type SetStateAction,type ReactNode,type CSSProperties} from 'react';
import {money,type Budget,type Expense} from './model.mjs';
import {folioView,folioCategories,sectionAmount,parentId} from './folio-model.mjs';
import {boardLayout} from './board-model.mjs';
import {savedFolioRects,hydrateFolioRects,fitFolioRects,placeFolioRects,restoreFolioRects,mergeFolioPlacement,folioTracks,folioCardHeight,folioNameOnly,folioMinimumRows,folioRowLimit,folioBudgetMinSpan,type FolioRect,type FolioEdge} from './folio-layout.mjs';
import {useFolioDrag} from './use-folio-drag';
import {categoryKind,displayAvailability,displayLabels,plannedCardId,safeDisplay,signalData,signalDisplay,signalOptions,signalRects,usableCardColor,type Display} from './signal-model.mjs';
import {SignalCard,SignalPlanned,longSignalMoney,valuesOnly} from './signal-objects';
import type {EntryProvenance} from './provenance-model.mjs';

const subscribe=(fn:()=>void)=>{const media=['(max-width:640px)','(max-width:1099px)'].map(q=>matchMedia(q));media.forEach(m=>m.addEventListener('change',fn));return()=>media.forEach(m=>m.removeEventListener('change',fn));};
const viewport=()=>innerWidth<=640?'phone':innerWidth<1100?'tablet':'web';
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
function sameMeasurements(a:Record<string,number>,b:Record<string,number>,tolerance=1){
 const aKeys=Object.keys(a),bKeys=Object.keys(b);
 return aKeys.length===bKeys.length&&aKeys.every(key=>Math.abs((a[key]??0)-(b[key]??0))<=tolerance);
}
function intrinsicContentHeight(content:HTMLElement){
 const folded=content.parentElement?.classList.contains('folded');
 if(!folded&&!content.parentElement?.classList.contains('signal-overview'))return Math.max(content.scrollHeight,content.getBoundingClientRect().height);
 const probe=content.cloneNode(true) as HTMLElement;
 probe.style.cssText=`position:fixed;visibility:hidden;pointer-events:none;display:${folded?'block':'flex'};flex-direction:column;width:${content.getBoundingClientRect().width}px;height:auto;min-height:0;inset:0 auto auto 0;`;
 probe.querySelectorAll('[data-density-optional]').forEach(node=>node.remove());
 content.after(probe);const height=Math.max(probe.getBoundingClientRect().height,probe.scrollHeight);probe.remove();return height;
}
function stackDefaults(stack:Stack,columns:number,heights:Record<string,number>){
 let x=0,y=0,rowHeight=0;
 return stack.ids.map(id=>{const w=columns===12&&stack.spans?.[id]||(stack.fullWidth.includes(id)?columns:columns/2),h=heights[id]??1;if(x+w>columns){y+=rowHeight;x=0;rowHeight=0;}const rect={id,x,y,w,h,heightEdited:false};rowHeight=Math.max(rowHeight,h);x+=w;if(x===columns){x=0;y+=rowHeight;rowHeight=0;}return rect;});
}
export function cardTint(color?:string,budget=false):CSSProperties {
 if(!usableCardColor(color))return {};
 return budget?{'--signal-chassis':`color-mix(in srgb, ${color} 30%, #26312d)`,'--signal-card-tint':`color-mix(in srgb, ${color} 16%, var(--surface))`} as CSSProperties:{backgroundColor:`color-mix(in srgb, ${color} 17%, var(--surface))`};
}
export default function FolioCanvas({budget,customization,setBudget,onOpen,onEntry,onEntries,onPlanned,onQuickAdd,editing,stack,incomeSummary,recordFor,onPayPart}:{editing:boolean;budget:Budget;customization?:Budget['customization'];setBudget:(next:SetStateAction<Budget>)=>boolean;onOpen:(id:string)=>void;onEntry:(id:string)=>void;onEntries?:()=>void;onPlanned?:()=>void;onQuickAdd?:(id:string)=>void;stack?:Stack;incomeSummary?:ReactNode;recordFor?:(entry:Expense)=>EntryProvenance|null;onPayPart?:(entry:Expense)=>void}){
 const screen=useSyncExternalStore(subscribe,viewport,()=> 'web'),phone=screen==='phone',tablet=screen==='tablet',profile=phone?'phone':'web',columns=phone?4:tablet?8:12,row=phone?64:80;
 const root=useRef<HTMLDivElement>(null),[width,setWidth]=useState(1000),[selected,setSelected]=useState('budget'),[preview,setPreview]=useState<FolioRect[]|null>(null),[notice,setNotice]=useState(''),[undo,setUndo]=useState<Record<string,(FolioRect[]|null)[]>>({});
 const cardsDialog=useRef<HTMLDialogElement>(null),[cardDraft,setCardDraft]=useState<string[]>([]),[cardError,setCardError]=useState('');
 const pendingFocus=useRef<string|null>(null);
 const layoutProfile=tablet?'web:tablet':profile,layoutKey=stack?layoutProfile+':'+stack.owner:layoutProfile;
 const compactMinSpan=Math.min(columns,Math.max(1,Math.ceil(72/((width+16)/columns))));
 const categories=folioCategories(budget),hidden=stack?[]:folioView(budget).hidden??[];
 const cards=[...categories,{id:plannedCardId,name:'Planned · from Budget'}];
 // Visibility and section membership scope Undo, including while the editor
 // is unmounted in a smart stack or Show cards is open.
 const historyKey=budget.id+':'+layoutKey+':'+(stack?.ids??cards.map(c=>c.id).filter(id=>!hidden.includes(id))).join(',');
 const [naturalMinimums,setNaturalMinimums]=useState<Record<string,number>>({}),[contentPixels,setContentPixels]=useState<Record<string,number>>({}),[moneyWidths,setMoneyWidths]=useState<Record<string,number>>({}),[wordWidths,setWordWidths]=useState<Record<string,number>>({});
 function compactSpan(id:string){const fallback=Math.max(0,...(categories.find(c=>c.id===id)?.name??'').split(/\s+/).map(word=>word.length))*(phone?10:12)*.65;return Math.min(columns,Math.max(compactMinSpan,Math.ceil(((wordWidths[id]??fallback)+50)/((width+16)/columns))));}
 const defaults=stack?stackDefaults(stack,columns,naturalMinimums):signalRects(cards.map(c=>c.id),phone,naturalMinimums,columns,!!incomeSummary),stored=savedFolioRects(folioView(budget).layouts,layoutProfile,stack?.owner);
 const {rects:candidate,unsaved}=hydrateFolioRects(stored,defaults),authored=preview??candidate,foldedIds=new Set<string>(),minWidths:Record<string,number>={};
 // Nominal PlexMono advance is only a first-render fallback. Actual widths
 // include tracking and the active browser font, including after fonts load.
 for(const r of candidate){
  let currencyWidth=moneyWidths[r.id]??0,estimatedCurrencyWidth=0;
  if(!stack){
   const data=signalData(budget,r.id===plannedCardId?'budget':r.id);
   const amounts=r.id==='budget'?[budget.total,data.left??0,data.planned,data.committed,data.paid]:[data.exposure,...budget.expenses.filter(e=>e.categoryId===r.id).slice(0,4).map(e=>e.amount)];
   const advance=(r.id==='budget'?(phone?32:40):phone?18:24)*.6;
   estimatedCurrencyWidth=Math.ceil(Math.max(...amounts.map(n=>money(n).length))*advance);
   if(moneyWidths[r.id]===undefined)currencyWidth=estimatedCurrencyWidth;
   // Phone category money scales with the card itself. Use the stable estimate
   // for minimum width so font loading cannot expand a fitting half-width card
   // and then keep it wide by measuring the larger type.
   if(phone&&r.id!=='budget')currencyWidth=estimatedCurrencyWidth;
  }
  const moneyWidth=34+(stack?Math.max(currencyWidth+(currencyWidth&&!stack.sources?18:0),wordWidths[r.id]??0):currencyWidth);
  let minWidth=Math.min(columns,Math.ceil((moneyWidth+16)/((width+16)/columns)));if(phone&&minWidth>2)minWidth=4;
  if(!stack&&r.id!=='budget'&&(preview||!unsaved.has(r.id))&&folioNameOnly(authored.find(a=>a.id===r.id)??r,minWidth))foldedIds.add(r.id);
  minWidths[r.id]=stack?Math.max(2,minWidth):r.id==='budget'?Math.min(columns,folioBudgetMinSpan(width,currencyWidth,phone)):foldedIds.has(r.id)?compactSpan(r.id):Math.max(compactSpan(r.id),minWidth);
 }
 const isFolded=(r:FolioRect)=>!stack&&foldedIds.has(r.id);
 const rowMinimums={...naturalMinimums,...(!stack&&!preview?Object.fromEntries(defaults.filter(r=>unsaved.has(r.id)).map(r=>[r.id,r.h])):{})};
 const measures={minH:rowMinimums,minW:minWidths,folded:stack?new Set<string>():foldedIds};
 const baseRowMinimums={...naturalMinimums,...(!stack?Object.fromEntries(defaults.filter(r=>unsaved.has(r.id)).map(r=>[r.id,r.h])):{})};
 const baseMeasures={minH:baseRowMinimums,minW:minWidths,folded:stack?new Set<string>():foldedIds};
 const baseContentRects=fitFolioRects(candidate.filter(r=>!hidden.includes(r.id)),baseMeasures,columns,unsaved);
 const contentRects=preview?fitFolioRects(authored.filter(r=>!hidden.includes(r.id)),measures,columns):baseContentRects;
 const visible=[...contentRects].sort((a,b)=>a.y-b.y||a.x-b.x),pitch=(width+16)/columns;
 // Pixels come only from grid coordinates, so the guide, the drop outline,
 // the held card and the saved card can never disagree.
 const maxRows=folioRowLimit(baseContentRects,phone);
 const tracks=folioTracks(contentRects,row,editing?maxRows:0),rowStarts=tracks.map((_,i)=>i*(row+16));
 const renderedHeight=(rect:FolioRect)=>folioCardHeight(rect.h,row);
 useEffect(()=>{const el=root.current;if(!el)return;const ro=new ResizeObserver(()=>setWidth(el.clientWidth));ro.observe(el);return()=>ro.disconnect();},[]);
 // Content is only re-measured when a card changes width; moving a card or
 // changing its height cannot change what its content needs.
 const measured=useRef(new Map<string,{key:string;currency?:number;words:number;pixels:number}>()),measuredFor=useRef<unknown[]>([]);
 // Saving a layout replaces only budget.board.folio.layouts, which cannot change what a card's
 // content needs. Everything else (money, display choices, folds) starts a fresh measurement.
 const contentFields=[...Object.entries(budget).filter(([k])=>k!=='board').flat(),JSON.stringify({...boardLayout(budget),folio:{...folioView(budget),layouts:undefined}})],[contentScope,setContentScope]=useState<unknown[]>(contentFields);
 if(contentFields.length!==contentScope.length||contentFields.some((v,i)=>v!==contentScope[i]))setContentScope(contentFields);
 const measureScope=useMemo(()=>[contentScope,phone,row,width,stack,editing],[contentScope,phone,row,width,stack,editing]);
 const widthKey=contentRects.map(r=>`${r.id}:${r.w}`).sort().join();
 useLayoutEffect(()=>{
  const grid=root.current;if(!grid)return;const el:HTMLElement=grid;let active=true;
  // A card whose width is unchanged keeps its last measurement, so one resize step measures one card.
  if(measuredFor.current!==measureScope){measuredFor.current=measureScope;measured.current.clear();}
  const cache=measured.current,remeasure=()=>{cache.clear();measure();};
  function measure(){
   if(!active)return;
   const natural:Record<string,number>={},pixels:Record<string,number>={},currency:Record<string,number>={},words:Record<string,number>={};
   el.querySelectorAll<HTMLElement>('[data-folio-content]').forEach(n=>{
    // A card being resized follows the finger; it is measured at the grid width it will snap to.
    const id=n.dataset.folioContent!,card=n.parentElement!,free=card.classList.contains('held')?card.style.width:'';
    if(free)card.style.width=`${+card.dataset.folioColumns!*pitch-16}px`;
    const key=`${card.offsetWidth}|${card.classList.contains('folded')}`;
    let m=cache.get(id);
    if(!m||m.key!==key){
     const style=getComputedStyle(n.parentElement!);
     const insets=parseFloat(style.paddingTop)+parseFloat(style.paddingBottom)+parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth);
     m={key,currency:intrinsicMoneyWidth(n),words:stack?intrinsicStageWidth(n):intrinsicWordWidth(n,phone),pixels:Math.ceil(intrinsicContentHeight(n)+insets)};
     cache.set(id,m);
    }
    if(free)card.style.width=free;
    if(m.currency!==undefined)currency[id]=m.currency;
    words[id]=m.words;pixels[id]=m.pixels;natural[id]=folioMinimumRows(m.pixels,row);
   });
   setNaturalMinimums(previous=>sameMeasurements(previous,natural,0)?previous:natural);
   setContentPixels(previous=>sameMeasurements(previous,pixels)?previous:pixels);
   setMoneyWidths(previous=>sameMeasurements(previous,currency)?previous:currency);
   setWordWidths(previous=>sameMeasurements(previous,words)?previous:words);
  }
  let frame=0;
  const measureAgain=()=>{
   if(!active)return;
   measure();
   frame+=1;
   if(frame<2)requestAnimationFrame(measureAgain);
  };
  measureAgain();
  void document.fonts.ready.then(measure);document.fonts.addEventListener('loadingdone',remeasure);
  return()=>{active=false;document.fonts.removeEventListener('loadingdone',remeasure);};
 },[measureScope,phone,row,stack,widthKey,pitch]);
 function persist(next:FolioRect[]|null){
  if(!next)return;
  if(JSON.stringify(next)===JSON.stringify(candidate.filter(r=>!hidden.includes(r.id))))return;
  if(root.current?.contains(document.activeElement)){pendingFocus.current=document.activeElement?.closest('.folio-grid-node')?.querySelector<HTMLElement>('[data-folio-content]')?.dataset.folioContent??null;}
  const ok=setBudget(b=>({...b,board:{...boardLayout(b),folio:{...folioView(b),layouts:{...folioView(b).layouts,[layoutKey]:[...next,...candidate.filter(r=>hidden.includes(r.id))]}}}}));
  const previous=folioView(budget).layouts?.[layoutKey];
  setUndo(u=>({...u,[historyKey]:[...(u[historyKey]??[]).slice(-19),previous?structuredClone(previous):null]}));
  setNotice(ok?'Layout saved. Money is unchanged.':'Layout is not saved. Download a backup before leaving.');
 }
 useLayoutEffect(()=>{if(!pendingFocus.current)return;const node=[...root.current?.querySelectorAll<HTMLElement>('[data-folio-content]')??[]].find(n=>n.dataset.folioContent===pendingFocus.current);node?.parentElement?.focus({preventScroll:true});pendingFocus.current=null;});
 function undoLayout(){
  const history=undo[historyKey]??[];if(!history.length)return;const last=history[history.length-1];
  setBudget(b=>{const layouts={...folioView(b).layouts};if(last)layouts[layoutKey]=last;else delete layouts[layoutKey];return {...b,board:{...boardLayout(b),folio:{...folioView(b),layouts}}};});
  setUndo(u=>({...u,[historyKey]:history.slice(0,-1)}));
 }
 function saveCards(){
  const nextHidden=cards.filter(c=>!cardDraft.includes(c.id)).map(c=>c.id);
  if(JSON.stringify([...nextHidden].sort())===JSON.stringify([...hidden].sort())){cardsDialog.current?.close();return;}
  const layouts={...folioView(budget).layouts};
  for(const p of ['phone','web','web:tablet']){
   if(p!==layoutProfile&&!layouts[p])continue;
   const cols=p==='phone'?4:p==='web:tablet'?8:12,base=p===layoutProfile?candidate:hydrateFolioRects(layouts[p],signalRects(cards.map(c=>c.id),p==='phone',{},cols,!!incomeSummary)).rects;
   const m=p===layoutProfile?measures:{minW:{},minH:{},folded:new Set<string>()};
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
  // An automatic card takes the tallest minimum of the row it lands in, exactly as fitFolioRects will size it.
  const rowMates=contentRects.filter(r=>r.id!==target.id&&r.y===target.y&&!foldedIds.has(r.id)&&(r.x+r.w<=target.x||target.x+target.w<=r.x));
  const landed=foldedIds.has(target.id)||naturalMinimums[target.id]===undefined?undefined:Math.max(naturalMinimums[target.id],...rowMates.map(r=>naturalMinimums[r.id]??1));
  return placeFolioRects(candidate.filter(r=>!hidden.includes(r.id)),contentRects,target,columns,maxRows,landed);
 }
 const box=(r:FolioRect)=>({x:r.x*pitch,y:r.y*(row+16),w:r.w*pitch-16,h:folioCardHeight(r.h,row)});
 const drag=useFolioDrag({scope:historyKey,editing,width,columns,pitch,rows:rowStarts,rowPitch:row+16,maxRows,revision:budget,box,minW:id=>id==='budget'?minWidths.budget:stack?minWidths[id]??2:compactSpan(id),minH:id=>naturalMinimums[id]??1,select:setSelected,preview:setPreview,place,shown:contentRects,save:persist,notice:setNotice});
 const {held,slot}=drag;
 const source=stack?.sources?.[selected]??(stack?.sources&&Object.values(stack.sources)[0]);
 const displayOwner=stack?(source?.owner??''):selected===plannedCardId?'budget':selected;
 const displaySource=source&&Object.keys(stack?.sources??{}).find(id=>stack?.sources?.[id]===source);
 const displayName=stack?source?.name:(selected==='budget'?'Budget':cards.find(c=>c.id===selected)?.name);
 const selectedRect=!stack&&visible.find(r=>r.id===selected);
 const plannedOnly=!stack&&selected===plannedCardId,widthLimited=!!(selectedRect&&valuesOnly(selected,selectedRect.w*pitch-16,longSignalMoney(signalData(budget,selected))));
 const chosenDisplay=signalDisplay(budget,profile,displayOwner,source?.section,displaySource);
 const display=plannedOnly||widthLimited?'values':safeDisplay(budget,displayOwner,chosenDisplay,source?.section);
 const displayChoices=plannedOnly?(['values'] as const):signalOptions(displayOwner,source?.section);
 const displayReason=(choice:Display)=>widthLimited&&choice!=='values'?'Widen the card':displayAvailability(budget,displayOwner,choice,source?.section);
 function saveDisplay(choice:Display) {
  const id=displaySource??parentId(displayOwner);
  const ok=setBudget(b=>{const folio=folioView(b);return {...b,board:{...boardLayout(b),folio:{...folio,displays:{...folio.displays,[profile]:{...folio.displays?.[profile],[id]:choice}}}}};});
  setNotice(ok?'Display saved. Money is unchanged.':'Display is not saved. Download a backup before leaving.');
 }
 function handles(r:FolioRect){return editing&&selected===r.id?<>{(['n','e','s','w','nw','ne','sw','se'] as FolioEdge[]).map(edge=><span key={edge} className={`folio-edge ${edge}`} aria-hidden="true" onPointerDown={e=>drag.start(e,r,edge)} onTouchStart={e=>drag.start(e,r,edge,true)}/>)}{(box(r).w<104||box(r).h<104)&&<span className="folio-body-zone" aria-hidden="true" onPointerDown={e=>drag.start(e,r,'move')} onTouchStart={e=>drag.start(e,r,'move',true)}/>}</>:null;}
 return <section className={`folio-grid-section ${stack?'folio-stack-grid':''}`}><div className="folio-layout-toolbar">{editing?<><p>{phone?'Swipe to scroll. Hold the body to move. Tap a card, then drag a grip to resize.':'Drag the body to move. Drag an edge or corner to resize.'}<span>Neighbours flow into the next open space. No room? The card returns.</span><span className="sr-only">Keyboard: focus a card and use arrow keys to move; Shift and arrow keys resize. Escape cancels a drag.</span></p>{displayName&&<label className="signal-display-choice">Display for {displayName}<select value={display} disabled={plannedOnly} onChange={e=>saveDisplay(e.target.value as Display)}>{displayChoices.map(choice=>{const reason=displayReason(choice);return <option key={choice} value={choice} disabled={!!reason}>{displayLabels[choice]}{reason?` — ${reason}`:''}</option>;})}</select></label>}<button className="outline-button" disabled={!undo[historyKey]?.length} onClick={undoLayout}>Undo layout</button>{!stack&&<button className="outline-button" onClick={()=>{setCardDraft(cards.filter(c=>!hidden.includes(c.id)).map(c=>c.id));setCardError('');cardsDialog.current?.showModal();}}>Show cards</button>}</>:null}</div>
 {!stack&&<dialog ref={cardsDialog} className="folio-cards-dialog" aria-labelledby="folio-cards-title"><div><h2 id="folio-cards-title">Show cards</h2><p>Choose what you see, not what your book contains.</p><label><span>Budget</span><input type="checkbox" checked disabled readOnly/></label>{cards.map(c=><label key={c.id}><span>{c.name}</span><input type="checkbox" checked={cardDraft.includes(c.id)} onChange={e=>setCardDraft(ids=>e.target.checked?[...ids,c.id]:ids.filter(id=>id!==c.id))}/></label>)}{cardError&&<p role="alert">{cardError}</p>}<div className="folio-cards-actions"><button className="outline-button" onClick={()=>cardsDialog.current?.close()}>Cancel</button><button className="outline-button" onClick={saveCards}>Done</button></div></div></dialog>}
 <div ref={root} className={`folio-grid ${editing?'editing':''}`} style={{gridTemplateColumns:`repeat(${columns},minmax(0,1fr))`,gridTemplateRows:`repeat(${tracks.length},${row}px)`,gridAutoRows:row}} aria-label="Project budget and category map">
 {editing&&<div className="folio-grid-guides" aria-hidden="true" style={{gridTemplateColumns:`repeat(${columns},minmax(0,1fr))`,gridTemplateRows:`repeat(${tracks.length},${row}px)`,gridAutoRows:row}}>{Array.from({length:columns*tracks.length},(_,i)=><span key={i}/>)}</div>}
 {slot&&(()=>{const s=slot.valid?contentRects.find(r=>r.id===slot.rect.id)??slot.rect:slot.rect;return <div className={`folio-drop-slot ${slot.valid?'':'invalid'}`} aria-hidden="true" style={{gridColumn:`${s.x+1} / span ${s.w}`,gridRow:`${s.y+1} / span ${s.h}`}}/>;})()}
 {visible.map(r=>{const c=categories.find(c=>c.id===r.id),folded=isFolded(r),cardWidth=r.w*pitch-16,resizing=held?.id===r.id&&held.resize,b=held?.id===r.id?held.box:null;return <FolioCard data-folio-columns={r.w} key={r.id} held={!!b} className={`folio-grid-node ${r.id==='budget'?`budget-grid-node${incomeSummary?' board-income-band':''}`:r.id===plannedCardId?'signal-planned-node':'category-grid-node'} ${folded?'folded':''} ${stack?'':'signal-overview'} ${c?'signal-category-'+categoryKind(c.name):''} ${selected===r.id?'selected':''} ${b?'held':''} ${resizing?'resizing':''} ${(b||resizing)&&slot&&!slot.valid?'invalid':''}`} style={{...(stack?{}:cardTint(customization?.[parentId(r.id)]?.color,r.id==='budget')),gridColumn:`${r.x+1} / span ${r.w}`,gridRow:`${r.y+1} / span ${r.h}`,height:b?.h??renderedHeight(r),...(b?{position:'absolute',gridColumn:'auto',gridRow:'auto',left:0,top:0,width:b.w,transform:`translate(${b.x}px,${b.y}px)`}:{})}} tabIndex={editing?0:undefined} onClickCapture={e=>{if(editing){e.preventDefault();e.stopPropagation();if(drag.suppressClick.current){drag.suppressClick.current=false;return;}setSelected(r.id);}}} onClick={e=>{if(editing||stack||!onQuickAdd||!c||r.id==='budget'||r.id===plannedCardId)return;const target=e.target;if(!(target instanceof Element)||target.closest('button,a,input,select,textarea,label,.signal-quicklook-panel'))return;e.currentTarget.tabIndex=-1;e.currentTarget.focus({preventScroll:true});onQuickAdd(r.id);}} onPointerDown={e=>{if(!editing)return;const b=e.currentTarget.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;drag.start(e,r,((y<14?'n':y>b.height-14?'s':'')+(x<14?'w':x>b.width-14?'e':'')) as FolioEdge||'move');}} onTouchStart={e=>drag.start(e,r,'move',true)} onKeyDown={e=>{if(!editing||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();setSelected(r.id);const target={...r};if(e.shiftKey){if(e.key==='ArrowLeft')target.w=Math.max(r.id==='budget'?minWidths.budget:stack?minWidths[r.id]??2:1,r.w-1);if(e.key==='ArrowRight')target.w=Math.min(columns-r.x,r.w+1);if(e.key==='ArrowUp')target.h=Math.max(naturalMinimums[r.id]??1,r.h-1);if(e.key==='ArrowDown')target.h++;}else{if(e.key==='ArrowLeft')target.x=Math.max(0,r.x-1);if(e.key==='ArrowRight')target.x=Math.min(columns-r.w,r.x+1);if(e.key==='ArrowUp')target.y=Math.max(0,r.y-1);if(e.key==='ArrowDown')target.y++;}persist(place(target));}}>
 <div data-folio-content={r.id} className={r.id==='budget'&&incomeSummary?'board-budget-income':undefined}>
 {!stack&&r.id!=='budget'&&folded&&<span className="folio-measure-money money" aria-hidden="true">{money(r.id===plannedCardId?sectionAmount(budget,'budget','planned'):Math.max(sectionAmount(budget,r.id,'spending'),...budget.expenses.filter(e=>e.categoryId===r.id).slice(0,3).map(e=>e.amount)))}</span>}
 {stack?stack.render(r.id,signalDisplay(budget,profile,stack.sources?.[r.id]?.owner??stack.owner,stack.sources?.[r.id]?.section,r.id)):r.id===plannedCardId?<SignalPlanned budget={budget} folded={folded} onOpen={()=>editing?setSelected(r.id):onPlanned?.()} onEntry={id=>editing?setSelected(r.id):onEntry(id)} recordFor={recordFor}/>:<div className="board-card-content"><SignalCard budget={budget} id={r.id} name={c?.name} profile={profile} folded={folded} width={r.id==='budget'&&incomeSummary&&r.w===12?cardWidth*7/12:cardWidth} height={renderedHeight(r)} baseHeight={contentPixels[r.id]??0} onOpen={()=>editing?setSelected(r.id):onOpen(r.id)} onLogSpend={!stack&&c&&onQuickAdd?()=>editing?setSelected(r.id):onQuickAdd(r.id):undefined} onEntry={id=>editing?setSelected(r.id):onEntry(id)} onEntries={onEntries} recordFor={recordFor} onPayPart={onPayPart&&(entry=>editing?setSelected(r.id):onPayPart(entry))}/></div>}
 {r.id==='budget'&&incomeSummary}
 </div>{handles(r)}</FolioCard>;})}
 </div><p className="folio-grid-notice" role="status">{notice}</p></section>;
}

// FLIP only the neighbours, never the card under the finger.
function FolioCard({held,style,...props}:React.ComponentProps<'article'>&{held:boolean;style:CSSProperties}){
 const ref=useRef<HTMLElement>(null),previous=useRef<{x:number;y:number}|null>(null),animation=useRef<Animation|null>(null);
 useLayoutEffect(()=>{const el=ref.current;if(!el)return;const x=el.offsetLeft,y=el.offsetTop,old=previous.current,matrix=new DOMMatrix(getComputedStyle(el).transform);previous.current=held?{x:x+matrix.m41,y:y+matrix.m42}:{x,y};if(held||!old||matchMedia('(prefers-reduced-motion: reduce)').matches){animation.current?.cancel();return;}if(old.x!==x||old.y!==y){const dx=old.x-x+(animation.current?.playState==='running'?matrix.m41:0),dy=old.y-y+(animation.current?.playState==='running'?matrix.m42:0);animation.current?.cancel();animation.current=el.animate([{transform:`translate(${dx}px,${dy}px)`,opacity:.82},{transform:'translate(0,0)',opacity:1}],{duration:280,easing:'cubic-bezier(.16,1,.3,1)'});}});
 // A drag writes the held card's size straight to the DOM; on release the card takes its grid height again.
 useLayoutEffect(()=>{if(!held&&ref.current)ref.current.style.height=typeof style.height==='number'?style.height+'px':String(style.height??'');},[held,style.height]);
 return <article ref={ref} style={style} {...props}/>;
}
