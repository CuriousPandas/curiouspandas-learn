# Handoff: math-b (probability and statistics block of the `math` trail)

Branch `cs/math-b`, based on main `362dbba`. Six lessons written, all `ready`:
`math/chance`, `math/bayes`, `math/random-variables`, `math/describing-data`,
`math/samples-and-tests`, `math/correlation-and-regression`.

## Broken, unverified or skipped: read this first

1. **Five links point at lessons other writers are producing**, and are 404 in this
   worktree. They resolve only if those lessons are written and merged:
   - `chance` -> `/learn/math/counting/` (also its `builds_on`)
   - `random-variables` -> `/learn/math/adding-up-slices/` (GoDeeper)
   - `correlation-and-regression` -> `/learn/math/matrices/` (real callout),
     `/learn/math/rates-of-change/` and `/learn/math/what-a-matrix-does-best/` (GoDeeper)

   `tests/math-b-lessons.test.ts` allows exactly these five to be unwritten and no others,
   and passes unchanged after the merge. `scripts/check-site.mjs` will report each as a dead
   link until its page exists. If one of those lessons is not written, remove the sentence
   that links to it; each is a pointer, and nothing else in the lesson depends on it.
2. **Expected test failures in this worktree, both from the merge not having happened:**
   - `tests/progress-ids.test.ts` "every current id is in the shipped list": my 30 new ids
     (listed below) are not in `tests/progress-ids.json`. I did not run `--write`.
   - `tests/tool-paths.test.ts` "every tool path is written...": `math/chance builds_on
     math/counting, which does not exist`. That test builds its lesson list from the files on
     disk, and `counting.mdx` is math-a's. It passes once that file exists.
3. **`scripts/check-site.mjs` exits 1 in this worktree**, for those five dead links and
   nothing else (256 pages, 190 scenarios). It was run in full in Chromium only. WebKit and
   Firefox were run for my six pages and scenarios with a runner of my own, not in full.
4. **Sources I could not open, and what I did instead** (nothing in the lessons rests on a
   source I did not read):
   - The ASA statement itself (Wasserstein and Lazar 2016, tandfonline): 403. I cite and
     quote the ASA's own release of 7 March 2016, which prints the six principles and the
     president's "first time" remark. The paper's informal definition of a p-value is NOT
     quoted; the definition quoted is Greenland et al.'s.
   - Bickel, Hammel and O'Connell 1975 (science.org): 403. Their abstract was read through
     PubMed's eutils endpoint; the lesson links the ordinary PubMed page for the same record
     (`pubmed.ncbi.nlm.nih.gov/17835295/`), which showed our fetcher a cookie wall. The
     whole-campus figures often quoted (8,442 men, 4,321 women) are on no page I read and are
     not in the lesson. The lesson uses only R's six-department table.
   - Anscombe 1973 and Hyndman and Fan 1996 (tandfonline, JSTOR): 403. Cited through R's
     documentation, which is what was read. No sentence is quoted from either paper.
   - Brown, Cai and DasGupta 2001 (Wald interval coverage): empty page. Dropped as a
     source. The coverage figures in the lesson (92.7%, 87.6%, Wilson 95.6%) are computed
     exactly by `exactCoverage` and tested against a brute-force sum.
   - Massachusetts Inspector General on Cash WinFall: 403. The planned opening was dropped;
     `random-variables` opens on the problem of points instead (Grinstead and Snell).
   - Royal Statistical Society statement on the Sally Clark case: 404. The prosecutor's
     fallacy example was dropped.
