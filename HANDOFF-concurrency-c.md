# Handoff: writer concurrency-c (many machines trying to agree)

Branch `cs/concurrency-c`, from main `b97c446`. Four lessons, all finished and marked `ready`:
`logical-clocks`, `consistency-and-partitions`, `consensus`, `safety-and-liveness`.

## Broken, unverified or skipped: read this first

- **Two links are dead in this worktree and will be live after the merge.** `logical-clocks`
  links to `/learn/concurrency/message-passing/` (writer b) and `safety-and-liveness` links to
  `/learn/concurrency/deadlock/` (writer a). Both are also the lessons' `builds_on`. The full
  `check-site` run in this worktree reports them as broken links; nothing else should.
- **`tests/progress-ids.test.ts` fails** on "every current id is in the shipped list", as the
  brief expects. I did not run `--write`. New ids are listed at the end.
- **The consensus search is a bounded search, not a proof**, and the lesson says so in those
  words. Its bounds are in the table below. Two larger searches are behind `CONC_C_DEEP=1` and
  do not run in `npm test`: I ran each once (numbers below). The second needs
  `--max-old-space-size=8000`; I ran it at that size through a scratch script before the test
  existed, and I have **not** run the gated test itself end to end.
- **The five-acceptor search in `npm test` leaves one thing out**: proposers are never told
  their proposal was accepted (`learn: false`). That is sound for "only one value is chosen"
  (a proposer that never learns it is done never stops, so there are more runs, not fewer) but
  it does not exercise the third safety requirement, "never learns a value was chosen unless it
  was", at five acceptors. The three-acceptor searches do. The lesson's Go deeper says this.
- **`tests/tool-paths.test.ts` fails in this worktree** for the same reason as the two links:
  it reports that `logical-clocks` builds on `message-passing` and `safety-and-liveness` on
  `deadlock`, "which does not exist". It should pass once the three branches are together.
- **Chromium only.** The full `check-site` was run once, in Chromium. Not run in WebKit or Firefox.
- **The last three small edits were made after the full `check-site` run** (tabindex on the
  scrolling logs, a table in `safety-and-liveness` turned into a list, one "the last lesson"
  reworded). After them I rebuilt and reran only my eight scenarios (all pass) and an axe pass on
  my four pages after driving each lab, at 1280 px light and dark and at 375 px (no findings).
  The full run was not repeated.
- **CS2023 topics on these rows that the lessons do not teach.** DM-Distributed: sharding,
  distributed query processing, the distributed transaction model, shared memory/disk/nothing
  (the coverage map already plans `data-internals/sharding` for these). PDC-Programs: actors,
  SIMD, safe publication, Byzantine faults are named as out of scope, not taught.
  PDC-Coordination: barriers, futures, lock-free constructions. SF-Reliability: redundant
  encoding (ECC, RAID), journaling. PDC-Evaluation: TLA as a specification language is named
  once (□ and ◇ only); `craft/model-checking` is planned for it.
- **Peterson's algorithm is modelled with an atomic wait test.** His paper says the test "is
  not evaluated atomically". The lesson's "real" callout says so. The lab's verdict that it is
  safe and live is for the atomic model only.
- **Year of the Gilbert and Lynch paper (2002)** is not on the PDF I read. I took it from the
  reference list of Vogels's article, which I did open.
- Things a reviewer may want to weigh: the Partition Lab's requests never overlap (said in the
  lab, the callout and the debrief; the three fixed histories carry the overlapping cases); the
  "nearest copy" design syncs copies only when the cut changes, which is a simplification of
  anti-entropy; "weak fairness" is the fairness the liveness check assumes, and under it the
  "check the lock" protocol is reported as able to starve a process (true, and explained in
  Go deeper, but it surprises people who expect strong fairness).

## Results (this worktree, 2026-12-11)

