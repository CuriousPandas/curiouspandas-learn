// The information and compression labs, held to ground truth: closed forms for entropy,
// every weighting the bench's boxes can hold for its inequalities, every possible merge
// order for Huffman's optimum, and every file of each length for the counting argument.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GAME_SIZE, GuessRound, InfoLab, MAX_WEIGHT, PRESETS, SAME, bench, binaryEntropy, entropy, fraction, halvingQuestions, halvingSentence, inTurnQuestions,
  probabilities, rng, sawExactFit, surprise,
} from '../src/lib/limits/entropy.ts';
import {
  CodeBench, CompressionLab, FILE_BITS, MAX_SYMBOLS, MAX_TEXT, TEXTS, counts, decode, encode, filesSaving, fixedBits, huffmanCost, shorterFiles,
  squeeze, squeezeAll, unsqueeze,
} from '../src/lib/limits/huffman.ts';

const near = (a: number, b: number, eps = 1e-12) => assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);

// ---- surprise and entropy ---------------------------------------------------------------------

test('surprise: exact for powers of a half, additive for independent events, refused where it has no value', () => {
  for (let k = 0; k <= 20; k++) assert.equal(surprise(1 / 2 ** k), k);
  near(surprise(1 / 6) * 2, surprise(1 / 36));
  assert.equal(surprise(1 / 6).toFixed(3), '2.585'); assert.equal(surprise(1 / 36).toFixed(2), '5.17');
  assert.equal(surprise(1 / 1000).toFixed(2), '9.97'); assert.equal(surprise(0.9).toFixed(2), '0.15');
  assert.equal(Object.is(surprise(1), 0), true, 'a certain outcome is 0 bits, not -0');
  for (const bad of [0, -0.1, 1.1, NaN]) assert.throws(() => surprise(bad), /needs a probability/);
});

test('entropy matches its closed forms', () => {
  for (const n of [1, 2, 3, 4, 6, 16, 26]) near(entropy(new Array(n).fill(1)), Math.log2(n));
  assert.equal(entropy([8, 4, 2, 2]), 1.75);
  assert.equal(entropy([1, 1, 0, 0]), 1);
  assert.equal(entropy([5, 0, 0, 0]), 0);
  near(entropy([9, 1]), binaryEntropy(0.9));
  assert.equal(entropy([9, 1]).toFixed(3), '0.469');
  assert.equal((0.9 * surprise(0.9)).toFixed(3) + ' ' + (0.1 * surprise(0.1)).toFixed(3), '0.137 0.332');
  assert.deepEqual([surprise(0.9).toFixed(3), surprise(0.1).toFixed(3)], ['0.152', '3.322']);
  // Scaling every weight changes nothing: only the proportions matter.
  near(entropy([3, 1]), entropy([12, 4]));
  // The AND gate figure the energy lesson states, which this lesson sends the learner to check with weights 1 and 3.
  assert.equal(entropy([1, 3, 0, 0]).toFixed(3), '0.811');
  // Binary entropy is symmetric, 1 at a half, 0 at the ends.
  assert.equal(binaryEntropy(0.5), 1); assert.equal(binaryEntropy(0), 0); assert.equal(binaryEntropy(1), 0);
  for (const p of [0.1, 0.25, 0.4]) near(binaryEntropy(p), binaryEntropy(1 - p));
  assert.throws(() => entropy([0, 0]), /at least one outcome/);
  assert.throws(() => probabilities([1, -1]), /whole numbers, 0 or more/);
  assert.throws(() => probabilities([0.5, 0.5]), /whole numbers/);
});

test('entropy of two independent sources is the sum, computed from the joint probabilities', () => {
  for (const [a, b] of [[[1, 1], [1, 1, 1]], [[9, 1], [8, 4, 2, 2]], [[3, 1, 1], [5, 2]]]) {
    const joint = a.flatMap((x) => b.map((y) => x * y));
    near(entropy(joint), entropy(a) + entropy(b));
  }
});

