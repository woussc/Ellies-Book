import type { DraftInput } from "./draft-queue-model.mjs";

export function receiveDesktopMcpDrafts(options: {
  token: string;
  projectId: string;
  period: string;
  projectRevision: object;
  seen: Set<string>;
  rejected: { revision?: object; ids: Set<string> };
  stage: (input: DraftInput) => Promise<unknown>;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
}): Promise<number>;
