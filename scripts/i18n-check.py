# Checks a translation file against the key list: every key present, same {n} placeholders,
# brand names kept. Usage: python scripts/i18n-check.py scripts/i18n-keys.json public/i18n/ta.json
import json, re, sys
keys = json.load(open(sys.argv[1], encoding="utf8"))
d = json.load(open(sys.argv[2], encoding="utf8"))
ph = lambda s: sorted(re.findall(r"\{\d+\}", s))
bad = []
for k in keys:
    if k not in d or not str(d[k]).strip():
        bad.append(("missing", k))
    elif ph(k) != ph(d[k]):
        bad.append(("placeholders", k, d[k]))
    else:
        for b in ["AprilSe", "SalarySe", "SmartPerks"]:
            if b in k and b not in d[k]:
                bad.append(("brand " + b, k, d[k]))
extra = [k for k in d if k not in keys]
sys.stdout.reconfigure(encoding="utf-8")
for b in bad[:60]:
    print(*b, sep=" | ")
print(f"{len(keys)} keys, {len(bad)} problems, {len(extra)} extra")
sys.exit(1 if bad else 0)
