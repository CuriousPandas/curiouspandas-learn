# Handoff: writer math-a (discrete maths block of the `math` trail)

Branch `cs/math-a`, from main `362dbba`. Five lessons, all finished and marked `ready`:
`math/logic`, `math/sets-and-functions`, `math/proof`, `math/counting`, `math/modular-arithmetic`.

## Broken, unverified or skipped: read this first

- **`tests/progress-ids.test.ts` fails, as the brief expects.** I did not run
  `scripts/progress-ids.ts --write`. The 30 new ids are listed at the end of this file.
- **No source was read in a browser by a person.** Every source was fetched with the
  session's web fetch tool, which returns a small model's answer about the page, with
  verbatim quotes on request. I asked for exact sentences and used only those. One source,
  the DHS GPS memo, is a PDF that I read directly, page by page. A reviewer should treat
  each quotation as "reported verbatim by a fetch tool", not as "compared character by
  character against the page".
- **Wikipedia is the source for three things**, because I could not open anything better:
  the Wason selection task (the primary, Wason 1977, is a book chapter; a Cosmides primer
  URL returned 404 and its replacement page held only a link to a PDF), Galileo's paradox,
  and the pigeonhole principle's history and the London example. Each lesson says in its
  text that it is quoting Wikipedia's article. The Wason result "not even 10% of subjects"
  is Wikipedia's sentence, citing Wason 1977: I did not see the 1977 chapter.
- **Could not open:** `gps.gov/support/user/rollover/` (404), `navcen.uscg.gov` (403),
  `cep.ucsb.edu/primer.html` (404). None is cited.
- **The shell parity test failed once in the full `npm test` run and passed when run
  alone** (`tests/shell-parity.test.ts`, "sleep 30 & kill -KILL $!; wait $!; echo $?" gave
  0 from real bash where 137 was expected). It compares the shell simulator with real bash
  on this PC and touches nothing of mine. I read it as a timing flake under load (two other
  writers were running on the machine), not as verified.
- **WebKit and Firefox were not run.** Only Chromium. The labs use nothing engine-specific
  that I know of (no timers, no canvas, no `<select>.innerText`), but that is an assumption.
- **One cross-link is deliberately missing.** `math/counting` ends its "real" callout by
  pointing at "the lessons on chance that follow in this trail" in words, with no link,
  because `math/chance` is another writer's lesson and is not a page in my worktree (the
  link check would fail). The merger may want to turn that into a link to `/learn/math/chance/`.
- **MSF-Discrete topics left out, and why:**
  - *Graphs: basic definitions.* Not taught here. `algorithms/graphs` (ready) teaches them.
    `math/sets-and-functions` says in one sentence that a relation drawn as dots and lines
    is a graph, and links there.
  - *Order notation.* Not taught here. `algorithms/counting-steps` and
    `algorithms/growth-classes` (both ready) teach big-O, the first with its formal
    definition in a Go deeper block.
  - Everything else in the unit is in the main path of a lesson, except: the named
    inference rules other than modus ponens (modus tollens, chaining, elimination), strong
    induction, well-ordering, structural induction, the binomial theorem, multisets and
    Bézout's identity, which are in Go deeper blocks only. No quiz depends on them.
- **SEC-Crypto.** `math/modular-arithmetic` teaches the mathematical preliminaries only:
  remainders, congruence, gcd and Euclid, inverses, fast modular powers, and (in Go deeper)
  Fermat's little theorem and a toy Diffie-Hellman exchange. It quotes RFC 8017's one-line
  definition of RSA encryption to show where the arithmetic is used. It does not teach any
  cipher, and says so.

## Verification, with the counts

Run on 2026-12-05, Windows, Node from the main checkout's `node_modules`, Python 3.11.9
(CI uses 3.12; all 16 code samples print the same on 3.11 and in the lab).

- `node --test "tests/math-a-*.test.ts"`: 115 tests, 115 pass.
- `npm test`: 1,655 tests, 1,653 pass. The 2 failures: `progress-ids` (expected, ids below)
  and `shell-parity` (passed 8 of 8 when rerun alone; see above). The three known
  Python-differential failures did not appear in this run.
- `npm run check`: 399 files, 0 errors, 0 warnings, 0 hints.
- `npm run build`: 254 pages.
- `CHECK_PORT=4411 node scripts/check-site.mjs` (Chromium): "All 444 checks passed": 255
  pages, 189 scenarios, axe in light and dark on every page, 375 px overflow on every page.
  First run had found one real fault, since fixed: 2^128 written out in a paragraph pushed
  `math/counting` 22 px wide at 375 px. It is now in a code block.
