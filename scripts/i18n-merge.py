# Merges a batch of translations (scripts/i18n-2/<code>.json) into public/i18n/<code>.json and
# adds keys that differ only in a plural or a split month and year.
# Usage: python scripts/i18n-merge.py bn mr ta …
import json, sys
for code in sys.argv[1:]:
    main_p = f"public/i18n/{code}.json"
    d = json.load(open(main_p, encoding="utf8"))
    d.update(json.load(open(f"scripts/i18n-2/{code}.json", encoding="utf8")))
    if "Deleted {0} payslip." in d:
        d.setdefault("Deleted {0} payslips.", d["Deleted {0} payslip."])
    d.pop("Deleted {0} payslip{1}.", None)
    json.dump(dict(sorted(d.items())), open(main_p, "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(code, len(d))
