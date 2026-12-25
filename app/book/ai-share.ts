type NativeShare = (pack: string) => Promise<void>;
let nativeShare: NativeShare | undefined;

export function registerNativeShare(handler?: NativeShare) {
  nativeShare = handler;
}

export async function copyAiPack(pack: string) {
  await navigator.clipboard.writeText(pack);
}

export const AI_SNAPSHOT_SHARE_TITLE = "TabCheck · Ask your AI";

function shareCancelled(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

/** One-tap snapshot share: native sheet, Web Share text, then clipboard. Never uploads. */
export async function shareAiSnapshot(text: string, title = AI_SNAPSHOT_SHARE_TITLE) {
  if (nativeShare) {
    try {
      await nativeShare(text);
      return { method: "native" as const };
    } catch (error) {
      if (shareCancelled(error)) return { method: "cancelled" as const };
    }
  }
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text });
      return { method: "share" as const };
    } catch (error) {
      if (shareCancelled(error)) return { method: "cancelled" as const };
    }
  }
  try {
    await copyAiPack(text);
    return { method: "clipboard" as const };
  } catch {
    return { method: "failed" as const };
  }
}

export async function shareAiPack(pack: string) {
  if (nativeShare) {
    try {
      await nativeShare(pack);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError")
        return { method: "cancelled", offerDownload: false };
      throw error;
    }
    return { method: "native", offerDownload: false };
  }
  if (navigator.share) {
    const data: ShareData = { title: "TabCheck · Ask AI", text: pack };
    const file = new File([pack], "fenu-ai.md", { type: "text/markdown" });
    if (navigator.canShare?.({ files: [file] })) data.files = [file];
    try {
      await navigator.share(data);
      return { method: "share", offerDownload: false };
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError")
        return { method: "cancelled", offerDownload: false };
    }
  }
  try {
    await copyAiPack(pack);
    return { method: "clipboard", offerDownload: true };
  } catch {
    return { method: "download", offerDownload: true };
  }
}