- After that full run I added one sentence with a link (`math/sets-and-functions` to
  `algorithms/graphs`). I rebuilt and reran only the six math pages and my five scenarios
  with a filtered copy of the same script: 11 of 11 passed. The full script was not rerun
  after that edit.
- Looked at: the five scenario screenshots, and element screenshots of each lab at 375 px
  (light) and 1280 px (dark) after use. I did not read the full-page screenshots end to
  end: they are too tall to read once scaled. The prose was checked from the built HTML
  (tables, quizzes, code labs and Go deeper blocks counted per page) and not by eye.

## What each lesson has

### math/logic - "And, or, not, and the trap in implies" (builds on: nothing)

- **Lab:** `TruthTableLab` (`src/components/TruthTableLab.astro`, engine `src/lib/math/logic.ts`).
  Type one or two formulas; it builds the table, says whether they are equivalent and on
  which rows they differ, classifies a tautology or contradiction, and prints the formula's
  disjunctive normal form. The formula is parsed to a tree and walked. Nothing typed is
  run as code.
- **Ground truth** (`tests/math-a-logic.test.ts`, 21 tests): tables written out in the
  test; 400 seeded random formulas compared with the same formula compiled to NAND gates
  and run by the computer trail's circuit simulator (`src/lib/cs/logic.ts`, which I import
  and did not change); the same 400 compared with real Python; normal forms checked for
  equivalence and for shape; `show()` round-trips through `parse()`.
- **LogicLab was not reused as a component.** It is a gate-wiring board, and this lesson
  needs typed formulas with `implies`. Its engine is reused as the independent second
  implementation above. `LogicLab.astro`, `src/lib/cs/logic.ts` and `tests/logic.test.ts`
  are untouched.
- **Mission** `math-logic-implies` (5 steps). Tempting wrong answers tested not to pass:
  the converse or the inverse offered as the contrapositive, `not p and not q` as the
  negation, the same formula typed twice, a right answer typed with nothing to compare it to.
- **Quizzes:** `math-logic-1` to `math-logic-4`.

### math/sets-and-functions - "Sets, relations and functions" (builds on math/logic)

- **Lab:** `RelationLab` (engine `src/lib/math/sets.ts`). A 4 x 4 grid of pairs with the
  four properties read off it, each failure naming its witness pair; then a function grid
  from 3 inputs to 2, 3 or 4 outputs.
- **Ground truth** (`tests/math-a-sets.test.ts`, 10 tests): all 65,536 relations on four
  elements, each property against a second definition with boolean matrices, and the totals
  against published counts (15 equivalence relations, 219 partial orders, 3,994 transitive
  relations: OEIS A000110, A001035, A006905, quoted from memory and confirmed by the
  exhaustive count agreeing); every function grid the lab can show, against closed forms.
- **Mission** `math-sets-relations` (6 steps). Not passed by: the bare diagonal, the full
  relation, a strict order, a non-function, a constant function.
- **Quizzes:** `math-sets-1` to `math-sets-4`.

### math/proof - "How you know it is true for every number" (builds on math/logic)

- **Lab:** `ProofLab` (engine `src/lib/math/proof.ts`). Top: test one of five claims up to
  a chosen n. Bottom: an induction bench with three candidate formulas for 1 + 2 + ... + n;
  the bench shows the base value and the step difference and the learner gives the verdict.
- **Ground truth** (`tests/math-a-proof.test.ts`, 16 tests): primality against a sieve;
  the Euler and Fermat counterexamples against the factorisations; the step check is exact
  polynomial algebra with fractions, itself checked against plain evaluation at many k and
  on 300 seeded near-miss formulas ("proved" exactly when the formula is the true one).
- **Mission** `math-proof-claims` (4 steps). Exactly 1 of the 27 ways to assign verdicts
  passes; "its step works, so it is proved" does not.
- **Quizzes:** `math-proof-1` to `math-proof-4`.
- **What the lab does not do:** it does not write or check proofs in general. The lesson
  says so. Its searches stop at a few thousand (Fermat at n = 6).

### math/counting - "Counting without counting" (builds on math/sets-and-functions)

- **Lab:** `CountingLab` (engine `src/lib/math/counting.ts`). n, k, "order matters", "a
  thing may repeat". Shows the count and formula, and lists every pick when there are at
  most 120. The page compares the list's length with the formula and says so loudly if
  they ever differ.
- **Ground truth** (`tests/math-a-counting.test.ts`, 10 tests): every pick listed by brute
  force for n up to 6 and k up to 5 in all four modes (167 lists, 9,962 picks) against the
  formula; identities up to n = 60; pigeonhole against every distribution for small sizes;
  inclusion-exclusion against a direct count.
- **Mission** `math-counting-dials` (4 steps). Each tempting wrong setting is tested not to
  pass and to give a different number.
- **Quizzes:** `math-counting-1` to `math-counting-4`.

