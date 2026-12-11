// The false-sharing arithmetic in the memory-ordering lesson, as a second implementation of
// the short Python the learner runs there. tests/concurrency-a-lessons.test.ts holds the two
// to each other and to the closed form.
//
// The model is one rule and nothing else: a cache line can be held for writing by one core at
// a time, so a write to a line that another core wrote last has to fetch it from that core
// first. It counts those hand-overs. It does not model how long one takes, reads, or any
// real cache protocol's states.

export type Write = [core: string, variable: string];

/** How many writes found their cache line last written by a different core. */
export function handovers(writes: Write[], lineOf: Record<string, number>): number {
  const owner = new Map<number, string>();
  let count = 0;
  for (const [core, variable] of writes) {
    const line = lineOf[variable];
    if (line === undefined) throw new Error(`no cache line given for ${variable}`);
    const had = owner.get(line);
    if (had !== undefined && had !== core) count++;
    owner.set(line, core);
  }
  return count;
}

/** Two cores taking turns, `rounds` writes each: A, B, A, B ... */
export const alternating = (rounds: number, a: Write, b: Write): Write[] => Array.from({ length: rounds * 2 }, (_, i) => (i % 2 === 0 ? a : b));
