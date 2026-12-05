# Handoff: writer math-c (linear algebra and calculus)

Branch `cs/math-c`, from main at 362dbba. Six lessons of the `math` trail, all `status: 'ready'`:
`vectors`, `matrices`, `what-a-matrix-does-best`, `rates-of-change`, `adding-up-slices`, `many-knobs`.

## Read this first: unverified, unsure, and expected failures

- **`tests/progress-ids.test.ts` fails, as the brief expects.** It is the only failure in `npm test`. The 30 new ids are listed at the end. I did not run `scripts/progress-ids.ts --write`.
- **Brin and Page's paper**: the Stanford page (`infolab.stanford.edu/~backrub/google.html`) refused connections from this machine on both http and https. I read the Internet Archive snapshot of 30 December 2024 and cite that snapshot. The page states no year, so the lesson says "in the late 1990s" and nowhere says 1998.
- **Sources I read only in part**:
  - Tai 1994 and Monaco and Anderson 1994: the PubMed records only (abstract for Tai; title and citation for the letter). The pubmed.ncbi.nlm.nih.gov pages answer a script with a cookie wall, so I read the same records through NCBI's E-utilities (`efetch`, PMIDs 8137688 and 7677819) and cite the PubMed pages. I have not read the letter's text. The lesson quotes only its title.
  - Rumelhart, Hinton and Williams 1986: the abstract on nature.com only (the article is paywalled).
  - GPT-3 paper: the arXiv abstract only.
  - Koren, Bell and Volinsky 2009: a PDF hosted for a Columbia course. IEEE's own copy is paywalled, and a copy on datajobs.com would not download. A course-hosted PDF may disappear.
- **Bolt's split times** were read off a rendered image of page 5 of the PDF, because the text layer of that table is scrambled (names and rows misaligned). The row is identified by the 9,58 in bold and "Bolt Usain / JAM / Fi". I zoomed in to confirm 2,88 (not 2,89, which is his semi-final). I found no source for "world record" in what I read, so the lesson does not say it.
- **Claims that rest on general mathematical knowledge and not on a page I opened**: the Cauchy-Schwarz inequality and the law of cosines (vectors, Go deeper); that SVD's rank-k cut is optimal (the error formula is tested, the optimality is the Eckart-Young theorem and is also what Funk's post says); Lagrange multipliers and saddle points (many-knobs, Go deeper; saddle points are in the Deep Learning chapter I read); "a computer keeps about 16 significant digits" (leans on this site's own floating-point lesson); the best gap being near the square root of the precision (shown by the lab's own sweep, where 1e-8 is best).
- **The lessons' `minutes` are estimates.** Nobody has timed a learner.
- **Not checked by me**: the weekly link checker (`scripts/check-links.mjs`) against my new source URLs. The PubMed and nature.com addresses will probably come back "unchecked" (they refuse scripts); the worldathletics.org download URL answered 200 with the PDF.
- **Full `check-site` run**: done once, in Chromium only, on port 4413: 256 pages and 190 scenarios, "All 446 checks passed". The whole site was not run in WebKit or Firefox. My six pages and six scenarios were, through a filtered copy of the real script, and passed in all three.
- One sentence of prose ("it isn't square", in what-a-matrix-does-best) was changed after that full run. The build, the lessons test and `astro check` were run again after it; the full site check was not.

## What I cut, and CS2023 topics not covered

MSF-Linear (topic list from `src/data/cs2023-coverage.json`):

