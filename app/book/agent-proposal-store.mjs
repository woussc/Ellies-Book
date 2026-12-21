import {agentProposalExpired, normalizePeriodKey} from './agent-proposal-model.mjs';

const memory=new Map();
const memoryStorage={
 getItem:key=>memory.get(key)??null,
 setItem:(key,value)=>{memory.set(key,String(value));},
 removeItem:key=>{memory.delete(key);},
};
const legacyStoreKey=projectId=>`ellies-book:agent-proposals:v1:${projectId}`;
const periodStoreKey=(projectId,period)=>`ellies-book:agent-proposals:v2:${encodeURIComponent(projectId)}:${encodeURIComponent(period)}`;
const bytes=value=>new TextEncoder().encode(value).length;
const proposalPeriod=proposal=>normalizePeriodKey(proposal?.periodKey||proposal?.budgetPeriod||'');
export function defaultProposalStorage(storage){
 if(storage)return storage;
 try{if(typeof localStorage!=='undefined')return localStorage;}catch{/* use memory */}
 return memoryStorage;
}
function resolvePeriod(period,proposal,{forSave=false}={}){
 const explicit=period===undefined||period===null?'':normalizePeriodKey(period);
 const stamped=proposalPeriod(proposal);
 if(forSave&&explicit&&stamped&&explicit!==stamped)throw new Error('The proposal period does not match the open budget period.');
 return explicit||stamped;
}
function storeKey(projectId,period){
 return period?periodStoreKey(projectId,period):legacyStoreKey(projectId);
}
function readRaw(storage,projectId,period){
 try{
  const parsed=JSON.parse(defaultProposalStorage(storage).getItem(storeKey(projectId,period))||'[]');
  return Array.isArray(parsed)?parsed.filter(value=>value&&typeof value==='object'&&!Array.isArray(value)&&typeof value.id==='string'):[];
 }catch{return [];}
}
export function listAgentProposals(storage,projectId,period){
 const key=resolvePeriod(period);
 return readRaw(storage,projectId,key).filter(proposal=>!key||!proposalPeriod(proposal)||proposalPeriod(proposal)===key);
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
 const key=resolvePeriod(period,proposal,{forSave:true});
 const existing=readRaw(storage,projectId,key).filter(item=>item.id!==proposal.id);
 const next=[proposal,...existing].sort((a,b)=>String(b.createdAt??'').localeCompare(String(a.createdAt??''))).slice(0,20);
 target.setItem(storeKey(projectId,key),JSON.stringify(next));
 return proposalSummary(proposal);
}
