"""Verify reviewed 2026–27 LEH notes by exact hunt code, not global footnote symbols."""
import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'draws.json'
SOURCE = ROOT / 'source-data/bc-harvest/leh-note-reconciliation.json'

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--pdf', type=Path)
    args = parser.parse_args()
    manifest = json.loads(SOURCE.read_text())
    if args.pdf:
        assert hashlib.sha256(args.pdf.read_bytes()).hexdigest() == manifest['sha256']
    raw = DATA.read_text()
    rows = json.loads(raw)
    by_code = {r['Code']: r for r in rows}
    assert len(rows) == len(by_code)
    for fix in manifest['corrections']:
        row = by_code[fix['code']]
        assert (row['Species'], row['MU'], row['Zone']) == (fix['species'], fix['mu'], fix['zone']), fix['code']
        if args.check:
            assert row['Notes'] == fix['notes'], fix['code']
        else:
            assert row['Notes'] in (fix['previous_notes'], fix['notes']), fix['code']
            row['Notes'] = fix['notes']
    if not args.check:
        DATA.write_text(json.dumps(rows, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))
    print('PASS:', len(manifest['corrections']), 'source-reviewed hunt-code notes')

if __name__ == '__main__':
    main()
