# Handoff: concurrency-a (shared memory on one machine)

Branch `cs/concurrency-a`, from main `b97c446`. Five lessons, all finished:
`threads-and-races`, `locks`, `deadlock`, `producers-and-consumers`, `memory-ordering`.

## Broken, unverified or unsure: read this first

- **`tests/progress-ids.test.ts` fails on one test, as expected** ("every current id is in the
  shipped list"). I did not run `scripts/progress-ids.ts --write`. The 25 new ids are listed below.
- **Timings and thread counts quoted from real Python are one run on one machine and are not
  tested.** They were run in CPython 3.12.3 inside WSL2 (Ubuntu 24.04, kernel
  6.18.33.2-microsoft-standard-WSL2, 32 logical processors) on the site owner's PC. The lessons
  say "one Linux machine"; they do not say it was a WSL2 virtual machine. Tests only recompute
  the ratios from the numbers printed in the lesson.
- **The date "about 1971" for Dijkstra's EWD310** (deadlock opening) rests on OSTEP's citation
  key `[D71]`. The transcription I read carries no date.
- **OSTEP says of the dining philosophers "this is how Dijkstra himself solved the problem"**
  (one philosopher reaching in the other order). EWD310 solves it differently, with state
  variables. The lesson does not repeat OSTEP's claim. It presents fork ordering as "the same
  idea", unattributed.
- **Coffman, Elphick and Shoshani 1971, Lamport 1979, Hoare 1974, Lu et al. 2008 and Dijkstra's
  1964 banker's note were not opened.** Each is attributed in the text through the source that
  cites it (OSTEP or the x86-TSO paper), and none is in a `sources` list.
- **Leveson's own site (sunnyday.mit.edu) timed out.** The Therac-25 paper was read from a
  Columbia course copy, and that is the URL cited. An MIT course copy extracts as garbage text.
- **"Lock-free code is usually harder to get right than a lock"** (locks) and the backpressure
  paragraph (producers-and-consumers) are general statements with no source.
- **Happens-before list** (memory-ordering) is taken from Go's memory model only. I dropped a
  bullet about `join()` because the Go document gives goroutine exit no such guarantee and I had
  not opened the Java specification that does.
- **The lab's model of locks under store buffers is stronger than x86.** Every lock, unlock,
  semaphore, condition and queue operation empties the thread's buffer. Real x86 locks release
  with a plain write. The lesson says so in its "real world" callout and Go deeper.
- **Mission steps that ask for a repair accept more than the hinted answer**, on purpose, and
  this is tested: breaking hold-and-wait passes the transfer step; a lock round each write passes
  the fence step; compare-and-swap passes the "no lock" step; broadcast passes the queue step.
- Full `scripts/check-site.mjs` ran once, in Chromium only, on port 4451: 282 pages and 217
  scenarios, "All 499 checks passed", in about 38 minutes. WebKit and Firefox were run only on
  my five pages and six scenarios (11 checks each, all passed), not on the whole site.
- The build that the full check ran against predates one later source change: an unused export
  removed from `shm-explore.ts`. Nothing a page loads changed.

## What was built

One engine, five labs, one component.

| File | What it is |
|---|---|
| `src/lib/concurrency/shm-lang.ts` | Parser for the labs' small language. One line is one step; a line may touch shared memory once. |
| `src/lib/concurrency/shm-vm.ts` | Pure step function: locks, condition variables, semaphores, bounded queues, atomics, TSO store buffers. Seeded scheduler. |
| `src/lib/concurrency/shm-explore.ts` | Exhaustive search of the state graph: every ending, a shortest witness for each, schedule counts, loop detection. Plus a brute-force enumerator used only by tests. |
| `src/lib/concurrency/shm-programs.ts` | The presets for each lab. |
| `src/lib/concurrency/shm-lab.ts` | DOM-free lab state and event log, so tests play missions. |
| `src/lib/concurrency/shm-missions.ts` | Five missions and the judges for learner repairs. |
| `src/lib/concurrency/shm-ui.ts` | The one mount function. |
| `src/lib/concurrency/shm-cache.ts` | Hand-over count for the false-sharing sample. |
| `src/components/InterleaveLab.astro` | `<InterleaveLab lab="race|locks|deadlock|queue|order" />` |

Bounds, stated in the lessons instead of "proved": every preset has under 1,000 states and is
searched completely. The search stops at 150,000 states and then reports itself incomplete and
counts nothing. Language limits: 4 threads, 40 lines a thread, `repeat` up to 4, queue up to 4.

Ground truth for the explorer (`tests/concurrency-a-engine.test.ts`, 41 tests): multinomial
closed forms for the number of schedules; a brute-force walk of every schedule with no state
memory; for store buffers, a separate enumeration written from the definition that shares no
code (18/22/22/18 of 80); every witness replayed to the ending it is listed under.

## Per lesson

### threads-and-races
- Lab `race`. Presets: counter, two rounds each, a counter each, last ticket.
- Checked: 20 schedules, 18 end at 1, 2 end at 2; two rounds: 48,620 schedules, endings 2, 3, 4;
  lowest is 2 for 2, 3 and 4 rounds; 761 of 1,000 seeded runs from seed 1 lose an update.
- Mission `conc-race-lab`. Quizzes `conc-race-1..3`.
- Steps 1 and 2 require the learner's own stepping; a replayed or random run is refused (tested).

### locks
- Lab `locks`. Presets: counter, home-made flag lock, spin lock, compare-and-swap, same lock twice.
- Checked: locked counter 2 schedules, always 2, and 7 from 5; home-made lock can end at 1;
  spin lock always 2 with a loop; self-deadlock.
- Mission `conc-locks-lab`. Quizzes `conc-locks-1..3`.
- Refused and tested: a lock each, lock round the write only, forgotten unlock, the answer as a
  constant, a deleted thread, a declared-but-unused lock.

### deadlock
- Lab `deadlock`. Presets: two transfers, three philosophers, too polite (try-lock livelock).
- Checked: 6 schedules, 4 finish, 2 stuck after two steps; ordered: 3 schedules, none stuck;
  philosophers 234 schedules, 6 stuck; one reversed: 336, none stuck; polite: no deadlock, a
  loop, back in the state after step 2 at step 12.
- Mission `conc-deadlock-lab`. Quizzes `conc-deadlock-1..3`.
- Teaches the four conditions (OSTEP's wording), a deadlock the learner steps into, and lock
  ordering as the repair, which is what `safety-and-liveness` (writer c) builds on. Also livelock.

### producers-and-consumers
- Lab `queue`. Presets: one condition with `if`, three semaphores, two producers with two lines
  swapped, wait for a worker (semaphore at 0).
- Checked: `if`: 2,248 schedules, 296 pop from an empty queue; `while`: 4,552, 28 end with
  everyone asleep, no crash; two conditions 3,012 and broadcast 4,692, all finish, under every
  choice of which sleeper a signal wakes; one producer and one consumer with `if` is correct.
- Mission `conc-queue-lab`. Quizzes `conc-queue-1..3`.
- Uses the word deadlock with a link to the deadlock lesson, since it builds on `locks` only.
  `locks` defines the word where the self-deadlock appears.

### memory-ordering
- Lab `order`. Presets: store buffering with direct memory and with TSO, two-flag lock, publish.
- Checked: 3 outcomes direct, 4 with buffers (80 schedules); fence in both threads: 3; in one: 4;
  two-flag lock sound direct and broken under TSO; publish never fails under TSO.
- Also a `CodeLab` sample (false-sharing hand-overs: 7 and 0), run in the page's Python and in
  real Python, held to `shm-cache.ts` and to `2n - 1`.
- Mission `conc-order-lab`. Quizzes `conc-order-1..3`.

## New progress ids (25)

- lessons: `concurrency/threads-and-races`, `concurrency/locks`, `concurrency/deadlock`,
  `concurrency/producers-and-consumers`, `concurrency/memory-ordering`
- missions: `conc-race-lab`, `conc-locks-lab`, `conc-deadlock-lab`, `conc-queue-lab`, `conc-order-lab`
- quizzes: `conc-race-1`, `-2`, `-3`; `conc-locks-1`, `-2`, `-3`; `conc-deadlock-1`, `-2`, `-3`;
  `conc-queue-1`, `-2`, `-3`; `conc-order-1`, `-2`, `-3`

## Sources

All fetched with curl and read as text; quotations were checked against the fetched text.

| Source | Status | Supports |
|---|---|---|
| Leveson and Turner, Therac-25 (Columbia course copy) | opened and read | six accidents and dates; engineers could not reproduce; editing speed; 8 seconds; the race-condition summary; "single cause" caution; hardware interlocks; "cryptic"; the cursor quotation |
| OSTEP ch. 26 threads-intro | opened and read | thread, race condition, critical section, mutual exclusion; Dijkstra coined "virtually all" |
| OSTEP ch. 28 locks | opened and read | test-and-set code figure, xchg, spin-lock fairness quote, two-phase locks, coarse and fine, priority inheritance |
| OSTEP ch. 30 condition variables | opened and read | bounded buffer, hint, Mesa and Hoare, "always use while loops", broadcast warning, spurious wake-ups, one producer and one consumer works |
| OSTEP ch. 31 semaphores | opened and read | POSIX names, value 0 to wait for a child, Zemaphore, "much trickier proposition" |
| OSTEP ch. 32 bugs | opened and read | the four conditions verbatim, lock ordering, livelock and random delay, banker, 105 bugs of which 31 deadlocks |
| Python 3.12 threading docs | opened and read | GIL sentence, RLock, the `while` rule for Condition, semaphore history |
| Python 3.12 library FAQ | opened and read | `i = i + 1` not atomic; "When in doubt, use a mutex!"; fine-grained locking "at least 30% slower" |
| Python 3.12 queue docs | opened and read | "all the required locking semantics"; "block if necessary" |
| Go memory model | opened and read | data race definition, DRF-SC sentence, "Don't be clever.", synchronisation rules |
| Go race detector | opened and read | "only finds races that happen at runtime" |
| Reeves, What really happened on Mars | opened and read | the whole Pathfinder account and its quotations |
| Jones, What really happened on Mars Rover Pathfinder | opened and read | landing date, "a few days into the mission" |
| Dijkstra EWD310 (transcription) | opened and read | philosophers, spaghetti, "must be rejected", "deadly embrace" |
| PostgreSQL 17 explicit locking | opened and read | detection and abort; consistent order advice |
| Sewell et al., x86-TSO (authors' copy) | opened and read | the SB quotation, store buffers, the 1999 Linux thread (reference 1), the model's rules, fences, the spinlock argument, other processor families |
| Double-Checked Locking declaration | opened and read | writes "done or perceived out of order"; volatile since Java 5 |
| Linux kernel docs, false sharing | opened and read | definition, "reload the whole cache line", 64 bytes, "Separate hot global data" |
| Lampson and Redell, Mesa | could not open (the URL I tried served a different paper) | not cited; Mesa semantics attributed to OSTEP |
| Dijkstra EWD123 | fetched, not used | not cited |
| PEP 703 | fetched, not used | not cited |

## Cut

- The Northeast blackout race and PEP 703: not needed once Therac-25 and Pathfinder were in.
- A priority-inversion lab. The engine has no priorities or time. The lesson says so.
- A wait-for graph drawing. The lab gives the arrows in words in each thread's status line.
- Weaker memory models (ARM, POWER) and compiler reordering are described, not simulated.

## Files outside my own

- `src/data/tracks.ts`: five `'soon'` to `'ready'`, nothing else.
- `scripts/check-site.mjs`: one block of 6 scenarios at the end, before `await browser.close();`,
  opened by `// ---- concurrency: shared memory on one machine (writer concurrency-a)`.
- `tests/helpers/concurrency-a.ts`: new, shared by my three test files.
- `src/lib/missions.ts`: not touched. Missions are found by the collector as exported `Mission`
  objects under `src/lib`.
- `node_modules` in the worktree is a junction to the main checkout's. Remove with
  `cmd /c rmdir node_modules`, never through it.
