// The page side of the shared-memory labs: one mount function, used by InterleaveLab.astro
// for all five lessons. Everything it shows comes from ShmLab; nothing is decided here.
//
// Elements are built once per loaded program and then only have their text and classes
// changed. Rebuilding them on each step would drop clicks in WebKit and lose keyboard focus.

import { el, mountMission } from '../ui.ts';
import { ShmLab, sample } from './shm-lab.ts';
import { SHM_MISSIONS } from './shm-missions.ts';
import { blocked, blockedText, type Action } from './shm-vm.ts';
import type { LabKind } from './shm-programs.ts';
import type { Outcome, Report } from './shm-explore.ts';

const plural = (n: number | bigint, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 || n === 1n ? one : many}`;

export function reportSummary(r: Report): string {
  if (!r.complete) return `Stopped after ${r.states.toLocaleString('en-GB')} states without reaching them all, so nothing below is the whole picture. Make the program smaller.`;
  const ends = `${plural(r.outcomes.length, 'different ending')}`;
  if (r.loops) return `Checked every state this program can reach: ${r.states.toLocaleString('en-GB')} of them, with ${ends}. A schedule can also go round a loop for as long as the scheduler keeps choosing that way, so the schedules can't be counted.`;
  return `Checked every schedule: ${plural(r.schedules!, 'schedule')}, passing through ${plural(r.states, 'different state')}, with ${ends}.`;
}
export function outcomeText(o: Outcome): string {
  if (o.kind === 'finished') return `Finishes with ${o.text}`;
  if (o.kind === 'deadlock') return `Gets stuck: ${o.detail}${o.text ? ` (${o.text})` : ''}`;
  return `Stopped by an error: ${o.detail}`;
}

