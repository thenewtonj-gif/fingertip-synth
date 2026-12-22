"""
===============================================================================
 make_report_fixture.py  -  THE ANSWERS THAT THE APP'S OWN REPORTS MUST MATCH
===============================================================================
 The web app calculates its reports itself (src/report/). This script writes
 down what the Python reports say about the made-up example recordings, and
 tests/reports.test.ts checks that the app gives the same numbers.

 Run it again after changing the maths of a report (in BOTH languages):

     cd analysis/python
     python make_example_history.py --keep /tmp/visits      (a new folder)
     python make_report_fixture.py /tmp/visits
===============================================================================
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

import history
import independence
import range_of_motion
import rhythm
import tapping
import tremor
from load_session import HANDS, load_session

ANALYSIS = Path(__file__).resolve().parent.parent
OUT = ANALYSIS.parent / "tests" / "helpers" / "reports-fixture.json"

RECORDINGS = {
    "rom": ("example_rom_session/fingertip_20260102_100000", range_of_motion),
    "tapping": ("example_tests/fingertip_tapping_example", tapping),
    "rhythm": ("example_tests/fingertip_rhythm_example", rhythm),
    "independence": ("example_tests/fingertip_independence_example", independence),
    "tremor": ("example_tests/fingertip_tremor_example", tremor),
}


def plain(value):
    """A number JSON can hold (null = missing)."""
    value = float(value)
    return value if np.isfinite(value) else None


def report_rows(module, session) -> list:
    rows = module.result_rows(module.analyse(session))
    return [["|".join(str(part) for part in (row[:4] if module is range_of_motion else row[:3])), plain(row[4 if module is range_of_motion else 3])] for row in rows]


def history_answers(folder: str) -> dict:
    """The pretend patient's measured tests, and what history.py makes of them."""
    _, chosen = history.choose(history.find_recordings([], [folder]), "P001")
    used = [r for r in chosen if r.test in history.TESTS and r.completed]
    entries, days, comparisons = [], [], []
    for r in used:
        history.measure(r)
        keep = [row for row in r.rows if any(word in row[2] for word in ("total.arc", "spread_index_pinky.most", "thumb_abduction.most"))] if r.test == "rom" else r.rows
        entries.append({"test": r.test, "condition": r.condition, "date": f"{r.start:%Y-%m-%d}", "time": f"{r.start:%H:%M:%S}",
                        "rows": [[hand, task, name, plain(value)] for hand, task, name, value, _ in keep]})
    for (test, condition), recordings in history.groups_of(used):
        for m in history.MEASURES[test]:
            for hand in HANDS:
                dates, values, _ = history.day_averages(recordings, m, hand)
                if not len(values):
                    continue
                c = history.compare(dates, values, m.signed)
                days.append([test, condition, m.key, hand, [plain(v) for v in values]])
                comparisons.append([None if c["range"] is None else [plain(v) for v in c["range"]], c["outside"], c["trend"]])
    return {"entries": entries, "days": days, "comparisons": comparisons}


def main() -> None:
    fixture = {name: {"file": file, "rows": report_rows(module, load_session(ANALYSIS / file))} for name, (file, module) in RECORDINGS.items()}
    fixture["history"] = history_answers(sys.argv[1])
    OUT.write_text(json.dumps(fixture), encoding="utf-8")
    print(f"Saved {OUT} ({OUT.stat().st_size / 1000:.0f} kB)")


if __name__ == "__main__":
    main()
