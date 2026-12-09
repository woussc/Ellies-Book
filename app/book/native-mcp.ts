import { Capacitor } from "@capacitor/core";
import { createMcpRequestHandler } from "./mcp-protocol.mjs";
import type { Budget } from "./model.mjs";

declare global {
  interface Window {
    fenuMcpHandle?: (body: string) => string | null;
  }
}

export function registerNativeMcpBook(budget: Budget) {
  if (!Capacitor.isNativePlatform()) return;
  const snapshot = structuredClone(budget);
  window.fenuMcpHandle = createMcpRequestHandler(() => structuredClone(snapshot));
}
