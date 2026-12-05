# Handoff: limits-b (halting, P vs NP, coping, information, compression)

Branch `cs/limits-b`, from main at 1973f3a. Five lessons written, all marked `ready`.

## Broken, unverified or expected to fail until the merge

- **`tests/tool-paths.test.ts` fails in this worktree** with two lines: `limits/halting builds_on limits/turing-machines, which does not exist` and the same for `limits/p-vs-np`. That lesson is writer limits-a's. The `builds_on` values are the plan's. It should pass once both branches are merged; if limits-a's slug differs, it will not.
- **`tests/progress-ids.test.ts` fails** on "every current id is in the shipped list", as the brief said it would. I did not run `--write`. Ids are listed at the end.
- **Two dead links until the merge**: `/learn/limits/turing-machines/` (from halting) and `/learn/limits/finite-automata/` (from halting). `check-site` reports them on the halting page. `tests/limits-b-lessons.test.ts` allows exactly these two and no others.
- **What I assumed about limits-a's lessons**, beyond the brief: that `finite-automata` presents matchers that read their input once and stop (one sentence in halting, "What tools do instead"). If that lesson does not say so, cut the sentence.
- **Two Wikipedia pages were read only through the WebFetch tool**, not as raw text, because Wikipedia answered my direct fetches with 429: "Sums of three cubes" and "Kolmogorov complexity". I asked the tool to confirm each quoted string character by character and it did, but that is a model reading the page for me. The quotes are short: "cannot equal 4 or 5 modulo 9", "using 1.3 million hours of computing on the Charity Engine global grid", "of a shortest computer program".
- **Huffman's 1952 paper is a low-resolution scan.** I opened it and read the title, author, journal ("Proceedings of the I.R.E.", September, page 1098) and the first lines. The year 1952 is not legible on the page I read; it comes from the file name and the Scientific American profile's "40-year-old term paper" in 1991 does not pin it. The lesson quotes nothing from the paper.
- **Erickson's PDFs lose characters when converted to text** (ligatures, small capitals, digits in years). I read pages 381 and 382 of chapter 12 as page images and checked the quotes from them there. The other Erickson quotes are from the converted text, chosen where the sentence had no dropped characters. No year is quoted from Erickson for that reason.
- **Not checked in a browser other than through scripts**: I did not open the pages by hand. I ran my own Playwright script on the five pages in Chromium, WebKit and Firefox (all scenarios pass in all three) and read its screenshots of each lab at desktop width, phone width and phone dark mode. See "Verification".

## Changes to this machine

- A junction `node_modules` in the worktree pointing at the main checkout's `node_modules` (made with PowerShell `New-Item -ItemType Junction`, because the Bash tool refused `cmd //c mklink`). Remove with `cmd /c rmdir node_modules` from the worktree. Never delete through it.
- `astro check` and `astro build` run through that junction, and astro printed "Re-optimizing dependencies because vite config has changed". That writes Vite's cache under the **main checkout's** `node_modules/.vite`. It is a cache and astro rebuilds it; deleting `node_modules/.vite` undoes it. I did not touch anything else outside the worktree.
- Scratch files, all under the session scratchpad: `limb-src/` (fetched sources), `limb-shots/` (screenshots), `limb-*.py`, `limb-*.json`, `limb-check.mjs`.

## The lessons

### 1. `limits/halting` - The program no one can write

- **Lab**: `HaltingLab` (`src/components/HaltingLab.astro`, logic in `src/lib/limits/halting.ts`). Small programs run under a step meter; six "checkers" (always halts, always loops, read the text, run 100 steps, run 1,000 steps, run 1,000 steps and guess "halts"); for each, the program built against it (`contrary`) is really run, with the nested simulation charged to every meter above it.
- **It does not decide halting.** Three kinds of statement are kept apart in code and on screen: "halted after k" (from a run), "still running after L" (from a run, said to mean nothing more), "never halts" (only where a one-line argument gives it: a loop with no exit, or a number that stays odd). `judge()` throws if a contrary program runs out of steps anywhere but its exitless loop.
- **Ground truth** (`tests/limits-b-halting.test.ts`, 12 tests): every "halts after k" equals a run; Collatz by a second route (27 takes 111 steps, peak 9,232); the odd-stays-odd invariant checked directly; meter nesting; every checker always answers; the diagonal is wrong six times out of six by running; 46 checkers not on the menu also lose to their own contrary; a timeout checker is wrong exactly on programs slower than its limit.
- **Mission** `limits-halting-lab` (7 steps). Wrong routes played: a limit hit on a program that never halts does not tick "can't tell"; asking without running beats nothing; beating a different checker is not "more patience".
- **Quizzes**: `limits-halting-1`, `-2`, `-3`.
- **The proof** is the program version (a checker `halts`, a program `contrary`), argued by cases on what `halts(contrary, contrary)` returns, then shown as a diagonal table. The table in the prose is labelled as made up; a test checks its last row differs from each row on the diagonal.