| Topic | Where | Notes |
|---|---|---|
| Vectors, operations, geometric meaning, angles | vectors | main path, lab |
| Matrices and matrix operations | matrices | apply, multiply. **Transpose is only used in Go deeper** (what-a-matrix-does-best), never taught in a main path. Matrix addition is not taught |
| Ax = b | matrices | main path, program |
| Geometric transformations | matrices | lab. Translation and homogeneous coordinates in Go deeper only |
| Row reduction | matrices | worked example in exact fractions plus a program. No interactive stepper: I cut it to keep one lab per lesson |
| Linear independence, span, basis | vectors | in 2D, through lab steps 3 and 4. Formal definitions in Go deeper |
| Orthogonality, projection | vectors | main path |
| Least squares | vectors and what-a-matrix-does-best | **Go deeper only, one paragraph each.** Not taught. The plan gives fitting a line to `correlation-and-regression` (writer b) |
| Bezier curves | vectors | main path, short, with a program |
| Eigenvectors and eigenvalues | what-a-matrix-does-best | main path, 2 by 2, power iteration program |
| PCA | what-a-matrix-does-best | **Go deeper only, one paragraph** |
| SVD | what-a-matrix-does-best | main path, lab |
| PageRank | what-a-matrix-does-best | main path, program |

MSF-Calculus:

| Topic | Where | Notes |
|---|---|---|
| Limits | rates-of-change | computed numerically in the main path ("what the slope settles on"). The word, the definition and the notation are in Go deeper, as the brief required |
| Sequences and series | adding-up-slices | **Go deeper only** |
| Derivatives and computation rules | rates-of-change | power, sum, constant-multiple in the main path. Product rule stated in Go deeper only |
| Integration and the fundamental theorem | adding-up-slices | main path, lab, program |
| Parametric and polar forms | - | **Left out.** A Bezier curve is a parametric curve and the vectors lesson never says the word. Polar form appears nowhere |
| Taylor series | rates-of-change | **Go deeper only** |
| Partial derivatives | many-knobs | main path, worked example |
| Chain rule, backpropagation | many-knobs | main path, lab, program |
| Convexity, global vs local minima | many-knobs | main path with a program. The definition of convex is in Go deeper |
| Constrained optimisation | many-knobs | **Go deeper only, one paragraph** |
| ODEs and Euler's method | adding-up-slices | Euler's method in the main path with a program. The term "ordinary differential equation" is in Go deeper |
| Kinematics | rates-of-change, adding-up-slices | velocity and acceleration as slopes; distance as area |

AI-ML (the part the plan row gives `many-knobs`): the chain rule as backpropagation, gradient descent with the learning rate worked in numbers, gradient checking, local minima. Nothing else in that unit.

Also cut: CodeLab **missions** for the programs. Every lesson has two or three CodeLab programs the learner can edit and run, with no mission attached, so that I added nothing to the shared `CODE_MISSIONS` registry in `src/lib/cs/missions.ts`. The XP-bearing missions are the six lab missions.

## Shared files touched

- `src/data/tracks.ts`: `'soon'` to `'ready'` on my six lines only.
- `scripts/check-site.mjs`: one block at the end of the scenario list, opened by `// ---- math: linear algebra and calculus (writer math-c)`, six scenarios named `math-c-*`.
- Nothing in `src/lib/missions.ts`, `src/lib/cs/missions.ts`, `src/lib/py`, `src/lib/nn`, `NeuralPlayground.astro`, `tests/progress-ids.json`, `cs2023-coverage.json`, `expeditions.ts`, workflows, `package.json` or the lockfile.
- On this machine only: `node_modules` in the worktree is a junction to the main checkout's (made with PowerShell `New-Item -ItemType Junction`, because the sandbox refused `cmd`). Remove it with `cmd /c rmdir node_modules`, never by deleting through it.

## The lessons

### 1. math/vectors

- Lab: `VectorLab.astro`, state in `src/lib/math/linalg-labs.ts` (`VectorLab`), arithmetic in `linalg.ts`.
- Ground truth (`tests/math-c-linalg.test.ts`): 3-4-5 triangles, exact right angles, `cos = 24/25` for (3,4) and (4,3), projection checked by the leftover being orthogonal, Bezier against its closed form at 21 values of t.
- Rounding: `show()` rounds to 2 places (3 for cosine, 1 for the angle), strips trailing zeros and never prints `-0`. Asserted. Found on the way: the cosine of (3,1) and (6,2) is 0.9999999999999998 and the angle 1.2e-6 degrees, so the lab compares with a tolerance and displays through `show()`.
- Mission `math-vector-lab` (4 steps). Refused in tests: a zero vector as a "right angle"; the same vector twice or an opposite one as "same way, different length"; reaching the target with two parallel vectors; states passed through while typing.
- Quizzes: `math-vectors-1`, `-2`, `-3`.
- Programs: toy word-vector arithmetic (invented numbers, said so), Bezier point by repeated mixing.

