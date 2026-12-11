// The small language the shared-memory labs run. It exists so that one LINE is one STEP:
// the thing a scheduler can put another thread's step before or after. That is why a line
// may touch shared memory at most once. `counter = counter + 1` is refused, because a real
// CPU reads, adds and writes in separate steps, and a language that let it through as one
// line would hide the race the first lesson is about.
//
// Nothing here is executed as JavaScript. The text is parsed into a list of instructions
// and shm-vm.ts interprets them (tests/sandbox.test.ts would fail an eval).

export type Cmp = '==' | '!=' | '<' | '<=' | '>' | '>=';
export type Operand =
  | { k: 'const'; v: number }
  | { k: 'local'; i: number }
  | { k: 'shared'; i: number }
  | { k: 'len'; q: number };
export type Cond = { a: Operand; cmp: Cmp; b: Operand; text: string };
export type Dst = { k: 'local' | 'shared'; i: number };

export type Instr = { line: number } & (
  | { op: 'assign'; dst: Dst; a: Operand; bop?: '+' | '-' | '*'; b?: Operand }
  | { op: 'atomic_add'; x: number; by: Operand }
  | { op: 'tas'; dst: number; x: number }
  | { op: 'cas'; dst: number; x: number; old: Operand; nw: Operand }
  | { op: 'trylock'; dst: number; m: number }
  | { op: 'lock'; m: number }
  | { op: 'unlock'; m: number }
  | { op: 'wait'; c: number; m: number }
  | { op: 'signal'; c: number }
  | { op: 'broadcast'; c: number }
  | { op: 'semwait'; s: number }
  | { op: 'sempost'; s: number }
  | { op: 'push'; q: number; v: Operand }
  | { op: 'pop'; dst: number; q: number }
  | { op: 'fence' }
  | { op: 'assert'; cond: Cond }
  // `kind` only changes the words used to describe the step.
  | { op: 'branch'; cond: Cond; to: number; kind: 'if' | 'while' }
  | { op: 'repeat'; ctr: number; n: number; to: number }
  // Never a step of its own: the VM follows it at once (see settle in shm-vm.ts).
  | { op: 'jump'; to: number }
);

export type ThreadDef = { name: string; code: Instr[]; locals: string[]; firstLine: number; lastLine: number };
export type Program = {
  source: string;
  lines: string[];
  tso: boolean;
  shared: { name: string; init: number }[];
  locks: string[];
  conds: string[];
  sems: { name: string; init: number }[];
  queues: { name: string; cap: number }[];
  /** Locals whose final values are part of an outcome, as [thread, local] pairs. */
  watch: { thread: number; local: number; name: string }[];
  threads: ThreadDef[];
};
export type ParseResult = { ok: true; program: Program } | { ok: false; line: number; message: string };

// Small on purpose. The exhaustive check visits every reachable state, and each of these
// multiplies how many there are.
export const LIMITS = { threads: 4, steps: 40, repeat: 4, queue: 4, value: 1_000_000 };

class Problem extends Error {
  line: number;
  constructor(line: number, message: string) { super(message); this.line = line; }
}

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED = new Set(['shared', 'lock', 'cond', 'semaphore', 'queue', 'memory', 'watch', 'thread', 'if', 'while', 'repeat', 'assert', 'unlock', 'wait', 'signal', 'broadcast', 'sem_wait', 'sem_post', 'push', 'pop', 'len', 'fence', 'atomic_add', 'test_and_set', 'compare_and_swap', 'try_lock']);

type Line = { no: number; indent: number; text: string };

export function parse(source: string): ParseResult {
  try { return { ok: true, program: build(source) }; }
  catch (e) {
    if (e instanceof Problem) return { ok: false, line: e.line, message: e.message };
    throw e;
  }
}

