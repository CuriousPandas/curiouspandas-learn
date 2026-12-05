// Draws a small state machine as circles and arrows, for the Automaton Lab. The picture is
// an extra: the lab's table holds the same information as text, and the SVG's label says so.
// States sit on a circle, so no arrow between two of them can pass through a third.
//
// The drawing is rebuilt only when the machine's shape changes. Stepping through an input
// calls setActive(), which changes classes on elements that stay where they are.

export type DrawNode = { id: string; accept?: boolean; start?: boolean };
export type DrawEdge = { from: string; to: string; label: string };

const NS = 'http://www.w3.org/2000/svg';
const W = 340, H = 320, CX = W / 2, CY = H / 2, R = 22;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}

type P = { x: number; y: number };
const add = (a: P, b: P, k = 1): P => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const unit = (a: P, b: P): P => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; return { x: dx / l, y: dy / l }; };
const turn = (u: P, deg: number): P => { const t = (deg * Math.PI) / 180; return { x: u.x * Math.cos(t) - u.y * Math.sin(t), y: u.x * Math.sin(t) + u.y * Math.cos(t) }; };
const f = (n: number) => n.toFixed(1);

/** A filled triangle whose tip is at `tip`, pointing along `dir`. */
function head(tip: P, dir: P) {
  const back = add(tip, dir, -8), side: P = { x: -dir.y, y: dir.x };
  const a = add(back, side, 4), b = add(back, side, -4);
  return svg('path', { class: 'ad-head', d: `M${f(tip.x)} ${f(tip.y)}L${f(a.x)} ${f(a.y)}L${f(b.x)} ${f(b.y)}Z` });
}

export function drawMachine(root: SVGSVGElement, nodes: DrawNode[], edges: DrawEdge[], describe: string) {
  root.setAttribute('viewBox', `0 0 ${W} ${H}`);
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', describe);
  root.replaceChildren();
  const n = nodes.length;
  const ring = n === 1 ? 0 : n === 2 ? 70 : 88;
  const at = new Map<string, P>();
  const out = new Map<string, P>();
  nodes.forEach((node, i) => {
    const t = Math.PI + (2 * Math.PI * i) / n;
    const u: P = n === 1 ? { x: 0, y: -1 } : { x: Math.cos(t), y: Math.sin(t) };
    out.set(node.id, u);
    at.set(node.id, { x: CX + ring * (n === 1 ? 0 : u.x), y: CY + ring * (n === 1 ? 0 : u.y) });
  });

  // One arrow per pair of states, carrying every symbol that makes that move.
  const merged = new Map<string, DrawEdge>();
  for (const e of edges) {
    const k = `${e.from}\u0000${e.to}`;
    const had = merged.get(k);
    if (had) had.label += `, ${e.label}`; else merged.set(k, { ...e });
  }

  const lines = svg('g', {}), labels = svg('g', {});
  for (const e of merged.values()) {
    const a = at.get(e.from)!, b = at.get(e.to)!;
    if (e.from === e.to) {
      const u = out.get(e.from)!;
      const s = add(a, turn(u, -30), R), t = add(a, turn(u, 30), R + 1);
      const c1 = add(a, turn(u, -38), R + 44), c2 = add(a, turn(u, 38), R + 44);
      lines.append(svg('path', { class: 'ad-edge', d: `M${f(s.x)} ${f(s.y)}C${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(t.x)} ${f(t.y)}` }), head(t, unit(c2, t)));
      const l = add(a, u, R + 44);
      labels.append(svg('text', { class: 'ad-label', x: f(l.x), y: f(l.y) }, e.label));
      continue;
    }
    const d = unit(a, b), side: P = { x: -d.y, y: d.x };
    const both = merged.has(`${e.to}\u0000${e.from}`);
    const mid: P = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const c = add(mid, side, both ? 26 : 0);
    const s = add(a, unit(a, c), R), t = add(b, unit(b, c), R + 1);
    lines.append(svg('path', { class: 'ad-edge', d: `M${f(s.x)} ${f(s.y)}Q${f(c.x)} ${f(c.y)} ${f(t.x)} ${f(t.y)}` }), head(t, unit(c, t)));
    const l = add({ x: 0.25 * s.x + 0.5 * c.x + 0.25 * t.x, y: 0.25 * s.y + 0.5 * c.y + 0.25 * t.y }, side, 11);
    labels.append(svg('text', { class: 'ad-label', x: f(l.x), y: f(l.y) }, e.label));
  }

  const groups = new Map<string, SVGGElement>();
  const circles = svg('g', {});
  for (const node of nodes) {
    const p = at.get(node.id)!;
    const g = svg('g', { class: 'ad-node' });
    g.append(svg('circle', { cx: f(p.x), cy: f(p.y), r: R }));
    if (node.accept) g.append(svg('circle', { class: 'ad-inner', cx: f(p.x), cy: f(p.y), r: R - 4 }));
    g.append(svg('text', { x: f(p.x), y: f(p.y) }, node.id));
    if (node.start) {
      // Off to one side of straight out: straight out is where a state's loop to itself is drawn.
      const u = n === 1 ? { x: -1, y: 0 } : turn(out.get(node.id)!, -75);
      const tip = add(p, u, R + 2), from = add(p, u, R + 26);
      lines.append(svg('path', { class: 'ad-edge', d: `M${f(from.x)} ${f(from.y)}L${f(tip.x)} ${f(tip.y)}` }), head(tip, { x: -u.x, y: -u.y }));
    }
    groups.set(node.id, g);
    circles.append(g);
  }
  root.append(lines, circles, labels);
  return {
    /** Marks the states the machine is in now. Nothing is rebuilt. */
    setActive(ids: string[]) { for (const [id, g] of groups) g.classList.toggle('on', ids.includes(id)); },
  };
}
