/**
 * Who is paid for each stage of a piece (decision 452): whoever finished it. Sent back by the quality check, it is
 * mended for no second pay and stays the first one's; moved back on the board because it wasn't finished after all,
 * it is of whoever finishes it then.
 */

export interface StageEvent {
  kind: 'stage_done' | 'stage_redone' | 'stage_back';
  stage: string;
  workerId: string | null;
  at: Date;
}

/** Each stage's worker, and when they finished it, as things stood just before a moment: from the piece's own timeline, in its order. */
export function paidFor(events: readonly StageEvent[], before: Date | null = null): Map<string, { workerId: string; at: Date }> {
  const stages = new Map<string, { workerId: string; at: Date }>();
  for (const { kind, stage, workerId, at } of events) {
    if (before && at >= before) break;
    if (kind === 'stage_back') stages.delete(stage);
    else if (workerId && !stages.has(stage)) stages.set(stage, { workerId, at });
  }
  return stages;
}

/**
 * The stages of a piece to pay a worker for between two moments: those that are theirs at the end and weren't at the
 * start. Less than nothing takes back one that was paid before and turned out not to be theirs.
 */
export function stagesOwed(events: readonly StageEvent[], workerId: string, from: Date, to: Date): number {
  const theirs = (before: Date) => [...paidFor(events, before).values()].filter((s) => s.workerId === workerId).length;
  return theirs(to) - theirs(from);
}
