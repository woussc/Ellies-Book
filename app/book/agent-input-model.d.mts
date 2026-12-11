export const agentContextScopes:string[];
export function compactAgentContext(budget:import('./model.mjs').Budget,scope?:string):Record<string,unknown>;
export function buildAgentInputRequest(budget:import('./model.mjs').Budget,prompt:string,scope?:string):{system:string;user:string;context:Record<string,unknown>;contextJson:string;inputHash:string;payloadBytes:number;messages:{role:string;content:string}[]};
export function parseAgentOperations(text:string):Record<string,unknown>[];
export function generateAgentProposal(input:{budget:import('./model.mjs').Budget;prompt:string;scope?:string;provider:import('./ai-provider-model.mjs').AiProviderProfile;key:string;fetcher?:typeof fetch;requireProjectShell?:boolean}):Promise<{proposal:import('./agent-proposal-model.mjs').AgentProposal;request:ReturnType<typeof buildAgentInputRequest>;responseMetrics:Record<string,number>}>;
