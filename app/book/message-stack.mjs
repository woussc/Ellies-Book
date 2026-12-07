/** How long an Undo stays available, unless the message is held. */
export const UNDO_WINDOW_MS = 10_000;
/** Visible Undo actions. A newer removal retires the oldest with a note. */
export const UNDO_STACK_LIMIT = 3;

export function pushRemoval(stack, item, limit = UNDO_STACK_LIMIT) {
  const undos = [...(stack.undos ?? []), item];
  const notes = stack.notes ?? [];
  if (undos.length <= limit) return { undos, notes };
  const dropped = undos[0];
  return {
    undos: undos.slice(undos.length - limit),
    notes: [...notes, {
      id: `${item.id}:expired`,
      text: `${dropped.label}’s Undo expired.`,
      remaining: UNDO_WINDOW_MS,
    }].slice(-2),
  };
}

export function tickMessages(stack, elapsed) {
  const keep = (items = []) => items.flatMap((item) => {
    const remaining = item.remaining - elapsed;
    return remaining > 0 ? [{ ...item, remaining }] : [];
  });
  return { undos: keep(stack.undos), notes: keep(stack.notes) };
}
