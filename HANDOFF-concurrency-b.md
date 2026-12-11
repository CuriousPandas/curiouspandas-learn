# Handoff: writer concurrency-b

Branch `cs/concurrency-b`, from main b97c446. Four lessons of the `concurrency` trail, all
finished: `async-and-event-loops`, `message-passing`, `speedup`, `map-reduce`.

## Broken, unverified or needing the merger

- **Dead link until writer a merges.** `async-and-event-loops` and `message-passing` link in
  their text to `/learn/concurrency/threads-and-races/`, which does not exist in this
  worktree (three lessons name it in `builds_on`). The full `scripts/check-site.mjs` run
  (Chromium, 281 pages, 215 scenarios, all scenarios passing) ended with exactly these 2
  problems: "links to /learn/concurrency/threads-and-races/, which is not a page". `tests/concurrency-b-lessons.test.ts` allows exactly that one awaited link.
- **`tests/tool-paths.test.ts` fails here for the same reason**: "builds_on
  concurrency/threads-and-races, which does not exist", three times. It should pass once
  writer a's lesson is merged; if it does not, that is a real fault.
- **`tests/progress-ids.test.ts` fails on "every current id is in the shipped list"**, as
  expected: the ids below are not in `tests/progress-ids.json`. Not run:
  `scripts/progress-ids.ts --write`.
- **Local Python is 3.11.9, not 3.12.** Every code lab printed the same in the site's Python
  and in real 3.11. Nothing in them is version-sensitive that I know of, but 3.12 was not run.
- **The speedup lesson's opening table is one measurement** (Python 3.11.9, Windows, 32
  logical CPUs, machine busy with the other writers' work): 6.76 s, 7.13 s, 2.51 s, each the
  fastest of three; a second whole run gave 7.53, 9.51, 2.41. The lesson says so. No test can
  check those timings; tests check only the arithmetic done on them and that the program runs.
- **Unsourced terminology**: "actor model" (message-passing, Go deeper) is named without a
  source that uses the word; the Erlang pages cited describe the mechanism only. "linear
  speedup", "at most once / at least once", "idempotent", "rendezvous" are likewise standard
  terms defined in the lesson's own words.
- **Quotes from PDFs** were read from extracted text. The MapReduce PDF drops "fi" ligatures
  ("nish" for "finish"); I restored them. Line-break hyphens in the Waldo and Amdahl PDFs were
  joined. The Hoare scan's OCR has errors ("buffeting"), so only clean sentences are quoted.
- **axe** ran on each page's initial state only (as the site check does), light and dark.
  States reached by driving the labs were looked at in screenshots, not run through axe.
- `computer/many-small-brains` already teaches Amdahl's formula and Gustafson with a lab.
  `speedup` does not repeat it: it teaches work and span, links there, and adds the
  Universal Scalability Law and measurement. A reviewer may still find overlap.
- `.site-check/cb-inner.mjs` (gitignored, not committed) is the inner-loop browser script.

## Files

- Lessons: `src/content/lessons/concurrency/{async-and-event-loops,message-passing,speedup,map-reduce}.mdx`
- Logic: `src/lib/concurrency/{evloop,msg,par-graph,par-mapreduce,b-missions}.ts`
- Components: `src/components/{EventLoopLab,MessageLab,CoreLab,MapReduceLab}.astro`
- Styles: `src/styles/concurrency-b.css` (everything under `.cb`)
- Tests: `tests/concurrency-b-{evloop,msg,speedup,mapreduce,missions,lessons}.test.ts`
- Shared files touched: `src/data/tracks.ts` (four `soon` to `ready`), `scripts/check-site.mjs`
  (one block at the end, marked `writer concurrency-b`, four scenarios). `src/lib/missions.ts`
  is untouched: missions are collected from `src/lib/**` automatically.

## Progress ids added

- lessons: `concurrency/async-and-event-loops`, `concurrency/message-passing`,
  `concurrency/speedup`, `concurrency/map-reduce`
- quizzes: `conc-evloop-1..3`, `conc-msg-1..3`, `conc-speedup-1..3`, `conc-mapreduce-1..3`
- missions: `conc-event-loop`, `conc-message-lab`, `conc-speedup-lab`, `conc-mapreduce-lab`

## Each lesson: lab, ground truth, sources

### async-and-event-loops (FPL-Parallel, FPL-Event-Driven)

Lab `EventLoopLab` / `evloop.ts`: one thread on a made-up clock, blocking or event loop, three
scenarios. Ground truth: a second simulator in the test that advances 1 ms at a time (all 18
lab settings and 400 seeded random task sets agree on finish times and the counter);
`everyOrder` tries every order of turns for the counter claim ({1,2} with an await between
read and write, {2} without). The reference caught nothing in the lab; one bug was in the
reference itself (a zero-length wait made to idle 1 ms) and is commented there.
Real runs quoted: the JS sample (Node 24.22.2) and both asyncio samples (Python 3.11.9); the
test runs all three for real and compares output exactly.