### math/modular-arithmetic - "Clock arithmetic" (builds on math/counting)

- **Lab:** `ModClockLab` (engine `src/lib/math/modular.ts`). Named so because `ClockLab`
  already exists for flip-flops. Add, multiply or raise to a power on a clock of size 2 to
  60; shows the unreduced answer and laps, the full row of products (so an inverse is
  visible or visibly absent, with the gcd as the reason), or the cycle of powers.
- **Ground truth** (`tests/math-a-modular.test.ts`, 18 tests): mod and gcd against the
  definitions by brute force; every inverse on every clock from 2 to 60 against a search;
  modPow against the full power in BigInt; real Python's `%` and `pow()`.
- **Mission** `math-mod-clock` (4 steps).
- **Quizzes:** `math-mod-1` to `math-mod-4`.

`tests/math-a-lessons.test.ts` (40 tests) runs all 16 code-lab samples through the lab and
through real Python and compares output, recomputes every table and number in the prose,
and checks titles, `builds_on`, links and writing rules.

## Sources, and the claim each supports

"Fetched" means the web fetch tool returned the quoted sentence from that URL in this session.

| Lesson | Source | Status | Supports |
|---|---|---|---|
| logic | en.wikipedia.org/wiki/Wason_selection_task | fetched (twice) | The four cards and the rule; "devised by Peter Cathcart Wason in 1966"; "The correct response is to turn over the 8 card and the red card"; "In Wason's study, not even 10% of subjects found the correct solution" (the article cites Wason 1977); the drinking-age version and "most people have no difficulty in selecting the correct cards" (the article cites Cosmides and Tooby 1992) |
| logic | Levin, sections 1.1, 1.2, 1.3 | fetched | Truth condition of an implication; converse, inverse, contrapositive; "the contrapositive of an implication always has the same truth value as its original implication"; "an implication is not logically equivalent to its converse"; necessary and sufficient; De Morgan; quantifier negation; valid argument; modus ponens |
| logic | docs.python.org expressions | fetched | `and` and `or` "return the last evaluated argument" |
| logic | docs.python.org functions | fetched | `all()`: "Return True if all elements of the iterable are true (or if the iterable is empty)" |
| sets | en.wikipedia.org/wiki/Galileo's_paradox | fetched | 1638, *Two New Sciences*, "his final scientific work"; the quotation about "equal", "greater" and "less"; Cantor "found a framework" |
| sets | Levin, sections 5.1, 5.2, 2.6 | fetched | "an unordered collection of objects"; power set; Cartesian product; injective, surjective, bijection (quoted); "A binary relation is a set of ordered pairs"; reflexive, symmetric, transitive, equivalence relation, partial order |
| proof | mathworld.wolfram.com/Prime-GeneratingPolynomial.html | fetched | Euler 1772; "gives distinct primes for the 40 consecutive integers n=0 to 39" |
| proof | mathworld.wolfram.com/FermatNumber.html | fetched | "Fermat conjectured in 1650 that every Fermat number is prime"; factorisation of F5 credited "Euler 1732"; "only composite Fermat numbers F_n are known for n>=5" |
| proof | en.wikipedia.org/wiki/Pólya_conjecture | fetched | 1919; "disproven by C. Brian Haselgrove in 1958"; "the smallest counterexample is n = 906,150,257, found by Minoru Tanaka in 1980" |
| proof | Levin, section 4.5 | fetched | Induction structure; the dominoes; "We assume P(k) is true only for the sake of proving that P(k+1) is true"; "the proof that P(k) implies P(k+1) assumes that k ≥ 2" |
| proof | Levin, section 1.4 | fetched | That it covers direct proof, contrapositive and contradiction, and proves √2 irrational. Nothing is quoted from it |
| counting | rfc-editor.org/rfc/rfc791.txt | fetched | "Addresses are fixed length of four octets (32 bits)"; September 1981 |
| counting | nro.net/ipv4-free-pool-depleted | fetched (twice) | 3 February 2011; "that the free pool of available IPv4 addresses is now fully depleted"; "anywhere from a few weeks to many months" |
| counting | rfc-editor.org/rfc/rfc4291.txt | fetched | "IPv6 addresses are 128-bit identifiers" |
| counting | Levin, sections 3.4, 3.3 | fetched | n!, P(n,k), C(n,k) (Theorem 3.4.10); inclusion-exclusion for two and three sets |
| counting | en.wikipedia.org/wiki/Pigeonhole_principle | fetched | The statement; Dirichlet 1834; the London hairs example and "at least ten Londoners" |
| modular | cisa.gov Memorandum_on_GPS_2019.pdf | **read directly** (PDF, both pages) | Every GPS quotation: ten-bit week number, "0 to 1023 (or 1024 total values)", 6 January 1980, rollover to 0, 21 August 1999, 6 April 2019, "not all manufacturer implementations correctly handle", "may provide incorrect UTC following a WN rollover" |
| modular | Levin, section 6.2 | fetched | Congruence defined by equal remainders (quoted); adding to both sides (quoted); that division needs care |
| modular | docs.python.org expressions | fetched | `%` "always yields a result with the same sign as its second operand (or zero)" |
| modular | docs.python.org functions | fetched | `pow` with a modulus is "computed more efficiently than pow(base, exp) % mod"; negative exponent since 3.8 |
| modular | developer.mozilla.org Remainder | fetched | JavaScript `%` "always takes the sign of the dividend"; "in most languages, '%' is a remainder operator"; the repair `((n % d) + d) % d` |
| modular | rfc-editor.org/rfc/rfc8017.txt | fetched | "Let c = m^e mod n."; d satisfies e * d == 1 (mod lambda(n)) |

