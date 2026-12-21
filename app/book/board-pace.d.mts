export type BoardPacePeriod = {
  startDate?: string;
  endDate?: string;
  period?: string;
};

export type BoardPaceState = "active" | "closed" | "upcoming" | "ended" | "unparseable";

export type BoardPaceInput = {
  today: string;
  period: BoardPacePeriod;
  approved: number;
  spent: number;
  left: number;
  budgetSet?: boolean;
};

export type BoardPace = {
  state: BoardPaceState;
  monthly: boolean;
  budgetReady: boolean;
  startDate: string;
  endDate: string;
  daysTotal: number;
  daysLeft: number;
  daysGone: number;
  daysPct: number;
  spentPct: number;
  ringPct: number;
  spent: number;
  left: number;
  approved: number;
  pacePerDay: number | null;
  over: boolean;
  showPacePill: boolean;
  showOverPill: boolean;
  showTodayTick: boolean;
  ringCenter: string;
  ringCenterValue: string;
  ringCenterUnit: string;
  pacePill: string;
  overPill: string;
  verdict: string;
  ariaLabel: string;
};

export function boardPeriodBounds(period: BoardPacePeriod | null | undefined): { startDate: string; endDate: string } | null;
export function boardPace(input: BoardPaceInput): BoardPace;
