export type HeroSpendPulse = { delta: number; left: number; token: number } | null;

export function spendDeltaLabel(delta: number): string;
export function heroFitText(value: string, left: number, pulse: HeroSpendPulse): string;
