// The P-versus-NP lesson's lab: graph colouring, told as an exam timetable. Each dot is an exam,
// a line joins two exams that share a student, and a colour is a time slot. Two exams joined by a
// line must not get the same colour. (Not a map of regions: the third graph is not planar, so it
// could not be drawn as one, and the lesson would be wrong to call it a map.)
//
// Two jobs, kept visibly apart, because their difference is the lesson:
//   check(): given a colouring, look at each border once. Work = number of borders.
//   search(): given nothing, try colourings one after another. Work = up to k^n.
// search() is brute force on purpose. It is not the best known method, and the lesson
// says so; it is the method whose cost anyone can count.

export type Graph = {
  id: string;
  label: string;
  /** Exam names, one letter each. */
  names: string[];
  /** Lines (two exams with a student in common), as pairs of exam indexes. */
  edges: [number, number][];
  /** Where to draw each exam, in a 100 by 100 box. */
  at: [number, number][];
};

export const COLOURS = ['red', 'green', 'blue', 'yellow'] as const;

const ring = (n: number, r: number, cx = 50, cy = 50, turn = 0): [number, number][] =>
  Array.from({ length: n }, (_, i) => { const a = turn + (i / n) * 2 * Math.PI - Math.PI / 2; return [Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a))] as [number, number]; });
const letters = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));

/** One exam that clashes with six others, which clash in a ring. */
const SEVEN: Graph = {
  id: 'seven', label: '7 exams', names: letters(7),
  edges: [...Array.from({ length: 6 }, (_, i) => [0, i + 1] as [number, number]), ...Array.from({ length: 6 }, (_, i) => [i + 1, ((i + 1) % 6) + 1] as [number, number])],
  at: [[50, 50], ...ring(6, 40)],
};

/** Twelve exams in a ring, each clashing with the next two on either side. */
const TWELVE: Graph = {
  id: 'twelve', label: '12 exams', names: letters(12),
  edges: [...Array.from({ length: 12 }, (_, i) => [i, (i + 1) % 12] as [number, number]), ...Array.from({ length: 12 }, (_, i) => [i, (i + 2) % 12] as [number, number])],
  at: Array.from({ length: 12 }, (_, i) => ring(12, i % 2 === 0 ? 44 : 27)[i]),
};

/** The Grötzsch graph: an outer five-ring A to E, five inner exams F to J, and a centre K.
 *  It has no triangle, and three colours are still not enough (both checked by exhaustion in the tests). */
const GROTZSCH: Graph = {
  id: 'grotzsch', label: '11 exams, no three all clashing',
  names: letters(11),
  edges: [
    ...Array.from({ length: 5 }, (_, i) => [i, (i + 1) % 5] as [number, number]),
    ...Array.from({ length: 5 }, (_, i) => [5 + i, (i + 1) % 5] as [number, number]),
    ...Array.from({ length: 5 }, (_, i) => [5 + i, (i + 4) % 5] as [number, number]),
    ...Array.from({ length: 5 }, (_, i) => [10, 5 + i] as [number, number]),
  ],
  at: [...ring(5, 45), ...ring(5, 22), [50, 50]],
};

export const GRAPHS: Graph[] = [SEVEN, TWELVE, GROTZSCH];
export const graphById = (id: string): Graph => { const g = GRAPHS.find((x) => x.id === id); if (!g) throw new Error(`no timetable called ${id}`); return g; };

export type Check = {
  /** Lines looked at: every line, once. */
  looked: number;
  /** Lines whose two exams have the same colour. */
  clashes: [number, number][];
  /** Exams with no colour yet. */
  blank: number[];
  /** Every exam coloured and no line with one colour at both ends. */
  valid: boolean;
};

/** Checks a colouring. `colours[i]` is a colour index, or -1 for none. */
export function check(g: Graph, colours: number[]): Check {
  if (colours.length !== g.names.length) throw new Error(`${g.id} has ${g.names.length} exams, and ${colours.length} colours were given`);
  const clashes = g.edges.filter(([a, b]) => colours[a] >= 0 && colours[a] === colours[b]);
  const blank = colours.flatMap((c, i) => (c < 0 ? [i] : []));
  return { looked: g.edges.length, clashes, blank, valid: clashes.length === 0 && blank.length === 0 };
}

/** The most colourings the page will try in one go. Twelve exams in four colours (16,777,216) is over it, on purpose. */
export const SEARCH_LIMIT = 5_000_000;

