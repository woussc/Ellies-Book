export interface AiProviderPreset {
  id: string;
  label: string;
  kind: string;
  endpoint: string;
  model: string;
  requiresKey: boolean;
}
export interface AiProviderConnection {
  id: string;
  name: string;
  kind: string;
  endpoint: string;
  model: string;
  createdAt: string;
  usesKey?: boolean;
}
export interface AiProviderRequest {
  url: string;
  headers: Record<string, string>;
  auth: { header: string; prefix: string };
  body: string;
}
export const aiProviderKinds: string[];
export const aiProviderPresets: AiProviderPreset[];
export function normalizeProviderEndpoint(kind: string, value: string): string;
export function normalizeProviderConnection(input: Partial<AiProviderConnection> & { kind: string; name: string; endpoint: string; model: string }, existing?: AiProviderConnection[]): AiProviderConnection;
export function buildProviderRequest(connection: AiProviderConnection, question: string, pack: string): AiProviderRequest;
export function parseProviderResponse(kind: string, body: string): string;
export function providerErrorMessage(status: number, body: string): string;
