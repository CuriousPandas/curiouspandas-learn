// The repairs a learner is asked to make in the shared-memory labs, built from the presets
// by the same edits the mission hints describe. Shared by the engine tests (which check what
// each repair does to the set of outcomes) and the mission tests (which check it passes).

import { parse, type Program } from '../../src/lib/concurrency/shm-lang.ts';
import { LABS } from '../../src/lib/concurrency/shm-programs.ts';

export const prog = (src: string): Program => {
  const r = parse(src);
  if (!r.ok) throw new Error(`line ${r.line}: ${r.message}`);
  return r.program;
};
export const source = (lab: keyof typeof LABS, id: string) => LABS[lab].find((p) => p.id === id)!.source;

/** Replaces exactly one occurrence, and fails if the text is not there: a repair that silently changed nothing would test the broken program. */
const swap = (text: string, from: string, to: string) => {
  const n = text.split(from).length - 1;
  if (n !== 1) throw new Error(`expected one "${from}", found ${n}`);
  return text.replace(from, to);
};
const swapAll = (text: string, from: string, to: string, count: number) => {
  const n = text.split(from).length - 1;
  if (n !== count) throw new Error(`expected ${count} of "${from}", found ${n}`);
  return text.replaceAll(from, to);
};

export const LOCKED = `shared counter = 0
lock m

thread A:
    lock(m)
    a = counter
    a = a + 1
    counter = a
    unlock(m)

thread B:
    lock(m)
    b = counter
    b = b + 1
    counter = b
    unlock(m)
`;
export const ATOMIC = `shared counter = 0

thread A:
    atomic_add(counter, 1)

thread B:
    atomic_add(counter, 1)
`;

export const TRANSFER = source('deadlock', 'transfer');
export const TRANSFER_ORDERED = swap(TRANSFER, '    lock(b)\n    lock(a)\n    x = bob', '    lock(a)\n    lock(b)\n    x = bob');

export const PHIL = source('deadlock', 'philosophers');
export const PHIL_ORDERED = swap(PHIL, '    lock(fork3)\n    lock(fork1)', '    lock(fork1)\n    lock(fork3)');

export const CV_IF = source('queue', 'cv-if');
export const CV_WHILE = swapAll(CV_IF, 'if len(q)', 'while len(q)', 3);
export const CV_BROADCAST = swapAll(CV_WHILE, 'signal(changed)', 'broadcast(changed)', 3);
export const CV_TWO = swapAll(swapAll(
  swap(swap(CV_WHILE, 'cond changed', 'cond not_full, not_empty'), 'wait(changed, m)\n        push(q, 7)\n        signal(changed)', 'wait(not_full, m)\n        push(q, 7)\n        signal(not_empty)'),
  'wait(changed, m)', 'wait(not_empty, m)', 2), 'signal(changed)', 'signal(not_full)', 2);

export const SEM_SWAPPED = source('queue', 'sem-swapped');
export const SEM_FIXED = swap(SEM_SWAPPED, '    sem_wait(mutex)\n    sem_wait(slots)\n    push(q, 8)', '    sem_wait(slots)\n    sem_wait(mutex)\n    push(q, 8)');

export const SB_TSO = source('order', 'sb-tso');
export const SB_ONE_FENCE = swap(SB_TSO, '    x = 1\n', '    x = 1\n    fence()\n');
export const SB_FENCED = swap(SB_ONE_FENCE, '    y = 1\n', '    y = 1\n    fence()\n');
