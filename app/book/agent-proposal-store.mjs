import {agentProposalExpired} from './agent-proposal-model.mjs';

const memory=new Map();
const memoryStorage={
 getItem:key=>memory.get(key)??null,
 setItem:(key,value)=>{memory.set(key,String(value));},
 removeItem:key=>{memory.delete(key);},
};
const storeKey=projectId=>`ellies-book:agent-proposals:v1:${projectId}`;
const bytes=value=>new TextEncoder().encode(value).length;
export function defaultProposalStorage(storage){
 if(storage)return storage;
 try{if(typeof localStorage!=='undefined')return localStorage;}catch{/* use memory */}
 return memoryStorage;
}
function readRaw(storage,projectId){
 try{
  const parsed=JSON.parse(defaultProposalStorage(storage).getItem(storeKey(projectId))||'[]');
  return Array.isArray(parsed)?parsed.filter(value=>value&&typeof value==='object'&&!Array.isArray(value)&&typeof value.id==='string'):[];
 }catch{return [];}
}
export function listAgentProposals(storage,projectId){
 return readRaw(storage,projectId);
}
export function getAgentProposal(storage,projectId,id){
 return readRaw(storage,projectId).find(proposal=>proposal.id===id)??null;
}
export function proposalSummary(proposal){
 return {
  id:proposal.id,provider:proposal.provider,model:proposal.model,createdAt:proposal.createdAt,expiresAt:proposal.expiresAt,
  reviewState:proposal.reviewState,valid:proposal.validation?.valid===true,errorCount:proposal.validation?.errors?.length??0,
  warningCount:proposal.validation?.warnings?.length??0,operationCount:proposal.operations?.length??0,
  operationTypes:(proposal.operations??[]).map(operation=>operation.type),expired:agentProposalExpired(proposal),
 };
}
export function saveAgentProposal(storage,projectId,proposal){
 const target=defaultProposalStorage(storage),serialized=JSON.stringify(proposal);
 if(bytes(serialized)>64_000)throw new RangeError('The proposal is too large for the bounded review store.');
 const existing=readRaw(storage,projectId).filter(item=>item.id!==proposal.id);
 const next=[proposal,...existing].sort((a,b)=>String(b.createdAt??'').localeCompare(String(a.createdAt??''))).slice(0,20);
 target.setItem(storeKey(projectId),JSON.stringify(next));
 return proposalSummary(proposal);
}
