"""Validate the source-owned LEH zone filter in the generated site.

Previously this step rewrote exact JavaScript snippets; keeping the runtime
implementation in maps.js eliminates duplicate selection logic and fragile
format-sensitive build patches.
"""
from pathlib import Path

root = Path(__file__).resolve().parent
source = (root / "maps.js").read_text(encoding="utf-8")
built = (root / "site/maps.js").read_text(encoding="utf-8")
for name in ("_fullMapClearLEHZoneFilter", "_fullMapSelectLEHZoneFeature", "_fullMapDrawMatchesLEHZone"):
    assert source.count("function " + name + "(") == 1, name
    assert built.count("function " + name + "(") == 1, name
assert "_fullMapSelectLEHZoneFeature(f);" in built
assert "_fullMapRowMatchesBC(r) && _fullMapDrawMatchesLEHZone(r)" in built
assert "_lehGetZones(mus).then(data =>" in built
print("LEH zone filtering: source-owned selection and build contract validated.")
