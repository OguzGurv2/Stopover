"""Reference values for the statistics tests in ../src/stats/*.test.ts.

Run with SciPy and statsmodels installed:
    python3 reference_values.py
The tests hardcode the printed values and name this script as their source. Nothing in the
build or the test run depends on Python.
"""
from importlib.metadata import version

import mmh3
import scipy
import statsmodels
from scipy.stats import chi2, chisquare, norm
from statsmodels.stats.proportion import (
    confint_proportions_2indep,
    power_proportions_2indep,
    proportion_confint,
    proportions_ztest,
    samplesize_proportions_2indep_onetail,
)

print(f"# scipy {scipy.__version__}, statsmodels {statsmodels.__version__}, mmh3 {version('mmh3')}")

print("\n## murmur3 x86_32 (mmh3.hash, signed=False)")
for text, seed in [("", 0), ("", 1), ("", 0xFFFFFFFF), ("a", 0), ("abc", 0), ("abcd", 0),
                   ("Hello, world!", 0x9747B28C), ("The quick brown fox jumps over the lazy dog", 0),
                   ("ü", 0), ("日本語", 0), ("🙂 ok", 0),
                   ("search-card-design-v1:search-card-design:0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d", 0),
                   ("search-card-design-v1:search-card-design:0a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d", 0x9E3779B9)]:
    print(repr(text), hex(seed), mmh3.hash(text.encode("utf-8"), seed, signed=False))

print("\n## normal cdf / sf / ppf")
for x in [-40, -8.5, -6, -3.2, -1.959963984540054, -1, -0.25, 0, 0.5, 1.644853626951472, 2.5, 7.5]:
    print(x, repr(norm.cdf(x)), repr(norm.sf(x)))
for p in [1e-12, 1e-6, 0.001, 0.02425, 0.025, 0.2, 0.5, 0.8, 0.975, 0.999, 1 - 1e-9]:
    print(p, repr(norm.ppf(p)))

print("\n## chi-square survival")
for x, df in [(0.0, 1), (0.5, 1), (3.841458820694124, 1), (10.83, 1), (25.0, 1), (60.0, 1),
              (2.0, 2), (13.8155, 2), (7.5, 3), (1.2, 4), (30.0, 4)]:
    print(x, df, repr(chi2.sf(x, df)))

print("\n## Wilson (proportion_confint method='wilson', alpha=0.05)")
for x, n in [(0, 10), (10, 10), (3, 10), (1, 1), (412, 10317), (0, 250), (250, 250), (50, 1000)]:
    print(x, n, [repr(v) for v in proportion_confint(x, n, alpha=0.05, method="wilson")])

print("\n## two-proportion: (x_t, n_t, x_c, n_c)")
cases = [(518, 10440, 440, 10560), (45, 1000, 30, 1000), (0, 200, 3, 210), (5, 40, 0, 38),
         (120, 120, 118, 120), (12, 1500, 12, 1500), (60, 2000, 40, 1000)]
for xt, nt, xc, nc in cases:
    z, p = proportions_ztest([xt, xc], [nt, nc], value=0, alternative="two-sided", prop_var=False)
    lo, hi = confint_proportions_2indep(xt, nt, xc, nc, method="newcomb", compare="diff", alpha=0.05)
    print((xt, nt, xc, nc), "z", repr(z), "p", repr(p), "newcombe", repr(lo), repr(hi))
    if xt > 0 and xc > 0:
        rl, rh = confint_proportions_2indep(xt, nt, xc, nc, method="log", compare="ratio", alpha=0.05)
        print("   ratio-log", repr(rl - 1), repr(rh - 1))

print("\n## sample size per arm (samplesize_proportions_2indep_onetail, two-sided)")
for pc, d, a, pw in [(0.04, 0.008, 0.05, 0.8), (0.04, 0.002, 0.05, 0.8), (0.1, 0.02, 0.05, 0.9),
                     (0.3, 0.05, 0.01, 0.8)]:
    print(pc, d, a, pw, repr(samplesize_proportions_2indep_onetail(d, pc, pw, ratio=1, alpha=a, alternative="two-sided")))
# Unequal split: nobs2 = ratio * nobs1 with prop2 the control. Report nobs1 (treatment) for ratio = n_c / n_t.
n1 = samplesize_proportions_2indep_onetail(0.008, 0.04, 0.8, ratio=0.5, alpha=0.05, alternative="two-sided")
print("treatment n for control/treatment ratio 0.5 (control half the size):", repr(n1), "control:", repr(n1 * 0.5))

print("\n## power at n per arm (power_proportions_2indep, two-sided)")
for n in [2000, 10317, 20000]:
    r = power_proportions_2indep(0.008, 0.04, n, ratio=1, alpha=0.05, alternative="two-sided", return_results=True)
    print(n, repr(float(r.power)))

print("\n## SRM chi-square goodness of fit")
for observed, weights in [([10560, 10440], [0.5, 0.5]), ([10560, 9900], [0.5, 0.5]),
                          ([5000, 5180], [0.5, 0.5]), ([3100, 6900], [0.3, 0.7]), ([400, 330, 270], [0.4, 0.3, 0.3])]:
    total = sum(observed)
    expected = [total * w for w in weights]
    stat, p = chisquare(observed, expected)
    print(observed, weights, repr(stat), repr(p))