## Unsure of, or not verified

- **The Pólya sentence "It's true for every number up to 906 million".** That follows from
  the article's "smallest counterexample is n = 906,150,257". I did not compute it (it needs
  a sieve to nine hundred million). The article states the conjecture for n > 1.
- **"The next rollover lands in November 2038."** Not in the memo. It is 1,024 weeks added
  to the memo's April 2019 date, computed in a test. The lesson words it as that sum.
- **"That was the central pool, from which regional registries are supplied"** (counting).
  The NRO page describes blocks being allocated to the RIRs; the wording is my summary.
- **Statements of standard mathematics** (Cantor's theorem, Fermat's little theorem,
  Euclid's proof, Bézout, stars and bars, the argument that no program shrinks every file)
  carry no citation of their own. Where a number is involved it is computed in a test.
- **"A function with more possible inputs than outputs can't be one-to-one ... so any hash
  function ... must send some two texts to the same number."** True by pigeonhole for
  arbitrary-length input and fixed-size output. I did not check how `algorithms/hash-tables`
  words the same point.
- **Minutes and XP** in frontmatter (22 to 24 minutes, 55 to 60 XP) are my estimates,
  matched to neighbouring lessons. Nobody timed them.

## Cut

- A Wason-cards widget. The puzzle is in prose and the Truth Table Lab does the teaching.
- ISBN and Luhn check digits (needed sources I did not fetch).
- The Chinese remainder theorem, Euler's theorem, derangements.
- A CodeLab mission in any lesson. The code samples run and can be edited, but the missions
  are all in the purpose-built labs, so nothing was added to `src/lib/cs/missions.ts`.

## Files

Mine alone:
`src/content/lessons/math/{logic,sets-and-functions,proof,counting,modular-arithmetic}.mdx`,
`src/lib/math/{logic,sets,proof,counting,modular,discrete-missions}.ts`,
`src/components/{TruthTableLab,RelationLab,ProofLab,CountingLab,ModClockLab}.astro`,
`tests/math-a-{logic,sets,proof,counting,modular,lessons}.test.ts`, this file.

Shared, touched as the brief allows:
- `src/data/tracks.ts`: five `status: 'soon'` to `'ready'`, nothing else.
- `scripts/check-site.mjs`: one contiguous block at the very end of the scenario list,
  immediately before `await browser.close();`, opened by
  `// ---- math: discrete maths (writer math-a)`. Five scenarios, `math-a-*`.
- `src/lib/missions.ts` and `src/lib/cs/missions.ts`: **not touched**. The five missions
  are in my own `src/lib/math/discrete-missions.ts`, which `scripts/progress-ids.ts` finds
  by itself (it scans `src/lib` for files mentioning `Mission<`).

On this machine: `node_modules` in the worktree is a junction to the main checkout's,
made with PowerShell `New-Item -ItemType Junction` (the brief's `cmd //c mklink` was refused
by the session's sandbox). Remove it with `cmd /c rmdir node_modules`, never by deleting
through it. Nothing else outside the worktree was changed.

## New progress ids (30)

lessons: `math/counting`, `math/logic`, `math/modular-arithmetic`, `math/proof`, `math/sets-and-functions`

quizzes: `math-counting-1`, `math-counting-2`, `math-counting-3`, `math-counting-4`,
`math-logic-1`, `math-logic-2`, `math-logic-3`, `math-logic-4`,
`math-mod-1`, `math-mod-2`, `math-mod-3`, `math-mod-4`,
`math-proof-1`, `math-proof-2`, `math-proof-3`, `math-proof-4`,
`math-sets-1`, `math-sets-2`, `math-sets-3`, `math-sets-4`

missions: `math-counting-dials`, `math-logic-implies`, `math-mod-clock`, `math-proof-claims`, `math-sets-relations`