export type Search = {
  k: number;
  /** k to the power n: every way to colour the exams. */
  total: number;
  /** How many colourings were checked before the first valid one turned up; `total` if none did. */
  triedBeforeFound: number;
  first: number[] | null;
  /** How many of the `total` are valid. */
  valid: number;
};

/** Tries every colouring in counting order: exam A's colour changes fastest. */
export function search(g: Graph, k: number): Search {
  const n = g.names.length;
  if (!Number.isInteger(k) || k < 1 || k > COLOURS.length) throw new Error(`${k} colours is not on offer`);
  const total = k ** n;
  if (total > SEARCH_LIMIT) throw new Error(`${total.toLocaleString('en-GB')} colourings is more than this page will try`);
  const c = new Array<number>(n).fill(0);
  let first: number[] | null = null, triedBeforeFound = total, valid = 0;
  for (let t = 0; t < total; t++) {
    let ok = true;
    for (const [a, b] of g.edges) if (c[a] === c[b]) { ok = false; break; }
    if (ok) { valid++; if (!first) { first = [...c]; triedBeforeFound = t + 1; } }
    for (let i = 0; i < n; i++) { if (++c[i] < k) break; c[i] = 0; }
  }
  return { k, total, triedBeforeFound, first, valid };
}

/** Backtracking: colour exams in order, and abandon a partial colouring the moment a line clashes.
 *  `tried` counts every colour placed, including those abandoned at once. Still exponential in the
 *  worst case; an independent route to the same yes/no answer as search(). */
export function backtrack(g: Graph, k: number): { found: number[] | null; tried: number } {
  const n = g.names.length, c = new Array<number>(n).fill(-1);
  const near: number[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of g.edges) { near[a].push(b); near[b].push(a); }
  let tried = 0;
  const go = (i: number): boolean => {
    if (i === n) return true;
    for (let col = 0; col < k; col++) {
      tried++;
      if (near[i].some((j) => c[j] === col)) continue;
      c[i] = col;
      if (go(i + 1)) return true;
      c[i] = -1;
    }
    return false;
  };
  return go(0) ? { found: [...c], tried } : { found: null, tried };
}

export const describe = (g: Graph, colours: number[]) => g.names.map((nm, i) => `${nm} ${colours[i] < 0 ? 'blank' : COLOURS[colours[i]]}`).join(', ');

/** What the learner has done. A timetable counts as "coloured by you" only when the valid colouring
 *  was reached by painting exams, so pressing the search button colours nothing. */
export class ColourLab {
  graph = 'seven';
  k = 3;
  colours: number[] = new Array(7).fill(-1);
  solved = new Set<string>();
  searches = new Map<string, Search>();

  private key() { return `${this.graph}/${this.k}`; }
  choose(graph: string) { const g = graphById(graph); this.graph = g.id; this.colours = new Array(g.names.length).fill(-1); }
  /** Changing the number of colours wipes any colour no longer on offer. */
  setColours(k: number) {
    if (k !== 3 && k !== 4) throw new Error(`${k} colours is not on offer`);
    this.k = k;
    this.colours = this.colours.map((c) => (c >= k ? -1 : c));
  }
  /** Paints one exam. Colour -1 clears it. */
  paint(region: number, colour: number): Check {
    const g = graphById(this.graph);
    if (!Number.isInteger(region) || region < 0 || region >= g.names.length) throw new Error(`there is no exam ${region}`);
    if (!Number.isInteger(colour) || colour < -1 || colour >= this.k) throw new Error(`colour ${colour} is not on offer`);
    this.colours[region] = colour;
    const r = check(g, this.colours);
    if (r.valid) this.solved.add(this.key());
    return r;
  }
  /** Next colour for an exam: blank, then each colour in turn, then blank again. */
  cycle(region: number): Check { const now = this.colours[region]; return this.paint(region, now + 1 >= this.k ? -1 : now + 1); }
  clear() { this.colours = this.colours.map(() => -1); }
  now(): Check { return check(graphById(this.graph), this.colours); }
  search(): Search { const s = search(graphById(this.graph), this.k); this.searches.set(this.key(), s); return s; }
}

export const colouredByHand = (l: ColourLab, graph: string, k: number) => l.solved.has(`${graph}/${k}`);
export const searched = (l: ColourLab, graph: string, k: number) => l.searches.has(`${graph}/${k}`);
/** Ran the full search where it finds nothing: every colouring checked, none valid. */
export const sawNoneValid = (l: ColourLab) => { const s = l.searches.get('grotzsch/3'); return !!s && s.valid === 0 && s.triedBeforeFound === s.total; };