test('over every setting of the four boxes: entropy is at most log2 of the live outcomes, and no questioning strategy beats it', () => {
  let checked = 0, exact: string[] = [];
  for (let a = 0; a <= MAX_WEIGHT; a++) for (let b = 0; b <= MAX_WEIGHT; b++) for (let c = 0; c <= MAX_WEIGHT; c++) for (let d = 0; d <= MAX_WEIGHT; d++) {
    if (a + b + c + d === 0) continue;
    const w = [a, b, c, d], x = bench(w);
    checked++;
    assert.ok(x.entropy <= x.max + SAME);
    // Equal to the maximum exactly when every live outcome has the same weight.
    const live = w.filter((v) => v > 0);
    assert.equal(Math.abs(x.entropy - x.max) < SAME, live.every((v) => v === live[0]), w.join(','));
    assert.ok(x.inTurn >= x.entropy - SAME, `asking in turn beat the entropy at ${w}`);
    assert.ok(x.halving >= x.entropy - SAME);
    // Huffman's code is the best questioning strategy, and it too is never under the entropy and always under entropy + 1.
    if (live.length >= 2) {
      const total = live.reduce((s, v) => s + v, 0), best = huffmanCost(live) / total;
      assert.ok(best >= x.entropy - SAME && best < x.entropy + 1);
      assert.ok(best <= x.inTurn + SAME && best <= x.halving + SAME);
    }
    if (live.length === 4 && Math.abs(x.inTurn - x.entropy) < SAME) exact.push([...w].sort((p, q) => q - p).join(':'));
  }
  assert.equal(checked, 17 ** 4 - 1);
  // The mission's last step: with four live outcomes, asking in turn meets the entropy only at 1/2, 1/4, 1/8, 1/8,
  // which the boxes can hold as any whole multiple of 4:2:1:1.
  assert.deepEqual([...new Set(exact)].sort(), ['12:6:3:3', '16:8:4:4', '4:2:1:1', '8:4:2:2']);
});

test('the two questioning strategies cost what the lesson says', () => {
  assert.equal(inTurnQuestions([8, 4, 2, 2]), 1.75);
  assert.equal(inTurnQuestions([1, 1, 1, 1]), 2.25);
  assert.equal(inTurnQuestions([1, 1, 0, 0]), 1);
  assert.equal(inTurnQuestions([7, 0, 0, 0]), 0);
  // The order of the boxes does not matter: the likeliest is asked about first wherever it is.
  assert.equal(inTurnQuestions([2, 8, 2, 4]), 1.75);
  assert.deepEqual([1, 2, 3, 4, 5, 16].map(halvingQuestions), [0, 1, 2, 2, 3, 4]);
  assert.deepEqual([fraction(8, 16), fraction(2, 16), fraction(0, 16), fraction(5, 5), fraction(6, 9)], ['1/2', '1/8', '0', '1', '2/3']);
  const b = bench([8, 4, 2, 2]);
  assert.deepEqual(b.rows.map((r) => [r.shown, r.bits, r.share]), [['1/2', 1, 0.5], ['1/4', 2, 0.5], ['1/8', 3, 0.375], ['1/8', 3, 0.375]]);
  assert.equal(bench([3, 0, 1, 0]).rows[1].bits, null, 'an outcome that never happens has no surprise to show');
  for (const p of PRESETS) assert.doesNotThrow(() => bench(p.weights));
});

test('the guessing game: bits always add up to log2(16 / what is left), and halving always takes four questions', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const r = new GuessRound(seed);
    assert.ok(r.secret >= 1 && r.secret <= GAME_SIZE);
    let sum = 0;
    while (!r.found) { const a = r.ask(Math.floor((r.lo + r.hi - 1) / 2)); sum += a.bits; assert.equal(a.average, 1); assert.equal(a.bits, 1); }
    assert.equal(r.asked.length, 4);
    assert.equal(sum, 4);
    assert.equal(r.lo, r.secret);
  }
  // Every secret from 1 to 16 turns up, so the game is not secretly easier than it looks.
  assert.equal(new Set(Array.from({ length: 400 }, (_, i) => new GuessRound(i + 1).secret)).size, 16);
  // One at a time: from 1 to 15 questions, and the bits still add up to 4 at the end.
  const counts: number[] = [];
  for (let seed = 1; seed <= 400; seed++) {
    const r = new GuessRound(seed);
    let sum = 0;
    while (!r.found) sum += r.ask(r.lo).bits;
    near(sum, 4, 1e-9);
    assert.equal(r.asked.length, Math.min(r.secret, 15));
    counts.push(r.asked.length);
  }
  assert.deepEqual([Math.min(...counts), Math.max(...counts)], [1, 15]);
  // The exact average of one-at-a-time over the 16 secrets, as the lesson's code lab prints it.
  assert.equal(Array.from({ length: 16 }, (_, i) => Math.min(i + 1, 15)).reduce((a, b) => a + b, 0) / 16, 8.4375);
  // A first question "is it 1 or less?" is worth 0.337 bits on average: 4 bits if yes, 0.093 if no.
  const first = new GuessRound(1).ask(1);
  assert.equal(first.average.toFixed(3), '0.337');
  assert.equal(Math.log2(16).toFixed(0) + ' ' + Math.log2(16 / 15).toFixed(3), '4 0.093');
});