| Source | Status | Claim |
|---|---|---|
| kegel.com/c10k.html | opened and read | the opening quotes, $1200 machine, "Serve one client with each server thread", stack cost, 512 threads, select/poll/kqueue/epoll, the two Go-deeper quotes |
| MDN Execution model | opened and read | run-to-completion quote; tasks and microtasks quote |
| nodejs.org dont-block-the-event-loop | opened and read | "fair treatment of clients", "partitioning or offloading", file-descriptor quotes, Event Loop and Worker Pool |
| docs.python.org asyncio-dev | opened and read | "Blocking (CPU-bound) code should not be called directly..." |
| docs.python.org asyncio-task | opened and read | supports the use of `asyncio.run`, `gather`, `sleep`; no quotation |

Unsure: "whose copyright line starts in 1999" is all I claim about the C10K page's date.

### message-passing (PDC-Communication, FPL-Parallel)

Lab `MessageLab` / `msg.ts`: the learner is the network (deliver, lose, time out). Ground
truth: `explore` walks every move sequence; the test recounts get/set as 20 plain
interleavings (18 lose an update) and model-checks the payment on a state of counts, sharing
no code. Bounds, stated in the lesson: one payment, at most 3 sends, deliver/delay/reorder/
lose, no duplication, a bank that never forgets. Establishes for `logical-clocks`: processes
share nothing; messages can be delayed, reordered or lost; channels; RPC; how a remote call
differs; a timeout means "no answer yet".
Real run quoted: the `queue.Queue` sample printed 400000 (test runs it).

| Source | Status | Claim |
|---|---|---|
| Hoare 1978 (cs.cmu.edu PDF) | opened and read | 1978; two quotes in the main text, one in Go deeper |
| go.dev/doc/effective_go | opened and read | slogan, channel code sample, blocking quotes, "can be taken too far" |
| erlang.org conc_prog | opened and read | "process"/"thread" definition |
| erlang.org ref_man_processes | opened and read | asynchronous signals, message queue |
| docs.python.org queue | opened and read | "implements all the required locking semantics" |
| Birrell and Nelson 1984 (umich PDF) | opened and read | RPC description, stubs, "precisely once" / "not told which" |
| Waldo et al. 1994 (gatech PDF) | opened and read | the four differences, orders of magnitude, pointers, partial failure quotes |
| RFC 9293 | opened and read | "reliable, in-order, byte-stream service", duplicate detection |
| docs.stripe.com idempotent_requests | opened and read | three quotes |
| scholar.harvard.edu waldo-94.pdf | could not open (503) | not cited; the gatech copy is |
| go.dev/blog/codelab-share | opened and read | not cited (repeats Effective Go) |

### speedup (PDC-Evaluation, PDC-Algorithms, SF-Evaluation)

Lab `CoreLab` / `par-graph.ts`: 15 additions as a chain, four blocks or a tree, optional
5-step setup, 1 to 16 cores. Ground truth: a breadth-first search of every schedule; the
lab's schedule equals the true shortest for all 42 settings, and on 300 random graphs sits
between max(work/p, span) and work/p + span. USL and Amdahl checked against each other and
against the multicore lesson's table.

| Source | Status | Claim |
|---|---|---|
| docs.python.org glossary | opened and read | GIL quotes |
| PEP 703 | opened and read | optional build without the GIL, Python 3.13 |
| Blelloch CACM 1996, node1 and node3 | opened and read | work and depth definitions, 16 numbers, Brent, 1000 to 1020 cycles, blocks |
| Amdahl 1967 reprint | opened and read | 40%, sequential, five to seven times |
| perfdynamics.com USL | opened and read | formula, contention, coherency, retrograde, peak formula |
| docs.python.org timeit | opened and read | two quotes |
| docs.python.org profile | opened and read | two quotes |

Unsure: Blelloch's page shows Brent's bound as an image, so the inequality in the lesson is
the one this lab's tests check, attributed to Brent only through Blelloch's words. The
equations on that page were not readable as text.
Cut: the Karp-Flatt metric by name (could not open the paper; the algebra stays, unnamed).

### map-reduce (PDC-Algorithms)

Lab `MapReduceLab` / `par-mapreduce.ts`: six lines, word count and average temperature, map,
combine, shuffle, reduce, kill a worker. Ground truth: a count made in the test; both jobs
equal it for all 4,096 dealings of the lines to up to four map tasks x 3 reducer counts x 2
sound combiners; the average-of-averages combiner matches an independent mean-of-means on
every dealing; every single crash and every pair of crashes at every step for four settings.

| Source | Status | Claim |
|---|---|---|
| Dean and Ghemawat OSDI 2004 PDF | opened and read | every quote and figure: 80 machines, pseudo-code, hash(key) mod R, pings, local disk, re-execution, 891 s, 200 of 1746, 933 s, combiner, stragglers, 44%, master failure |
| Hadoop MapReduce Tutorial | opened and read | combiner quote |
| Zaharia et al. NSDI 2012 PDF | opened and read | two quotes |
| Blelloch node1 | opened and read | figure caption |

Unsure: "10 billion records of 100 bytes" is the paper's 10^10; the PDF text prints it "1010".
