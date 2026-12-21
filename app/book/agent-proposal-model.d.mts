export const agentPolicyVersion:string;
export const allowedAgentOperations:string[];
export function normalizePeriodKey(periodOrBudget:unknown):string;
export function budgetPeriodKey(budget:unknown):string;
export type AgentProposal = {
 id:string;policyVersion:string;provider:string;model:string;inputHash:string;operations:Record<string,unknown>[];
 reviewState:string;createdAt:string;expiresAt:string;audit:{at:string;actor:string;event:string}[];
 periodKey?:string;budgetPeriod?:string;
 validation?:{valid:boolean;errors:unknown[];warnings:unknown[]};
};
export function normalizeAgentProposal(input:unknown,now?:string):AgentProposal;
export function validateAgentProposal(budget:import('./model.mjs').Budget,proposal:unknown):{valid:boolean;errors:unknown[];warnings:unknown[];operations:Record<string,unknown>[]};
export function validateAndNormalizeAgentProposal(budget:import('./model.mjs').Budget,input:unknown,now?:string):AgentProposal;
export function agentProposalExpired(proposal:unknown,now?:string):boolean;
export function connectorProposalCanReview(proposal:unknown,applyInSheet?:boolean,now?:string):boolean;
export function reviewAgentProposal(proposal:AgentProposal,decision:'approved'|'rejected',actor?:string,now?:string):AgentProposal;
export function agentProposalApplicationPlan(budget:import('./model.mjs').Budget,proposal:AgentProposal):unknown[];
export function applyApprovedAgentProposal(budget:import('./model.mjs').Budget,proposal:AgentProposal):{budget:import('./model.mjs').Budget;applied:string[];skipped:unknown[]};
export function resolveCategory(budget:Pick<import('./model.mjs').Budget,"categories">,operation:Record<string,unknown>):string;
