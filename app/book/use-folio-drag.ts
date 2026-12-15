"use client";
import {useEffect,useRef,useState,type PointerEvent as ReactPointerEvent,type TouchEvent as ReactTouchEvent} from 'react';
import {folioDragTarget,type FolioRect,type FolioEdge} from './folio-layout.mjs';

export type FolioBox={x:number;y:number;w:number;h:number};
type Config={scope:string;editing:boolean;width:number;columns:number;pitch:number;rows:number[];rowPitch:number;maxRows:number;revision:unknown;box:(r:FolioRect)=>FolioBox;minW:(id:string)=>number;minH:(id:string)=>number;select:(id:string)=>void;preview:(r:FolioRect[]|null)=>void;place:(target:FolioRect)=>FolioRect[]|null;save:(next:FolioRect[])=>void;notice:(text:string)=>void};
type Drag={rect:FolioRect;edge:FolioEdge;x:number;y:number;scroll:number;lastX:number;lastY:number;armed:boolean;moved:boolean;next:FolioRect[]|null;timer?:ReturnType<typeof setTimeout>;frame?:number;cleanup:()=>void};

// Native, non-passive touchmove is intentional: a quick swipe belongs to the
// page. Only a completed hold (or an explicit grip) claims the touch stream.
export function useFolioDrag(config:Config){
 const active=useRef<Drag|null>(null),suppressClick=useRef(false);
 const [held,setHeld]=useState<{id:string;box:FolioBox;resize:boolean}|null>(null),[slot,setSlot]=useState<{rect:FolioRect;valid:boolean}|null>(null);
 function finish(cancel=false){
  const g=active.current;if(!g)return;g.cleanup();active.current=null;
  if(g.moved){suppressClick.current=true;if(g.next&&!cancel){config.save(g.next);}else config.notice(cancel?'Adjustment cancelled.':'No room there. Card returned to its previous position.');}
  else config.notice('Card selected. Size is unchanged. Drag a grip to resize.');
  config.preview(null);setHeld(null);setSlot(null);
 }
 useEffect(()=>()=>{const g=active.current;if(g){g.cleanup();active.current=null;}config.preview(null);setHeld(null);setSlot(null);},[config.scope,config.width,config.editing,config.revision]); // eslint-disable-line react-hooks/exhaustive-deps
 function start(event:ReactPointerEvent<HTMLElement>|ReactTouchEvent<HTMLElement>,rect:FolioRect,edge:FolioEdge,touch=false){
  if(!config.editing||(!touch&&('pointerType' in event&&event.pointerType==='touch'||'button' in event&&event.button!==0)))return;
  if(touch&&'touches' in event&&event.touches.length!==1)return;
  const point='touches' in event?event.touches[0]:event;if(!point)return;
  event.stopPropagation();if(!touch)event.preventDefault();
  finish(true);suppressClick.current=false;config.select(rect.id);
  const original=config.box(rect),at=(i:number)=>config.rows[i]??config.rows.at(-1)!+(i-config.rows.length+1)*config.rowPitch;
  const minW=config.minW(rect.id),minH=config.minH(rect.id);
  const node=event.currentTarget.closest<HTMLElement>('.folio-grid-node');let targetKey='';
  const g:Drag={rect,edge,x:point.clientX,y:point.clientY,lastX:point.clientX,lastY:point.clientY,scroll:scrollY,armed:!touch||edge!=='move',moved:false,next:null,cleanup};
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
   const target=folioDragTarget(rect,edge,dx,dy,{pitch:config.pitch,rows:config.rows,rowPitch:config.rowPitch,columns:config.columns,maxRows:config.maxRows,minW,minH});
   // React only re-renders when the card crosses into a new grid cell; between
   // cells the held card follows the pointer directly, frame by frame.
   const key=`${target.x},${target.y},${target.w},${target.h}`,crossed=key!==targetKey;targetKey=key;
   if(crossed){g.next=config.place(target);config.preview(g.next);setSlot({rect:target,valid:!!g.next});}
   const b={...original},clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
   if(edge==='move'){b.x=clamp(original.x+dx,-8,config.width-original.w+8);b.y=clamp(original.y+dy,-8,at(config.maxRows)-original.h);}
   else{
    const right=original.x+original.w,bottom=original.y+original.h;
    if(edge.includes('e'))b.w=clamp(original.w+dx,minW*config.pitch-16,config.width-original.x);
    if(edge.includes('w')){b.x=clamp(original.x+dx,0,right-(minW*config.pitch-16));b.w=right-b.x;}
    if(edge.includes('s'))b.h=clamp(original.h+dy,at(rect.y+minH)-at(rect.y)-16,at(config.maxRows)-original.y-16);
    if(edge.includes('n')){b.y=clamp(original.y+dy,0,bottom-(at(rect.y+rect.h)-at(rect.y+rect.h-minH)-16));b.h=bottom-b.y;}
   }
   if(edge==='move'&&node?.classList.contains('held'))node.style.transform=`translate(${b.x}px,${b.y}px)`;
   if(edge==='move'?!node?.classList.contains('held'):crossed)setHeld({id:rect.id,box:b,resize:edge!=='move'});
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
   if(edge==='move')g.timer=setTimeout(()=>{if(active.current!==g)return;g.armed=true;setHeld({id:rect.id,box:original,resize:false});config.notice('Card picked up. Drag to move; release to place.');},380);
   function tick(){if(active.current!==g)return;if(g.armed&&g.moved){const bottom=innerHeight-110,delta=g.lastY<95?-Math.min(9,(95-g.lastY)/5):g.lastY>bottom?Math.min(9,(g.lastY-bottom)/5):0;if(delta){const before=scrollY;window.scrollBy(0,delta);if(scrollY!==before)change(g.lastX,g.lastY);}}g.frame=requestAnimationFrame(tick);}
   g.frame=requestAnimationFrame(tick);window.addEventListener('touchmove',touchMove,{passive:false});window.addEventListener('touchend',release);window.addEventListener('touchcancel',abort);
  }else{window.addEventListener('pointermove',pointerMove);window.addEventListener('pointerup',release);window.addEventListener('pointercancel',abort);}
 }
 return {held,slot,start,suppressClick};
}