test('the game refuses questions whose answer is already known, and the seeded generator repeats', () => {
  const r = new GuessRound(3);
  assert.throws(() => r.ask(16), /ask about a number from 1 to 15/);
  assert.throws(() => r.ask(0), /ask about a number/);
  assert.throws(() => r.ask(2.5), /ask about a number/);
  r.ask(8);
  assert.throws(() => r.ask(r.hi), /ask about a number/);
  assert.equal(new GuessRound(3).secret, new GuessRound(3).secret);
  const a = rng(5), b = rng(5);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  const lab = new InfoLab();
  assert.throws(() => lab.setWeights([17, 1, 0, 0]), /up to 16/);
  assert.throws(() => lab.setWeights([1, 1, 0]), /has 4 outcomes/);
  assert.equal(sawExactFit(lab), false);
});

// ---- Huffman ----------------------------------------------------------------------------------

/** The cheapest total over every possible order of merging: an independent, exhaustive optimum. */
function bestByEveryOrder(weights: number[]): number {
  const memo = new Map<string, number>();
  const go = (w: number[]): number => {
    if (w.length === 1) return 0;
    const key = [...w].sort((a, b) => a - b).join(',');
    const seen = memo.get(key);
    if (seen !== undefined) return seen;
    let best = Infinity;
    for (let i = 0; i < w.length; i++) for (let j = i + 1; j < w.length; j++) {
      const rest = w.filter((_, k) => k !== i && k !== j);
      best = Math.min(best, w[i] + w[j] + go([...rest, w[i] + w[j]]));
    }
    memo.set(key, best);
    return best;
  };
  return go(weights);
}

test('Huffman\'s rule gives the smallest total over every possible way of merging, on 400 random alphabets', () => {
  const r = rng(21);
  for (let t = 0; t < 400; t++) {
    const n = 2 + Math.floor(r() * 6);
    const w = Array.from({ length: n }, () => 1 + Math.floor(r() * 20));
    assert.equal(huffmanCost(w), bestByEveryOrder(w), w.join(','));
  }
  assert.throws(() => huffmanCost([5]), /at least two different characters/);
});

test('the bench: the numbers the lesson quotes, and decoding gives back the text', () => {
  const b = new CodeBench('she sells sea shells');
  assert.deepEqual(counts(b.text).map((c) => `${c.symbol}${c.count}`), ['s6', 'e4', 'l4', ' 3', 'h2', 'a1']);
  const merged: number[] = [];
  while (!b.finished) merged.push(b.mergeLightest().weight);
  assert.deepEqual(merged, [3, 6, 8, 12, 20]);
  assert.equal(merged.reduce((a, c) => a + c, 0), 49);
  const s = b.summary();
  assert.deepEqual([s.characters, s.symbols, s.yours, s.best, s.fixed, s.bytes, s.floor.toFixed(1)], [20, 6, 49, 49, 60, 160, '48.2']);
  assert.ok(s.floor <= s.best && s.best < s.floor + s.characters);
  const codes = b.codes();
  // No code is the start of another, and the commoner a character the shorter (or equal) its code.
  for (const x of codes) for (const y of codes) if (x !== y) assert.ok(!y.bits.startsWith(x.bits), `${x.bits} starts ${y.bits}`);
  for (let i = 1; i < codes.length; i++) assert.ok(codes[i - 1].bits.length <= codes[i].bits.length);
  assert.equal(b.encoded().length, 49);
  assert.equal(decode(b.encoded(), b.forest[0]), 'she sells sea shells');
  // The other two texts.
  const flat = new CodeBench(TEXTS[1].text); while (!flat.finished) flat.mergeLightest();
  assert.deepEqual([flat.summary().yours, flat.summary().fixed, flat.summary().floor], [48, 48, 48]);
  const mostly = new CodeBench(TEXTS[2].text); while (!mostly.finished) mostly.mergeLightest();
  assert.deepEqual([mostly.summary().yours, mostly.summary().floor.toFixed(1)], [16, '5.4']);
  assert.deepEqual([fixedBits(2), fixedBits(6), fixedBits(8), fixedBits(9)], [1, 3, 3, 4]);
});