5. **Things I am unsure of:**
   - Evan Miller's rule of thumb `n = 16 σ²/δ²` is quoted as a rule for choosing a sample
     size. I could not confirm from the page text I was given which power it targets, so the
     lesson does not say; it states the exact power of this lesson's test at that size (77.5%,
     computed and tested).
   - Greenland et al. is quoted with the source's own spacing ("95 %").
   - The HBR sentence about Bing has an em dash in the original. It is quoted as two
     fragments either side of it so that no dash is altered.
   - Galton's text says 930 adult children and his table totals 928. The lesson gives
     neither, only the 205 parentages and the 1.08 factor.
   - "John" Tukey, "Francis" Anscombe and "Edward" Simpson: first names were not on the
     pages read, so the lessons say Tukey, F. J. Anscombe (as R's citation does) and Simpson.
   - The lessons were read by nobody but me. Statistics is where a second reader earns
     their keep; the definitions most worth a hostile read are the confidence interval and
     p-value sections of `samples-and-tests`, and the "conditionally independent" section of
     `bayes`.
6. **How sources were read.** Web pages through fetch sub-agents that returned verbatim
   quotes. PDFs (Grinstead and Snell, Gigerenzer, Galton, the MIT readings, the ASA release,
   the CS2023 Body of Knowledge) were saved by the fetcher and text-extracted locally with
   `pdftotext`; I read the passages myself.

## CS2023 coverage, against the unit topic lists (read from the Body of Knowledge PDF)

**MSF-Probability** (all six CS-core topics are taught):
1. Sample spaces, events, probability, conditional probability, Bayes' rule: `chance`, `bayes`.
   Independence, pairwise against mutual: `chance`.
2. Discrete random variables, indicator variables, independence of random variables,
   uniform/Bernoulli/binomial/geometric: `random-variables`.
3. Continuous distributions (uniform, exponential, normal), CDFs: `random-variables`.
4. Expectation, variance, law of large numbers, central limit theorem: `random-variables`.
5. Joint, marginal and conditional distributions, conditional expectation: `bayes` (the
   table) and `random-variables` (first die and sum).
6. Applications to computing (hash tables, UUIDs, predictive text, qubits, randomised
   quicksort, Monte Carlo), and probability against statistics as subjects: `chance`,
   `random-variables`.

   Left out: computing marginal and conditional distributions and conditional expectation
   for *continuous* variables (needs integrals; the GoDeeper points at math-c's lesson);
   expectation and variance of continuous variables are stated, not computed.

**MSF-Statistics**
1. Populations, samples, central tendency, variance, frequency tables, histograms,
   quantiles, IQR: `describing-data`.
2. Point estimation, maximum likelihood (computed for a proportion), confidence intervals:
   `samples-and-tests`. MAP is explained in GoDeeper only.
3. Sampling, bias, Bayesian against frequentist: `samples-and-tests`.
4. Correlation, regression: `correlation-and-regression`. MLE as least squares and MAP as
   regularised least squares are in GoDeeper, argued in words, not derived.
5. Smoothing: a GoDeeper paragraph in `describing-data` (moving average and moving median).
   **Dimension reduction and PCA are not taught**: one sentence points at
   `math/what-a-matrix-does-best`.
6. Hypothesis testing, overfitting, cross-validation for choosing a polynomial degree:
   `samples-and-tests`, `correlation-and-regression`.

   Left out: multivariate estimation beyond one x; the geometric reading of least squares;
   deriving anything with calculus.

**AI-Probability** (plan: partly closed by `bayes`): conditional independence, Monte Carlo
sampling (as an idea), a Bayesian network described in a GoDeeper paragraph with the
parameter-count argument, expected utility (GoDeeper in `random-variables`). Left for
`ai-foundations/reasoning-under-uncertainty`: exact inference and its complexity,
d-separation and Markov blankets, Gibbs sampling, Markov networks, HMMs, game theory.

**AI-ML** (plan: partly closed by `correlation-and-regression`): regression as supervised
learning named as such, linear regression as a simple statistical learner, mean squared
error and R squared, underfitting and overfitting, cross-validation, regularisation
(GoDeeper). Not touched: clustering, reinforcement learning, no free lunch, preprocessing
and missing values, classification metrics, ensembles, ethics.

**DM-Analytics** (plan: partly closed by `describing-data` and `correlation-and-regression`):
exploratory data analysis and descriptive statistics, the data science lifecycle (named,
with CS2023's own list and IBM's CRISP-DM caveat), regression, a first look at bias in data
through Simpson's paradox. Not touched: clustering and association, data acquisition and
governance, privacy, entity resolution, visualisation beyond histogram and scatter plot.

## Files

Mine alone:
- `src/content/lessons/math/{chance,bayes,random-variables,describing-data,samples-and-tests,correlation-and-regression}.mdx`
- `src/lib/math/prob.ts` (exact fractions, seeded generator, two-dice sample space),
  `bayes.ts`, `dist.ts` (random variables, normal curve), `stats.ts` (summaries, Berkeley
  data), `inference.ts` (intervals, A/B test, exact long-run rates), `regression.ts`,
  `prob-missions.ts` (all six missions)
- `src/components/{SampleSpaceLab,BayesLab,DistributionLab,DataLab,ABTestLab,RegressionLab}.astro`
- `src/styles/math-stats.css` (shared by those six, everything under `.mb`)
- `tests/math-b-prob.test.ts`, `math-b-stats.test.ts`, `math-b-missions.test.ts`, `math-b-lessons.test.ts`

Shared files touched:
- `src/data/tracks.ts`: `'soon'` -> `'ready'` on my six lines, nothing else.
- `scripts/check-site.mjs`: one contiguous block, opened by
  `// ---- math: probability and statistics (writer math-b)`, placed after the tool-lesson
  scenarios and immediately before `await browser.close();`. Six scenarios.
- `src/lib/missions.ts`: not touched. The missions are `Mission` objects exported from
  `src/lib/math/prob-missions.ts`, which `scripts/progress-ids.ts` collects by itself.
- No Python-subset changes, no CodeLab missions, nothing in `package.json`.

## Lesson by lesson

### math/chance - Sample spaces, events and independence
- **Lab**: `SampleSpaceLab`. Two dice, 36 outcomes, two events from a menu of 11. Exact
  fractions for A, B, A and B, A or B, A given B, B given A, and a verdict sentence. A
  seeded "Roll" gives one random run, labelled as such.
- **Ground truth**: every one of the 121 event pairs is compared with an independent
  enumeration in Python's `fractions`; addition and product rules checked for all pairs;
  rolls held within 4.5 standard deviations of the exact values on 40 seeds; the generator
  itself chi-squared on faces and on pairs over 20 seeds.
- **Mission** `math-chance-lab` (60 XP). Tempting wrong answer: mutually exclusive events
  offered as independent, an impossible event offered as exclusive, an event paired with
  itself. All refused (tested).
- **Quizzes**: `math-chance-1`, `-2`, `-3`.
- **Known rough edge**: the two menus change one at a time, so the pair on screen in between
  counts if it happens to answer a step. It was really shown, so I let it count.
- **Sources**: Grinstead and Snell PDF (opened, read: the de Méré wording, the definitions of
  sample space and distribution function); MathWorld de Méré's Problem (opened: he "posed the
  question to Pascal"); MacTutor Pascal (opened: five letters, summer 1654, "laid the
  foundation"); MIT 18.05 class 3 reading (opened, read: definitions of conditional
  probability and independence, the coin-in-honey sentence); RFC 9562 (opened: "122 bits
  total").

### math/bayes - Bayes, and the test that is 99% accurate
- **Lab**: `BayesLab`. Prevalence, sensitivity and specificity from menus of exact
  fractions; the natural-frequency table for 100,000 people; the chance a positive is real
  as a percentage and as an exact fraction; a second test; a seeded random town.
- **Ground truth**: all 100 menu combinations against Bayes' rule in Python's `fractions`,
  and against the odds form; the table sums to 1 exactly; the town within 4.5 standard
  deviations of the table on 30 seeds.
- **Mission** `math-bayes-lab` (70 XP). Tempting wrong answer: raise sensitivity to 100%
  (9.02% becomes 9.10%); also specificity 99.9% (49.8%, still under a half). Both refused.
- **Quizzes**: `math-bayes-1`, `-2`, `-3`.
- **Sources**: Gigerenzer et al. PDF (opened, read page 55: the problem verbatim, 160
  gynaecologists, 2007, 21%, 87%, the natural-frequency version); MIT class 3 and class 20
  readings (opened, read); Paul Graham, A Plan for Spam (opened: date, the three quotes);
  scikit-learn Naive Bayes (opened: the two quotes).
- **Unsourced but computed**: the 99%/99%/1-in-1,000 example and the spam word counts are
  invented and say so.

### math/random-variables - Expected value and the shape of chance
- **Lab**: `DistributionLab`. Six variables (die, two dice, 10 coin flips, rolls until a 6,
  an invented scratch card, exponential waiting time); draw samples of averages from a
  seed; bars for the run with the exact (or bell-curve) height drawn across each bar.
- **Ground truth**: means and variances against closed forms; the binomial against the
  C(n,k) formula; `erf` against Python's `math.erf` to 1e-12, and the normal CDF against
  `statistics.NormalDist` and a Simpson's-rule integral; the law of large numbers on 30
  seeds for every variable; the spread of sample means against sigma/sqrt(n), exactly by
  convolution and in simulation; the share within 1.96 standard errors against the exact
  share for dice; skewness of the waiting time before and after averaging.
- **Mission** `math-rv-lab` (60 XP). Order matters (100 rolls before 10,000; the raw shape
  before the averaged one).
- **Quizzes**: `math-rv-1`, `-2`, `-3`.
- **Sources**: Grinstead and Snell (opened, read: problem of points, definitions 6.1 and 6.3,
  Theorem 8.2); MIT class 6 reading (opened, read: the two informal statements and the
  formal ones); MacTutor Pascal (opened); Python `random` docs (opened: the "completely
  deterministic" sentence).
- **Not modelled, and the page says so**: dependence between draws, drifting
  distributions, heavy tails with no finite variance.

### math/describing-data - Mean, median, spread, and the average that lies
- **Lab**: `DataLab`. Eleven invented salaries, or 200 invented load times from a fixed
  seed; add values; mean, median, quartiles, IQR, standard deviation and a ten-bin
  histogram, original beside current.
- **Ground truth**: mean, median, both quartile rules, both variances and the 95th
  percentile against Python's `statistics` on the lab data and 40 random lists; the
  Berkeley counts against R's documented totals.
- **Mission** `math-data-lab` (60 XP). Tempting wrong answer: move the median by making one
  value bigger (it moves 3.2% however big); it takes four values. Tested, with the `why`.
- **Quizzes**: `math-data-1`, `-2`, `-3`.
- **Sources**: R docs and R source for UCBAdmissions (opened; counts copied from the data
  file and checked against the documented totals); Bickel et al. abstract (see above);
  Stanford Encyclopedia, Simpson's Paradox (opened); NIST handbook pages on EDA, location,
  scale and the histogram (opened); Python `statistics` docs (opened); R `quantile` docs
  (opened); IBM CRISP-DM overview (opened: "not strict"; the six phase names are NOT on
  that page as text, so the lesson takes the stage names from CS2023's own list, read in
  the PDF).

### math/samples-and-tests - Samples, confidence and the A/B test
- **Lab**: `ABTestLab`. Page A converts 10%; choose B's true rate, visitors per page, and
  whether to peek ten times. One experiment (rates, interval, p); 1,000 experiments (count
  "significant", beside the exact long-run rate); 100 confidence intervals drawn as bars
  with the misses dashed, beside the exact coverage.
- **Ground truth**: the z-test against the formula in Python; `exactSignificant` against a
  brute-force sum over every pair of counts; `exactPeeking` against an exhaustive walk over
  all 4,096 visitor sequences of a small case, and against no-peeking when there is one
  look; exact coverage against an untrimmed sum; simulated batches against their exact
  rates on 12 seeds for each of four settings; intervals on 30 seeds.
- **Every simulated number on the page sits beside its exact value**, tagged "one random
  run" (dashed) or "exact" (solid).
- **Mission** `math-ab-lab` (80 XP). Tempting wrong answer: reach "80% of the time" by
  peeking (93.2% at 5,000 visitors). Refused, with the reason.
- **Quizzes**: `math-tests-1`, `-2`, `-3`.
- **Sources**: Kohavi and Thomke, HBR (opened: the Bing story quotes); Evan Miller (opened:
  date, "Try 26.1%", the two other quotes); Greenland et al. on PMC (opened: the confidence
  interval sentence, misinterpretation 19, the p-value definition); the ASA release (PDF,
  read); NIST "What are confidence intervals?" (opened); MIT class 10, 17, 20 and 22 readings
  (PDFs, read).
- **Honest about itself**: the textbook (Wald) interval the lesson teaches covers 92.7% at
  200 visitors, and the page says so.

### math/correlation-and-regression - Correlation, regression and the line through the noise
- **Lab**: `RegressionLab`. Anscombe's four datasets and one invented noisy curve (a known
  degree-2 curve plus noise, fixed seed). Slope and intercept sliders with the learner's
  squared error against the minimum; r, the least-squares line, R squared; on the curve,
  polynomial degree with error on the fitted points and 5-fold cross-validated error.
- **Ground truth**: Anscombe's summary against R's documentation (mean 7.5, sd 2.03) and
  against Python's `statistics.correlation` and `linear_regression`; residuals sum to zero
  and are uncorrelated with x; a grid search finds no better line; polynomial fits
  interpolate when they should and satisfy the normal equations; leave-one-out
  cross-validation of a constant model against its closed form; the curve's true degree is
  recovered by held-back error and not by training error.
- **Mission** `math-regression-lab` (70 XP). Tempting wrong answer: degree 8, the lowest
  training error. Refused, with the reason.
- **Quizzes**: `math-regression-1`, `-2`, `-3`.
- **Sources**: R docs and R source for `anscombe` (opened; data copied from the file); NIST
  scatter plot, least squares and "R squared is not enough" pages (opened); Galton 1886 PDF
  (read: the two-thirds sentence, 205 parentages, the 1.08 factor); scikit-learn
  cross-validation and linear model guides (opened: the quotes); Python `statistics` docs
  (opened: "Added in version 3.10").
- **Caveat the page states**: cross-validation on 24 points is noisy, and the degree 2
  against degree 3 gap is small.

## New progress ids (30)

Lessons (6): `math/chance`, `math/bayes`, `math/random-variables`, `math/describing-data`,
`math/samples-and-tests`, `math/correlation-and-regression`

Quizzes (18): `math-chance-1..3`, `math-bayes-1..3`, `math-rv-1..3`, `math-data-1..3`,
`math-tests-1..3`, `math-regression-1..3`

Missions (6): `math-chance-lab`, `math-bayes-lab`, `math-rv-lab`, `math-data-lab`,
`math-ab-lab`, `math-regression-lab`

## Cut

- A CodeLab mission per lesson (would have needed entries in the shared `CODE_MISSIONS`
  registry); the code labs are plain samples, and each lab has its own mission.
- A simulation written by the learner in Python: the site's Python has no random module
  and I did not extend the engine. Simulation lives in the purpose-built labs.
- Cash WinFall, the Sally Clark case and Brown-Cai-DasGupta, for want of a readable source.
- A confounder dataset in the regression lab; correlation against causation is prose only.

## Results

All run on 2026-12-04 in this worktree, Windows, Node from the main checkout's `node_modules` (junction), Python 3.11.

- `npm test`: 1623 tests, 1621 pass, 2 fail. The two are the expected ones in item 2 above
  (`progress-ids`: 30 new ids; `tool-paths`: `math/counting` not on disk). No Python-differential
  failures appeared. Mine: math-b-prob 28, math-b-stats 18, math-b-missions 12, math-b-lessons 25,
  all passing.
- `npm run check`: 399 files, 0 errors, 0 warnings, 0 hints.
- `npm run build`: 255 pages, complete.
- `CHECK_PORT=4412 node scripts/check-site.mjs` (Chromium, all of it): 256 pages checked, 190
  scenarios run, exit 1 with 5 problems, all of them the dead links in item 1. My six pages:
  h1 present, errors=0, failed=0, no sideways scroll, no serious axe finding in light or
  dark. My six scenarios: all pass. The run took about 55 minutes.
- My own runner (gitignored, `.site-check/mathb-run.mjs`; the same page checks and the same
  six scenarios, at 1280 px and at 375 px): Chromium, WebKit and Firefox, each reporting only
  the same five dead links. I looked at the lab screenshots at both widths. Two things I
  changed after looking: a table header that broke as "Deg ree" on a phone, and bar labels for
  the scratch card, whose values (-1, 1, 9, 99) had been shown with two end labels like a ruler.
- Not run: the full `check-site.mjs` in WebKit or Firefox.

Commits on `cs/math-b`: library and missions; probability lessons; statistics lessons with
`tracks.ts`, the check-site block and the lesson tests; this file. The first two commits do
not build on their own (lessons exist while `tracks.ts` still says `soon`); the third does.
