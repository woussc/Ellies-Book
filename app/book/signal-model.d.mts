import type { Budget } from './model.mjs';

export type Display = 'values' | 'allocation' | 'split' | 'ring' | 'comparison' | 'history';
export type CategoryKind = 'home' | 'everyday' | 'travel' | 'together' | 'category';
export type SignalData = { approved:number|null; planned:number; paid:number; committed:number; exposure:number; left:number|null; count:number };
export const displayLabels: Record<Display, string>;
export function signalOptions(owner:string, section?:string):Display[];
export function signalDisplay(budget:Budget, viewport:string, owner:string, section?:string, source?:string):Display;
export function signalData(budget:Budget, owner:string, section?:string):SignalData;
export function categoryKind(name?:string):CategoryKind;
export function comparisonRows(budget:Budget, owner:string, section?:string):{id:string;label:string;amount:number;stage:string}[];
export function paidHistory(budget:Budget, owner:string):{start:string;end:string;points:{date:string;amount:number}[];amount:number}|null;
export function signalSegments(data:SignalData, budget:boolean):{segments:[string,number][];max:number;limit:number|null}|null;
export function signalRing(data:SignalData, budget:boolean):{amount:number;basis:number}|null;
export function safeDisplay(budget:Budget, owner:string, choice:Display, section?:string):Display;
export function displayAvailability(budget:Budget, owner:string, choice:Display, section?:string):string|null;
export function usableCardColor(color?:string):boolean;
export const plannedCardId: 'budget/section:planned';
export function signalRects(ids:string[], phone:boolean, heights:Record<string,number>, columns?:number, incomeSummary?:boolean):import('./folio-layout.mjs').FolioRect[];
