from __future__ import annotations

import json
import sys
from pathlib import Path

from liberty_eligibility.models import Household

ROOT = Path(__file__).parents[1]
DESTINATION = ROOT / "schemas" / "household.v1.schema.json"
DESTINATION.parent.mkdir(parents=True, exist_ok=True)
generated = json.dumps(Household.model_json_schema(), indent=2, sort_keys=True) + "\n"
if "--check" in sys.argv:
    if not DESTINATION.exists() or DESTINATION.read_text(encoding="utf-8") != generated:
        print("Generated schema differs; run `uv run python scripts/export_schema.py`.")
        raise SystemExit(1)
    print(f"Schema current: {DESTINATION.relative_to(ROOT)}")
else:
    DESTINATION.write_text(generated, encoding="utf-8")
    print(f"Wrote {DESTINATION.relative_to(ROOT)}")