### 2. math/matrices

- Lab: `MatrixLab.astro`, state `MatrixLab` in `linalg-labs.ts`.
- Ground truth: hand-checkable products ([[1,2],[3,4]] times [[5,6],[7,8]]), exact quarter turns, determinants, inverse times matrix is the identity. Row reduction is exact fractions on bigint (`rowReduce`), checked step by step against the grid printed in the lesson, and on a 3 by 3 system, a no-solution system, a many-solution system and one needing a row swap.
- Mission `math-matrix-lab` (4 steps). Refused: the clockwise turn, a half turn, a shear the other way up, the all-zero matrix as "flattened", swapping the order of two matrices that commute. Each step's tag waits for the one before, because typing the quarter turn cell by cell passes through a singular matrix.
- Quizzes: `math-matrices-1`, `-2`, `-3`.
- Programs: matrix multiplication (both orders), Gauss-Jordan elimination. The lesson tells the learner to try `solve([[1e-20, 1, 1], [1, 1, 2]])`, which prints the wrong answer `[0.0, 1.0]`; the test asserts that, and that swapping the rows gives `[1.0, 1.0]`.

### 3. math/what-a-matrix-does-best

- Lab: `RatingsLab.astro`, state `RatingsLab` in `linalg-labs.ts`, decomposition in `src/lib/math/svd.ts` (one-sided Jacobi).
- Ground truth (`tests/math-c-svd.test.ts`): reconstruction, orthonormal U and V, `A v = s u` for every pattern, sorted non-negative strengths, and the rank-k error equal to the root sum of squares of the dropped strengths, on the lab's table, on tall, wide and rank-deficient matrices and on 60 seeded random ones. Paper-checkable cases: diagonal matrices, [[3,0],[4,5]] with singular values sqrt(45) and sqrt(5), a rank-one table, a rotation. Power iteration against the known eigenvalues of [[2,1],[1,2]]. PageRank on a four-page web against a solution of the linear equations worked out in the test, and against being an eigenvector with eigenvalue 1.
- The ratings are invented (six people, five films). The lesson and the lab both say so.
- **Something a reviewer should look at**: the two strongest patterns are "overall level of the scores" and "action against romance", not "action" and "romance". The lesson says this plainly and a test pins it. An earlier draft of the mission debrief said the lab found the two genres, which was wrong, and I corrected it.
- Mission `math-ratings-lab` (3 steps). Refused: keeping more patterns than needed; an edit that two patterns still absorb.
- Quizzes: `math-eigen-1`, `-2`, `-3`.
- Programs: power iteration, PageRank on four pages.
- Go deeper notes that the PageRank formula as the paper prints it gives scores summing to the number of pages, while the paper says they sum to one, and that the paper's sentence about `d` reads the other way from its formula. The first is computed in a test. Both are my reading of the paper and worth a reviewer's eye.

### 4. math/rates-of-change

- Lab: `SlopeLab.astro`, state `SlopeLab` in `src/lib/math/calculus-labs.ts`, arithmetic in `calculus.ts`.
- Ground truth (`tests/math-c-calculus.test.ts`): closed forms for the error as well as the answer. Forward difference on x² is off by exactly h; on x³ - 3x at 2 by 6h + h², central by h². Every curve's rule is checked against a numerical slope, and every curve's area function against the curve.
- Rounding: estimates to 6 places, errors to 3 significant figures (`showSmall`), asserted, including the table the lesson prints (6.004086 at 1e-13, 5.329071 at 1e-15).
- Mission `math-slope-lab` (4 steps). Refused: reaching step 3's accuracy by shrinking h instead of changing method; a nearly flat point for step 4. A point where the curve is undefined (1/x at 0) records nothing and shows "undefined".
- Quizzes: `math-rates-1`, `-2`, `-3`.
- Programs: rule against two-point slope; the gap that is too small.

