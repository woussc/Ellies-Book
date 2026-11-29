export type FolioRect={id:string;x:number;y:number;w:number;h:number};
export function defaultFolioRects(ids:string[],phone:boolean):FolioRect[];
export function settleFolio(rects:FolioRect[],changed:FolioRect,columns:number):FolioRect[];
