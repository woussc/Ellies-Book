export function defaultFolioRects(ids,phone){
 const initial=phone?[{id:'budget',x:0,y:0,w:2,h:6},{id:ids[0],x:2,y:0,w:2,h:3},{id:ids[1],x:2,y:4,w:2,h:3},{id:ids[2],x:2,y:3,w:1,h:1},{id:ids[3],x:3,y:3,w:1,h:1}]:[{id:'budget',x:4,y:0,w:6,h:3},{id:ids[0],x:0,y:0,w:4,h:5},{id:ids[1],x:4,y:3,w:6,h:2},{id:ids[2],x:10,y:0,w:1,h:1},{id:ids[3],x:11,y:0,w:1,h:1}];
 return initial.filter(r=>r.id).concat(ids.slice(4).map((id,i)=>({id,x:phone?i%2*2:i%3*4,y:phone?7+Math.floor(i/2)*3:5+Math.floor(i/3)*3,w:phone?2:4,h:3})));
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
