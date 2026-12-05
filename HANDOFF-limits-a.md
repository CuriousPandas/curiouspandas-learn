# Handoff: writer limits-a (models of computation, `limits` trail)

Branch `cs/limits-a`, from main `1973f3a`. Worktree
`C:\LocalCode\systechs\curiouspandas-learn\.claude\worktrees\agent-aba7e246f797b87dd`.
Five lessons, all finished and marked `ready`:
`limits/finite-automata`, `limits/regex-engine`, `limits/grammars`,
`limits/turing-machines`, `limits/lambda-calculus`. Not pushed, no pull request.

## Broken, unverified or skipped: read this first

- **`tests/progress-ids.test.ts` fails, as the brief expects.** I did not run
  `scripts/progress-ids.ts --write`. The 31 new ids are at the end of this file.
- **WebKit and Firefox ran my five scenarios only, through a harness of my own**
  (it lifts the limits-a block out of `scripts/check-site.mjs` and runs it with the same
  helpers). All five passed in each. The whole of `check-site`, with its page sweep, axe and
  375 px checks, was run in Chromium only.
- **No person has looked at these pages.** I read the screenshots (desktop, 375 px and dark)
  of each lab and of each finished scenario. That is a model reading pictures.
- **One source could not be opened at its own address.** The Microsoft Research post on
  Excel's LAMBDA returns 403 to `curl` at `microsoft.com`. I read the Internet Archive copy
  of 26 December 2023 and the lesson cites that archive URL. Also not opened, and so not
  cited: `amturing.acm.org` (403, wanted for Rabin and Scott's award) and `rand.org`
  (403, wanted for Kleene's 1951 memo).
- **Primary papers I did not read.** Rabin and Scott 1959, Thompson 1968, Chomsky 1956,
  Church 1936 and Kleene's work are each cited through a secondary source that I did read
  and that the lesson names (Wikipedia, Cloudflare's post, Russ Cox, Kernighan, the Stanford
  Encyclopedia). Turing 1936 I read directly, as a scanned PDF through `pdftotext`: the OCR
  is rough ("Al I arguments" for "All arguments"), and I corrected obvious OCR slips in the
  five sentences quoted. A reviewer should compare those against a clean copy.
- **Wikipedia is the source for seven things**, each named as Wikipedia in the text: who
  introduced NFAs and the subset construction (1959), that the dangling else "dates back to
  ALGOL 60", what the C standard does about it, the Chomsky hierarchy table and its 1956
  origin, "Not all context-free languages are deterministic", and that equivalence and
  ambiguity of context-free grammars are undecidable.
- **One reading of a grammar is mine.** `limits/grammars` says that under the Revised
  ALGOL 60 Report's rule `<if statement> ::= <if clause> <unconditional statement>` the
  statement straight after `then` cannot itself be an `if`. That is what the rule says as I
  read it in the report. I did not find a source that states it in words.
- **Three bounded checks, each labelled as bounded in the lab and the lesson.** The repaired
  subtraction grammar is checked on the 255 strings of up to 7 symbols; the adding machine
  on the 510 binary numbers of up to 8 digits; "is this a machine for a^n b^n c^n" (used
  only to stop a machine that accepts everything from ticking a mission step) on strings up
  to 6 symbols. Every other mission check is exact: automata by walking state pairs, OR on
  its whole four-row domain.
- **A site quirk I saw and did not change.** A program inside `code={`...`}` in an MDX
  lesson reaches the built page with two spaces removed from each indented line (4 becomes
  2, 8 becomes 6). The existing maths lessons show the same. Python still runs it, because
  each block stays consistent, and the check-site scenarios run the built samples. It looks
  odd in the editor. This is outside my files.
- **Shared files touched**, each in one block marked `limits: models of computation
  (writer limits-a)`: `scripts/check-site.mjs` (five scenarios at the end of the list),
  `src/lib/cs/missions.ts` (one import and one `Object.assign` at the end of the file, so
  the code mission is in `CODE_MISSIONS`), and `src/data/tracks.ts` (five `soon` to
  `ready`). Nothing else outside my own files.
- **`node_modules` is a junction** to the main checkout's, made with PowerShell
  `New-Item -ItemType Junction` because `cmd` was refused in this session. Remove it with
  `cmd /c rmdir node_modules`, never by deleting through it. Git ignores it.

## Verification, with the counts

Run on 2026-12-05, Windows, Node 24.22.2 from the main checkout's `node_modules`,
Python 3.11.9 (CI uses 3.12; all eight code samples and the code mission's starter print the same on 3.11 and in the lab).

- `npm test`: 2,023 tests, 2,022 pass. The one failure is `progress-ids` ("every current id
  is in the shipped list"), expected. The three known Python-differential failures did not
  appear in this run. Of the 2,023, 162 are in the ten `tests/limits-a-*.test.ts` files.
- `npm run check`: 0 errors, 0 hints (457 files). An earlier run found one error, in
  `TuringLab.astro` (a narrowing complaint), fixed before the run reported here.
- `npm run build`: 271 pages.
- `CHECK_PORT=4441 node scripts/check-site.mjs` (Chromium): 272 pages checked, 206
  scenarios run, "All 478 checks passed". That includes axe in light and dark and the
  375 px overflow check on all five lesson pages and on `/tracks/limits/`.
- My five scenarios alone: pass in Chromium, WebKit and Firefox.

## What the other writer (limits-b) can rely on

`limits/turing-machines` defines, in its main path and in bold: tape, head, state,
transition table, halts, accepts, rejects, decides, recognises, universal machine. It says a
run has three outcomes (accept, reject, never halts), states the Church-Turing thesis as a
thesis with the reason it is not a theorem, and says that counting steps as input grows is
how difficulty is measured. It does not teach the halting problem, reductions, P or NP, and
it mentions busy beavers nowhere. It refers to "a later lesson in this trail" in words
only, with no link, because those pages are not in this worktree: the merger may want to
turn two such phrases into links (`turing-machines`: "a later lesson in this trail is about
exactly that" to `p-vs-np`; "That's where this trail goes after the next lesson" to
`halting`).

## The lessons

### 1. limits/finite-automata

- **Lab:** `AutomatonLab` (`src/lib/limits/automata.ts`, drawing in `automata-draw.ts`).
  Build a DFA as a table, step it, check it against a target; then an NFA for "k-th symbol
  from the end is 1", run as a set of states and converted by the subset construction.
- **Ground truth:** reference machines against plain functions on all 8,191 strings up to
  length 12; `difference()` against brute force on 400 random pairs (it returns the shortest
  disagreeing string); `minimalSize()` against telling states apart by brute force on 300
  machines; NFA set simulation against a one-run-at-a-time search and against the converted
  DFA on 150 random NFAs; 2^k states for k = 1 to 6.
- **Mission:** `limits-automata-build` (5 steps). Wrong answers tested: "ends in 01" that
  forgets the 0 after 01 (refused with `0101`), a two-state attempt, "no 11" without a trap.
- **Quizzes:** `limits-fa-1` to `limits-fa-4`.
- **Sources:** RFC 9293 (opened and read; the eleven states, "in response to events", and
  the two caveats quoted about Figure 5; the six moves in the code sample were read off
  Figure 5). Maheshwari and Smid PDF (opened and read through `pdftotext`; definition 2.2.1
  and the "program" sentence). Wikipedia NFA and Powerset construction (wikitext read; Rabin
  and Scott 1959). Russ Cox (opened and read; listed as further reading on automata, no
  quotation in this lesson).

### 2. limits/regex-engine

- **Lab:** `RegexLab` (`src/lib/limits/regex.ts`): parser, Thompson construction, the same
  machine run two ways with one step count, and `fool()`, which finds for any pattern the
  a^n b^n string it misjudges. Plus the code mission `limits-regex-star`.
- **Ground truth:** JavaScript's `RegExp` as oracle on 700 random patterns by 364 texts;
  closed forms for the step counts, `(n + 6) x 2^(n-1) - 2` and `3n^2 + 3n + 1`, for
  n = 1 to 18; `fool()`'s witness confirmed wrong by `RegExp` on 417 patterns; the code
  mission's expected answers against real Python's `re.fullmatch`.
- **The closed forms are fitted, not derived.** I found them from the engine's output and
  then pinned them. They hold the table in the lesson to the engine; they are not an
  independent proof that the counts are "right", since a step is this lab's own unit.
- **Missions:** `limits-regex-lab` (4 steps), `limits-regex-star` (3 steps). Wrong answers
  tested: a greedy `match_star` that never gives a character back (passes the visible
  examples, refused on `a*a`), one-or-none, patterns that are not an attempt at the job.
- **Quizzes:** `limits-regex-1` to `limits-regex-4`.
- **Sources:** Cloudflare's post (opened and read; every quotation, 13:42, 27 minutes, the
  seven characters, the step figures 23, 33, 45 and 555, "known since 1968", the two
  engines). Russ Cox (opened and read; the multi-state quotation, Perl's sixty seconds and
  twenty microseconds, the backreference example and sentence, the O(mn) bound).
  Kernighan (opened and read; both quotations, Pike's thirty lines, 1998). Python `re` docs
  (opened and read; the `a*a` backtracking sentence). Maheshwari and Smid (theorem 2.8.1
  and the pumping lemma 2.9.1, with symbols restored from the PDF's lost glyphs).
- **Unsure:** "Python's own `re` module works this way too" rests on the docs describing
  backtracking in one example, not on a statement about the whole engine.

### 3. limits/grammars

- **Lab:** `GrammarLab` (`src/lib/limits/grammar.ts`): reads a grammar, counts every parse
  tree exactly, builds the first two, reads a tree as arithmetic, and runs an LL(1) stack
  machine with a trace.
- **Ground truth:** counts against a search over every leftmost derivation on 11,203
  strings across 9 grammars; Catalan numbers to n = 11; brackets against a counter; tree
  values against real Python `Fraction`s; the stack machine against "has a tree" on four
  grammars, using the tree's rules in leftmost order.
- **Mission:** `limits-grammar-lab` (5 steps). Wrong answers tested: the right-grouping
  repair `E -> digit - E | digit` (one tree each, refused because 8-3-2 gives 7), a repair
  that loses strings, one that gains them, one that spells out a single digit.
- **A right answer the check refuses, on purpose:** `E -> digit R; R -> - digit R | ε`
  accepts the right strings with one tree each, but its trees do not group from the left,
  so the lab cannot read 8-3-2 as 3 from it and says so. A reviewer may see this differently.
- **Quizzes:** `limits-grammar-1` to `limits-grammar-4`.
- **Sources:** Revised Report on Algol 60 at masswerk.at (opened and read; the Paris dates,
  "metalinguistic formulae", the reference to Backus 1959, both grammar rules quoted).
  Wikipedia Dangling else, Pushdown automaton, Chomsky hierarchy, Context-free grammar
  (wikitext read). Maheshwari and Smid chapter 3 (definition 3.1.1, the PDA equivalence
  sentence, a^n b^n c^n "is not context-free"). RFC 8259 (opened and read; the `value`
  line). Python grammar docs (opened and read; one sentence).

### 4. limits/turing-machines

- **Lab:** `TuringLab` (`src/lib/limits/turing.ts`): rules as text, a two-way tape, and
  four endings that are never confused: accept, reject, loop (proved by an exact repeat),
  budget (the lab stopped watching).
- **Ground truth:** a second interpreter written differently, over 5,000 runs; a simulator
  in real Python on 9 cases; adding one against BigInt on 8,190 inputs; a^n b^n and
  a^n b^n c^n against plain rules on every short string; each "loop" verdict on 400 random
  machines confirmed by re-running.
- **Mission:** `limits-turing-lab` (6 steps). Wrong answers tested: three wrong fixes of
  the adding machine, a machine that accepts everything, the two-letter machine offered for
  the three-letter job.
- **Loop detection is limited** to runs with at most 40 squares in use. Comparing whole
  tapes at every step of a machine that fills 10,000 squares took seconds. The lesson and
  the lab's callout say so.
- **Quizzes:** `limits-tm-1` to `limits-tm-4`.
- **Sources:** Turing 1936 (PDF read, see the OCR note above). Stanford Encyclopedia,
  Turing Machines and The Church-Turing Thesis (both opened and read; every quotation).
  Maheshwari and Smid chapter 4 (the thesis as they word it, definition 4.1.1).
- **Unsure:** "Offices and laboratories employed people to do long calculations" is my
  paraphrase of the encyclopedia's "many thousands of people in business, government, and
  research establishments". The last paragraph of the thesis section, on logicians who
  argue the thesis can be proved, compresses the encyclopedia's sections 3.4 and 4.6 into
  three sentences.

### 5. limits/lambda-calculus

- **Lab:** `LambdaLab` (`src/lib/limits/lambda.ts`): parser, capture-avoiding substitution,
  reduction outermost-first and arguments-first, and a check of a learner's OR.
- **Ground truth:** a second reducer using de Bruijn indices, step for step on 1,500 random
  terms in both orders; both orders agree whenever both finish; Church arithmetic against
  integers on every pair up to 6; real Python lambdas; truth tables written out.
- **Mission:** `limits-lambda-lab` (5 steps). Wrong answers tested: six wrong ORs,
  including the one the box opens on (it is "implies"), typing the answer in place of
  reducing to it, a term stopped for size offered as the endless one.
- **Quizzes:** `limits-lambda-1` to `limits-lambda-4`.
- **Sources:** Microsoft Research post, archived copy (read; both quotations, December 2020,
  25 January 2021, the authors). Stanford Encyclopedia, The Lambda Calculus (opened and
  read; five quotations) and The Church-Turing Thesis. Python expressions docs (opened and
  read; the lambda sentence and the call-evaluation sentence).
- **Unsure:** "the lab's arguments-first order" is full applicative order, which reduces
  inside function bodies. The lesson says this differs from a real evaluator. "Python's
  `and` and `or` do a little of it" calls short-circuiting a small case of lazy evaluation,
  which is how I would put it but is not from a source.

## CS2023 topics, by unit, and what I left out

- **AL-Models.** Taught in a main path: finite automata (DFA, NFA), regular expressions and
  their equivalence with automata, the pumping idea, context-free grammars, pushdown
  automata, the Chomsky hierarchy, Turing machines, the Church-Turing thesis,
  nondeterminism (for finite automata; for pushdown automata in two sentences), lambda
  calculus. In Go deeper only: the pumping lemmas as formal statements, linear bounded
  automata (also one row of the main-path table), nondeterministic Turing machines.
  **Left out:** decidability and the halting problem, and reductions (limits-b's lessons;
  I define "decides" and "recognises" for them); loop invariants and algorithmic
  correctness (in no plan row of mine, and not taught here).
- **SF-Foundations.** Taught: state and transitions, finite state machines (DFA, NFA),
  protocols and computers as state machines. **Left out:** everything else in the unit
  (digital against analog, gates, clocks, combinational and sequential logic, parallelism),
  which the plan gives to the `computer` lessons.
- **FPL-Abstraction.** Taught: regular expressions, BNF (in `grammars`), programs that
  process programs (the matcher, the universal machine), syntax against semantics.
  **Touched only:** side effects and immutability (a short section in `lambda-calculus`),
  scope (as variable capture). **Left out:** basic programming abstractions and mutability
  as subjects of their own.
- **FPL-Constructs.** Taught: regular-expression pattern matching; a domain-specific
  language as a concept (one paragraph, with SQL as the second example). **Touched only:**
  lazy evaluation. **Left out:** exceptions, continuations, monads, mixins, macros, eval,
  assertions and contracts, HPC languages.
- **FPL-Syntax.** Taught: grammars, ambiguity, lookahead, top-down parsing with an explicit
  stack, why left recursion stops it, the Chomsky hierarchy. **Touched only:** bottom-up
  parsing (one paragraph), parser generators (one sentence, with a link to
  `computer/tiny-compiler-parse`, which covers them). **Left out:** scanning, which
  `computer/tiny-compiler-parse` teaches and I did not repeat.
- **FPL-Functional.** Taught: lambda expressions, higher-order functions, closures (one
  example), effect-free programming and immutability (a short section), evaluation order
  and lazy evaluation. **In Go deeper only:** recursion by a fixed-point combinator,
  pairs as structured data. **Left out:** structured data by cases beyond booleans and
  pairs, and recursion as a main-path topic (it is in `programming/recursion`).

## Agreement with existing lessons

- `computer/tiny-compiler-parse`: linked from `regex-engine` and from `grammars`, and I repeat none of its lab.
  Its Go deeper block says a recursive-descent function for a left-recursive rule "would
  call itself first and never return"; `grammars` shows the same fact on the stack machine.
  Its "roughly, from weakest to strongest" list of four classes matches my table.
- `computer/toy-cpu`, `computer/clocks-and-memory`: linked for the stored program and for
  state held in registers. No claim about them beyond that.
- `algorithms/growth-classes`: not linked. `regex-engine` and `turing-machines` describe
  growth in words ("each extra character roughly doubles", "about fifty-four times the
  work") without order notation, since `builds_on` does not include it.
- `programming/recursion`: linked once, from `regex-engine`.
- `math/logic`, `math/sets-and-functions`: linked; the transition table is presented as a
  function on a Cartesian product, and the subset construction uses the 2^n subsets count.

## New progress ids (31)

Lessons: `limits/finite-automata`, `limits/regex-engine`, `limits/grammars`,
`limits/turing-machines`, `limits/lambda-calculus`.

Quizzes: `limits-fa-1`, `limits-fa-2`, `limits-fa-3`, `limits-fa-4`, `limits-regex-1`,
`limits-regex-2`, `limits-regex-3`, `limits-regex-4`, `limits-grammar-1`,
`limits-grammar-2`, `limits-grammar-3`, `limits-grammar-4`, `limits-tm-1`, `limits-tm-2`,
`limits-tm-3`, `limits-tm-4`, `limits-lambda-1`, `limits-lambda-2`, `limits-lambda-3`,
`limits-lambda-4`.

Missions: `limits-automata-build`, `limits-regex-lab`, `limits-regex-star`,
`limits-grammar-lab`, `limits-turing-lab`, `limits-lambda-lab`.