- `npm test`: 2,154 tests, 2,151 pass, 2 fail, 1 skipped. The two failures are
  `progress-ids` (new ids, expected) and `tool-paths` (the two `builds_on` targets other
  writers are writing). The skip is my `CONC_C_DEEP` test. The three Python-differential
  failures the brief mentions did not appear. My four files alone: 40 tests, 39 pass, 1 skipped.
- `npm run check`: 0 errors, 0 warnings, 2 hints (both in files that are not mine).
- `npm run build`: 280 pages.
- `CHECK_PORT=4453 node scripts/check-site.mjs` (Chromium, about 45 minutes): 281 pages, 219
  scenarios, 2 problems, both the dead links named above. No a11y, overflow, console or
  request failures on my pages.
- An axe finding I fixed that the full check cannot see, because it runs axe at desktop width:
  at 375 px a five-column table in `safety-and-liveness` became a scrolling region with nothing
  focusable in it (serious, `scrollable-region-focusable`). It is a list now. Other lessons on
  the site with wide tables probably have the same finding at phone width; I did not look.

## Files

Mine alone:

- `src/content/lessons/concurrency/{logical-clocks,consistency-and-partitions,consensus,safety-and-liveness}.mdx`
- `src/lib/concurrency/dist-clocks.ts`, `dist-register.ts`, `dist-paxos.ts`, `dist-props.ts`, `dist-missions.ts`
- `src/components/LogicalClockLab.astro`, `PartitionLab.astro`, `ConsensusLab.astro`, `SafeLiveLab.astro`
- `src/styles/concurrency-c.css` (prefix `.dc`)
- `tests/concurrency-c-clocks.test.ts`, `-register.test.ts`, `-paxos.test.ts`, `-props.test.ts`

Shared, touched as the brief allows:

- `src/data/tracks.ts`: `'soon'` to `'ready'` on my four lines only.
- `scripts/check-site.mjs`: one block at the end of the scenario list, opened by
  `// ---- concurrency: many machines trying to agree (writer concurrency-c)`. Eight scenarios
  (each lab at desktop width and again at 375 px with an overflow check after driving).

Not touched: `tests/progress-ids.json`, `cs2023-coverage.json`, `expeditions.ts`, `missions.ts`
(my missions are found by the collector in `src/lib/concurrency/dist-missions.ts`), workflows,
`package.json`. `node_modules` in the worktree is a junction to the main checkout's; remove it
with `cmd /c rmdir`, never by deleting through it.

## Lesson by lesson: the lab and its ground truth

### logical-clocks

Lab: `LogicalClockLab`. Three processes; the learner makes local events, sends, and delivers
in-flight messages in any order. Shows Lamport time and vector per event, and compares any two.

Ground truth: "happened before" is never computed from a clock. The lab finds it by search over
the run's arrows; the test finds it again by Warshall closure over arrows it derives itself.
`tests/concurrency-c-clocks.test.ts` enumerates **every run of up to 5 actions** (118,222 runs,
2,273,520 ordered pairs of events) and checks: Lamport's Clock Condition; the total order
extends happened-before and never ties; Mattern's Theorem 10 (a → b iff V(a) < V(b), concurrent
iff incomparable) and Theorem 11; and that the converse of the Clock Condition fails, first at
3 actions. Counts are pinned.

Mission `conc-logical-clocks` (6 steps). Wrong routes tested: sending without delivering; a
delivery of only one kind; "reordering" to two different receivers; comparing two events on one
process; a concurrent pair with equal Lamport times.

### consistency-and-partitions

Lab: `PartitionLab`. One value on three nodes, two designs (answer from the nearest copy with
last-writer-wins; answer only with a majority), a cut the learner controls, a history with a
linearizability verdict, a "lost write" report, and three fixed overlapping histories to judge.

Ground truth: the linearizability checker is written twice (search with memo, and brute force
over all orders and all subsets of unanswered writes) and the two are compared on **all
1,164,744 histories of up to 3 operations over 6 instants** plus 20,000 seeded histories of 4.
Then **every sequence of up to 5 lab actions** (111,111) in both designs: majority is always
linearizable and refuses exactly the requests sent to a cut-off node; nearest never refuses,
first breaks linearizability at 3 actions and first loses a write at 4; mended, copies converge.

