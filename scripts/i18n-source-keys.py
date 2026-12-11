# Adds English strings written in source (t("…"), t(`…`), en: "…") from files the harvest test
# can't render, as translation keys. Usage: python scripts/i18n-source-keys.py out.json file...
import json, re, sys
out, files = sys.argv[1], sys.argv[2:]
MONTHS = "January February March April May June July August September October November December".split()
num = re.compile(r"₹\s?\d(?:[\d,]*\d)?(?:\.\d+)?(?:\s?(?:L|lakh|Cr|K)\b)?|\d(?:[\d,]*\d)?(?:\.\d+)?%?|\b(?:" + "|".join(MONTHS) + r")\b")
pat = re.compile(r"""(?:\bt\(|\ben:\s*)(?:"((?:[^"\\]|\\.)*)"|`((?:[^`\\]|\\.)*)`)""")
keys = set()
for f in files:
    s = open(f, encoding="utf8").read()
    for m in pat.finditer(s):
        raw = m.group(1) if m.group(1) is not None else m.group(2)
        raw = raw.replace('\\"', '"').replace("\\'", "'")
        n = [0]
        def ph(_):
            n[0] += 1
            return "{%d}" % (n[0] - 1)
        # ${…} and numbers become placeholders in order of appearance.
        key = re.sub(r"\$\{[^}]*\}|" + num.pattern, ph, raw).strip()
        if re.search(r"[A-Za-z]{2,}", key) and not re.fullmatch(r"[\w.-]+", key) or " " in key:
            keys.add(key)
json.dump(sorted(keys), open(out, "w", encoding="utf8"), ensure_ascii=False, indent=1)
print(len(keys))
