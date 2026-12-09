// The compression lesson's lab. Two parts.
//
// The code bench: the learner builds a prefix code for a short text by merging nodes two at
// a time. Any sequence of merges gives a valid code; only some give the shortest. The bench
// compares the learner's total with the optimum (Huffman's rule, computed separately here and
// checked against every possible merge order in the tests) and with the entropy floor.
// It counts the bits of the encoded text only. A real file must also carry the code table,
// and the lab says so instead of quietly leaving it out of the comparison.
//
// The squeezer: a real, reversible run-length scheme on bit strings, run on every file of a
// given length, to show the counting argument in the flesh: it cannot shorten them all.

import { entropy } from './entropy.ts';

export type Tree = { id: number; weight: number; symbol?: string; left?: Tree; right?: Tree };

/** How a character is shown: a space would be invisible. */
export const showSymbol = (s: string) => (s === ' ' ? '␣' : s);

export const MAX_SYMBOLS = 12;
export const MAX_TEXT = 60;

/** Character counts, most common first; ties in order of first appearance. */
export function counts(text: string): { symbol: string; count: number }[] {
  const m = new Map<string, number>();
  for (const ch of text) m.set(ch, (m.get(ch) ?? 0) + 1);
  const firstAt = [...m.keys()];
  return [...m.entries()].map(([symbol, count]) => ({ symbol, count })).sort((a, b) => b.count - a.count || firstAt.indexOf(a.symbol) - firstAt.indexOf(b.symbol));
}

/** The smallest total a prefix code can reach for these weights: Huffman's rule, merging the two lightest each time.
 *  The total is the sum of the merged weights, since every merge adds one bit to each character under it. */
export function huffmanCost(weights: number[]): number {
  if (weights.length < 2) throw new Error('a code needs at least two different characters');
  const w = [...weights].sort((a, b) => a - b);
  let total = 0;
  while (w.length > 1) {
    const s = w.shift()! + w.shift()!;
    total += s;
    let i = 0;
    while (i < w.length && w[i] < s) i++;
    w.splice(i, 0, s);
  }
  return total;
}

/** Bits per character if every character gets a code of the same length. */
export const fixedBits = (symbols: number) => Math.max(1, Math.ceil(Math.log2(symbols)));

export type Code = { symbol: string; count: number; bits: string };

function walk(t: Tree, prefix: string, out: Map<string, string>) {
  if (t.symbol !== undefined) { out.set(t.symbol, prefix); return; }
  walk(t.left!, prefix + '0', out);
  walk(t.right!, prefix + '1', out);
}

export function encode(text: string, codes: Map<string, string>): string {
  let out = '';
  for (const ch of text) { const c = codes.get(ch); if (c === undefined) throw new Error(`no code for ${JSON.stringify(ch)}`); out += c; }
  return out;
}

/** Decodes by walking the tree: no separators are needed, because no code is the start of another. */
export function decode(bits: string, root: Tree): string {
  let out = '', at = root;
  for (const b of bits) {
    if (b !== '0' && b !== '1') throw new Error('bits are 0 and 1');
    at = b === '0' ? at.left! : at.right!;
    if (at.symbol !== undefined) { out += at.symbol; at = root; }
  }
  if (at !== root) throw new Error('the bits stop in the middle of a code');
  return out;
}

export type Summary = {
  characters: number; symbols: number;
  /** Bits for the text with the learner's finished code, or null while the tree is unfinished. */
  yours: number | null;
  best: number;
  fixed: number;
  bytes: number;
  /** characters x entropy: no code that gives each character its own whole number of bits can beat this. */
  floor: number;
};

export class CodeBench {
  text = '';
  forest: Tree[] = [];
  private nextId = 0;
  private past: Tree[][] = [];
  private table: { symbol: string; count: number }[] = [];

  constructor(text: string) { this.load(text); }

