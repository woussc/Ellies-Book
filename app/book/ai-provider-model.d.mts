export type AiProviderProfile={id:string;name:string;kind:'openai-compatible'|'anthropic-compatible'|'local-http';endpoint:string;model:string;visionEnabled:boolean;persistKey:boolean;customHeaders:Record<string,string>;createdAt:string;updatedAt:string};
export function validateAiEndpoint(endpoint:string,kind?:string):{valid:boolean;error?:string;url?:URL};
export function validateAiProviderProfile(input:unknown):{valid:boolean;errors:string[]};
export function normalizeAiProviderProfile(input:Record<string,unknown>,now?:string):AiProviderProfile;
export function aiProviderRequest(profile:AiProviderProfile,key:string,messages:{role:string;content:string}[],options?:Record<string,unknown>):{url:string;init:RequestInit;bytes:number};
export function aiVisionProviderRequest(profile:AiProviderProfile,key:string,prompt:string,image:string,options?:Record<string,unknown>):{url:string;init:RequestInit;bytes:number};
export function sendAiProviderRequest(profile:AiProviderProfile,request:{url:string;init:RequestInit;bytes:number},options?:Record<string,unknown>,fetcher?:typeof fetch):Promise<{text:string;requestBytes:number;responseBytes:number;raw:unknown}>;
export function aiProviderResponseText(profile:AiProviderProfile,payload:unknown):string;
export function callAiProvider(profile:AiProviderProfile,key:string,messages:{role:string;content:string}[],options?:Record<string,unknown>,fetcher?:typeof fetch):Promise<{text:string;requestBytes:number;responseBytes:number;raw:unknown}>;
