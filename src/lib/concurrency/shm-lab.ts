// What a shared-memory lab holds, with no DOM in it, so tests can play a mission the way a
// learner would. The log records what was actually done (which schedule was stepped, which
// program was checked and what the check found), and the missions read only that.

import { parse, type Program } from './shm-lang.ts';
import { actions, apply, blocked, initial, key, observedText, runSeeded, sameAction, status, stuckText, type Action, type State, type Status } from './shm-vm.ts';
import { explore, type Report } from './shm-explore.ts';
import { LABS, type LabKind, type Preset } from './shm-programs.ts';

export type LabEvent =
  /** A run reached its end. `manual` is true when the learner chose every step of it. */
  | { k: 'end'; source: string; preset: string | null; program: Program; status: Exclude<Status, 'running'>; values: string; detail: string; manual: boolean; trace: Action[] }
  /** Seen while stepping: a thread stuck behind a lock, or the program back in a state it was in before. */
  | { k: 'moment'; what: 'blocked' | 'revisit'; source: string; preset: string | null; program: Program }
  | { k: 'check'; source: string; preset: string | null; program: Program; report: Report };

const norm = (s: string) => s.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').trim();

export class ShmLab {
  readonly kind: LabKind;
  readonly presets: readonly Preset[];
  source = '';
  preset: string | null = null;
  program: Program | null = null;
  error: { line: number; message: string } | null = null;
  /** states[0] is the start; states[n] is after n steps. */
  states: State[] = [];
  trace: Action[] = [];
  notes: string[] = [];
  manual = true;
  /** The last check of the program now loaded, or null. Cleared by loading anything. */
  report: Report | null = null;
  log: LabEvent[] = [];

  constructor(kind: LabKind) {
    this.kind = kind;
    this.presets = LABS[kind];
    this.load(this.presets[0].source);
  }

  /** Parses and loads. On an error the old program stays, so the lab never shows a half state. */
  load(source: string): boolean {
    const r = parse(source);
    if (!r.ok) { this.error = { line: r.line, message: r.message }; return false; }
    this.error = null;
    this.source = source;
    this.program = r.program;
    // A preset the learner has only re-indented or re-typed is still that preset.
    this.preset = this.presets.find((p) => norm(p.source) === norm(source))?.id ?? null;
    this.report = null;
    this.restart();
    return true;
  }
  loadPreset(id: string) {
    const p = this.presets.find((x) => x.id === id);
    if (!p) throw new Error(`no preset ${id} in the ${this.kind} lab`);
    this.load(p.source);
  }

  get state(): State { return this.states[this.states.length - 1]; }
  get status(): Status { return status(this.program!, this.state); }
  get note(): string { return this.notes[this.notes.length - 1] ?? ''; }
  moves(): Action[] { return actions(this.program!, this.state); }
  can(a: Action): boolean { return this.moves().some((m) => sameAction(m, a)); }

  restart() {
    this.states = [initial(this.program!)];
    this.trace = [];
    this.notes = [];
    this.manual = true;
  }

  private push(a: Action) {
    const r = apply(this.program!, this.state, a);
    this.states.push(r.state);
    this.trace.push(a);
    this.notes.push(r.note);
  }
  private ended() {
    const st = this.status;
    if (st === 'running') return;
    const p = this.program!, s = this.state;
    this.log.push({ k: 'end', source: this.source, preset: this.preset, program: p, status: st, values: observedText(p, s), detail: st === 'deadlock' ? stuckText(p, s) : st === 'crashed' ? s.crash!.message : '', manual: this.manual, trace: this.trace.slice() });
  }

  /** One step the learner chose. */
  step(a: Action) {
    if (!this.program || !this.can(a)) return false;
    const p = this.program;
    this.push(a);
    const s = this.state, here = key(s);
    const meta = { source: this.source, preset: this.preset, program: p };
    if (this.manual && p.threads.some((_, t) => { const b = blocked(p, s, t); return (b.kind === 'lock' || b.kind === 'woken') && b.holder !== t; })) this.log.push({ k: 'moment', what: 'blocked', ...meta });
    if (this.states.slice(0, -1).some((old) => key(old) === here)) {
      if (this.manual) this.log.push({ k: 'moment', what: 'revisit', ...meta });
      this.notes[this.notes.length - 1] += ' The program is now in exactly a state it was in earlier in this run: it went round a loop and nothing got done.';
    }
    this.ended();
    return true;
  }
  undo() {
    if (this.trace.length === 0) return false;
    this.states.pop(); this.trace.pop(); this.notes.pop();
    if (this.trace.length === 0) this.manual = true;
    return true;
  }
  /** Runs a given schedule from the start. Not the learner's own stepping, and recorded as such. */
  replay(trace: Action[]) {
    this.restart();
    this.manual = false;
    for (const a of trace) this.push(a);
    this.ended();
  }
  /** A whole run chosen by a seeded generator. The same seed always gives the same run. */
  random(seed: number): { cutOff: boolean } {
    const r = runSeeded(this.program!, seed);
    this.restart();
    this.manual = false;
    for (const a of r.trace) this.push(a);
    this.ended();
    return { cutOff: r.cutOff };
  }
  check(): Report {
    this.report = explore(this.program!);
    this.log.push({ k: 'check', source: this.source, preset: this.preset, program: this.program!, report: this.report });
    return this.report;
  }
  /** Schedule so far, as thread names. A flush is written with a ~ after the name. */
  scheduleText(): string {
    const p = this.program!;
    return this.trace.map((a) => p.threads[a.t].name + (a.kind === 'flush' ? '~' : '')).join(' ');
  }
}

/** How many of `runs` seeded schedules end each way: what testing by running it a lot would see. */
export function sample(p: Program, runs: number, firstSeed = 1): { text: string; count: number }[] {
  const tally = new Map<string, number>();
  for (let i = 0; i < runs; i++) {
    const r = runSeeded(p, firstSeed + i);
    const st = r.cutOff ? 'running' : status(p, r.state);
    const text = st === 'finished' ? observedText(p, r.state) : st === 'deadlock' ? 'stuck' : st === 'crashed' ? 'stopped by an error' : 'still going after 2,000 steps';
    tally.set(text, (tally.get(text) ?? 0) + 1);
  }
  return [...tally].map(([text, count]) => ({ text, count })).sort((a, b) => b.count - a.count || (a.text < b.text ? -1 : 1));
}