### 2. `limits/p-vs-np` - Easy to check, hard to find

- **Lab**: `ColourLab` (`src/lib/limits/np.ts`): graph colouring told as an exam timetable, three graphs (7, 12 and 11 exams; the last is the Grötzsch graph). The page checks a colouring by looking at each line once, and "Try every colouring" is brute force in counting order.
- I first wrote this as a map of regions and changed it: the Grötzsch graph is not planar, so it cannot be a map.
- **Ground truth** (`tests/limits-b-hard.test.ts`): search counts against a closed form for the 7-exam graph (`k((k-2)^6 + (k-2))`: 6 and 264) and against an independent recursive count for every graph and k; backtracking as a third route; 200 random graphs; Grötzsch checked triangle-free and not 3-colourable by exhaustion.
- **Mission** `limits-np-lab` (5 steps). A search finding a colouring does not count as the learner colouring it; a clash or a blank does not pass; a "yes" search with four colours is not the "no" the step asks for.
- **Quizzes**: `limits-pnp-1`, `-2`, `-3`.
- **Hedges pinned by test**: P vs NP stated as open; "believed, and not proved" kept apart from "proved"; NP is not "not polynomial"; NP-complete is neither "unsolvable" nor "needs exponential time"; the lab is said not to be evidence of hardness.

### 3. `limits/coping-with-hard-problems` - Reductions, and what you do instead of giving up

- **Lab**: `TourLab` (`src/lib/limits/approx.ts`): round trips through 8, 10 and 14 towns and two road maps disguised as distance tables (roads cost 1, non-roads 2; the second is the Petersen graph). Methods: every ordering, branch and bound, nearest neighbour, 2-opt, tree-doubling. All distances are whole numbers (straight line rounded up, which keeps the triangle rule), so sums are exact.
- **Ground truth**: three exact methods (every ordering, branch and bound, Held-Karp dynamic programming) agree on every layout and on 300 random ones; `tree <= best <= tree-doubling <= 2 x tree` on all of them; the spanning tree against every spanning tree of small layouts; the reduction checked against a direct search for a round trip on roads, on both maps and 60 random ones.
- **A flaw the mission test found and I fixed**: "improve that trip with 2-opt" ticked when a 2-opt result and a nearest-neighbour result merely existed for the same layout, even if 2-opt had been run on a different trip. Improvements are now recorded as before/after pairs.
- **Mission** `limits-coping-lab` (6 steps). Nearest neighbour from town A finds the best trip and must not tick "find a start where it loses"; with no exact result there is nothing to lose against.
- **Quizzes**: `limits-coping-1`, `-2`, `-3`.

### 4. `limits/information` - How many bits is a surprise?

- **Lab**: `SurpriseLab` (`src/lib/limits/entropy.ts`): a 16-number guessing game that scores each question in bits (the answer's, and the question's average), and a bench of up to four outcomes with whole-number weights.
- **Ground truth** (`tests/limits-b-info.test.ts`): closed forms; additivity for independent sources from the joint distribution; and over all 83,520 settings of the four boxes: entropy at most log2 of the live outcomes, with equality exactly at equal weights, and neither questioning strategy nor Huffman's code ever under the entropy.
- **The exhaustive test corrected me**: I expected three weightings to pass the last mission step and there are four (12:6:3:3 as well).
- **Mission** `limits-info-lab` (5 steps). Step 1 is judged on the questions, not the answers, so finding the number by luck does not pass (played: seed 1 hides 11, found in two lopsided questions, no tick).
- **Quizzes**: `limits-info-1`, `-2`, `-3`.

### 5. `limits/compression` - Huffman, and the file no one can shrink

- `algorithms/greedy` does not mention Huffman, so nothing is re-taught. This lesson uses that lesson's exchange argument to prove Huffman's rule.
- **Lab**: `HuffmanLab` (`src/lib/limits/huffman.ts`): the learner merges nodes in any order; the bench compares their total with the optimum and the entropy floor, encodes, and decodes back. Second half: a real reversible run-length squeezer run on all 4,096 files of 12 bits.
- **Ground truth**: Huffman's total against the minimum over every possible merge order on 400 random alphabets; round trip on 300 random texts with random merge orders; the squeezer reversed on every file up to 14 bits with no two files sharing an output; the counting identities by direct count.
- **Mission** `limits-compression-lab` (5 steps). A careless merge order gives a working code of 80 bits and does not tick "best"; a different optimal tree (ties broken the other way) does.
- **Quizzes**: `limits-compression-1`, `-2`, `-3`.

