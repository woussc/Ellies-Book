const prefixes={book:'BK',project:'PR',node:'ND',expense:'EX',income:'IN',event:'EV',activity:'AC',receipt:'RC',repeat:'RP',statementAccount:'SA',statementBatch:'SB',statementRow:'SR',carryover:'CO'};
const typePrefix=type=>prefixes[type]??type;
export const validLedgerId=value=>typeof value==='string'&&/^[A-Z0-9](?:[A-Z0-9_-]{0,30}[A-Z0-9])?$/.test(value);
const hash=value=>{
 let h1=0xdeadbeef,h2=0x41c6ce57;
 for(const ch of String(value??'')){
  const code=ch.charCodeAt(0);h1=Math.imul(h1^code,2654435761);h2=Math.imul(h2^code,1597334677);
 }
 h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);
 h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
 return (h2>>>0).toString(36).toUpperCase().padStart(7,'0').slice(-4)+(h1>>>0).toString(36).toUpperCase().padStart(7,'0').slice(-4);
};
export function ledgerBaseId(type,id){
 const prefix=typePrefix(type),raw=String(id??''),upper=raw.toUpperCase();
 const generated=new RegExp(`(?:^|[-_])${prefix}\\d+$`).test(upper)
  ||(type==='expense'&&raw===upper&&/EX\d{2,}$/.test(raw));
 if(validLedgerId(upper)&&generated)return upper;
 return `${prefix}${hash(raw)}`;
}
export function uniqueLedgerId(type,id,used=new Set()){
 const base=ledgerBaseId(type,id);
 if(!used.has(base)){used.add(base);return base;}
 let suffix=2,candidate;
 do candidate=`${base}-${suffix++}`;while(used.has(candidate));
 used.add(candidate);return candidate;
}
export function ledgerResolver(type,ids){
 const used=new Set(),map=new Map();
 for(const id of ids)map.set(id,uniqueLedgerId(type,id,used));
 return value=>{
  if(!map.has(value))map.set(value,uniqueLedgerId(type,value,used));
  return map.get(value);
 };
}
export function defaultIdAlignment(){return {expensePrefix:'',incomePrefix:'',includePeriod:false,padding:4,separator:'-'};}
export function validateIdAlignment(value){
 if(value===undefined)return true;
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const validWord=v=>typeof v==='string'&&v.length<=12&&/^[A-Z0-9_-]*$/.test(v);
 return validWord(value.expensePrefix)&&validWord(value.incomePrefix)&&
  typeof value.includePeriod==='boolean'&&Number.isSafeInteger(value.padding)&&value.padding>=2&&value.padding<=8&&
  ['','-','_'].includes(value.separator);
}
export function normalizeIdAlignment(value){
 const base=defaultIdAlignment();
 if(!value)return base;
 const cleanPrefix=prefix=>prefix.trim().toUpperCase().replace(/^[-_]+|[-_]+$/g,'');
 return {...base,...value,expensePrefix:cleanPrefix(value.expensePrefix),incomePrefix:cleanPrefix(value.incomePrefix)};
}
export function formatLedgerId(type,sequence,alignment,period=''){
 const align=normalizeIdAlignment(alignment),prefix=typePrefix(type),serial=String(sequence).padStart(align.padding,'0'),core=`${prefix}${serial}`;
 const custom=type==='income'?align.incomePrefix:align.expensePrefix,parts=[];
 if((type==='expense'||type==='income')&&custom)parts.push(custom);
 if((type==='expense'||type==='income')&&align.includePeriod&&/^\d{4}-\d{2}$/.test(period))parts.push(period.replace('-',''));
 parts.push(core);
 return parts.join(align.separator).replaceAll('--','-').replaceAll('__','_');
}
export function observedLedgerIds(type,record){
 const prefix=typePrefix(type),pattern=new RegExp(`${prefix}\\d+$`),ids=[],identityKeys=new Set(['id','entryId']);
 const visit=(value,key='')=>{
  if(typeof value==='string'){
   if(identityKeys.has(key)&&pattern.test(value.toUpperCase()))ids.push(value);
   return;
  }
  if(Array.isArray(value)){value.forEach(item=>visit(item,key));return;}
  if(value&&typeof value==='object')for(const [childKey,child] of Object.entries(value))visit(child,childKey);
 };
 visit(record);
 return [...new Set(ids)];
}
export function nextLedgerId(type,existingIds,alignment,period=''){
 const prefix=typePrefix(type);let max=0;
 for(const id of existingIds){
  const text=String(id??'').toUpperCase();
  if(!validLedgerId(text))continue;
  const match=new RegExp(`${prefix}(\\d+)$`).exec(text);
  if(match&&match[1].length<=12)max=Math.max(max,Number(match[1]));
 }
 return formatLedgerId(type,max+1,alignment,period);
}
