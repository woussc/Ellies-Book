import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pushFolioRects,folioDragTarget,restoreFolioRects,mergeFolioPlacement,folioRowLimit} from '../app/book/folio-layout.mjs';
import {exampleBudget,serializeBook,parseBook} from '../app/book/model.mjs';
import {changeFolio} from '../app/book/folio-model.mjs';

test('a tightly packed phone board reserves a whole-card slot for ordinary sideways pushes',()=>{
 const rects=[{id:'budget',x:0,y:0,w:4,h:5},{id:'home',x:0,y:5,w:2,h:3},{id:'food',x:2,y:5,w:2,h:3},{id:'travel',x:0,y:8,w:2,h:3},{id:'health',x:2,y:8,w:2,h:3},{id:'fun',x:0,y:11,w:4,h:3}],target={...rects[1],x:1};
 assert.equal(pushFolioRects(rects,target,4,16),null,'Two spare rows cannot hold a displaced three-row card');
 const limit=folioRowLimit(rects,true),placed=pushFolioRects(rects,target,4,limit);
 assert.ok(placed,'A normal one-column move can push the packed row');
 assert.equal(placed.find(r=>r.id==='home').x,1);
 assert.ok(placed.every(r=>r.y+r.h<=limit));
});

test('moving or hiding a card does not save responsive positions of untouched peers',()=>{
 const authored=[{id:'a',x:0,y:0,w:2,h:1},{id:'b',x:8,y:0,w:4,h:1},{id:'hidden',x:0,y:4,w:2,h:1}];
 const projected=[authored[0],{...authored[1],x:4,y:2,w:8,h:2},authored[2]];
 assert.deepEqual(mergeFolioPlacement(authored,projected,[{...projected[0],y:1},projected[1],projected[2]],'a'),[{...authored[0],y:1},authored[1],authored[2]]);
 assert.deepEqual(mergeFolioPlacement(authored,projected,projected),authored,'Hide-only keeps both profiles authored');
 const restored=restoreFolioRects(projected,new Set(['a','b','hidden']),new Set(['hidden']),12,8);
 assert.deepEqual(mergeFolioPlacement(authored,projected,restored),authored,'Restoring a free card does not bake responsive positions');
 const pushed=mergeFolioPlacement(authored,projected,[projected[0],{...projected[1],y:3},projected[2]],'a');
 assert.deepEqual(pushed[1],{...authored[1],x:4,y:3},'A pushed peer saves one coherent displayed position');
 const horizontal=mergeFolioPlacement(authored,projected,[projected[0],{...projected[1],x:0},projected[2]],'b');
 assert.deepEqual(horizontal[1],{...authored[1],x:0,y:2},'A sideways drop keeps the selected card at its displayed row, not its old responsive row');
 const sidewaysPeer=mergeFolioPlacement(authored,projected,[projected[0],{...projected[1],x:0},projected[2]],'a');
 assert.deepEqual(sidewaysPeer[1],{...authored[1],x:0,y:2},'A sideways-pushed peer keeps its displayed row instead of mixing in the older authored row');
});

test('only a deliberate vertical resize records height intent',()=>{
 const original=[{id:'a',x:0,y:0,w:2,h:2},{id:'b',x:2,y:0,w:2,h:1}],before=[original[0],{...original[1],h:3}];
 assert.equal(mergeFolioPlacement(original,before,[{...before[0],x:1},before[1]],'a')[0].heightEdited,undefined);
 assert.equal(mergeFolioPlacement(original,before,[{...before[0],w:3},before[1]],'a')[0].heightEdited,undefined);
 const resized=mergeFolioPlacement(original,before,[{...before[0],h:3},{...before[1],y:3}],'a');
 assert.equal(resized[0].heightEdited,true);
 assert.equal(resized[1].heightEdited,undefined,'A pushed peer does not gain resize intent');
});

test('a pushed card takes the nearest free slot; unaffected cards stay still',()=>{
 const rects=[{id:'a',x:0,y:0,w:2,h:2},{id:'b',x:2,y:0,w:2,h:2},{id:'c',x:0,y:2,w:4,h:2}];
 const before=structuredClone(rects),next=pushFolioRects(rects,{...rects[0],x:2},4,4);
 assert.deepEqual(next,[{...rects[0],x:2},{...rects[1],x:0},rects[2]]);
 assert.deepEqual(rects,before);
 assert.equal(pushFolioRects(rects,{...rects[0],w:4},4,4),null);
 assert.equal(pushFolioRects(rects,{...rects[0],x:3},4,4),null);
});

test('every resize edge anchors its opposite edge, including at grid bounds',()=>{
 const r={id:'a',x:2,y:2,w:2,h:2},rows=[0,80,160,240,320,400,480];
 const drag=(edge,dx,dy)=>folioDragTarget(r,edge,dx,dy,{pitch:100,rows,rowPitch:80,columns:4,maxRows:6,minW:1,minH:1});
 assert.deepEqual(drag('e',900,0),r);
 assert.deepEqual(drag('w',-900,0),{...r,x:0,w:4});
 assert.deepEqual(drag('nw',-100,-80),{...r,x:1,y:1,w:3,h:3});
 assert.deepEqual(drag('n',0,-900),{...r,y:0,h:4});
 assert.deepEqual(drag('s',0,900),{...r,h:4});
 assert.deepEqual(drag('se',-900,-900),{...r,w:1,h:1});
 assert.deepEqual(drag('move',-900,-900),{...r,x:0,y:0});
});

test('restoring a hidden card uses the same push rule and keeps every source fact',()=>{
 const rects=[{id:'a',x:0,y:0,w:2,h:2},{id:'b',x:0,y:0,w:2,h:2},{id:'c',x:2,y:0,w:2,h:4}];
 const next=restoreFolioRects(rects,new Set(['a','b','c']),new Set(['b']),4,4);
 assert.deepEqual(next,[{...rects[0],y:2},rects[1],rects[2]]);
 assert.equal(restoreFolioRects(rects,new Set(['a','b','c']),new Set(['b']),4,2),null);
 const b=changeFolio(exampleBudget(),{type:'reset'}),before=structuredClone(b);
 b.board.folio.hidden=[b.categories[0].id];b.board.folio.layouts={'phone:budget':[{id:'planned',x:0,y:0,w:4,h:2}]};
 const restored=parseBook(serializeBook(b));assert.deepEqual(restored.board.folio,b.board.folio);
 delete b.board;delete before.board;assert.deepEqual(b,before);
});

test('collision solver is deterministic, bounded and never overlaps after repeated edits',()=>{
 let seed=19;const rnd=n=>{seed=(seed*1664525+1013904223)>>>0;return seed%n;};
 let rects=Array.from({length:8},(_,i)=>({id:String(i),x:i%4,y:Math.floor(i/4)*2,w:1,h:2}));
 for(let i=0;i<1000;i++){
  const target={...rects[rnd(rects.length)],x:rnd(4),y:rnd(12)},next=pushFolioRects(rects,target,4,14);
  assert.deepEqual(pushFolioRects(rects,target,4,14),next);
  if(!next)continue;
  for(const a of next){assert.ok(a.x>=0&&a.y>=0&&a.x+a.w<=4&&a.y+a.h<=14);for(const b of next)if(a!==b)assert.ok(!(a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y));}
  rects=next;
 }
});
