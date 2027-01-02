"use client";

import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export type OnDeviceAvailability = "available" | "unsupported";

type ChunkEvent = { requestId: string; text: string };

interface FenuOnDeviceAIPlugin {
  availability(): Promise<{ status: OnDeviceAvailability }>;
  respond(options: { requestId: string; prompt: string; instructions?: string }): Promise<{ text: string }>;
  cancel(options: { requestId: string }): Promise<void>;
  addListener(event: "chunk", listener: (event: ChunkEvent) => void): Promise<PluginListenerHandle>;
}

// The Swift side is FenuOnDeviceAI.swift. L6 registers it in NativeBridgeViewController.
const FenuOnDeviceAI = registerPlugin<FenuOnDeviceAIPlugin>("FenuOnDeviceAI");

/**
 * Whether Apple's on-device model can run here. The answer comes from the system model's own
 * runtime availability, not from a device list. Anything but an explicit "available" is "unsupported".
 */
export async function getOnDeviceAiAvailability(): Promise<OnDeviceAvailability> {
  if (!Capacitor.isNativePlatform()) return "unsupported";
  try {
    const { status } = await FenuOnDeviceAI.availability();
    return status === "available" ? "available" : "unsupported";
  } catch {
    return "unsupported";
  }
}

/** Ask the on-device model. `onChunk` receives each new piece of text as it arrives. Nothing leaves the phone. */
export async function respondOnDevice(
  prompt: string,
  { instructions, onChunk, signal }: { instructions?: string; onChunk?: (piece: string) => void; signal?: AbortSignal } = {},
): Promise<string> {
  const requestId = crypto.randomUUID();
  const handle = await FenuOnDeviceAI.addListener("chunk", (event) => {
    if (event.requestId === requestId) onChunk?.(event.text);
  });
  const stop = () => { void FenuOnDeviceAI.cancel({ requestId }).catch(() => {}); };
  signal?.addEventListener("abort", stop, { once: true });
  try {
    const { text } = await FenuOnDeviceAI.respond({ requestId, prompt, instructions });
    return text;
  } finally {
    signal?.removeEventListener("abort", stop);
    await handle.remove();
  }
}
