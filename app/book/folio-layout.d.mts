export type FolioRect={id:string;x:number;y:number;w:number;h:number};
export function defaultFolioRects(ids:string[],phone:boolean,heights?:Record<string,number>):FolioRect[];
export function hydrateFolioRects(saved:FolioRect[]|undefined,defaults:FolioRect[],columns:number):FolioRect[];
export function fitFolioContent(rects:FolioRect[],minimums:Record<string,number>,columns:number):FolioRect[];
export function settleFolio(rects:FolioRect[],changed:FolioRect,columns:number):FolioRect[];
