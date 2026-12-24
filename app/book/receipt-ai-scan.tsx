"use client";

import { useEffect, useMemo, useState } from "react";
import type { LocalReceipt } from "./receipt-files.mjs";
import type { ReceiptExtraction } from "./receipt-ai-model.mjs";
import { compareReceiptExtraction, parseReceiptAiExtraction, receiptFallbackExtraction, receiptScanPrompt } from "./receipt-ai-model.mjs";
import { aiVisionProviderRequest, sendAiProviderRequest } from "./ai-provider-model.mjs";
import { loadAiProviderProfiles, readAiProviderKey } from "./ai-provider-profiles";
import { nativeAiFetch, nativeSystemAvailable } from "./native-system";
import { sha256Hex } from "./folio-export.mjs";

type PreparedScan = { blob: Blob; base64: string; sha256: string; bytes: number };
type ScanResult = { extraction: ReceiptExtraction; warnings: string[]; source: "ai" | "ocr"; requestBytes?: number; responseBytes?: number };
const scanAssets = () => new URL("_next/static/statement-assets/", document.baseURI).href;
const formatBytes = (bytes: number) => bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;


async function blobBase64(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let index = 0; index < bytes.length; index += 8192) binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  return btoa(binary);
}
async function sha256(blob: Blob) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function renderJpeg(image: ImageBitmap, scale: number, quality: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This device could not compress the receipt photo.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not compress this receipt photo.")), "image/jpeg", quality));
}
async function compressReceiptForAi(source: Blob): Promise<PreparedScan> {
  const image = await createImageBitmap(source);
  try {
    let scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    let blob: Blob | undefined;
    for (const quality of [0.82, 0.72, 0.62, 0.5, 0.4]) {
      blob = await renderJpeg(image, scale, quality);
      if (blob.size <= 340_000) break;
    }
    while (blob && blob.size > 340_000 && scale > 0.25) {
      scale *= 0.82;
      blob = await renderJpeg(image, scale, 0.4);
    }
    if (!blob || blob.size > 350_000) throw new Error("Could not compress this receipt below the 350 KB image budget that keeps the full AI payload under 500 KB. Crop or retake the photo.");
    return { blob, base64: await blobBase64(blob), sha256: await sha256(blob), bytes: blob.size };
  } finally { image.close(); }
}
async function ocrReceipt(blob: Blob) {
  let worker: import("tesseract.js").Worker | undefined;
  try {
    const { createWorker } = await import("tesseract.js");
    worker = await createWorker("eng", 1, {
      workerPath: scanAssets() + "worker.min.js",
      corePath: scanAssets(),
      langPath: scanAssets(),
      gzip: false,
      workerBlobURL: false,
      cacheMethod: "none",
    });
    const result = await worker.recognize(blob);
    return result.data.text;
  } finally { await worker?.terminate().catch(() => {}); }
}