  /** Loads a text. Refuses, in words, what the bench cannot show, and leaves the old text in place. */
  load(text: string) {
    if ([...text].length > MAX_TEXT) throw new Error(`keep the text to ${MAX_TEXT} characters: this bench is for watching a code being built`);
    const table = counts(text);
    if (table.length < 2) throw new Error('the text needs at least two different characters, or there is nothing to tell apart');
    if (table.length > MAX_SYMBOLS) throw new Error(`that text has ${table.length} different characters, and the bench shows up to ${MAX_SYMBOLS}`);
    this.text = text; this.table = table; this.nextId = 0; this.past = [];
    this.forest = table.map((c) => ({ id: this.nextId++, weight: c.count, symbol: c.symbol }));
  }
  reset() { this.load(this.text); }
  get finished() { return this.forest.length === 1; }
  /** Merges two nodes into one whose weight is their sum. The first becomes the 0 branch. */
  merge(a: number, b: number): Tree {
    if (a === b) throw new Error('pick two different nodes');
    const x = this.forest.find((t) => t.id === a), y = this.forest.find((t) => t.id === b);
    if (!x || !y) throw new Error('pick two nodes that are still on the bench');
    this.past.push([...this.forest]);
    const merged: Tree = { id: this.nextId++, weight: x.weight + y.weight, left: x, right: y };
    this.forest = [...this.forest.filter((t) => t !== x && t !== y), merged];
    return merged;
  }
  undo() { const p = this.past.pop(); if (!p) throw new Error('nothing to undo'); this.forest = p; }
  /** Merges the two lightest nodes; among equals, the ones that have waited longest. */
  mergeLightest(): Tree {
    if (this.finished) throw new Error('the tree is finished');
    const [x, y] = [...this.forest].sort((p, q) => p.weight - q.weight || p.id - q.id);
    return this.merge(x.id, y.id);
  }
  /** True when the two lightest weights on the bench are exactly the weights of these two nodes. */
  isLightestPair(a: number, b: number): boolean {
    const w = this.forest.map((t) => t.weight).sort((p, q) => p - q);
    const x = this.forest.find((t) => t.id === a), y = this.forest.find((t) => t.id === b);
    if (!x || !y) return false;
    const pair = [x.weight, y.weight].sort((p, q) => p - q);
    return pair[0] === w[0] && pair[1] === w[1];
  }
  codes(): Code[] {
    if (!this.finished) throw new Error('the code exists once everything is merged into one tree');
    const m = new Map<string, string>();
    walk(this.forest[0], '', m);
    return this.table.map((c) => ({ ...c, bits: m.get(c.symbol)! }));
  }
  encoded(): string { return encode(this.text, new Map(this.codes().map((c) => [c.symbol, c.bits]))); }
  summary(): Summary {
    const weights = this.table.map((c) => c.count), n = [...this.text].length;
    return {
      characters: n, symbols: weights.length,
      yours: this.finished ? this.codes().reduce((t, c) => t + c.count * c.bits.length, 0) : null,
      best: huffmanCost(weights),
      fixed: n * fixedBits(weights.length),
      bytes: n * 8,
      floor: n * entropy(weights),
    };
  }
}

// ---- the squeezer ---------------------------------------------------------------------------

/** Run-length squeezer for a string of bits. Output: the first bit, then one 3-bit field per run.
 *  A field of 1 to 7 is a run of that many, after which the bit flips. A field of 0 is seven more
 *  of the same bit with the run carrying on. Reversible for every input (see unsqueeze). */
export function squeeze(bits: string): string {
  if (!/^[01]+$/.test(bits)) throw new Error('a file here is a string of 0s and 1s, at least one');
  let out = bits[0], i = 0;
  while (i < bits.length) {
    let j = i;
    while (j < bits.length && bits[j] === bits[i]) j++;
    let run = j - i;
    while (run > 7) { out += '000'; run -= 7; }
    out += run.toString(2).padStart(3, '0');
    i = j;
  }
  return out;
}

export function unsqueeze(packed: string): string {
  if (!/^[01]+$/.test(packed) || packed.length % 3 !== 1) throw new Error('not something the squeezer wrote');
  let bit = packed[0], out = '';
  for (let i = 1; i < packed.length; i += 3) {
    const v = parseInt(packed.slice(i, i + 3), 2);
    if (v === 0) out += bit.repeat(7);
    else { out += bit.repeat(v); bit = bit === '0' ? '1' : '0'; }
  }
  return out;
}