### 5. math/adding-up-slices

- Lab: `SliceLab.astro`, state `SliceLab` in `calculus-labs.ts`.
- Ground truth: under x² on 0 to 3, left = 9 - 13.5/n + 4.5/n², right = 9 + 13.5/n + 4.5/n², midpoint = 9 - 2.25/n², trapezoid = 9 + 4.5/n², at eight values of n. All four rules converge to the exact area for all four curves. Simpson exact for a parabola. Euler's method against the exact halving, and against 80e^(-2.5).
- Mission `math-slice-lab` (4 steps). Refused: switching rule to pass the left-edge step; the right-edge rule for the "8 slices or fewer" step.
- Quizzes: `math-slices-1`, `-2`, `-3`.
- Programs: trapezoids through unevenly spaced points (invented data, said so), running area against x³/3, Euler's method on a cooling cup (an invented example with an invented rate).

### 6. math/many-knobs

- Lab: `KnobLab.astro`, state `KnobLab` in `src/lib/math/gradient.ts`, mission in `calculus-labs.ts`.
- Ground truth (`tests/math-c-gradient.test.ts`): the backward pass against the formula 2(wx + b - y)x at 60 settings, against nudging, and step by step (-10, -10, -10, -10, -20). Learning-rate behaviour against the closed form (miss multiplied by 1 - 10 rate).
- **Reuse of `src/lib/nn/mlp.ts`**: not changed. A test recovers the gradient `MLP.train()` used from how far one step moved each knob, and checks it against nudging every knob, for three network shapes, to a relative error under 1e-4. That is the evidence for the lesson's sentence that the playground's backward pass "is tested against nudging every one of its knobs". The lesson links to `ml/what-is-learning` for the playground and does not embed `NeuralPlayground` again.
- Agreement with `ml/what-is-learning`: same words (knobs, loss, learning rate, "too large overshoots"), and the lesson quotes it. `ml/neural-networks` says backpropagation "was widely adopted in the 1980s"; this lesson cites the 1986 paper and, in Go deeper, the survey's account of earlier work. `llm/attention` is linked from vectors for its dot products.
- Mission `math-knob-lab` (5 steps). Refused: nudging one knob twice; nudges either side of a step; the rate 0.2 that bounces for ever; two growing steps, a reset, then one more.
- Quizzes: `math-knobs-1`, `-2`, `-3`.
- Programs: nudging against the chain rule plus six training steps; two valleys from two starts.

## Sources

"Read" means I fetched the page and read the passage the claim rests on. Quotations in the lessons were copied from the fetched text.

