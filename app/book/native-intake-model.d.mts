type NativeDestination = { version: 1; id: string; projectId: string; period: string };
type Spend = { description: string; cents: number; date: string };
export type NativeIntake = NativeDestination & (
  | { kind: "share"; format: "photo" | "pdf" | "email"; name: string; text?: string; attached?: true }
  | (Spend & { kind: "log-spend"; categoryId?: string })
  | (Spend & { kind: "part-payment"; entryId: string; openCents: number })
);
export function parseNativeIntake(value: unknown): NativeIntake;
export function nativeIntakeRoute(url: string): "quick-add" | "queue" | null;
