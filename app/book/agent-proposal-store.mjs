import {agentProposalExpired, normalizePeriodKey} from './agent-proposal-model.mjs';

const memory=new Map();
const memoryStorage={
 getItem:key=>memory.get(key)??null,
 setItem:(key,value)=>{memory.set(key,String(value));},
 removeItem:key=>{memory.delete(key);},
 get length(){return memory.size;},
 key:index=>[...memory.keys()][index]??null,
};
const legacyStoreKey=projectId=>`ellies-book:agent-proposals:v1:${projectId}`;
const bytes=value=>new TextEncoder().encode(value).length;
const proposalPeriod=proposal=>normalizePeriodKey(proposal?.periodKey||'');
export function defaultProposalStorage(storage){
 if(storage)return storage;
 try{if(typeof localStorage!=='undefined')return localStorage;}catch{/* use memory */}
 return memoryStorage;
}
function encodedPeriodKey(projectId,period){
 try{
  return `ellies-book:agent-proposals:v2:${encodeURIComponent(projectId)}:${encodeURIComponent(period)}`;
 }catch{
  return '';
 }
}
function storeKey(projectId,period){
 if(!period)return legacyStoreKey(projectId);
 return encodedPeriodKey(projectId,period)||legacyStoreKey(projectId);
}
function explicitPeriod(period){
 return period===undefined?undefined:normalizePeriodKey(period??'');
}
function readRaw(storage,projectId,period){
 try{
  const parsed=JSON.parse(defaultProposalStorage(storage).getItem(storeKey(projectId,period))||'[]');
  return Array.isArray(parsed)?parsed.filter(value=>value&&typeof value==='object'&&!Array.isArray(value)&&typeof value.id==='string'):[];
 }catch{return [];}
}
function listedKeys(storage){
 const target=defaultProposalStorage(storage),keys=[];
 try{
  if(typeof target.length==='number'&&typeof target.key==='function'){
   for(let index=0;index<target.length;index++){
    const key=target.key(index);
    if(typeof key==='string')keys.push(key);
   }
  }
 }catch{/* storage may omit enumeration */}
 return keys;
}
export function listAgentProposals(storage,projectId,period){
 const key=explicitPeriod(period)??'';
 return readRaw(storage,projectId,key).filter(proposal=>!key||proposalPeriod(proposal)===key);
}
export function getAgentProposal(storage,projectId,id,period){
 return listAgentProposals(storage,projectId,period).find(proposal=>proposal.id===id)??null;
}
export function proposalSummary(proposal){
 return {
  id:proposal.id,provider:proposal.provider,model:proposal.model,createdAt:proposal.createdAt,expiresAt:proposal.expiresAt,
  reviewState:proposal.reviewState,valid:proposal.validation?.valid===true,errorCount:proposal.validation?.errors?.length??0,
  warningCount:proposal.validation?.warnings?.length??0,operationCount:proposal.operations?.length??0,
  operationTypes:(proposal.operations??[]).map(operation=>operation.type),expired:agentProposalExpired(proposal),
  periodKey:proposal.periodKey??'',budgetPeriod:proposal.budgetPeriod??'',
 };
}
export function saveAgentProposal(storage,projectId,proposal,period){
 const target=defaultProposalStorage(storage),serialized=JSON.stringify(proposal);
 if(bytes(serialized)>64_000)throw new RangeError('The proposal is too large for the bounded review store.');
 const stamped=proposalPeriod(proposal),explicit=explicitPeriod(period);
 if(explicit!==undefined&&explicit&&stamped&&explicit!==stamped)throw new Error('The proposal period does not match the open budget period.');
 const key=explicit===undefined?stamped:explicit;
 const existing=readRaw(storage,projectId,key).filter(item=>item.id!==proposal.id);
 const next=[proposal,...existing].sort((a,b)=>String(b.createdAt??'').localeCompare(String(a.createdAt??''))).slice(0,20);
 target.setItem(storeKey(projectId,key),JSON.stringify(next));
 return proposalSummary(proposal);
}
export function clearAgentProposals(storage,projectId){
 const target=defaultProposalStorage(storage),legacy=legacyStoreKey(projectId);
 let prefix='';
 try{prefix=`ellies-book:agent-proposals:v2:${encodeURIComponent(projectId)}:`;}catch{prefix='';}
 const keys=new Set([legacy,...listedKeys(storage).filter(key=>key===legacy||(prefix&&key.startsWith(prefix)))]);
 for(const key of keys)target.removeItem?.(key);
}
