import { createElement } from "react";
import type { ReactNode } from "react";
import type { NodeKind } from "../node-model.mjs";
import { AiInboxNode } from "./ai-inbox-node";
import { CategoryNode } from "./category-node";
import { ChartBreakdownNode, ChartPaceNode, ChartTrendNode } from "./chart-nodes";
import { ComingUpNode } from "./coming-up-node";
import { IncomeMonthNode } from "./income-month-node";
import { LeftToSpendNode } from "./left-to-spend-node";
import { SpendingDaysNode } from "./spending-days-node";
import type { NodeRendererProps } from "./node-data";

export type { NodeData, NodeRendererProps } from "./node-data";
export type NodeRenderer = (props: NodeRendererProps) => ReactNode;

const EMPTY_TREND = { points: [] };
const EMPTY_BREAKDOWN = { slices: [] };

// One renderer per NodeKind. A kind whose data is missing renders an honest empty
// state, never invented numbers.
export const NODE_RENDERERS: Readonly<Record<NodeKind, NodeRenderer>> = Object.freeze({
  left_to_spend: ({ node, data, formatMoney, onAddSpend, onOpenBreakdown }) =>
    createElement(LeftToSpendNode, {
      node, formatMoney, onAddSpend, onOpenBreakdown,
      data: data.leftToSpend ?? { leftToSpend: 0, budget: null, paid: 0, stillToPay: 0 },
    }),
  coming_up: ({ node, data, formatMoney }) =>
    createElement(ComingUpNode, { node, formatMoney, data: data.comingUp ?? { stillToPay: [], planned: [] } }),
  category: ({ node, data, formatMoney, onOpenCategory }) => {
    const id = typeof node.config.categoryId === "string" ? node.config.categoryId : undefined;
    const found = id ? data.categories?.[id] : undefined;
    return createElement(CategoryNode, {
      node, formatMoney, data: found, onOpen: found && onOpenCategory ? () => onOpenCategory(found.id) : undefined,
    });
  },
  income_month: ({ node, data, formatMoney }) =>
    createElement(IncomeMonthNode, { node, formatMoney, data: data.incomeMonth ?? { expected: 0, received: 0 } }),
  ai_inbox: ({ node, data, onOpenInbox }) =>
    createElement(AiInboxNode, { node, onOpen: onOpenInbox, data: data.aiInbox ?? { pending: 0 } }),
  spending_days: ({ node, data, formatMoney }) =>
    createElement(SpendingDaysNode, { node, formatMoney, data: data.spendingDays ?? { days: [] } }),
  chart_trend: ({ node, data, formatMoney }) =>
    createElement(ChartTrendNode, { node, formatMoney, data: data.trend ?? EMPTY_TREND }),
  chart_breakdown: ({ node, data, formatMoney }) =>
    createElement(ChartBreakdownNode, { node, formatMoney, data: data.breakdown ?? EMPTY_BREAKDOWN }),
  chart_pace: ({ node, data, formatMoney }) =>
    createElement(ChartPaceNode, { node, formatMoney, data: data.pace ?? { budget: null, paid: 0, elapsed: 0 } }),
});

export function renderNode(props: NodeRendererProps): ReactNode {
  return NODE_RENDERERS[props.node.kind](props);
}
