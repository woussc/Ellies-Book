import type { Budget, Expense } from "./model.mjs";

export declare const TODAY_VIEW_STORAGE_KEY: "ellies-book:today-default-view";

export type TodayView = "cards" | "bubbles";
export type TodayBucket = "paid" | "planned" | "committed" | "left";
export type TodayLevel = 0 | 1 | 2 | 3;

export interface TodayStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export declare function readDefaultTodayView(storage: TodayStorage | null | undefined): TodayView;
export declare function writeDefaultTodayView(storage: TodayStorage | null | undefined, view: TodayView | string): TodayView;

export type TodayDeepLink =
  | { matched: false }
  | { matched: true; view: TodayView; level: 0 }
  | { matched: true; view: "bubbles"; level: 2; categoryId: string; bucket: TodayBucket };
export declare function parseTodayDeepLink(rawUrl: string): TodayDeepLink;

export type CategoryIconKey =
  | "cat-dining"
  | "cat-groceries"
  | "cat-transport"
  | "cat-bills"
  | "cat-health"
  | "cat-treats"
  | "cat-housing"
  | "cat-subscriptions"
  | "cat-travel"
  | "cat-shopping"
  | "money-budget";
export declare function categoryIconKey(name: string | null | undefined): CategoryIconKey;

export interface LeftToSpendSnapshot {
  left: number;
  budget: number;
  paid: number;
  committed: number;
  planned: number;
  used: number;
  usedPct: number;
  dailyAllowance: number;
  daysLeft: number;
  elapsedPct: number;
  overBudget: boolean;
  budgetSet: boolean;
  periodLabel: string;
  periodEndLabel: string;
  periodEnd?: string;
  updatedAt: number;
}

export interface SpendingDay {
  day: number;
  iso: string;
  amount: number;
  level: 0 | 1 | 2 | 3 | 4;
  isToday: boolean;
  isFuture: boolean;
}

export interface SpendingDaysSnapshot {
  monthLabel: string;
  year: number;
  /** 1-12 */
  month: number;
  daysInMonth: number;
  startWeekdayMon0: number;
  todayDay: number;
  elapsedDays: number;
  daysWithSpending: number;
  maxDaySpend: number;
  days: SpendingDay[];
}

export interface ComingUpItem {
  id: string;
  date: string;
  dateLabel: string;
  description: string;
  amount: number;
  status: "planned" | "committed";
  categoryId: string;
  categoryName: string;
  iconKey: CategoryIconKey;
}

export interface ComingUpSnapshot {
  totalAmount: number;
  untilLabel: string;
  items: ComingUpItem[];
}

export interface WidgetSnapshotData {
  leftToSpend: LeftToSpendSnapshot;
  spendingDays: SpendingDaysSnapshot;
  comingUp: ComingUpSnapshot;
  toCheckCount: number;
}

export declare function buildWidgetSnapshotData(
  budget: Budget,
  todayIso?: string,
  toCheckCount?: number,
  updatedAt?: number,
): WidgetSnapshotData;

export interface CanvasSize {
  width: number;
  height: number;
}

interface BubbleBase {
  id: string;
  label: string;
  amount: number;
  x: number;
  y: number;
  diameter: number;
}
export interface HeroNode extends BubbleBase {
  kind: "hero";
  sublabel: string;
  overBudget: boolean;
  budgetSet: boolean;
}
export interface CategoryNode extends BubbleBase {
  kind: "category";
  categoryId: string;
  budgetAmount: number;
  left?: number;
  overBudget?: boolean;
  iconKey: CategoryIconKey;
}
export interface AnchorNode extends BubbleBase {
  kind: "anchor";
}
export interface ToCheckNode extends BubbleBase {
  kind: "tocheck";
  badgeCount: number;
}
export type BubbleNode = HeroNode | CategoryNode | AnchorNode | ToCheckNode;

export interface BubbleOverviewLayout {
  width: number;
  height: number;
  nodes: BubbleNode[];
}
export declare function buildBubbleOverviewLayout(
  budget: Budget,
  toCheckCount?: number,
  canvasSize?: CanvasSize,
): BubbleOverviewLayout;

export interface Level1Bubble {
  bucket: TodayBucket;
  label: string;
  amount: number;
  count: number;
  caption: string;
  quiet: boolean;
  iconKey: string;
  x: number;
  y: number;
  diameter: number;
  overBudget?: boolean;
}
export interface Level1Center {
  kind: "category";
  dark: true;
  label: string;
  amount: number;
  iconKey: CategoryIconKey;
  x: number;
  y: number;
  diameter: number;
}
export interface Level1Neighbor {
  categoryId: string;
  label: string;
  iconKey: CategoryIconKey;
  dimmed: true;
  x: number;
  y: number;
  diameter: number;
}
export interface Level1Cluster {
  width: number;
  height: number;
  categoryId: string;
  center: Level1Center;
  bubbles: [Level1Bubble, Level1Bubble, Level1Bubble, Level1Bubble];
  neighbors: Level1Neighbor[];
}
export declare function buildLevel1Cluster(
  budget: Budget,
  categoryId: string,
  canvasSize?: CanvasSize,
): Level1Cluster | null;

export declare function computeCapsuleHeight(amount: number, minAmount: number, maxAmount: number): number;

export interface StreamCapsule {
  id: string;
  kind: "header" | "sum" | "expense";
  label: string;
  amount: number;
  dateLabel: string | null;
  iconKey: string;
  height: number;
  width: 56;
  iconSize: 22;
  radius: 28;
}
export interface Level2Stream {
  categoryId: string;
  categoryName: string;
  bucket: TodayBucket;
  bucketLabel: string;
  totalAmount: number;
  count: number;
  isEmpty: boolean;
  emptyMessage: string | null;
  showLines: boolean;
  headerCapsule: StreamCapsule;
  rows: StreamCapsule[];
}
export declare function buildLevel2Stream(
  budget: Budget,
  categoryId: string,
  bucket: TodayBucket,
): Level2Stream | null;

export interface Level3Focus {
  expense: Expense;
  categoryName: string;
  iconKey: CategoryIconKey;
  bucket: Exclude<TodayBucket, "left">;
  bucketLabel: string;
  rankLabel: string;
  dateLabel: string;
  statusLabel: string;
  bucketSharePct: number;
  cumulativeBefore: number;
  cumulativeAfter: number;
  categoryBudget: number;
  categoryLeft: number;
}
export declare function buildLevel3Focus(
  budget: Budget,
  categoryId: string,
  bucket: TodayBucket,
  expenseId: string,
): Level3Focus | null;
