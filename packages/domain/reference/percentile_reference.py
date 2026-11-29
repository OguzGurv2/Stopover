"""Reference values for ../src/reliability/percentile.test.ts.

Run with NumPy installed:
    python3 percentile_reference.py
The tests hardcode the printed values and name this script as their source. Nothing in the
build or the test run depends on Python.

nearest-rank is NumPy's method="inverted_cdf" (Hyndman-Fan definition 1); linear is NumPy's
default method="linear" (Hyndman-Fan definition 7).
"""
import numpy as np

print(f"# numpy {np.__version__}")

SAMPLES = {
    "ten": [12, 3, 45, 7, 7, 30, 18, 3, 99, 21],
    "latencies": [212.4, 198.0, 240.7, 1310.2, 205.5, 220.1, 199.9, 260.3, 233.3, 215.0,
                  208.8, 2501.0, 219.4, 201.2, 230.0, 225.5, 211.1, 207.7, 245.6, 222.2],
    "hundred": list(range(1, 101)),
    "ties": [5, 5, 5, 5, 9],
    "two": [100, 200],
}
QS = [0, 1, 7, 25, 50, 90, 95, 99, 99.9, 100]

for name, values in SAMPLES.items():
    a = np.array(values, dtype=float)
    for method in ("inverted_cdf", "linear"):
        result = np.percentile(a, QS, method=method)
        print(name, method, [float(round(x, 10)) for x in result])
