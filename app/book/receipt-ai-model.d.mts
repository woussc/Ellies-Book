export type ReceiptExtraction={vendor:string;date:string;total:number;currency:'USD';tax?:number;lineItems:{description:string;amount:number}[];paymentStatus:'unknown';confidence:number;evidenceSpans:string[];notes:string};
export const receiptScanPrompt:string;
export function parseReceiptAiExtraction(text:string):{extraction:ReceiptExtraction;warnings:string[]};
export function compareReceiptExtraction(extraction:ReceiptExtraction,ocrText:string):{totalSeen:boolean;vendorSeen:boolean;dateSeen:boolean;warnings:string[]};
export function receiptFallbackExtraction(ocrText:string):{extraction:ReceiptExtraction;warnings:string[]};
export function applyReceiptCaptureScan<T extends {description:string;amount:number;date:string}>(entry:T,scan:Pick<ReceiptExtraction,'vendor'|'total'|'date'>):T;
export function receiptDateForEntry(currentDate:string,scanDate:string,alreadySet:boolean):string;
export function autofillReceiptEntry<T extends {payee:string;description:string;amount:string;date:string;notes:string}>(draft:T,scan:ReceiptExtraction):T;
