export type NodeSize = "circle" | "pill" | "s2x2" | "m4x2" | "l4x4" | "strip" | "full";
export type NodeKind =
  | "left_to_spend" | "coming_up" | "category" | "income_month" | "ai_inbox"
  | "spending_days" | "chart_trend" | "chart_breakdown" | "chart_pace";
export interface NodeLayout { col: 0 | 1 | 2 | 3; row: number; size: NodeSize }
export interface BookNode extends NodeLayout {
  id: string;
  kind: NodeKind;
  widgetable: boolean;
  config: Record<string, unknown>;
}
export type StoredNode = Omit<BookNode, "widgetable">;
export type NodeLog = (message: string) => void;
export interface NodeFootprint { w: number; h: number }

export const GRID_COLUMNS: 4;
export const FULL_ROWS: number;
export const NODE_SIZE_LIST: readonly NodeSize[];
export const NODE_KIND_LIST: readonly NodeKind[];
export const STARTER_KINDS: readonly NodeKind[];
export const NODE_SIZES: Record<NodeKind, readonly NodeSize[]>;
export const DEFAULT_NODE_SIZE: Record<NodeKind, NodeSize>;
export const NODE_KIND_TITLES: Record<NodeKind, string>;

export function isNodeKind(value: unknown): value is NodeKind;
export function isNodeSize(value: unknown): value is NodeSize;
export function isAllowedSize(kind: unknown, size: unknown): boolean;
export function isWidgetable(size: NodeSize): boolean;
export function sizeFootprint(size: NodeSize, viewRows?: number): NodeFootprint;
export function sizeLabel(size: NodeSize, viewRows?: number): string;
export function newNodeId(now?: number): string;
export function isJsonSafe(value: unknown): boolean;
export function validateNode(raw: unknown, options?: { log?: NodeLog }): BookNode | null;
export function normalizeNodes(raw: unknown, options?: { log?: NodeLog }): BookNode[];
export function createNode(
  kind: NodeKind,
  options?: { id?: string; col?: number; row?: number; size?: NodeSize; config?: Record<string, unknown> },
): BookNode;
export function serializeNodes(nodes: readonly BookNode[]): StoredNode[];
export function starterNodes(options?: { categoryId?: string | null; newId?: () => string }): BookNode[];
