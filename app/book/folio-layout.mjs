export const FOLIO_MEDIA_QUERIES=['(max-width:640px)','(max-width:1099px)'];
export function folioViewport(match){
 const query=match??(typeof globalThis.matchMedia==='function'?q=>globalThis.matchMedia(q):null);
 if(!query)return 'web';
 return query(FOLIO_MEDIA_QUERIES[0]).matches?'phone':query(FOLIO_MEDIA_QUERIES[1]).matches?'tablet':'web';
}
export function folioCardHeight(contentPixels,requestedRows,minimumRows,row,heightEdited){
 // Unmarked older layouts cannot distinguish an automatic span from a resize.
 // Preserve their authored height; only an explicit false marks content sizing.
 return Math.ceil(Math.max(contentPixels,heightEdited!==false&&requestedRows>minimumRows?requestedRows*(row+16)-16:0)/8)*8;
}
export function folioNameOnly(rect,currencyMinSpan){
 return rect.w<currencyMinSpan;
}
export function folioMinimumRows(contentPixels,row,narrowSummary=false){
 // Row tracks absorb the final eight-pixel rounding step without reserving
 // a whole extra row and aligning a short summary with a taller Budget.
 return Math.max(1,narrowSummary?Math.floor((contentPixels+16)/(row+16)):Math.ceil((contentPixels+8)/(row+16)));
}
export function folioRowLimit(rects,phone){
 const reserve=Math.max(2,...rects.map(r=>r.h));
 return Math.min(10000,Math.max(phone?14:8,...rects.map(r=>r.y+r.h+reserve)));
}
export function folioBudgetColumns(cardWidth,moneyLength,phone,currencyWidth=moneyLength*(phone?11:12)){
 return (cardWidth-42)/2<currencyWidth+26?1:2;
}
// Keep the approved two-column floor and enough room for measured currency.
// Phones use four columns when a half-width Budget cannot contain the amount.
export function folioBudgetMinSpan(width,currencyWidth,phone){
 const columns=phone?4:12,span=Math.max(2,Math.ceil((currencyWidth+60+16)/((width+16)/columns)));
 return Math.min(columns,phone&&(span>2||width<300)?4:span);
}
export function nearestFolioRow(starts,position,pitch){
 const last=starts.length-1;
 if(last<0)return Math.max(0,Math.round(position/pitch));
 if(position>starts[last])return last+Math.round((position-starts[last])/pitch);
 let nearest=0;
 for(let i=1;i<starts.length;i++)if(Math.abs(starts[i]-position)<Math.abs(starts[nearest]-position))nearest=i;
 return nearest;
}
export function defaultFolioRects(ids,phone,heights={},compactSpan=1){
 const h=id=>heights[id]??1,budget=h('budget'),top=Math.max(h(ids[0]),phone?h(ids[1]):budget);
 const compact=Math.max(1,Math.min(phone?4:2,compactSpan)),stacked=compact*2>(phone?4:2),compactHeight=stacked?h(ids[2])+h(ids[3]):Math.max(h(ids[2]),h(ids[3]));
 const initial=phone?[{id:'budget',x:0,y:0,w:4,h:budget},{id:ids[0],x:0,y:budget,w:2,h:h(ids[0])},{id:ids[1],x:2,y:budget,w:2,h:h(ids[1])},{id:ids[2],x:0,y:budget+top,w:compact,h:h(ids[2])},{id:ids[3],x:stacked?0:compact,y:budget+top+(stacked?h(ids[2]):0),w:compact,h:h(ids[3])}]:[{id:'budget',x:4,y:0,w:6,h:budget},{id:ids[0],x:0,y:0,w:4,h:h(ids[0])},{id:ids[1],x:4,y:budget,w:6,h:h(ids[1])},{id:ids[2],x:10,y:0,w:compact,h:h(ids[2])},{id:ids[3],x:stacked?10:10+compact,y:stacked?h(ids[2]):0,w:compact,h:h(ids[3])}];
 const result=initial.filter(r=>r.id).concat(ids.slice(4).map((id,i)=>({id,x:phone?(compact>1?0:2):i===0?10:(i-1)%3*4,y:phone?budget+top+(compact>1?compactHeight:0)+i*h(id):i===0?compactHeight:top+h(ids[1])+Math.floor((i-1)/3)*h(id),w:phone?(compact>1?4:2):i===0?2:4,h:h(id)})));
 return result.map(r=>({...r,heightEdited:false}));
}
const overlaps=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
// Keep every unaffected card fixed. Collisions take the nearest free slot,
// with reading order as the tie-break. A full grid rejects the whole edit.
export function pushFolioRects(rects,target,columns,maxRows){
 if(target.x<0||target.y<0||target.x+target.w>columns||target.y+target.h>maxRows)return null;
 const peers=rects.filter(r=>r.id!==target.id),placed=[target,...peers.filter(r=>!overlaps(r,target))];
 for(const r of peers.filter(r=>overlaps(r,target))){
  let best=null,distance=Infinity;
  for(let y=0;y<=maxRows-r.h;y++)for(let x=0;x<=columns-r.w;x++){
   const d=Math.abs(x-r.x)+Math.abs(y-r.y),p={...r,x,y};
   if(d<distance&&!placed.some(a=>overlaps(a,p))){best=p;distance=d;}
  }
  if(!best)return null;
  placed.push(best);
 }
 return rects.map(r=>placed.find(p=>p.id===r.id));
}
// Collision cascades use a dense reading-order flow. A nearest-slot push is
// fine for one small collision, but larger moves and resizes otherwise leave
// narrow columns stranded in deep vertical holes.
export function flowFolioRects(rects,target,columns,maxRows){
 if(target.x<0||target.y<0||target.x+target.w>columns||target.y+target.h>maxRows)return null;
 const placed=[target],order=rects.filter(r=>r.id!==target.id).sort((a,b)=>a.y-b.y||a.x-b.x);
 for(const r of order){
  let slot=null;
  for(let y=0;y<=maxRows-r.h&&!slot;y++)for(let x=0;x<=columns-r.w;x++){
   const p={...r,x,y};
   if(!placed.some(a=>overlaps(a,p))){slot=p;break;}
  }
  if(!slot)return null;
  placed.push(slot);
 }
 return rects.map(r=>placed.find(p=>p.id===r.id));
}
export function cascadeFolioRects(rects,target,columns,maxRows){
 const pushed=pushFolioRects(rects,target,columns,maxRows);
 if(!pushed)return null;
 const cascade=rects.some((r,i)=>r.id!==target.id&&['x','y','w','h'].some(k=>pushed[i][k]!==r[k]));
 return cascade?flowFolioRects(rects,target,columns,maxRows)??pushed:pushed;
}
export function restoreFolioRects(rects,wanted,previouslyHidden,columns,maxRows){
 let visible=rects.filter(r=>wanted.has(r.id)&&!previouslyHidden.has(r.id));
 for(const remembered of rects.filter(r=>wanted.has(r.id)&&previouslyHidden.has(r.id))){
  let next=pushFolioRects([...visible,remembered],remembered,columns,maxRows);
  if(!next){
   const options=[];
   for(let y=0;y<=maxRows-remembered.h;y++)for(let x=0;x<=columns-remembered.w;x++)options.push({...remembered,x,y});
   options.sort((a,b)=>(Math.abs(a.x-remembered.x)+Math.abs(a.y-remembered.y))-(Math.abs(b.x-remembered.x)+Math.abs(b.y-remembered.y))||a.y-b.y||a.x-b.x);
   for(const target of options){next=pushFolioRects([...visible,target],target,columns,maxRows);if(next)break;}
  }
  if(!next)return null;
  visible=next;
 }
 return rects.map(r=>visible.find(v=>v.id===r.id)??r);
}
// Only deliberate changes cross from responsive content space into storage.
// In particular, an untouched peer must return to its authored slot later.
// A displaced peer is saved as one coherent content-space coordinate; mixing
// a displayed column with an older authored row can overlap the edited card.
export function mergeFolioPlacement(authored,before,after,editedId){
 // Automatic h is a last-measured hint for restoration while unmounted, not an authored size.
 return authored.map(source=>{const a=before.find(r=>r.id===source.id),b=after.find(r=>r.id===source.id);if(!a||!b)return source;const edited=source.id===editedId,moved=a.x!==b.x||a.y!==b.y,heightChanged=edited&&a.h!==b.h;return {...source,x:edited||moved?b.x:source.x,y:edited||moved?b.y:source.y,w:edited&&a.w!==b.w?b.w:source.w,h:heightChanged||source.heightEdited===false?b.h:source.h,...(heightChanged?{heightEdited:true}:{})};});
}
export function folioDragTarget(rect,edge,dx,dy,{pitch,rows,rowPitch,columns,maxRows,minW=1,minH=1}){
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,v)),r={...rect};
 const at=i=>rows[i]??rows.at(-1)+(i-rows.length+1)*rowPitch;
 const rowAt=p=>nearestFolioRow(rows,p,rowPitch);
 if(edge==='move'){
  r.x=clamp(Math.round(rect.x+dx/pitch),0,columns-rect.w);
  r.y=clamp(rowAt(at(rect.y)+dy),0,maxRows-rect.h);
 }else{
  if(edge.includes('e'))r.w=clamp(Math.round(rect.w+dx/pitch),minW,columns-rect.x);
  if(edge.includes('w')){r.x=clamp(Math.round(rect.x+dx/pitch),0,rect.x+rect.w-minW);r.w=rect.x+rect.w-r.x;}
  if(edge.includes('s'))r.h=clamp(rowAt(at(rect.y+rect.h)+dy)-rect.y,minH,maxRows-rect.y);
  if(edge.includes('n')){r.y=clamp(rowAt(at(rect.y)+dy),0,rect.y+rect.h-minH);r.h=rect.y+rect.h-r.y;}
 }
 return r;
}
export function hydrateFolioRects(saved,defaults){
 const ids=new Set(defaults.map(r=>r.id)),known=new Set(saved?.map(r=>r.id)),missing=defaults.filter(r=>!known.has(r.id));
 return {rects:[...(saved??[]).filter(r=>ids.has(r.id)),...missing],unsaved:new Set(missing.map(r=>r.id))};
}
// Old tablets shared the twelve-column web profile. Adapt that intent only
// until this eight-column profile is authored; never rewrite the desktop copy.
export function savedFolioRects(layouts,profile,owner){
 const saved=layouts?.[owner?profile+':'+owner:profile];
 if(saved!==undefined||profile!=='web:tablet')return saved;
 return layouts?.[owner?'web:'+owner:'web']?.map(r=>{
  const x=Math.min(7,Math.round(r.x*2/3)),right=Math.min(8,Math.round((r.x+r.w)*2/3));
  return {...r,x,w:Math.max(1,right-x)};
 });
}
// Canonical rectangles -> natural content -> temporary editor chrome.
// Resolve all sizes before packing; no card gets priority just because it grows last.
function resolveFolio(authored,m,columns,unsaved=new Set()){
 return authored.map((r,i)=>{
  const w=Math.min(columns,Math.max(r.w,m.minW[r.id]??1));
  return {id:r.id,i,late:unsaved.has(r.id),x:Math.max(0,Math.min(columns-w,r.x)),y:Math.max(0,r.y),w,h:r.heightEdited===false?m.minH[r.id]??r.h:Math.max(r.h,m.minH[r.id]??1)};
 });
}
function packFolio(rects,first){
 const placed=[],order=[...rects].sort((a,b)=>(b.id===first)-(a.id===first)||!!a.late-!!b.late||a.y-b.y||a.x-b.x||a.i-b.i);
 for(const source of order){
  const r={...source};
  for(let hits;(hits=placed.filter(p=>overlaps(r,p))).length;)r.y=Math.max(...hits.map(p=>p.y+p.h));
  placed.push(r);
 }
 return placed.sort((a,b)=>a.i-b.i);
}
export function fitFolioRects(authored,measures,columns,unsaved){
 return packFolio(resolveFolio(authored,measures,columns,unsaved));
}
export function editorFolioRects(content,selected,chromeRows){
 return packFolio(content.map(r=>({...r,late:false,h:r.h+(r.id===selected?Math.max(0,chromeRows):0)})));
}
// Edits read content space only. A peer gets a saved row only if reprojection
// would otherwise change the requested result. Neither safe sizes nor handles are saved.
export function commitFolioEdit(authored,measures,columns,id,delta,unsaved){
 const content=fitFolioRects(authored,measures,columns,unsaved).map(r=>({...r,late:false})),seen=content.find(r=>r.id===id);
 if(!seen)return authored;
 const keys=['x','y','w','h'].filter(k=>delta[k]!==undefined&&delta[k]!==seen[k]);
 if(!keys.length)return authored;
 const source=authored.find(r=>r.id===id),edited={...source};
 if(keys.includes('h'))edited.heightEdited=true;
 for(const k of keys)edited[k]=k==='w'?Math.min(columns,Math.max(id==='budget'?2:1,delta.w)):Math.max(k==='h'?1:0,delta[k]);
 if(source.w===1&&delta.w<seen.w)edited.w=1;
 // Width changes may also need a column adjustment. Persist that same in-bounds
 // position rather than letting only the displayed rectangle fit the grid.
 edited.x=Math.min(edited.x,columns-edited.w);
 let next=authored.map(r=>r.id===id?edited:r);
 const self=resolveFolio(next,measures,columns).find(r=>r.id===id);
 const wanted=packFolio(content.map(r=>r.id===id?{...self,y:keys.includes('y')?self.y:seen.y}:r),id);
 for(let round=0;round<=authored.length;round++){
  const got=fitFolioRects(next,measures,columns),off=wanted.filter((w,i)=>got[i].y!==w.y).map(w=>w.id);
  if(!off.length)break;
  next=next.map(r=>off.includes(r.id)?{...r,y:wanted.find(w=>w.id===r.id).y}:r);
 }
 return next.every((r,i)=>['x','y','w','h'].every(k=>r[k]===authored[i][k]))?authored:next;
}
// Deterministic content-sized row lines. Cards keep intrinsic bodies; each
// ending line is exactly 16px below its tallest ending body. Empty rows keep base pitch.
export function folioTracks(rects,body,base){
 const rows=Math.max(0,...rects.map(r=>r.y+r.h)),line=[0];
 const need=r=>body[r.id]+16;
 for(let k=1;k<=rows;k++){
  const covering=rects.filter(r=>r.y<k&&r.y+r.h>=k),ends=covering.filter(r=>r.y+r.h===k).map(r=>line[r.y]+need(r));
  const share=covering.length?Math.min(base+16,...covering.map(r=>(line[r.y]+need(r)-line[k-1])/(r.y+r.h-(k-1)))):base+16;
  line.push(Math.max(line[k-1]+24,...ends,ends.length?0:line[k-1]+Math.floor(share/8)*8));
 }
 return line.slice(1).map((v,k)=>v-line[k]-16);
}