export type Tally = { length: number; files: number; shorter: number; same: number; longer: number; shortest: number; longest: number; averageOut: number };

/** Runs the squeezer on every file of exactly `length` bits. */
export function squeezeAll(length: number): Tally {
  if (!Number.isInteger(length) || length < 1 || length > 16) throw new Error('this page tries every file only up to 16 bits long');
  const files = 2 ** length;
  let shorter = 0, same = 0, longer = 0, shortest = Infinity, longest = 0, sum = 0;
  for (let f = 0; f < files; f++) {
    const out = squeeze(f.toString(2).padStart(length, '0')).length;
    if (out < length) shorter++; else if (out === length) same++; else longer++;
    shortest = Math.min(shortest, out); longest = Math.max(longest, out); sum += out;
  }
  return { length, files, shorter, same, longer, shortest, longest, averageOut: sum / files };
}

/** How many different files are shorter than n bits (lengths 0 to n-1): one fewer than the files of exactly n bits. */
export const shorterFiles = (n: number) => 2 ** n - 1;
/** How many different files are at least k bits shorter than n bits (lengths 0 to n-k). */
export const filesSaving = (n: number, k: number) => 2 ** (n - k + 1) - 1;

export const FILE_BITS = 12;

export type TextPreset = { id: string; label: string; text: string };
export const TEXTS: TextPreset[] = [
  { id: 'shells', label: 'she sells sea shells', text: 'she sells sea shells' },
  { id: 'flat', label: 'Every character equally common', text: 'abcdefghabcdefgh' },
  { id: 'mostly', label: 'Nearly all one character', text: 'aaaaaaaaaaaaaaab' },
];

/** What the learner has done. */
export class CompressionLab {
  bench = new CodeBench(TEXTS[0].text);
  preset: string | null = TEXTS[0].id;
  /** Finished trees, by text: the learner's total and the optimum at the moment the tree was completed. */
  built: { text: string; yours: number; best: number }[] = [];
  squeezed: { file: string; out: string }[] = [];
  tally: Tally | null = null;

  load(text: string, preset: string | null = null) { this.bench.load(text); this.preset = preset; }
  private note() { if (this.bench.finished) { const s = this.bench.summary(); this.built.push({ text: this.bench.text, yours: s.yours!, best: s.best }); } }
  merge(a: number, b: number) { const t = this.bench.merge(a, b); this.note(); return t; }
  mergeLightest() { const t = this.bench.mergeLightest(); this.note(); return t; }
  squeeze(file: string) {
    if (!/^[01]*$/.test(file)) throw new Error('a file here is made of 0s and 1s only');
    if (file.length !== FILE_BITS) throw new Error(`type exactly ${FILE_BITS} bits: you have ${file.length}`);
    const out = squeeze(file);
    if (unsqueeze(out) !== file) throw new Error('the squeezer failed to restore its own output');
    this.squeezed.push({ file, out });
    return out;
  }
  squeezeAll() { this.tally = squeezeAll(FILE_BITS); return this.tally; }
}

const textOf = (id: string) => TEXTS.find((t) => t.id === id)!.text;
/** Finished any complete code for the first text. */
export const builtAny = (l: CompressionLab) => l.built.some((b) => b.text === textOf('shells'));
/** Finished a code for the first text that no prefix code can beat. */
export const builtBest = (l: CompressionLab) => l.built.some((b) => b.text === textOf('shells') && b.yours === b.best);
/** Finished the best code for the text where it cannot help. */
export const builtFlat = (l: CompressionLab) => l.built.some((b) => b.text === textOf('flat') && b.yours === b.best);
export const madeLonger = (l: CompressionLab) => l.squeezed.some((s) => s.out.length > s.file.length);
export const madeShorter = (l: CompressionLab) => l.squeezed.some((s) => s.out.length < s.file.length);
export const triedThemAll = (l: CompressionLab) => l.tally !== null;