Mission `conc-partition` (6 steps). Wrong routes tested: reading on the majority side; mending
with a write on one side only; reading at a node that already has the value; answering "any old
value is a violation" and "both reads overlap so both are fine".

### consensus

Lab: `ConsensusLab`. Five acceptors, two proposers, single-decree Paxos as in "Paxos Made
Simple". The learner delivers messages, stops acceptors, can switch off either rule (proposer
adopts the highest accepted value; acceptor keeps its promise), replay a disagreeing run under
Paxos's rules, and press "Try every order".

Ground truth: `search()` in `dist-paxos.ts` is a breadth-first search of every reachable state.
A message once sent stays deliverable for ever, which covers delay, reordering, duplication and
loss. Searches in `npm test`, each finding **no** state with two chosen values, a value nobody
proposed, or a proposer that believes an unchosen value chosen:

| Bound | States | Steps | Depth |
|---|---|---|---|
| A. 3 acceptors, 2 proposers, 1 proposal number each, every state distinct | 31,329 | 101,361 | 22 |
| A. same, acceptor-renamings merged (what the page runs) | 5,489 | 17,884 | 22 |
| B. A plus explicit "this machine stops" steps for every acceptor and proposer | 171,344 | 706,528 | 27 |
| C. 3 acceptors, X may use 2 numbers, Y 1 | 216,213 | 709,411 | 31 |
| D. 5 acceptors, 2 proposers, 1 number each, proposers never told (`learn: false`) | 25,686 | 99,050 | 28 |

With either rule off, the same search finds two chosen values in 14 steps (20 at five
acceptors); the run is replayed and checked. Gated by `CONC_C_DEEP=1`, run once each: 5
acceptors with nothing left out, 851,820 states, 4,569,939 steps; 3 acceptors with 2 numbers
each (`learn: false`), 1,389,661 states, 3,747,415 steps. No violation in either.

Not searched: more proposal numbers or machines than stated; restart with or without memory;
Byzantine behaviour; any liveness property (the duel is constructed, for 1 to 8 rounds, not searched).

Mission `conc-consensus` (7 steps). Wrong routes tested: getting X chosen with the rule still
on; searching only with both rules on; a one-sided "duel"; one acceptor stopped where two are
asked for; starting a round with three stopped without playing it out.

### safety-and-liveness

Lab: `SafeLiveLab`. Two processes, five protocols (none; check-then-take; flags and wait;
flags and back off; Peterson as printed in his 1981 paper), stepped by the learner. Detects both
inside, deadlock, and a fair loop in which nobody gets in. "Check every state" reports mutual
exclusion and deadlock (shortest run) and starvation under weak fairness (a lasso).

Ground truth: `tests/concurrency-c-props.test.ts` re-derives every verdict with code that shares
nothing with the lab's search: all runs of up to 16 steps without state memory for the two
safety checks (shortest bad run must match), and all closed walks of up to 12 steps from every
reached state for the liveness check (a fair loop that keeps a process out exists exactly when
the lab reports one). Reachable states: 4, 13, 8, 15, 20.

Mission `conc-safety-liveness` (6 steps). Wrong routes tested: taking turns properly; a single
raised flag; a loop in which somebody got in; checking a different protocol; only one process
getting in under Peterson.

## Sources: opened and read, and what each supports

All fetched with curl and read as text (PDFs through pdftotext). None relied on from memory.