## Sources

"Read" means I fetched the page or file and read the passage the claim rests on.

| Source | Status | Supports |
|---|---|---|
| Møller and Schwartzbach, Static Program Analysis (PDF) | read as text | the 42 puzzle "open ... since 1954 until 2019 ... over a million hours"; Rice's theorem wording and "from 1953"; "must involve approximation"; the definition of sound |
| Wikipedia, Sums of three cubes | **read through WebFetch only** | Booker and Sutherland, September 2019, 1.3 million hours, Charity Engine; "cannot equal 4 or 5 modulo 9"; the three numbers (which the lesson's code and a test cube and add: 42) |
| Wikipedia, Collatz conjecture | read as raw wikitext | introduced 1937; checked up to 2^71 |
| Turing 1936 (Virginia copy, PDF) | read as text (poor OCR) | "circle-free"; "Thus both verdicts are impossible"; "ever prints a given symbol" |
| Wikipedia, Halting problem | read as raw wikitext | Turing did not use "halt" or "halting"; Davis, 1952 lectures, "likely ... the first such use" |
| Clay, P vs NP page | read | the dormitory problem and all four quotes; Cook and Levin, 1971 |
| Clay, Millennium Prize Problems page | read | seven problems, $1 million each |
| Cook, The P versus NP Problem (PDF) | read as text; pages 6 and 7 read as images to confirm the ≠ signs | definitions of P and NP; "nondeterministic polynomial time"; squaring or cubing; Karp's 20 problems; "thousand or so"; "Most complexity theorists believe that P ≠ NP"; the factoring and RSA sentences; Fischer and Rabin |
| Erickson, Algorithms ch. 12 (PDF) | read as text; pages 381-382 as images | NP definition; "Every decision problem in P is also in NP"; the NP-complete consequence; "little or no real progress"; co-NP remarks; the reduction definition and the tattoo rule; 3-colouring NP-hard; Levin in Moscow |
| Gasarch, third P=?NP poll (PDF) | read as text | 109 of 124 (88%) in 2019; 83% in 2012; 61% in 2002 |
| MathWorld, Grötzsch Graph | read | "smallest triangle-free graph with chromatic number four"; 11 vertices, 20 edges |
| Waterloo TSP: pla85900, the computation page, milestones | read | 85,900 cities, 2005/06, length 142,382,641, "largest solved instance" (attributed to the page); "Branch-and-Cut Runs" and 7,748.9 CPU days; 49 cities in 1954 to 85,900 "52 years later" |
| Erickson ch. 2 (PDF) | read as text | the description of backtracking |
| Erickson notes J, Approximation (PDF) | read as text | TSP NP-hard "even if all the edge lengths are 1 and 2"; no approximation for general distances unless P=NP; the tree-doubling proof; Christofides named |
| Shannon 1948 (Harvard copy, PDF) | read as text | "bits, a word suggested by J. W. Tukey"; punched cards; Theorem 2; Theorem 9 |
| Shannon 1951 (Princeton copy, PDF) | read as text | 4.7, 4.14, "of the order of one bit per letter", "roughly 75%", up to 100 letters |
| MacKay, Information Theory... (PDF) | read as text | the sixty-three game quote; definitions of information content and entropy; source coding theorem for symbol codes; Kraft inequality |
| NIST SP 800-63B | read | "approximately 20 bits of entropy" for 6 digits; estimating entropy of user-chosen passwords "is difficult" |
| Scientific American profile of Huffman, 1991 (reprint on huffmancoding.com) | read | the whole opening story and its quotes |
| Huffman 1952 (scan) | opened; title page read at low resolution | cited as the original paper, not quoted |
| comp.compression FAQ, section 9 | read | WEB Technologies and DataFiles/16, Byte Week April 1992, the flier, the cancelled product, Byte's 1995 report; the counting argument and "must expand others" |
| RFC 1951 | read | "optimal prefix code ..."; "combination of the LZ77 algorithm and Huffman coding"; gzip |
| Wikipedia, Kolmogorov complexity | **read through WebFetch only** | "a shortest computer program"; not computable |

**Could not open**: Strachey's 1965 letter "An impossible program" (Oxford Academic, 403). Not cited. The lesson's program-form proof is of that kind and is not attributed to anyone. Karp's 1972 paper downloaded as an image-only scan; not cited, and Karp's result is quoted from Cook. One sub-page of the Waterloo site (the chip application) returned 403; I removed a sentence about a laser that I could not source.

## CS2023 topics: covered and left out

- **AL-Models** (my part): decidability and the halting problem with proof, reductions, Church-Turing thesis as used, nondeterminism (Go deeper in p-vs-np). Left to limits-a: automata, grammars, pumping lemmas, lambda calculus. Not covered by me: loop invariants and algorithmic correctness.
- **AL-Complexity**: P, NP, NP-complete, NP-hard, reductions, Turing-machine time (Go deeper). Not covered: nothing I know of on my rows.
- **AL-Strategies**: brute force, backtracking, branch and bound, heuristics and local search, approximation with a proved bound, greedy (Huffman, with proof). **Left out**: A* (belongs with search; said so in Go deeper), randomized algorithms (one sentence on random restarts only; no analysis), transform-and-conquer as a named paradigm.
- **FPL-Analysis**: undecidability, Rice's theorem in words and stated exactly in Go deeper, sound versus bug-finding versus timing out. **Left out**: control-flow graphs, SSA, dataflow and alias analysis, analyzer tools. Those are `languages/program-analysis`.
- **MSF-Probability** (information part): surprise, entropy, the source coding bound, the counting argument, Kolmogorov complexity in Go deeper. Joint and conditional entropy and mutual information are in Go deeper only.

## Unsure, and cut

- **Cut for lack of a source I had read**: that P is known to differ from exponential time; the year of Christofides's algorithm; the Held-Karp history; any claim about SAT solvers in practice; that the 85,900-point instance involved a laser.
- **"The largest solved instance"** is the Waterloo page's wording and may be out of date. The lesson says it is the page's statement and that I did not check for a later record.
- **Clay's prize "on offer since 2000"** is inferred from that page's "In 2025 ... celebrated a quarter century since the release".
- **Lesson lengths**: 24 to 26 minutes each by my estimate, not measured.
- **Stack depth**: the 1,000-step checker's contrary program nests about 1,000 simulations deep in real recursion. It passed in Chromium, WebKit and Firefox here. If a browser's stack were smaller the lab reports it in words as its own bug.
- The halting lab records a checker as "viewed" when the page loads with it selected (the first on the menu). No mission step depends on that one.

## Verification

- `npm test`: 1,938 tests, 1,936 pass, 2 fail (the two named at the top). My five files: 77 tests, all pass. The three Python-differential failures the brief mentions did not appear on this run.
- `npm run check`: 0 errors, 0 warnings, 0 hints (445 files).
- `npm run build`: 271 pages.
- My Playwright script on the five pages, in Chromium, WebKit and Firefox: no console errors, no failed or third-party requests, no sideways scroll at 375 px, nothing spilling out of a widget, no axe finding of any severity in light or dark, and all five scenarios pass in each engine. It runs the limits-b block lifted out of `scripts/check-site.mjs` by its marker, so it is the same code.
- `CHECK_PORT=4442 node scripts/check-site.mjs`, one full run in Chromium on the build of commit fe81bdc: 477 checks marked ✓, none marked ✗, and 2 problems reported, which are the two dead links to limits-a's lessons named at the top. So the script exits 1 in this worktree until the merge. All five `limits-b-*` scenarios and all five lesson pages pass (no console errors, no failed requests, no sideways scroll, no axe findings). The run took over an hour with other work on the machine.

## New progress ids (not written to `tests/progress-ids.json`)

- lessons: `limits/halting`, `limits/p-vs-np`, `limits/coping-with-hard-problems`, `limits/information`, `limits/compression`
- quizzes: `limits-halting-1..3`, `limits-pnp-1..3`, `limits-coping-1..3`, `limits-info-1..3`, `limits-compression-1..3`
- missions: `limits-halting-lab`, `limits-np-lab`, `limits-coping-lab`, `limits-info-lab`, `limits-compression-lab`

## Files

- Mine alone: `src/content/lessons/limits/{halting,p-vs-np,coping-with-hard-problems,information,compression}.mdx`, `src/lib/limits/{halting,np,approx,entropy,huffman,b-missions}.ts`, `src/components/{HaltingLab,ColourLab,TourLab,SurpriseLab,HuffmanLab}.astro`, `src/styles/limits-b.css`, `tests/limits-b-{halting,hard,info,missions,lessons}.test.ts`.
- Shared, as allowed: `src/data/tracks.ts` (five `soon` to `ready`); `scripts/check-site.mjs` (one block at the end, opened by `// ---- limits: undecidability, hard problems and information (writer limits-b)`). `src/lib/missions.ts` is untouched: the missions are in `src/lib/limits/b-missions.ts`, where the id collector finds them.
