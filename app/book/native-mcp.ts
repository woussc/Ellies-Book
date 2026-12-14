import { Capacitor } from "@capacitor/core";
import { createMcpRequestHandler } from "./mcp-protocol.mjs";
import type { Budget } from "./model.mjs";

declare global {
  interface Window {
    fenuMcpHandle?: (body: string, scope?: string) => string | null;
  }
}

export function registerNativeMcpBook(budget: Budget) {
  if (!Capacitor.isNativePlatform()) return;
  const snapshot = structuredClone(budget);
  const handle = createMcpRequestHandler(() => structuredClone(snapshot));
  window.fenuMcpHandle = (body, scope) => handle(body, { proposalAccess: scope?.includes("propose") === true, notesAccess: scope?.includes("notes") === true });
}
