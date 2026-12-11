import type {Budget} from './model.mjs';
import type {Plan} from './library-model.mjs';
export type Snapshot=Record<'Nodes'|'Entries'|'Income'|'Relationships'|'Totals'|'Balance'|'Windows'|'Audit'|'Activity'|'Reconciliation'|'Carryover',Record<string,string|number>[]>
export const financeExportSchema:string;
export function sha256Hex(text:string):string;
export function exportChecksum(snapshot:Snapshot):string;
export function folioSnapshot(budget:Budget,book?:{id:string;name:string;projects?:Budget[]},plan?:Plan):Snapshot;
export function folioMarkdown(snapshot:Snapshot):string;
export function folioTables(snapshot:Snapshot):Uint8Array;
export function folioWorkbook(snapshot:Snapshot):Uint8Array;
export function folioCsv(rows:Record<string,string|number>[],keys:string[]):string;
export function zipFiles(files:Record<string,string|Uint8Array>):Uint8Array;
