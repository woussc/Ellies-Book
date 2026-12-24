import {boardLayout, orderedNodes} from './board-model.mjs';
import {totals, round} from './model.mjs';

export const budgetSections = ['left', 'planned', 'committed', 'paid'];
export const sectionLabel = key => ({left:'Left to spend',planned:'Planned',committed:'Committed',paid:'Paid',spending:'Spending',entries:'Entries'})[key];
export const parentId = owner => owner === 'budget' ? 'budget' : 'category:' + owner;
export const sourceId = (owner, section) => `${parentId(owner)}/section:${section}`;
export function folioView(budget) {
  return budget.board?.folio ?? {windows:[],orders:{}};
}
export function sections(budget, owner) {
  const available = owner === 'budget' ? budgetSections : ['spending', ...['planned','committed','paid'].filter(s=>budget.expenses.some(e=>e.categoryId===owner&&e.status===s)), 'entries'];
  const order = folioView(budget).orders[parentId(owner)] ?? [];
  return [...order.filter(s=>available.includes(s)), ...available.filter(s=>!order.includes(s))];
}
// Planned and Committed lists open the detailed entry form at that stage.
// Paid stays on Quick Add, which only saves a paid spend.
export function sectionAdd(section, categoryId = '') {
  if (section === 'planned') return { mode: 'form', status: 'planned', categoryId, label: 'Plan a spend' };
  if (section === 'committed') return { mode: 'form', status: 'committed', categoryId, label: 'Add a bill' };
  if (section === 'paid') return { mode: 'quick-add', status: 'paid', categoryId, label: 'Add a spend' };
  return null;
}
export function sectionEntries(budget, owner, section) {
  return budget.expenses.filter(e=>(owner==='budget'||e.categoryId===owner)&&(section!=='spending'||e.status!=='planned')&&(!['planned','committed','paid'].includes(section)||e.status===section));
}
export function sectionAmount(budget, owner, section) {
  const t=totals(budget,owner==='budget'?undefined:owner);
  if(section==='left')return t.left;
  if(section==='committed')return t.committed;
  if(section==='paid')return t.spent;
  if(section==='entries')return sectionEntries(budget,owner,section).length;
  if(section==='spending')return round(t.spent+t.committed);
  return round(sectionEntries(budget,owner,section).reduce((sum,e)=>sum+e.amount,0));
}
// Same headroom equation as the category detail; Planned never reduces it.
export function categoryOverage(budget, owner) {
  if(budget.budgetSet===false||!budget.categories.some(c=>c.id===owner))return 0;
  return Math.max(0,-totals(budget,owner).left);
}
// Layout changes hold references only. Never copy or mutate expense facts.
export function changeFolio(budget, action) {
  const previous=folioView(budget), view=structuredClone(previous);
  if(action.type==='reset') return {...budget,board:{...boardLayout(budget),folio:{windows:[],orders:{}}}};
  if(action.type==='lift') {
    if(!sections(budget,action.owner).includes(action.section)||!(action.owner==='budget'||budget.categories.some(c=>c.id===action.owner)))return budget;
    const id=sourceId(action.owner,action.section);
    if(view.windows.some(w=>w.sourceNodeId===id))return budget;
    view.windows.push({sourceNodeId:id,parentId:parentId(action.owner),owner:action.owner,section:action.section,webSpan:6});
  } else if(action.type==='return') view.windows=view.windows.filter(w=>w.sourceNodeId!==action.id);
  else if(action.type==='size')view.windows=view.windows.map(w=>w.sourceNodeId===action.id?{...w,webSpan:w.webSpan===6?4:6}:w);
  else if(action.type==='order') {
    const list=action.owner?sections(budget,action.owner):view.windows.map(w=>w.sourceNodeId),i=list.indexOf(action.id),j=i+action.direction;
    if(i<0||j<0||j>=list.length)return budget;
    [list[i],list[j]]=[list[j],list[i]];
    if(action.owner)view.orders[parentId(action.owner)]=list;
    else view.windows=list.map(id=>view.windows.find(w=>w.sourceNodeId===id));
  } else return budget;
  return {...budget,board:{...boardLayout(budget),folio:view}};
}
export function folioCategories(budget) {return orderedNodes(budget.categories,boardLayout(budget));}
