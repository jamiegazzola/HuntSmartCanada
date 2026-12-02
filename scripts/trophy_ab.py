"""Stream anonymized Class 1 bighorn legal-harvest records from Alberta's workbook.

The Alberta.ca monitoring dataset (1971–2025) contains *all* causes of death.
Registration numbers are sometimes reused across seasons. A row is a registration,
not a successful hunter survey response. Never expose the source ID to clients.
"""
from datetime import date, datetime
from pathlib import Path
import math
import re

from openpyxl import load_workbook


SOURCE_URL = "https://www.alberta.ca/bighorn-sheep-management"
UNITS_REFERENCE = "https://doi.org/10.1111/1365-2664.13562"
METRICS = {
    "age": ["Age at harvest", "years"],
    "hornLengthDifference": ["Horn length difference (left vs right)", "cm"],
    "hornBaseDifference": ["Base circumference difference (left vs right)", "cm"],
    "hornLongest": ["Longest horn", "cm"],
    "hornBaseAverage": ["Average horn base circumference", "cm"],
    "hornLeft": ["Left horn length", "cm"],
    "hornRight": ["Right horn length", "cm"],
    "hornBaseLeft": ["Left horn base circumference", "cm"],
    "hornBaseRight": ["Right horn base circumference", "cm"],
}
HEADERS = (
    "Kill Date", "Year", "Wildlife Management Unit", "Gender", "Age",
    "Left Base Horn Circumfrence", "Right Base Horn Circumfrence", "Left Horn Length",
    "Right Horn Length", "Average Base Circumference", "Longest Horn", "Registration Number",
)


def finite_number(value):
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if math.isfinite(result) else None


def current_wmus():
    """Use the actual polygons. No historical suffix stripping or nearest-unit matching."""
    app = Path(__file__).resolve().parents[1]
    return {
        code for part in sorted(app.glob("ab-wmu-geojson-[123].js"))
        for code in re.findall(r'"WMUNIT_NUM"\s*:\s*"([0-9A-Za-z]+)"', part.read_text())
    }


def measured_horns(row, year):
    # Methods and cm units: Poisson et al., doi:10.1111/1365-2664.13562.
    # Conservative QA bounds omit suspect values, without removing the registration.
    left_base, right_base, left_length, right_length, mean_base, longest = map(finite_number, row[6:12])
    if year == 2025:
        # The furnished sheet interleaves length and base columns for every legal 2025
        # row. Only the two explicitly named summary measures are safe to label.
        # Verify both values against the side pairs but do not assign laterality.
        right_base, left_length = left_length, right_base

    metrics = {}
    if mean_base is not None and not 20 <= mean_base <= 50:
        left_base = right_base = mean_base = None
    if longest is not None and not 60 <= longest <= 130:
        left_length = right_length = longest = None

    bases = [v for v in (left_base, right_base) if v is not None]
    lengths = [v for v in (left_length, right_length) if v is not None]
    if bases and all(20 <= v <= 50 for v in bases):
        if mean_base is None or abs(mean_base - sum(bases) / len(bases)) <= 0.1:
            if mean_base is not None and len(bases) == 2:
                metrics["hornBaseAverage"] = mean_base
            if year < 2025:
                if left_base is not None:
                    metrics["hornBaseLeft"] = left_base
                if right_base is not None:
                    metrics["hornBaseRight"] = right_base
    if lengths and all(0 < v <= 130 for v in lengths):
        if longest is None or abs(longest - max(lengths)) <= 0.1:
            if longest is not None:
                metrics["hornLongest"] = longest
            if year < 2025:
                if left_length is not None:
                    metrics["hornLeft"] = left_length
                if right_length is not None:
                    metrics["hornRight"] = right_length
    if 'hornLeft' in metrics and 'hornRight' in metrics:
        metrics['hornLengthDifference'] = abs(metrics['hornLeft'] - metrics['hornRight'])
    if 'hornBaseLeft' in metrics and 'hornBaseRight' in metrics:
        metrics['hornBaseDifference'] = abs(metrics['hornBaseLeft'] - metrics['hornBaseRight'])
    return metrics


def read_ab(path):
    path = Path(path)
    if path.is_dir():
        path = path / "fp-class-1-bighorn-sheep-registrations.xlsx"
    wmus = current_wmus()
    if not wmus:
        raise ValueError("Missing Alberta WMU polygons")
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        rows = workbook.active.iter_rows(min_row=3, values_only=True)
        header = next(rows)
        if tuple(header[1:13]) != HEADERS or header[15] != "Cause of Death":
            raise ValueError("Unexpected Alberta registration schema")
        seen = set()
        for row in rows:
            if row[15] != "Legal Harvest" or row in seen:
                continue
            seen.add(row)
            year = finite_number(row[2])
            if year is None or not year.is_integer() or not 1971 <= year <= 2025:
                raise ValueError("Unexpected registration year; review new workbook layout")
            year = int(year)
            source_date = row[1].date() if isinstance(row[1], datetime) else row[1]
            iso_date = source_date.isoformat() if isinstance(source_date, date) and source_date.year == year else None
            wmu = str(row[3]).strip()
            metrics = measured_horns(row, year)
            age = finite_number(row[5])
            if age is not None and age.is_integer() and age > 0:
                metrics["age"] = int(age)
            yield {"province": "AB", "species": "Bighorn Sheep", "wmu": wmu if wmu in wmus else None,
                   "year": year, "date": iso_date, "metrics": metrics}
    finally:
        workbook.close()