test('a careless order of merging gives a working code that is longer, and the bench says which pair was lightest', () => {
  const b = new CodeBench('she sells sea shells');
  // Merge left to right, heaviest first: s with e, then that with l, and so on.
  assert.equal(b.isLightestPair(0, 1), false);
  assert.equal(b.isLightestPair(4, 5), true);
  assert.equal(b.isLightestPair(5, 4), true);
  let last = b.merge(0, 1);
  for (const id of [2, 3, 4, 5]) last = b.merge(last.id, id);
  const s = b.summary();
  assert.ok(s.yours! > s.best, `${s.yours} should be worse than ${s.best}`);
  assert.equal(s.yours, 6 * 5 + 4 * 5 + 4 * 4 + 3 * 3 + 2 * 2 + 1 * 1);
  assert.equal(decode(b.encoded(), b.forest[0]), b.text, 'any tree is still a prefix code');
  b.undo();
  assert.equal(b.finished, false);
  b.reset();
  assert.equal(b.forest.length, 6);
  assert.throws(() => b.undo(), /nothing to undo/);
  assert.throws(() => b.merge(0, 0), /two different nodes/);
  assert.throws(() => b.merge(0, 99), /still on the bench/);
  assert.throws(() => b.codes(), /once everything is merged/);
});

test('round trip on 300 random texts, with any merge order', () => {
  const r = rng(9), alphabet = 'abcdefg .é😀';
  const letters = [...alphabet];
  for (let t = 0; t < 300; t++) {
    const len = 2 + Math.floor(r() * 40);
    let text = '';
    for (let i = 0; i < len; i++) text += letters[Math.floor(r() * letters.length)];
    if (new Set([...text]).size < 2) continue;
    const b = new CodeBench(text);
    while (!b.finished) { const i = Math.floor(r() * b.forest.length); let j = Math.floor(r() * (b.forest.length - 1)); if (j >= i) j++; b.merge(b.forest[i].id, b.forest[j].id); }
    const codes = new Map(b.codes().map((c) => [c.symbol, c.bits]));
    assert.equal(decode(encode(text, codes), b.forest[0]), text);
    assert.ok(b.summary().yours! >= b.summary().best);
    assert.equal(b.summary().characters, [...text].length);
  }
});

test('the bench refuses what it cannot show, and keeps the text it had', () => {
  const b = new CodeBench('abab');
  assert.throws(() => b.load('aaaa'), /at least two different characters/);
  assert.throws(() => b.load(''), /at least two different characters/);
  assert.throws(() => b.load('abcdefghijklmnop'.slice(0, MAX_SYMBOLS + 1)), /13 different characters, and the bench shows up to 12/);
  assert.throws(() => b.load('ab'.repeat(MAX_TEXT)), /keep the text to 60 characters/);
  assert.equal(b.text, 'abab');
  assert.throws(() => decode('2', b.forest[0]), /bits are 0 and 1/);
});

// ---- the squeezer and the counting argument -------------------------------------------------

test('the squeezer is reversible on every file of every length up to 14 bits, and no two files share an output', () => {
  const seen = new Set<string>();
  for (let len = 1; len <= 14; len++) for (let f = 0; f < 2 ** len; f++) {
    const file = f.toString(2).padStart(len, '0'), out = squeeze(file);
    assert.equal(unsqueeze(out), file);
    assert.ok(!seen.has(out), `${out} is the output of two files`);
    seen.add(out);
  }
  assert.equal(squeeze('000000000000'), '0000101');
  assert.equal(squeeze('010101010101').length, 37);
  assert.equal(squeeze('0000000'), '0111'); assert.equal(squeeze('00000000'), '0000001');
  assert.throws(() => squeeze(''), /at least one/);
  assert.throws(() => squeeze('012'), /0s and 1s/);
  assert.throws(() => unsqueeze('00'), /not something the squeezer wrote/);
});

