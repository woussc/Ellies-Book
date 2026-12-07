export const UNDO_WINDOW_MS: number;
export const UNDO_STACK_LIMIT: number;

export type TimedMessage = {
  id: string;
  text?: string;
  label?: string;
  remaining: number;
};

export type MessageStack<T extends TimedMessage = TimedMessage> = {
  undos: T[];
  notes: TimedMessage[];
};

export function pushRemoval<T extends TimedMessage>(stack: MessageStack<T>, item: T, limit?: number): MessageStack<T>;
export function tickMessages<T extends TimedMessage>(stack: MessageStack<T>, elapsed: number): MessageStack<T>;
