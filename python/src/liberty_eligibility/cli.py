"""Command line runner for synthetic JSON cases. Inputs are neither logged nor persisted."""

from __future__ import annotations

import argparse
import json
import sys

from pydantic import ValidationError

from .assessment import assess_program, estimate_benefit
from .models import Household, ProgramId


def main() -> int:
    parser = argparse.ArgumentParser(description="Run a local, non-determinative benefits screen.")
    parser.add_argument("fixture", help="Path to a synthetic household JSON fixture")
    parser.add_argument("--program", required=True, choices=[item.value for item in ProgramId])
    args = parser.parse_args()
    try:
        with open(args.fixture, encoding="utf-8") as fixture_file:
            household = Household.model_validate_json(fixture_file.read())
    except (OSError, ValidationError, ValueError):
        print(json.dumps({"error": "Input could not be validated; review the schema and fixture."}))
        return 2

    program = ProgramId(args.program)
    result = {
        "screening": assess_program(household, program).model_dump(mode="json"),
        "estimate": estimate_benefit(household, program).model_dump(mode="json"),
    }
    print(json.dumps(result, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