export function mountShmLab(root: HTMLElement, kind: LabKind) {
  const q = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const lab = new ShmLab(kind);
  const mission = SHM_MISSIONS[kind];
  const refresh = mountMission(q('[data-mission-panel]'), mission, () => lab);
  const presetBox = q<HTMLSelectElement>('[data-preset]'), src = q<HTMLTextAreaElement>('[data-src]');
  const error = q('[data-error]'), note = q('[data-note]'), schedule = q('[data-schedule]'), threadsBox = q('[data-threads]');
  const sharedBody = q('[data-shared]'), results = q('[data-results]'), summary = q('[data-summary]'), sampleOut = q('[data-sample-out]');
  const seedBox = q<HTMLInputElement>('[data-seed]');

  for (const p of lab.presets) presetBox.append(el('option', { value: p.id }, p.label));
  const edited = el('option', { value: '', hidden: '' }, 'Your own version');
  presetBox.append(edited);

  type Card = { status: HTMLElement; lines: Map<number, HTMLElement>; locals: HTMLElement; buf: HTMLElement; step: HTMLButtonElement; flush: HTMLButtonElement };
  let cards: Card[] = [];
  let cells: (() => void)[] = [];

  const build = () => {
    const p = lab.program!;
    cards = p.threads.map((t, ti) => {
      const lines = new Map<number, HTMLElement>();
      const list = el('ol', { class: 'il-code' });
      const body = p.lines.slice(t.firstLine, t.lastLine).map((text, i) => ({ text, no: t.firstLine + 1 + i })).filter((l) => l.text.trim());
      const indent = Math.min(...body.map((l) => /^ */.exec(l.text)![0].length));
      for (const l of body) {
        const li = el('li', {}, el('code', {}, l.text.slice(indent).replace(/\s+$/, '')));
        lines.set(l.no, li);
        list.append(li);
      }
      const status = el('span', { class: 'il-status' });
      const locals = el('p', { class: 'il-locals' }), buf = el('p', { class: 'il-buf', hidden: '' });
      const step = el('button', { class: 'btn small primary', type: 'button', 'data-step': t.name }, `Step ${t.name}`);
      const flush = el('button', { class: 'btn small', type: 'button', 'data-flush': t.name, hidden: '' }, `${t.name}: oldest write to memory`);
      step.addEventListener('click', () => act({ t: ti, kind: 'step' }));
      flush.addEventListener('click', () => act({ t: ti, kind: 'flush' }));
      threadsBox.append(el('section', { class: 'il-thread', 'data-thread': t.name, 'aria-label': `Thread ${t.name}` },
        el('h4', {}, `Thread ${t.name}`), status, list, locals, buf, el('div', { class: 'controls' }, step, flush)));
      return { status, lines, locals, buf, step, flush };
    });
    cells = [];
    const row = (kindName: string, name: string, value: () => string) => {
      const td = el('td');
      sharedBody.append(el('tr', { 'data-row': name }, el('th', { scope: 'row' }, el('code', {}, name)), el('td', {}, kindName), td));
      cells.push(() => { td.textContent = value(); });
    };
    p.shared.forEach((v, i) => row(p.tso ? 'in memory' : 'shared variable', v.name, () => String(lab.state.shared[i])));
    p.locks.forEach((n, i) => row('lock', n, () => (lab.state.owner[i] < 0 ? 'free' : `held by ${p.threads[lab.state.owner[i]].name}`)));
    p.conds.forEach((n, i) => row('condition', n, () => (lab.state.sleepers[i].length ? `asleep on it: ${lab.state.sleepers[i].map((t) => p.threads[t].name).join(', ')}` : 'nobody asleep on it')));
    p.sems.forEach((s, i) => row('semaphore', s.name, () => String(lab.state.sems[i])));
    p.queues.forEach((qq, i) => row('queue', qq.name, () => `[${lab.state.queues[i].join(', ')}], ${lab.state.queues[i].length} of ${qq.cap}`));
  };

  const paint = () => {
    const p = lab.program!, s = lab.state, st = lab.status;
    cards.forEach((c, t) => {
      const th = s.threads[t], def = p.threads[t], b = blocked(p, s, t);
      const at = th.pc < def.code.length && (b.kind !== 'done') ? def.code[th.pc].line : -1;
      for (const [no, li] of c.lines) li.classList.toggle('next', no === at);
      const why = blockedText(p, s, t);
      c.status.textContent = s.crash ? (s.crash.thread === t ? 'stopped here by an error' : 'stopped') : why || (th.reacquire >= 0 ? 'awake: its next step takes the lock back' : 'ready');
      c.status.className = `il-status ${s.crash ? 'bad' : b.kind === 'ready' ? 'go' : b.kind === 'done' ? 'done' : 'wait'}`;
      const shown = def.locals.map((n, i) => ({ n, v: th.locals[i] })).filter((x) => !x.n.startsWith('$'));
      c.locals.textContent = shown.length ? `Its own variables: ${shown.map((x) => `${x.n} = ${x.v}`).join(', ')}` : 'No variables of its own.';
      c.buf.hidden = !p.tso;
      c.buf.textContent = th.buf.length ? `Store buffer, oldest first: ${th.buf.map(([x, v]) => `${p.shared[x].name} = ${v}`).join(', then ')}` : 'Store buffer: empty';
      const canStep = lab.can({ t, kind: 'step' });
      // aria-disabled, not disabled: a disabled button drops keyboard focus the moment a
      // thread finishes, and pressing a stuck thread's button is how a learner asks why.
      c.step.setAttribute('aria-disabled', String(!canStep));
      c.step.classList.toggle('il-off', !canStep);
      c.flush.hidden = !p.tso;
      const canFlush = lab.can({ t, kind: 'flush' });
      c.flush.setAttribute('aria-disabled', String(!canFlush));
      c.flush.classList.toggle('il-off', !canFlush);
    });
    for (const f of cells) f();
    const n = lab.trace.length;
    schedule.textContent = n ? `Schedule so far, ${plural(n, 'step')}: ${lab.scheduleText()}` : 'Schedule so far: nothing yet. Every thread is at its first line.';
    const ending = st === 'finished' ? ' Every thread has finished.' : st === 'deadlock' ? ' Nothing can move, and not every thread has finished: this is a deadlock.' : st === 'crashed' ? ' The program has stopped.' : '';
    note.textContent = (lab.note || 'Press a Step button to let that thread run its next line.') + ending;
    note.className = `il-note ${st === 'deadlock' || st === 'crashed' ? 'bad' : st === 'finished' ? 'good' : ''}`;
    refresh();
  };

  const act = (a: Action) => {
    if (!lab.can(a)) {
      const p = lab.program!, t = a.t, why = blockedText(p, lab.state, t);
      note.textContent = a.kind === 'flush' ? `${p.threads[t].name} has nothing in its store buffer.`
        : lab.state.crash ? 'The program has stopped. Use Back or Restart.'
        : `${p.threads[t].name} can't take a step: it is ${why}.`;
      return;
    }
    lab.step(a);
    paint();
  };

  const loaded = () => {
    threadsBox.replaceChildren(); sharedBody.replaceChildren(); results.replaceChildren();
    summary.textContent = 'Not checked yet. "Check every schedule" tries every order the steps can run in.';
    sampleOut.textContent = '';
    build();
    edited.hidden = lab.preset !== null;
    presetBox.value = lab.preset ?? '';
    paint();
  };
  const load = (text: string) => {
    if (!lab.load(text)) {
      error.hidden = false;
      error.textContent = `Line ${lab.error!.line}: ${lab.error!.message} The program above is unchanged.`;
      return;
    }
    error.hidden = true; error.textContent = '';
    loaded();
  };

  presetBox.addEventListener('change', () => {
    const p = lab.presets.find((x) => x.id === presetBox.value);
    if (!p) return;
    src.value = p.source;
    src.rows = Math.min(40, p.source.split('\n').length + 1);
    load(p.source);
  });
  q('[data-load]').addEventListener('click', () => load(src.value));
  q('[data-back]').addEventListener('click', () => { if (lab.undo()) paint(); else note.textContent = 'Already at the start.'; });
  q('[data-restart]').addEventListener('click', () => { lab.restart(); paint(); });
  const seed = () => { const n = Math.min(99999, Math.max(1, Math.floor(Number(seedBox.value)) || 1)); seedBox.value = String(n); return n; };
  q('[data-random]').addEventListener('click', () => {
    const n = seed();
    const r = lab.random(n);
    paint();
    note.textContent = `Seed ${n} chose this schedule. The same seed always chooses the same one. ${r.cutOff ? 'It was still going after 2,000 steps, so it was cut off.' : note.textContent}`;
  });
  q('[data-sample]').addEventListener('click', () => {
    const n = seed();
    const got = sample(lab.program!, 1000, n);
    sampleOut.textContent = `1,000 schedules chosen by seeds ${n.toLocaleString('en-GB')} to ${(n + 999).toLocaleString('en-GB')}: ${got.map((g) => `${g.text} in ${g.count.toLocaleString('en-GB')}`).join('; ')}. A sample can miss an ending that the full check finds.`;
  });
  q('[data-check]').addEventListener('click', () => {
    const r = lab.check();
    summary.textContent = reportSummary(r) + (lab.program!.conds.length ? ' Where a signal could wake more than one sleeper, the check tries each of them.' : '');
    results.replaceChildren(...r.outcomes.map((o, i) => {
      const go = el('button', { class: 'btn small', type: 'button', 'data-replay': String(i) }, 'Replay');
      go.addEventListener('click', () => {
        lab.replay(o.witness);
        paint();
        note.textContent = `Replayed one schedule that ends this way, ${plural(o.witness.length, 'step')} long. Press Back to walk through it backwards, one step at a time. ${note.textContent}`;
      });
      const count = o.schedules === null ? 'can\'t be counted' : `${plural(o.schedules, 'schedule')}`;
      return el('tr', { 'data-outcome': o.kind, class: o.kind === 'finished' ? '' : 'bad' }, el('td', {}, outcomeText(o)), el('td', {}, count), el('td', {}, go));
    }));
    refresh();
  });

  src.value = lab.source;
  src.rows = Math.min(40, lab.source.split('\n').length + 1);
  loaded();
  return lab;
}
