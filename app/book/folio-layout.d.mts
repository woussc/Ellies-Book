export type FolioRect={id:string;x:number;y:number;w:number;h:number};
export function alignFolioTracks(heights:number[]):number[];
export function nearestFolioRow(starts:number[],position:number,pitch:number):number;
export function defaultFolioRects(ids:string[],phone:boolean,heights?:Record<string,number>):FolioRect[];
export function hydrateFolioRects(saved:FolioRect[]|undefined,defaults:FolioRect[],columns:number):FolioRect[];
export function applyFolioEdit(authored:FolioRect[],projected:FolioRect[],changed:FolioRect,columns:number):FolioRect[];
export function fitFolioContent(rects:FolioRect[],minimums:Record<string,number>,columns:number,compactIds?:Set<string>):FolioRect[];
export function settleFolio(rects:FolioRect[],changed:FolioRect,columns:number):FolioRect[];