function build(source: string): Program {
  const raw = source.replace(/\r\n?/g, '\n').split('\n');
  const lines: Line[] = [];
  raw.forEach((full, i) => {
    const hash = full.indexOf('#');
    const body = (hash >= 0 ? full.slice(0, hash) : full).replace(/\s+$/, '');
    if (!body.trim()) return;
    const lead = /^[ \t]*/.exec(body)![0];
    if (lead.includes('\t')) throw new Problem(i + 1, 'Indent with spaces, not tabs.');
    lines.push({ no: i + 1, indent: lead.length, text: body.trim() });
  });

  const p: Program = { source, lines: raw, tso: false, shared: [], locks: [], conds: [], sems: [], queues: [], watch: [], threads: [] };
  const kindOf = (name: string): string | null =>
    p.shared.some((v) => v.name === name) ? 'a shared variable'
      : p.locks.includes(name) ? 'a lock'
      : p.conds.includes(name) ? 'a condition variable'
      : p.sems.some((s) => s.name === name) ? 'a semaphore'
      : p.queues.some((q) => q.name === name) ? 'a queue'
      : null;
  const fresh = (name: string, no: number) => {
    if (!NAME.test(name)) throw new Problem(no, `"${name}" is not a name. Use letters, digits and _, starting with a letter.`);
    if (RESERVED.has(name)) throw new Problem(no, `"${name}" is a word of this language, so it cannot be a name.`);
    const k = kindOf(name);
    if (k) throw new Problem(no, `"${name}" is already ${k}.`);
    return name;
  };
  const int = (text: string, no: number) => {
    if (!/^-?\d+$/.test(text)) throw new Problem(no, `"${text}" is not a whole number.`);
    const v = Number(text);
    if (Math.abs(v) > LIMITS.value) throw new Problem(no, `Numbers here stay between -${LIMITS.value} and ${LIMITS.value}.`);
    return v;
  };
  const watchNames: { name: string; no: number }[] = [];

  let i = 0;
  // Declarations and threads, both at the left margin.
  while (i < lines.length) {
    const l = lines[i];
    if (l.indent !== 0) throw new Problem(l.no, 'This line is indented, but it is not inside a thread. Start a thread with a line like "thread A:".');
    let m: RegExpExecArray | null;
    if ((m = /^thread\s+(\S+?)\s*:$/.exec(l.text))) {
      if (p.threads.length >= LIMITS.threads) throw new Problem(l.no, `At most ${LIMITS.threads} threads: every extra thread multiplies the number of schedules.`);
      const name = fresh(m[1], l.no);
      if (p.threads.some((t) => t.name === name)) throw new Problem(l.no, `There is already a thread called ${name}.`);
      let j = i + 1;
      while (j < lines.length && lines[j].indent > 0) j++;
      if (j === i + 1) throw new Problem(l.no, `Thread ${name} has no steps. Indent its lines under it.`);
      p.threads.push(thread(p, name, l.no, lines.slice(i + 1, j), kindOf));
      i = j;
      continue;
    }
    if (p.threads.length) throw new Problem(l.no, 'Declarations go at the top, before the first thread. Did you mean to indent this line?');
    if ((m = /^shared\s+(\S+)\s*=\s*(\S+)$/.exec(l.text))) p.shared.push({ name: fresh(m[1], l.no), init: int(m[2], l.no) });
    else if ((m = /^lock\s+(.+)$/.exec(l.text))) for (const n of m[1].split(',')) p.locks.push(fresh(n.trim(), l.no));
    else if ((m = /^cond\s+(.+)$/.exec(l.text))) for (const n of m[1].split(',')) p.conds.push(fresh(n.trim(), l.no));
    else if ((m = /^semaphore\s+(\S+)\s*=\s*(\S+)$/.exec(l.text))) {
      const init = int(m[2], l.no);
      if (init < 0) throw new Problem(l.no, 'A semaphore starts at 0 or more.');
      p.sems.push({ name: fresh(m[1], l.no), init });
    } else if ((m = /^queue\s+([^\s[]+)\s*\[\s*(\S+)\s*\]$/.exec(l.text))) {
      const cap = int(m[2], l.no);
      if (cap < 1 || cap > LIMITS.queue) throw new Problem(l.no, `A queue here holds between 1 and ${LIMITS.queue} items.`);
      p.queues.push({ name: fresh(m[1], l.no), cap });
    } else if ((m = /^memory\s+(\S+)$/.exec(l.text))) {
      if (m[1] !== 'tso' && m[1] !== 'direct') throw new Problem(l.no, 'Write "memory tso" for store buffers, or "memory direct" for writes that land at once.');
      p.tso = m[1] === 'tso';
    } else if ((m = /^watch\s+(.+)$/.exec(l.text))) for (const n of m[1].split(',')) watchNames.push({ name: n.trim(), no: l.no });
    else throw new Problem(l.no, `I can't read "${l.text}". At the top, a line declares something: "shared counter = 0", "lock m", "cond c", "semaphore s = 1", "queue q[2]", or starts a thread: "thread A:".`);
    i++;
  }
  if (!p.threads.length) throw new Problem(Math.max(1, raw.length), 'There are no threads. Start one with a line like "thread A:".');
  for (const w of watchNames) {
    const found = p.threads.flatMap((t, ti) => { const li = t.locals.indexOf(w.name); return li >= 0 ? [{ thread: ti, local: li, name: w.name }] : []; });
    if (!found.length) throw new Problem(w.no, `"watch ${w.name}": no thread has a local variable called ${w.name}.`);
    p.watch.push(...found);
  }
  return p;
}

function thread(p: Program, name: string, headNo: number, body: Line[], kindOf: (n: string) => string | null): ThreadDef {
  const code: Instr[] = [];
  const locals: string[] = [];
  const assigned = new Set<string>();
  const firstRead = new Map<string, number>();
  let hidden = 0;

  const idx = (list: { name: string }[] | string[], n: string) => list.findIndex((x) => (typeof x === 'string' ? x : x.name) === n);
  const local = (n: string, no: number, write: boolean) => {
    if (!NAME.test(n)) throw new Problem(no, `"${n}" is not a name or a whole number.`);
    if (RESERVED.has(n)) throw new Problem(no, `"${n}" is a word of this language, so it cannot be used as a value here.`);
    const k = kindOf(n);
    if (k) throw new Problem(no, `"${n}" is ${k}, not a number you can use here.`);
    let at = locals.indexOf(n);
    if (at < 0) { locals.push(n); at = locals.length - 1; }
    if (write) assigned.add(n); else if (!firstRead.has(n)) firstRead.set(n, no);
    return at;
  };
  const need = (list: { name: string }[] | string[], n: string, what: string, no: number) => {
    const at = idx(list, n.trim());
    if (at < 0) throw new Problem(no, `"${n.trim()}" is not ${what}. Declare it at the top first.`);
    return at;
  };
  const operand = (text: string, no: number): Operand => {
    const t = text.trim();
    if (/^-?\d+$/.test(t)) {
      const v = Number(t);
      if (Math.abs(v) > LIMITS.value) throw new Problem(no, `Numbers here stay between -${LIMITS.value} and ${LIMITS.value}.`);
      return { k: 'const', v };
    }
    const len = /^len\(\s*(\S+?)\s*\)$/.exec(t);
    if (len) return { k: 'len', q: need(p.queues, len[1], 'a queue', no) };
    const s = idx(p.shared, t);
    if (s >= 0) return { k: 'shared', i: s };
    return { k: 'local', i: local(t, no, false) };
  };
  const touches = (o: Operand) => (o.k === 'shared' || o.k === 'len' ? 1 : 0);
  const sharedName = (o: Operand) => (o.k === 'shared' ? p.shared[o.i].name : o.k === 'len' ? `len(${p.queues[o.q].name})` : '');
  const once = (no: number, reads: Operand[], write?: string) => {
    const n = reads.reduce((a, o) => a + touches(o), 0) + (write ? 1 : 0);
    if (n <= 1) return;
    const parts = [...reads.filter((o) => touches(o)).map((o) => `reads ${sharedName(o)}`), ...(write ? [`writes ${write}`] : [])];
    throw new Problem(no, `This line touches shared memory ${n} times (${parts.join(', ')}). One line here is one step that nothing can interrupt, and a real CPU can't do that much in one such step. Split it up with a local variable, for example "tmp = counter" then "tmp = tmp + 1" then "counter = tmp".`);
  };
  const cond = (text: string, no: number): Cond => {
    const m = /^(.+?)\s*(==|!=|<=|>=|<|>)\s*(.+)$/.exec(text.trim());
    if (!m) throw new Problem(no, `"${text.trim()}" is not a comparison. Write one like "len(q) == 0" or "tries < 3".`);
    const a = operand(m[1], no), b = operand(m[3], no);
    once(no, [a, b]);
    return { a, cmp: m[2] as Cmp, b, text: `${m[1].trim()} ${m[2]} ${m[3].trim()}` };
  };
  const args = (text: string, n: number, call: string, no: number) => {
    const parts = text.split(',').map((x) => x.trim());
    if (parts.length !== n || parts.some((x) => !x)) throw new Problem(no, `${call} takes ${n} value${n === 1 ? '' : 's'} in its brackets.`);
    return parts;
  };

  const block = (from: number, indent: number): number => {
    let i = from;
    while (i < body.length && body[i].indent >= indent) {
      const l = body[i];
      if (l.indent > indent) throw new Problem(l.no, 'This line is indented further than the one above it, and that line does not start a block.');
      if (code.length >= LIMITS.steps) throw new Problem(l.no, `A thread here has at most ${LIMITS.steps} lines.`);
      const line = l.no;
      let m: RegExpExecArray | null;
      if ((m = /^(if|while)\s+(.+?)\s*:$/.exec(l.text)) || (m = /^(repeat)\s+(\S+)\s*:$/.exec(l.text))) {
        const inner = body[i + 1];
        if (!inner || inner.indent <= indent) throw new Problem(line, `"${m[1]}" needs at least one indented line under it.`);
        const head = code.length;
        if (m[1] === 'repeat') {
          if (!/^\d+$/.test(m[2])) throw new Problem(line, '"repeat" takes a whole number, as in "repeat 2:".');
          const n = Number(m[2]);
          if (n < 1 || n > LIMITS.repeat) throw new Problem(line, `"repeat" goes from 1 to ${LIMITS.repeat} here. More rounds would make more schedules than this page can check.`);
          // A counter the learner never sees. The name can't clash: "$" is not allowed in a name.
          locals.push(`$round${++hidden}`);
          code.push({ op: 'repeat', ctr: locals.length - 1, n, to: -1, line });
        } else code.push({ op: 'branch', cond: cond(m[2], line), to: -1, kind: m[1] as 'if' | 'while', line });
        i = block(i + 1, inner.indent);
        if (m[1] !== 'if') code.push({ op: 'jump', to: head, line });
        (code[head] as { to: number }).to = code.length;
        continue;
      }
      if (/:$/.test(l.text)) throw new Problem(line, `I can't read "${l.text}". A block starts with "if ...:", "while ...:" or "repeat 2:".`);
      if ((m = /^assert\s+(.+)$/.exec(l.text))) code.push({ op: 'assert', cond: cond(m[1], line), line });
      else if ((m = /^(\w+)\(\s*(.*?)\s*\)$/.exec(l.text))) {
        const [, call, inside] = m;
        if (call === 'lock' || call === 'unlock') code.push({ op: call, m: need(p.locks, args(inside, 1, `${call}()`, line)[0], 'a lock', line), line });
        else if (call === 'wait') { const [c, mm] = args(inside, 2, 'wait()', line); code.push({ op: 'wait', c: need(p.conds, c, 'a condition variable', line), m: need(p.locks, mm, 'a lock', line), line }); }
        else if (call === 'signal' || call === 'broadcast') code.push({ op: call, c: need(p.conds, args(inside, 1, `${call}()`, line)[0], 'a condition variable', line), line });
        else if (call === 'sem_wait' || call === 'sem_post') code.push({ op: call === 'sem_wait' ? 'semwait' : 'sempost', s: need(p.sems, args(inside, 1, `${call}()`, line)[0], 'a semaphore', line), line });
        else if (call === 'push') { const [q, v] = args(inside, 2, 'push()', line); const val = operand(v, line); once(line, [val], `the queue ${q}`); code.push({ op: 'push', q: need(p.queues, q, 'a queue', line), v: val, line }); }
        else if (call === 'atomic_add') { const [x, by] = args(inside, 2, 'atomic_add()', line); const val = operand(by, line); once(line, [val], x); code.push({ op: 'atomic_add', x: need(p.shared, x, 'a shared variable', line), by: val, line }); }
        else if (call === 'fence') { if (inside) throw new Problem(line, 'fence() takes nothing in its brackets.'); code.push({ op: 'fence', line }); }
        else if (['pop', 'test_and_set', 'compare_and_swap', 'try_lock'].includes(call)) throw new Problem(line, `${call}() gives back a value, so put it in a local variable: "got = ${call}(...)".`);
        else throw new Problem(line, `There is no "${call}()" here. The calls are lock, unlock, wait, signal, broadcast, sem_wait, sem_post, push, atomic_add and fence.`);
      } else if ((m = /^(\S+)\s*=\s*(.+)$/.exec(l.text)) && !/^[=<>!]/.test(m[2])) {
        const target = m[1], rhs = m[2].trim();
        const s = idx(p.shared, target);
        const k = s < 0 ? kindOf(target) : null;
        if (k) throw new Problem(line, `"${target}" is ${k}. Only variables can be given a value.`);
        const call = /^(\w+)\(\s*(.*?)\s*\)$/.exec(rhs);
        if (call && call[1] !== 'len') {
          if (s >= 0) throw new Problem(line, `Put the result of ${call[1]}() in a local variable, not in shared ${target}: that would be two touches of shared memory in one step.`);
          if (call[1] === 'pop') { const q = need(p.queues, args(call[2], 1, 'pop()', line)[0], 'a queue', line); code.push({ op: 'pop', dst: local(target, line, true), q, line }); }
          else if (call[1] === 'test_and_set') { const x = need(p.shared, args(call[2], 1, 'test_and_set()', line)[0], 'a shared variable', line); code.push({ op: 'tas', dst: local(target, line, true), x, line }); }
          else if (call[1] === 'try_lock') { const mm = need(p.locks, args(call[2], 1, 'try_lock()', line)[0], 'a lock', line); code.push({ op: 'trylock', dst: local(target, line, true), m: mm, line }); }
          else if (call[1] === 'compare_and_swap') {
            const [x, old, nw] = args(call[2], 3, 'compare_and_swap()', line);
            const o = operand(old, line), n = operand(nw, line);
            once(line, [o, n], x);
            code.push({ op: 'cas', dst: local(target, line, true), x: need(p.shared, x, 'a shared variable', line), old: o, nw: n, line });
          } else throw new Problem(line, `There is no "${call[1]}()" that gives back a value. Those are pop, len, test_and_set, compare_and_swap and try_lock.`);
        } else {
          const two = /^(.+?)\s+([+\-*])\s+(.+)$/.exec(rhs);
          const a = operand(two ? two[1] : rhs, line);
          const b = two ? operand(two[3], line) : undefined;
          once(line, b ? [a, b] : [a], s >= 0 ? target : undefined);
          const dst: Dst = s >= 0 ? { k: 'shared', i: s } : { k: 'local', i: local(target, line, true) };
          code.push(two ? { op: 'assign', dst, a, bop: two[2] as '+' | '-' | '*', b, line } : { op: 'assign', dst, a, line });
        }
      } else throw new Problem(line, `I can't read "${l.text}". A step looks like "tmp = counter", "counter = tmp", "tmp = tmp + 1", "lock(m)" or "unlock(m)".`);
      i++;
    }
    return i;
  };

  const end = block(0, body[0].indent);
  if (end < body.length) throw new Problem(body[end].no, 'This line is indented less than the first line of its thread, but more than "thread". Line the steps up.');
  for (const [n, no] of firstRead) if (!assigned.has(n)) throw new Problem(no, `"${n}" has no value: it is not a shared variable, and thread ${name} never gives it one. Declare it with "shared ${n} = 0" at the top, or check the spelling.`);
  return { name, code, locals, firstLine: headNo, lastLine: body[body.length - 1].no };
}

/** True if any thread uses this kind of instruction. */
export const uses = (p: Program, ...ops: Instr['op'][]) => p.threads.some((t) => t.code.some((c) => ops.includes(c.op)));