test('the counting argument, by counting: at every length there is one fewer shorter file than files', () => {
  for (let n = 1; n <= 16; n++) {
    let shorter = 0;
    for (let len = 0; len < n; len++) shorter += 2 ** len;
    assert.equal(shorter, 2 ** n - 1);
    assert.equal(shorterFiles(n), shorter);
    for (let k = 1; k <= n; k++) {
      let room = 0;
      for (let len = 0; len <= n - k; len++) room += 2 ** len;
      assert.equal(filesSaving(n, k), room);
      assert.ok(room / 2 ** n < 1 / 2 ** (k - 1), 'fewer than one file in 2^(k-1) can be shortened by k bits');
    }
  }
  assert.deepEqual([shorterFiles(12), filesSaving(12, 1), filesSaving(12, 2), filesSaving(12, 4), filesSaving(12, 8)], [4095, 4095, 2047, 511, 31]);
});

test('the squeezer obeys the count at every length, and the tally the lesson quotes is the real one', () => {
  for (let n = 1; n <= 14; n++) {
    const t = squeezeAll(n);
    assert.equal(t.shorter + t.same + t.longer, 2 ** n);
    assert.ok(t.shorter <= shorterFiles(n));
    // It shortens some files only by lengthening others.
    if (t.shorter > 0) assert.ok(t.longer > 0);
    for (let k = 1; k <= n; k++) {
      let saved = 0;
      for (let f = 0; f < 2 ** n; f++) if (squeeze(f.toString(2).padStart(n, '0')).length <= n - k) saved++;
      assert.ok(saved <= filesSaving(n, k), `${saved} files of ${n} bits shortened by ${k}, and only ${filesSaving(n, k)} outputs exist`);
      if (n > 10) break;
    }
  }
  const t = squeezeAll(FILE_BITS);
  assert.deepEqual([t.files, t.shorter, t.same, t.longer, t.shortest, t.longest, t.averageOut.toFixed(1)], [4096, 98, 0, 3998, 7, 37, '20.6']);
  assert.throws(() => squeezeAll(17), /only up to 16 bits/);
});

test('the compression lab records only finished trees and real squeezes', () => {
  const lab = new CompressionLab();
  assert.throws(() => lab.squeeze('0101'), /type exactly 12 bits: you have 4/);
  assert.throws(() => lab.squeeze('01010101010x'), /0s and 1s only/);
  assert.equal(lab.squeezed.length, 0);
  assert.equal(lab.squeeze('000000000000'), '0000101');
  lab.mergeLightest(); lab.mergeLightest();
  assert.equal(lab.built.length, 0, 'an unfinished tree is not recorded');
  while (!lab.bench.finished) lab.mergeLightest();
  assert.deepEqual(lab.built, [{ text: 'she sells sea shells', yours: 49, best: 49 }]);
});

test('the bench says "up to" when the outcomes cannot be halved every time (review finding L2-11)', () => {
  // The page once printed "Halving the list of outcomes each time takes 2" with three outcomes. Three cannot be
  // halved: any first question splits them 1 against 2, so one outcome costs 1 question and the others 2, and the
  // average is under 2 for every weighting.
  assert.equal(halvingSentence(2), 'Halving the list of outcomes each time takes 1.');
  assert.equal(halvingSentence(4), 'Halving the list of outcomes each time takes 2.');
  assert.match(halvingSentence(3), /^Halving the list of outcomes each time takes up to 2: 3 outcomes can't be split into equal halves every time, so some are found sooner\.$/);
  for (const n of [5, 6, 7, 9, 15]) assert.match(halvingSentence(n), new RegExp(`takes up to ${halvingQuestions(n)}: ${n} outcomes`));
  for (const n of [8, 16]) assert.doesNotMatch(halvingSentence(n), /up to/);
  let settings = 0;
  for (let a = 1; a <= MAX_WEIGHT; a++) for (let b = 1; b <= MAX_WEIGHT; b++) for (let c = 1; c <= MAX_WEIGHT; c++) {
    const total = a + b + c;
    // Whichever outcome is asked about alone, the cost is 1 question for it and 2 for the other two.
    for (const alone of [a, b, c]) {
      const average = (alone * 1 + (total - alone) * 2) / total;
      assert.ok(average < 2 && average >= entropy([a, b, c]) - SAME);
    }
    assert.equal(bench([a, b, c, 0]).halving, 2, 'the figure itself is the most it can take');
    settings++;
  }
  assert.equal(settings, MAX_WEIGHT ** 3);
  // The component prints the sentence from the library, not a figure of its own.
  const page = readFileSync('src/components/SurpriseLab.astro', 'utf8');
  assert.match(page, /\$\{halvingSentence\(b\.live\)\}/);
  assert.doesNotMatch(page, /each time takes \$\{b\.halving\}/);
});