export default function ReceiptAiScanPanel({ receipt, disabled, onBusy, onApply, inline = false }: { receipt: LocalReceipt; disabled: boolean; onBusy: (busy: boolean) => void; onApply: (scan: ReceiptExtraction) => void; inline?: boolean }) {
  const [open, setOpen] = useState(inline);
  const [profiles] = useState(() => loadAiProviderProfiles().filter((profile) => profile.visionEnabled));
  const [selectedId, setSelectedId] = useState(() => loadAiProviderProfiles().find((profile) => profile.visionEnabled)?.id ?? "");
  const selected = profiles.find((profile) => profile.id === selectedId) ?? profiles[0];
  const [prepared, setPrepared] = useState<PreparedScan | null>(null);
  const [prepareError, setPrepareError] = useState("");
  const [ocrText, setOcrText] = useState("");
  const [ocrReady, setOcrReady] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const payload = useMemo(() => {
    if (!prepared || !selected) return null;
    try { return aiVisionProviderRequest(selected, "", receiptScanPrompt, prepared.base64); }
    catch { return null; }
  }, [prepared, selected]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    void compressReceiptForAi(receipt.blob)
      .then((scan) => { if (live) setPrepared(scan); })
      .catch((problem) => { if (live) setPrepareError(problem instanceof Error ? problem.message : "Could not prepare this receipt scan."); });
    void ocrReceipt(receipt.blob)
      .then((text) => { if (live) { setOcrText(text); setOcrReady(true); } })
      .catch(() => { if (live) setOcrReady(true); });
    return () => { live = false; };
  }, [open, receipt]);

  function updateBusy(busy: boolean) {
    setScanning(busy);
    onBusy(busy);
  }
  function useLocalOcr() {
    setError("");
    try {
      const fallback = receiptFallbackExtraction(ocrText);
      setResult({ ...fallback, source: "ocr" });
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Local OCR could not read this receipt."); }
  }
  async function sendScan() {
    if (!selected || !prepared || scanning) return;
    setError(""); setResult(null); updateBusy(true);
    try {
      const key = await readAiProviderKey(selected);
      const request = aiVisionProviderRequest(selected, key, receiptScanPrompt, prepared.base64);
      const response = await sendAiProviderRequest(selected, request, { maxResponseBytes: 100_000 }, nativeSystemAvailable() ? nativeAiFetch as typeof fetch : fetch);
      const parsed = parseReceiptAiExtraction(response.text);
      const comparison = compareReceiptExtraction(parsed.extraction, ocrText);
      setResult({
        extraction: parsed.extraction,
        warnings: [...parsed.warnings, ...comparison.warnings],
        source: "ai",
        requestBytes: response.requestBytes,
        responseBytes: response.responseBytes,
      });
    } catch (problem) {
      const message = problem instanceof Error ? problem.message : "The AI receipt scan failed.";
      if (ocrText.trim()) {
        try {
          const fallback = receiptFallbackExtraction(ocrText);
          setResult({ ...fallback, warnings: [`AI scan failed: ${message}`, ...fallback.warnings], source: "ocr" });
        } catch { setError(message); }
      } else setError(message);
    } finally { updateBusy(false); }
  }

  if (!open) return <button type="button" className="outline-button" disabled={disabled} onClick={() => setOpen(true)}>Scan receipt with AI</button>;
  return <section className="receipt-ai-scan" aria-labelledby="receipt-ai-scan-title">
    <div className="receipt-ai-heading"><h3 id="receipt-ai-scan-title">AI receipt scan</h3>{!inline && <button type="button" className="text-button" disabled={scanning} onClick={() => {setOpen(false); setResult(null); setError("");}}>Close scan</button>}</div>
    <p>Nothing is sent until you approve the exact payload. {inline ? "Using a scan sends the extracted fields to To check. It does not record the expense or change the stage you selected." : "Using a scan only fills empty fields in this unsaved entry draft; it never saves the entry or changes its payment stage."}</p>
    {prepareError && <p className="error" role="alert">{prepareError}</p>}
    {!prepareError && !prepared && <p role="status">Compressing the receipt on this device…</p>}
    {prepared && <>
      {profiles.length ? <>
        <label className="field">Vision provider
          <select value={selected?.id ?? ""} disabled={scanning} onChange={(event) => setSelectedId(event.target.value)}>
            {profiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.name} · {profile.model}</option>)}
          </select>
        </label>
        {selected && payload && <dl className="receipt-ai-payload">
          <div><dt>Endpoint</dt><dd>{selected.endpoint}</dd></div>
          <div><dt>Image</dt><dd>{formatBytes(prepared.bytes)} JPEG · SHA-256 {prepared.sha256.slice(0, 12)}…</dd></div>
          <div><dt>Exact payload</dt><dd>{formatBytes(payload.bytes)} JSON · SHA-256 {sha256Hex(String(payload.init.body)).slice(0, 12)}…</dd></div>
        </dl>}
        <details className="receipt-ai-prompt"><summary>Review exact scan instructions</summary><pre>{receiptScanPrompt}</pre><p className="hint">The provider key is sent only in its authorization header, never in this JSON payload or in exports.</p></details>
        <div className="receipt-actions">
          <button type="button" className="primary" disabled={scanning || !payload} onClick={() => void sendScan()}>{scanning ? "Scanning…" : "Send exact scan"}</button>
          <button type="button" className="outline-button" disabled={scanning || !ocrReady} onClick={useLocalOcr}>Use local OCR instead</button>
        </div>
      </> : <>
        <p className="hint">No vision-capable provider is connected on this device. Add one in Create with AI, or use local OCR as a fallback.</p>
        <button type="button" className="outline-button" disabled={!ocrReady} onClick={useLocalOcr}>{ocrReady ? "Use local OCR instead" : "Reading receipt locally…"}</button>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
      {result && <section className="receipt-ai-result" aria-labelledby="receipt-ai-result-title">
        <h4 id="receipt-ai-result-title">Check the scan before using it</h4>
        <dl>
          <div><dt>Vendor</dt><dd>{result.extraction.vendor}</dd></div>
          <div><dt>Date</dt><dd>{result.extraction.date}</dd></div>
          <div><dt>Total</dt><dd>${result.extraction.total.toFixed(2)} USD</dd></div>
          {typeof result.extraction.tax === "number" && <div><dt>Tax</dt><dd>${result.extraction.tax.toFixed(2)}</dd></div>}
          <div><dt>Confidence</dt><dd>{result.extraction.confidence.toFixed(2)} · {result.source === "ai" ? "vision provider" : "local OCR fallback"}</dd></div>
          {result.requestBytes !== undefined && <div><dt>Payload use</dt><dd>{formatBytes(result.requestBytes)} sent · {formatBytes(result.responseBytes ?? 0)} received</dd></div>}
        </dl>
        {!!result.extraction.lineItems.length && <ul>{result.extraction.lineItems.slice(0, 6).map((item, index) => <li key={index}>{item.description} · ${item.amount.toFixed(2)}</li>)}</ul>}
        {!!result.warnings.length && <ul className="receipt-ai-warnings">{result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>}
        {!!result.extraction.evidenceSpans.length && <details><summary>Evidence read from the receipt</summary><ul>{result.extraction.evidenceSpans.map((span, index) => <li key={index}>{span}</li>)}</ul></details>}
        <div className="receipt-actions">
          <button type="button" className="primary" disabled={disabled} onClick={() => {onApply(result.extraction); setOpen(inline); setResult(null);}}>{inline ? "Review receipt draft" : "Use scan in unsaved entry"}</button>
          <button type="button" className="outline-button" onClick={() => setResult(null)}>Discard scan</button>
        </div>
      </section>}
    </>}
  </section>;
}
