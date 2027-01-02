import type { BookNode, NodeKind, NodeSize } from "./node-model.mjs";

export interface LayoutOptions { viewRows?: number }

export function packNodes(nodes: readonly BookNode[], options?: LayoutOptions): BookNode[];
export function moveNode(nodes: BookNode[], id: string, col: number, row: number, options?: LayoutOptions): BookNode[];
export function resizeNode(nodes: BookNode[], id: string, size: NodeSize, options?: LayoutOptions): BookNode[];
export function addNode(nodes: BookNode[], node: BookNode, options?: LayoutOptions): BookNode[];
export function removeNode(nodes: readonly BookNode[], id: string, options?: LayoutOptions): BookNode[];
export function layoutRows(nodes: readonly BookNode[], viewRows?: number): number;
export function snapSize(kind: NodeKind, dCols: number, dRows: number, options?: LayoutOptions): NodeSize;
export function snapCell(x: number, y: number, pitch: number, w: number): { col: number; row: number };
