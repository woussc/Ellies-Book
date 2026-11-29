export function alignFolioTracks(heights){
 let total=0,previous=0;
 return heights.map(height=>{total+=height;const boundary=Math.ceil((total-0.0001)/8)*8,track=boundary-previous;previous=boundary;return track;});
}
export function folioCardHeight(contentPixels,requestedRows,minimumRows,row){
 return Math.ceil(Math.max(contentPixels,requestedRows>minimumRows?requestedRows*(row+16)-16:0)/8)*8;
}
export function folioBudgetColumns(cardWidth,moneyLength,phone){
 return (cardWidth-42)/2<moneyLength*(phone?11:12)+26?1:2;
}
export function nearestFolioRow(starts,position,pitch){
 const last=starts.length-1;
 if(last<0)return Math.max(0,Math.round(position/pitch));
 if(position>starts[last])return last+Math.round((position-starts[last])/pitch);
 let nearest=0;
 for(let i=1;i<starts.length;i++)if(Math.abs(starts[i]-position)<Math.abs(starts[nearest]-position))nearest=i;
 return nearest;
}
export function defaultFolioRects(ids,phone,heights={}){
 const h=id=>heights[id]??1,budget=h('budget'),top=Math.max(h(ids[0]),phone?h(ids[1]):budget);
 const initial=phone?[{id:'budget',x:0,y:0,w:4,h:budget},{id:ids[0],x:0,y:budget,w:2,h:h(ids[0])},{id:ids[1],x:2,y:budget,w:2,h:h(ids[1])},{id:ids[2],x:0,y:budget+top,w:1,h:h(ids[2])},{id:ids[3],x:1,y:budget+top,w:1,h:h(ids[3])}]:[{id:'budget',x:4,y:0,w:6,h:budget},{id:ids[0],x:0,y:0,w:4,h:h(ids[0])},{id:ids[1],x:4,y:budget,w:6,h:h(ids[1])},{id:ids[2],x:10,y:0,w:1,h:h(ids[2])},{id:ids[3],x:11,y:0,w:1,h:h(ids[3])}];
 return initial.filter(r=>r.id).concat(ids.slice(4).map((id,i)=>({id,x:phone?2:i===0?10:(i-1)%3*4,y:phone?budget+top+i*h(id):i===0?Math.max(h(ids[2]),h(ids[3])):top+h(ids[1])+Math.floor((i-1)/3)*h(id),w:phone?2:i===0?2:4,h:h(id)})));
}
const overlaps=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
export function hydrateFolioRects(saved,defaults,columns){
 const ids=new Set(defaults.map(r=>r.id)),result=[];
 for(const original of [...(saved??[]).filter(r=>ids.has(r.id)),...defaults.filter(r=>!saved?.some(s=>s.id===r.id))]){
  const r={...original,w:Math.min(columns,original.w)};r.x=Math.max(0,Math.min(columns-r.w,r.x));
  let collisions=result.filter(other=>overlaps(r,other));
  while(collisions.length){r.y=Math.max(...collisions.map(other=>other.y+other.h));collisions=result.filter(other=>overlaps(r,other));}
  result.push(r);
 }
 return result;
}
export function settleFolio(rects,changed,columns){
 const result=rects.map(r=>({...r,...(r.id===changed.id?changed:{}),x:Math.max(0,Math.min(columns-(r.id===changed.id?changed.w:r.w),r.id===changed.id?changed.x:r.x)),y:Math.max(0,r.id===changed.id?changed.y:r.y)}));
 const anchor=result.find(r=>r.id===changed.id),queue=anchor?[anchor]:[];
 while(queue.length){const current=queue.shift();for(const r of result){if(r===current||r===anchor)continue;if(overlaps(current,r)){r.y=current.y+current.h;queue.push(r);}}}
 return result;
}
// Responsive fitting is a projection, not authored layout. Apply only the
// user's changed fields and collisions caused by that action to the logical
// source. Collision intent uses content bounds, never temporary editor chrome.
export function applyFolioEdit(authored,projected,changed,columns,content=projected){
 const source=authored.find(r=>r.id===changed.id),visible=projected.find(r=>r.id===changed.id);
 if(!source||!visible)return authored;
 const target={...source},intent={...(content.find(r=>r.id===changed.id)??visible)};
 for(const key of ['x','y','w','h'])if(changed[key]!==visible[key]){target[key]=changed[key];intent[key]=changed[key];}
 if(source.w===1&&changed.w<visible.w)target.w=1;
 let result=settleFolio(authored,target,columns);
 const displaced=settleFolio(content,intent,columns);
 for(const peer of displaced){
  if(peer.id===changed.id)continue;
  const prior=content.find(r=>r.id===peer.id),original=authored.find(r=>r.id===peer.id),current=result.find(r=>r.id===peer.id);
  if(!prior||!original||!current||peer.y<=prior.y)continue;
  const y=Math.max(current.y,original.y+peer.y-prior.y);
  if(y!==current.y)result=settleFolio(result,{...current,y},columns);
 }
 // Collision chains may temporarily move the selected node. Its explicit
 // requested position keeps priority over any displaced peer.
 result=settleFolio(result,target,columns);
 return result.every((r,i)=>['x','y','w','h'].every(key=>r[key]===authored[i][key]))?authored:result;
}
export function projectFolioRects(authored,minimums,widths,columns,compactIds){
 let result=authored;
 for(const item of authored){
  const r=result.find(r=>r.id===item.id),w=Math.max(r.w,widths[r.id]??1),h=Math.max(r.h,minimums[r.id]??1);
  if(w!==r.w||h!==r.h)result=settleFolio(result,{...r,w,h},columns);
 }
 return fitFolioContent(result,minimums,columns,compactIds);
}
export function fitFolioContent(rects,minimums,columns,compactIds){
 let result=rects,changed=true;
 while(changed){
  changed=false;
  for(const current of result){
   const compact=r=>compactIds?compactIds.has(r.id):r.w===1;
   const h=Math.max(minimums[current.id]??1,...(compact(current)?result.filter(peer=>peer.y===current.y&&compact(peer)).map(peer=>minimums[peer.id]??1):[]));
   if(current.h<h){result=settleFolio(result,{...current,h},columns);changed=true;break;}
  }
 }
 return result;
}
