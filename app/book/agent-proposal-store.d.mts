import type {AgentProposal} from './agent-proposal-model.mjs';
export type ProposalStorageLike={getItem:(key:string)=>string|null;setItem:(key:string,value:string)=>void;removeItem?:(key:string)=>void};
export function defaultProposalStorage(storage?:ProposalStorageLike):ProposalStorageLike;
export function listAgentProposals(storage:ProposalStorageLike|undefined,projectId:string):AgentProposal[];
export function getAgentProposal(storage:ProposalStorageLike|undefined,projectId:string,id:string):AgentProposal|null;
export function proposalSummary(proposal:AgentProposal):Record<string,unknown>;
export function saveAgentProposal(storage:ProposalStorageLike|undefined,projectId:string,proposal:AgentProposal):Record<string,unknown>;
