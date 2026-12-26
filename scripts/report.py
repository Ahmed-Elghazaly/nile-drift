"""Print the Markdown tables used in docs/ACCURACY.md and docs/CLIMATOLOGY.md from the
JSON results, so the documents never drift from the numbers.

Usage: python -I scripts/report.py
"""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
A = json.load(open(os.path.join(ROOT, "docs", "accuracy.json")))
RW = json.load(open(os.path.join(ROOT, "docs", "accuracy-random-walk.json")))
C = json.load(open(os.path.join(ROOT, "docs", "climatology.json")))
D = json.load(open(os.path.join(ROOT, "docs", "delta-drifters.json")))
L = ["1", "2", "3", "5", "7", "10"]

print("## segments\n")
print("| Group | Stretches | Drifters |\n| --- | ---: | ---: |")
for k, v in A["segments"].items():
    print(f"| {k} | {v['n']:,} | {v['drifters']} |")

for kind in ("undrogued", "drogued"):
    print(f"\n## test {kind}: median separation km (mean in brackets)\n")
    print("| Model | " + " | ".join(f"{x} d" for x in L) + " | Skill 3 d | Skill 10 d |")
    print("| --- | " + " | ".join("---:" for _ in L) + " | ---: | ---: |")
    for name, m in A["test"][kind].items():
        cells = " | ".join(f"{m[x]['median_km']:.1f} ({m[x]['mean_km']:.1f})" for x in L)
        print(f"| {name} | {cells} | {m['3']['skill']:.2f} | {m['10']['skill']:.2f} |")

print("\n## fit scan, undrogued: mean 3-day separation (km)\n")
winds = sorted({float(k.split(",")[1].split("=")[1]) for k in A["undrogued_fit_scan"]})
stokes = sorted({float(k.split(",")[0].split("=")[1]) for k in A["undrogued_fit_scan"]})
print("| Stokes \\ wind | " + " | ".join(f"{w * 100:g} %" for w in winds) + " |")
print("| --- | " + " | ".join("---:" for _ in winds) + " |")
for s in stokes:
    print(f"| {s:g} | " + " | ".join(f"{A['undrogued_fit_scan'][f'stokes={s:g},wind={w:g}']['3']['mean_km']:.2f}" for w in winds) + " |")

print("\n## random walk scan (fit half): share inside 50 % / 90 % circles\n")
print("| K (m²/s) | " + " | ".join(f"{x} d" for x in L) + " |")
print("| ---: | " + " | ".join("---:" for _ in L) + " |")
for K, c in RW["undrogued_fit_K_scan"].items():
    print(f"| {float(K):g} | " + " | ".join(f"{c[x]['inside50']:.2f} / {c[x]['inside90']:.2f}" for x in L) + " |")

print("\n## random flight scan (fit half)\n")
print("| sigma (m/s) | T (days) | " + " | ".join(f"{x} d" for x in L) + " | Badness |")
print("| ---: | ---: | " + " | ".join("---:" for _ in L) + " | ---: |")
for k, v in A["undrogued_fit_flight_scan"].items():
    s, t = k.split(",")
    c = v["coverage"]
    print(f"| {s.split('=')[1]} | {t.split('=')[1]} | " + " | ".join(f"{c[x]['inside50']:.2f} / {c[x]['inside90']:.2f}" for x in L) + f" | {v['badness']:.3f} |")

print("\n## test coverage, undrogued\n")
print("| Lead | Inside 50 % circle | Inside 90 % circle | Median 50 % radius | Median 90 % radius |")
print("| --- | ---: | ---: | ---: | ---: |")
for x in L:
    c = A["test_coverage"]["undrogued"][x]
    print(f"| {x} d | {c['inside50'] * 100:.0f} % | {c['inside90'] * 100:.0f} % | {c['median_r50_km']:.0f} km | {c['median_r90_km']:.0f} km |")

print("\n## delta drifters\n")
print(json.dumps(D["summary"], indent=1))

print("\n## climatology\n")
for mouth, v in C["mouths"].items():
    a = v["all"]
    print(f"\n### {mouth}: washed up within 90 d {a['beached'] * 100:.1f} %, within 7 d {a['within7'] * 100:.1f} %, in Egypt {a['egypt'] * 100:.1f} % "
          f"(within 7 d {a['egypt_within7'] * 100:.1f} %)\n")
    print("| Month thrown | Ashore within a week | Median days to shore | Egypt | Israel | Lebanon | Other |")
    print("| --- | ---: | ---: | ---: | ---: | ---: | ---: |")
    months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    for i, m in v["by_month"].items():
        cc = m["countries"]
        eg, il, lb = cc.get("Egypt", 0), cc.get("Israel", 0), cc.get("Lebanon", 0)
        other = max(0.0, m["beached"] - eg - il - lb)
        print(f"| {months[int(i) - 1]} | {m['within7'] * 100:.0f} % | {m['median_days']:.1f} | {eg * 100:.0f} % | {il * 100:.0f} % | {lb * 100:.0f} % | {other * 100:.0f} % |")
