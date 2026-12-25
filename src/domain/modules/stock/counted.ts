/**
 * What a count already has in it (decisions 427 and 428). A measure finds what is there, so whatever was
 * cut before it is in what it found: a cut that is told, or put right, afterwards changes nothing on a
 * roll that was measured since.
 */

/** Measured at that moment, or after it. */
export function measuredSince(countedAt: Date | null, moment: Date): boolean {
  return countedAt !== null && countedAt >= moment;
}

/** One length that came off a roll. */
export interface Length {
  cm: number;
  cutAt: Date;
}

/** So much of a roll, in centimetres, or of a supply, in thousandths of its unit, and when it was cut. */
export interface Part {
  id: string;
  amount: number;
  cutAt: Date;
}

/**
 * A cut put right, `said` being what came off each roll in all: when each length was cut. A roll keeps
 * its own, and gives up the last first. What another roll has more was cut when those given up were, the
 * longest for the longest; where none was, with that roll's last length, or with the first cut.
 */
export function putRight(before: readonly { id: string; lengths: readonly Length[] }[], said: readonly { id: string; cm: number }[]): Part[] {
  const free = before.filter((b) => !said.some((s) => s.id === b.id)).flatMap((b) => b.lengths.map((l) => ({ ...l })));
  const rolls = said.map(({ id, cm }) => {
    const lengths: Length[] = [];
    let more = cm;
    for (const l of before.find((b) => b.id === id)?.lengths ?? []) {
      const kept = Math.min(l.cm, more);
      more -= kept;
      if (kept) lengths.push({ ...l, cm: kept });
      if (kept < l.cm) free.push({ ...l, cm: l.cm - kept });
    }
    return { id, lengths, more };
  });
  free.sort((a, b) => b.cm - a.cm);
  const first = new Date(Math.min(...before.flatMap((b) => b.lengths.map((l) => l.cutAt.getTime()))));
  for (const roll of [...rolls].sort((a, b) => b.more - a.more)) {
    while (roll.more > 0) {
      const given = free.find((l) => l.cm > 0);
      const cutAt = given?.cutAt ?? roll.lengths.at(-1)?.cutAt ?? first;
      const cm = given ? Math.min(given.cm, roll.more) : roll.more;
      const same = roll.lengths.find((l) => l.cutAt.getTime() === cutAt.getTime());
      if (same) same.cm += cm;
      else roll.lengths.push({ cm, cutAt });
      if (given) given.cm -= cm;
      roll.more -= cm;
    }
  }
  return rolls.flatMap(({ id, lengths }) => lengths.map((l) => ({ id, amount: l.cm, cutAt: l.cutAt })));
}

/** `cut` takes off, `back` gives back, `count` makes up for them on what was measured since. */
export interface Move extends Pick<Part, 'id' | 'amount'> {
  kind: 'cut' | 'back' | 'count';
  /** Null for a count */
  cutAt: Date | null;
}

/**
 * The movements of a cut, or of one put right or taken back: what goes back, what comes off, and on what
 * was measured since it was cut the difference that leaves it as it was found. Those that bring
 * something back come first, so that nothing goes under nothing on the way. `now`: what each roll or
 * supply is known to be, with its last measure.
 */
export function movesOf({ back = [], cut = [] }: { back?: readonly Part[]; cut?: readonly Part[] }, now: ReadonlyMap<string, { countedAt: Date | null }>): Move[] {
  const moves = [...back.map((p) => ({ ...p, kind: 'back' as const })), ...cut.map((p) => ({ ...p, amount: -p.amount, kind: 'cut' as const }))];
  const measured = moves.filter((m) => measuredSince(now.get(m.id)?.countedAt ?? null, m.cutAt));
  const kept = [...new Set(measured.map((m) => m.id))].flatMap((id): Move[] => {
    const change = measured.reduce((sum, m) => (m.id === id ? sum + m.amount : sum), 0);
    return change ? [{ id, kind: 'count', amount: -change, cutAt: null }] : [];
  });
  return [...moves, ...kept].sort((a, b) => b.amount - a.amount);
}

/**
 * Since when a cloth is counted: the oldest measure among its rolls with something left, even when they
 * were measured one at a time; null while one of them never was. With nothing left on any, someone has
 * just looked: `now`.
 */
export function clothCountedAt(rolls: readonly { leftCm: number; countedAt: Date | null }[], now: Date): Date | null {
  let oldest = now;
  for (const r of rolls) {
    if (!r.leftCm) continue;
    if (!r.countedAt) return null;
    if (r.countedAt < oldest) oldest = r.countedAt;
  }
  return oldest;
}

/**
 * Whether the counts have taken in a cut whose roll nobody said: its cloth was counted since, or every
 * cloth with something left when nobody knows which one it was (`clothId` null).
 */
export function countsHaveIt(clothId: string | null, cutAt: Date, cloths: readonly { id: string; leftCm: number; countedAt: Date | null }[]): boolean {
  const its = cloths.filter((c) => (clothId === null ? c.leftCm > 0 : c.id === clothId));
  return its.length > 0 && its.every((c) => measuredSince(c.countedAt, cutAt));
}
