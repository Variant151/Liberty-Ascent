"""Deterministic unit conversions; absent and skipped values remain absent."""

from decimal import Decimal

from .models import Answer, Household, IncomeFrequency, IncomeRecord


def annualize_income(record: IncomeRecord) -> Decimal | None:
    amount = record.gross_amount.value
    frequency = record.frequency.value
    if amount is None or frequency is None:
        return None
    multipliers = {
        IncomeFrequency.ANNUAL: Decimal("1"),
        IncomeFrequency.MONTHLY: Decimal("12"),
        IncomeFrequency.TWICE_MONTHLY: Decimal("24"),
        IncomeFrequency.BIWEEKLY: Decimal("26"),
        IncomeFrequency.WEEKLY: Decimal("52"),
    }
    if frequency is IncomeFrequency.HOURLY:
        hours = record.hours_per_week.value
        return None if hours is None else amount * hours * Decimal("52")
    return amount * multipliers[frequency]


def monthly_income(record: IncomeRecord) -> Decimal | None:
    annual = annualize_income(record)
    return None if annual is None else annual / Decimal("12")


def annual_gross_income(household: Household, unit_id: str) -> Decimal | None:
    unit = next((item for item in household.units if item.unit_id == unit_id), None)
    if unit is None:
        return None
    records = [item for item in household.incomes if item.unit_id == unit_id]
    recorded_members = {item.member_id for item in records}
    if (
        not records
        or not set(unit.member_ids).issubset(recorded_members)
        or any(annualize_income(item) is None for item in records)
    ):
        return None
    return sum((annualize_income(item) for item in records), start=Decimal("0"))


def answer_or_unknown(value: Decimal | None) -> Answer[Decimal]:
    """Helper used by adapters to preserve missingness explicitly."""
    return Answer.known(value) if value is not None else Answer.unknown()