| Source | Status | Supports |
|---|---|---|
| Cloudflare, "How and why the leap second affected Cloudflare DNS" (1 Jan 2017) | opened and read | the opening of logical-clocks: all four quotations, RRDNS, `rand.Int63n`, 0.2% |
| IERS Bulletin C 52 | opened and read | the three clock readings, 23h 59m 60s |
| Lamport, "Time, Clocks, and the Ordering of Events" (1978) | opened and read (OCR text) | happened-before, concurrency, IR1/IR2, Clock Condition and its converse, total order, mutual exclusion example and its need for every process, anomalous behaviour |
| Mattern, "Virtual Time and Global States" (1989) | opened and read | vector rule, Theorems 10 and 11, Fidge's independent work, version vectors for partitioned files |
| Lamport, publications page | opened and read | "about how to implement an arbitrary distributed state machine"; Paxos history (Echo, Indiana Jones, 1990 submission, referees, TOCS May 1998); "I stole those terms from Petri nets" |
| GitHub, Oct 21 post-incident analysis | opened and read | 43 seconds, 24 h 11 min, Orchestrator and Raft, writes on both sides, "no user data was lost" |
| Herlihy and Wing (1990) | opened and read | definition of linearizability; sequential consistency is weaker |
| Gilbert and Lynch | opened and read | the three definitions, Theorem 1 verbatim, the proof, Theorem 2, section 4.3 |
| Brewer, "CAP twelve years later" (2012) | opened and read | "always misleading", ACID C vs CAP C, fine granularity, the partition decision, version vectors, CRDTs |
| Vogels, "Eventually consistent" (2008) | opened and read | definition of eventual consistency; year and venue of Gilbert and Lynch |
| Lamport, "Paxos Made Simple" (2001) | opened and read | the problem statement, failure model, the two failed designs, both phases, stable storage, the duel, "randomness or real time" |
| Fischer, Lynch, Paterson (1985) | opened and read (OCR text) | the FLP quotations and assumptions, "window of vulnerability" |
| Ongaro and Ousterhout, Raft extended version | opened and read | equivalence to multi-Paxos, the 43/33 study, five servers tolerate two, terms, Election Safety, commitment, randomised timeouts, non-Byzantine |
| Lamport, "Proving the Correctness of Multiprocess Programs" (1977) | opened and read (OCR text) | the two definitions, "legitimate execution" |
| Alpern and Schneider, "Defining Liveness" (1985) | opened and read | bad thing / good thing, examples, identifiable point, irremediable, Theorem 1, invariance vs well-foundedness |
| Peterson, "Myths about the Mutual Exclusion Problem" (1981) | opened and read | the algorithm as printed, "not evaluated atomically", his two requirements |
| Lamport, "The Temporal Logic of Actions" (1994) | opened and read | □ and ◇, weak and strong fairness |

Could not open: none that I cite. Not cited because not opened: "The Part-Time Parliament"
itself (only Lamport's note about it), Fidge's papers, Brewer's PODC talk, anything from Jepsen.

## Unsure of

- Whether "situations" is the right word for states in the consensus lesson. I avoided "state"
  because the lesson has not defined a state machine before that point.
- `minutes` are my estimates (20, 22, 25, 20).
- The consensus lab's proposer chips and log are long on a phone. They wrap and pass the 375 px
  overflow check after the whole mission is driven; I looked at the screenshots.

## Cut

- A crash-and-restart model for acceptors (with and without stable storage). It would show why
  promises must be written to disk, and roughly doubles the state space. Named in the callout.
- Multi-Paxos or Raft as a lab. Raft is prose only.
- A strict-alternation protocol in the safety/liveness lab (needs a "not interested" state).
- Dropping a message explicitly in the consensus lab: a message never pressed is the lost one.

## New progress ids

- lessons: `concurrency/logical-clocks`, `concurrency/consistency-and-partitions`, `concurrency/consensus`, `concurrency/safety-and-liveness`
- quizzes: `conc-clocks-1`, `conc-clocks-2`, `conc-clocks-3`, `conc-consistency-1`, `conc-consistency-2`, `conc-consistency-3`, `conc-consensus-1`, `conc-consensus-2`, `conc-consensus-3`, `conc-safelive-1`, `conc-safelive-2`, `conc-safelive-3`
- missions: `conc-logical-clocks`, `conc-partition`, `conc-consensus`, `conc-safety-liveness`
