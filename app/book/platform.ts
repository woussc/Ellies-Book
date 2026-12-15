import { Capacitor, registerPlugin } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Keyboard } from "@capacitor/keyboard";
import { Share } from "@capacitor/share";
import type { registerNativeShare } from "./ai-share";
import { FenuNative } from "./native-plugin.mjs";

const NativePrint = registerPlugin<{ print(): Promise<void> }>("NativePrint");

function shareCancelled(error: unknown) {
  return error instanceof Error && /share cancel(?:ed|led)/i.test(error.message);
}

export async function shareReport(title: string, text: string) {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    await Share.share({ title, text });
  } catch (error) {
    if (shareCancelled(error)) throw new DOMException("Sharing cancelled", "AbortError");
    throw error;
  }
  return true;
}

export async function saveFile(content: string | Uint8Array, name: string, type: string) {
  if (Capacitor.isNativePlatform()) {
    const folder = crypto.randomUUID();
    try {
      let data: string;
      if (typeof content === 'string') data = content;
      else {const chunks=[];for(let i=0;i<content.length;i+=32768)chunks.push(String.fromCharCode(...content.subarray(i,i+32768)));data=btoa(chunks.join(''));}
      const file = await Filesystem.writeFile({
        path: `${folder}/${name}`, data, directory: Directory.Cache,
        ...(typeof content === 'string' ? {encoding: Encoding.UTF8} : {}), recursive: true,
      });
      await Share.share({ title: name, files: [file.uri] });
    } catch (error) {
      if (shareCancelled(error)) throw new DOMException("Sharing cancelled", "AbortError");
      throw error;
    } finally {
      await Filesystem.rmdir({ path: folder, directory: Directory.Cache, recursive: true }).catch(() => {});
    }
    return;
  }
  const url = URL.createObjectURL(new Blob([typeof content === 'string' ? content : new Uint8Array(content).buffer], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sharedPhotoExtension(data: string) {
  if (data.startsWith("\xff\xd8\xff")) return "jpg";
  if (data.startsWith("\x89PNG\r\n\x1a\n")) return "png";
  if (data.startsWith("GIF87a") || data.startsWith("GIF89a")) return "gif";
  if (data.startsWith("RIFF") && data.slice(8, 12) === "WEBP") return "webp";
  if (data.startsWith("II\x2a\x00") || data.startsWith("MM\x00\x2a")) return "tiff";
  if (data.startsWith("BM")) return "bmp";
  if (data.slice(4, 8) !== "ftyp") return null;
  const boxSize = data.charCodeAt(0) * 2 ** 24 + data.charCodeAt(1) * 2 ** 16 + data.charCodeAt(2) * 256 + data.charCodeAt(3);
  const brands = [data.slice(8, 12)];
  for (let i = 16; i + 4 <= Math.min(boxSize, data.length, 256); i += 4) brands.push(data.slice(i, i + 4));
  if (brands.some(brand => ["avif", "avis"].includes(brand))) return "avif";
  if (brands.some(brand => ["heic", "heix", "hevc", "hevx"].includes(brand))) return "heic";
  if (brands.some(brand => ["mif1", "msf1"].includes(brand))) return "heif";
  return null;
}

export async function openNativeSource(id: string, name: string, format: "photo" | "pdf" | "email") {
  if (!Capacitor.isNativePlatform()) throw new Error("The shared original is only available on the device that received it.");
  const { base64 } = await FenuNative.readIncomingSource({ id });
  const data = atob(base64);
  let filename = Array.from(name, char => char < " " || char === "/" || char === "\\" ? "_" : char).join("");
  if (format === "pdf" && !/\.pdf$/i.test(filename)) filename += ".pdf";
  if (format === "email" && !/\.eml$/i.test(filename)) filename += ".eml";
  if (!filename || filename === "." || filename === "..") filename = "Shared photo";
  if (format === "photo" && !/[^.]\.[a-z0-9]+$/i.test(filename)) {
    const extension = sharedPhotoExtension(data);
    if (!extension) throw new Error("Could not identify the shared photo format.");
    filename = filename.replace(/\.+$/, "") + "." + extension;
  }
  try {
    await saveFile(Uint8Array.from(data, char => char.charCodeAt(0)), filename, "application/octet-stream");
  } catch (error) {
    if (!(error instanceof DOMException && error.name === "AbortError")) throw error;
  }
}

export async function printReport() {
  if (Capacitor.isNativePlatform()) await NativePrint.print();
  else window.print();
}

export function watchNativeKeyboard(registerShare: typeof registerNativeShare) {
  if (!Capacitor.isNativePlatform()) return () => {};
  registerShare(async (pack) => {
    try {
      await Share.share({ text: pack });
    } catch (error) {
      if (shareCancelled(error)) throw new DOMException("Sharing cancelled", "AbortError");
      throw error;
    }
  });
  document.documentElement.classList.add("native-app");
  void Keyboard.setAccessoryBarVisible({ isVisible: true }).catch(() => {});
  let keyboardVisible = false;
  let frame = 0;
  const scrollField = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const field = document.activeElement;
      if (field instanceof HTMLElement) {
        field.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    });
  };
  const focus = () => { if (keyboardVisible) scrollField(); };
  const layout = new ResizeObserver(focus);
  layout.observe(document.body);
  document.addEventListener("focusin", focus);
  window.addEventListener("resize", focus);
  const listeners = [
    Keyboard.addListener("keyboardDidShow", () => {
      keyboardVisible = true;
      document.documentElement.classList.add("native-keyboard-open");
      scrollField();
    }),
    Keyboard.addListener("keyboardDidHide", () => {
      keyboardVisible = false;
      document.documentElement.classList.remove("native-keyboard-open");
    }),
  ];
  return () => {
    registerShare();
    cancelAnimationFrame(frame);
    layout.disconnect();
    document.removeEventListener("focusin", focus);
    window.removeEventListener("resize", focus);
    document.documentElement.classList.remove("native-keyboard-open");
    for (const listener of listeners) void listener.then((handle) => handle.remove());
  };
}
