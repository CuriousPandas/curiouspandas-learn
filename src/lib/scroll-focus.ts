// Makes every box that scrolls reachable from the keyboard.
//
// A wide table, a long code sample or a lab's log gets `overflow: auto` so the page
// itself never scrolls sideways. On a phone-width screen that turns them into scroll
// areas, and a scroll area with nothing focusable inside cannot be scrolled without a
// pointer in Safari: Tab skips it, so the columns off the right edge cannot be read.
// The site shipped 29 of these on 21 pages (15 of them plain Markdown tables), and the
// site check never saw one because it ran its accessibility pass at desktop width only,
// where the same tables fit.
//
// Done here and not in markup because whether a box scrolls depends on the screen: the
// same table fits at 1280px and scrolls at 375px. A tabindex on every table would add a
// dead Tab stop to each one that fits.

const MARK = 'data-scroll-focus';
// What already lets a keyboard into the box. A disabled control or tabindex="-1" does not.
const REACHABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [contenteditable], [tabindex]:not([tabindex="-1"])';

function scrolls(e: HTMLElement): boolean {
  const x = e.scrollWidth > e.clientWidth + 1, y = e.scrollHeight > e.clientHeight + 1;
  // Content larger than its box is the cheap test and is false for nearly everything;
  // only then ask for the computed style, which says whether the box lets you scroll to it.
  if (!x && !y) return false;
  const s = getComputedStyle(e);
  return (x && /auto|scroll/.test(s.overflowX)) || (y && /auto|scroll/.test(s.overflowY));
}

/** Gives tabindex="0" to each scrolling box in `root` that has no other way in, and takes back any it gave that no longer need it. Returns how many it holds. */
export function markScrollers(root: ParentNode): number {
  let held = 0;
  // Innermost first: a scrolling box inside another becomes the outer one's way in.
  for (const e of [...root.querySelectorAll<HTMLElement>('*')].reverse()) {
    const ours = e.hasAttribute(MARK);
    // Never touch a tabindex someone else set, 0 or -1: it was a decision.
    if (!ours && (e.hasAttribute('tabindex') || e.matches(REACHABLE))) continue;
    const want = scrolls(e) && !e.querySelector(REACHABLE);
    if (want) held++;
    if (want && !ours) { e.setAttribute('tabindex', '0'); e.setAttribute(MARK, ''); }
    if (!want && ours) { e.removeAttribute('tabindex'); e.removeAttribute(MARK); }
  }
  return held;
}

/** Keeps `root` marked as the screen is resized and as labs fill their logs. */
export function watchScrollers(root: HTMLElement) {
  let pending = 0;
  const soon = () => { clearTimeout(pending); pending = window.setTimeout(() => markScrollers(root), 150); };
  markScrollers(root);
  // Labs start empty and grow: a log that fits on load scrolls after ten commands.
  // tabindex is deliberately not in the attribute list, or our own write would loop.
  new MutationObserver(soon).observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class', 'open'] });
  addEventListener('resize', soon);
  // Web fonts change every width after the first pass has run.
  document.fonts?.ready.then(soon);
}