| Source | Status | Supports |
|---|---|---|
| Mikolov et al. 2013, arXiv 1301.3781 (PDF) | Read | King/Queen sentence, "by cosine distance", discarding the question words, "room for further improvements", four authors at Google |
| Interactive Linear Algebra (Margalit, Rabinoff): front page, row-reduction, matrix-multiplication, determinants-volumes, eigenvectors | Read | further reading; "eigen" translation; the row-operations sentence |
| Pomax, A Primer on Bezier Curves | Read | "the result of linear interpolations"; fonts and SVG; Bezier 1962 at Renault, de Casteljau 1959 at Citroen |
| MDN CSS `matrix()` | Read. The URL I first tried redirected; the lesson cites the new address | six parameters, which four are the linear part, the homogeneous matrix |
| MDN CSS `rotate()` | Read | "a positive angle denotes a clockwise rotation" |
| Simon Funk, "Try This at Home", 11 Dec 2006 | Read | 100M ratings, 17K films, 500K users, 8.5B cells, one in eighty five, forty aspects, 20M, "400 times less", tied for third, "exactly an SVD if..." |
| Koren, Bell, Volinsky 2009 (Columbia-hosted PDF) | Read | prize terms, data size, "Conventional SVD is undefined...", what factors measure, "uninterpretable dimensions", still in first place at time of writing |
| Brin and Page (Internet Archive snapshot) | Read. Original host could not be opened | random surfer, d = 0.85, "principal eigenvector", 26 million pages, the printed formula |
| DLV biomechanics report, Berlin 2009, Sprint Men | Read (page 5 as an image) | all of Bolt's times, reaction time, the event and year |
| OpenStax Calculus 1: 3.1, 3.3, 5.1, 5.3 | Read | secant slopes and difference quotients, power/sum/constant-multiple rules, left and right endpoint sums, both parts of the fundamental theorem |
| OpenStax Calculus 2: 3.6, 4.2 | Read | "antiderivatives of many functions either cannot be expressed..."; midpoint, trapezoid and Simpson error bounds; Euler's method |
| OpenStax Calculus 3: 4.3, 4.6 | Read | partial derivatives by holding the others constant; gradient as the direction of greatest increase |
| Baydin et al. survey, arXiv 1502.05767 (PDF) | Read | round-off against truncation; "only one application of the reverse mode"; "small constant factor"; the history (Linnainmaa, Werbos); backprop as a special case |
| Tai 1994, PubMed 8137688 | Abstract read through E-utilities. The pubmed page itself could not be opened by script | title, journal, date, the method as described, 0.4%, "by a great margin" |
| Monaco and Anderson 1994, PubMed 7677819 | Record read through E-utilities (title and citation). Letter text not read | the letter's title and date |
| Rumelhart, Hinton, Williams 1986 (nature.com) | Abstract read | the quoted description of the procedure, the date |
| Brown et al. 2020, arXiv 2005.14165 | Abstract read | "175 billion parameters" |
| Goodfellow et al., Deep Learning ch. 6 and ch. 4 | Read (the HTML is a PDF conversion with broken spacing; I read through it) | "refers only to the method for computing the gradient"; local minima; "settle for finding a value of f that is very low" |
| Stanford CS231n notes, neural-networks-3 | Read | centred formula; "relative error > 1e-2 usually means the gradient is probably wrong" |
| Stanford `infolab` original of Brin and Page | **Could not open** (connection refused) | not cited |
| Koren et al. on datajobs.com | **Could not open** | not cited |
| Stanford ilpubs copy of the PageRank technical report | **Could not open** (HTTP 500) | not cited |

Things I dropped because I had no source: that Netflix announced the prize in October; "world record" for 9.58; any date for the trapezoid rule's age; that numerical libraries use partial pivoting (replaced by a failure the learner can run); Runge-Kutta; OpenAI as the GPT-3 authors' affiliation.

## New progress ids (30)

Lessons: `math/vectors`, `math/matrices`, `math/what-a-matrix-does-best`, `math/rates-of-change`, `math/adding-up-slices`, `math/many-knobs`.

Quizzes: `math-vectors-1`, `math-vectors-2`, `math-vectors-3`, `math-matrices-1`, `math-matrices-2`, `math-matrices-3`, `math-eigen-1`, `math-eigen-2`, `math-eigen-3`, `math-rates-1`, `math-rates-2`, `math-rates-3`, `math-slices-1`, `math-slices-2`, `math-slices-3`, `math-knobs-1`, `math-knobs-2`, `math-knobs-3`.

Missions: `math-vector-lab`, `math-matrix-lab`, `math-ratings-lab`, `math-slope-lab`, `math-slice-lab`, `math-knob-lab`.

## How I checked

- `node --test tests/math-c-*.test.ts`: 108 tests, 108 pass.
- `npm test`: every test passes except `progress-ids` (see top).
- `npm run check`: 0 errors, 0 warnings, 0 hints. `npm run build`: 255 pages.
- My six pages and six scenarios through the real `check-site.mjs` logic (a filtered temporary copy, not committed) in Chromium, WebKit and Firefox: all passed, including axe in light and dark and no sideways scroll at 375 px.
- I looked at each lab at 1280 and 375 px, light and dark. Two things were wrong and are fixed: table headings breaking in the middle of a word on a phone ("Weddin g", "lo ss").
