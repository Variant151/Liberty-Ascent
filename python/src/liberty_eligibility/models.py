"""Anonymous data contract shared with the versioned JSON assessment fixture."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from enum import StrEnum
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field, model_validator

T = TypeVar("T")


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", validate_assignment=True)


class AnswerState(StrEnum):
    KNOWN = "known"
    UNKNOWN = "unknown"
    SKIPPED = "skipped"


class Answer(StrictModel, Generic[T]):
    """Unknown and skipped are data states, never silently converted to zero/false."""

    state: AnswerState
    value: T | None = None

    @model_validator(mode="after")
    def value_matches_state(self) -> "Answer[T]":
        if (self.state is AnswerState.KNOWN) != (self.value is not None):
            raise ValueError("known answers need a value; unknown/skipped answers must omit it")
        return self

    @classmethod
    def known(cls, value: T) -> "Answer[T]":
        return cls(state=AnswerState.KNOWN, value=value)

    @classmethod
    def unknown(cls) -> "Answer[T]":
        return cls(state=AnswerState.UNKNOWN)

    @classmethod
    def skipped(cls) -> "Answer[T]":
        return cls(state=AnswerState.SKIPPED)


class ProgramId(StrEnum):
    SNAP = "snap"
    HUSKY = "husky"
    WIC = "wic"
    CEAP = "ceap"
    CARE4KIDS = "care4kids"


class Relationship(StrEnum):
    SELF = "self"
    SPOUSE = "spouse"
    CHILD = "child"
    PARENT = "parent"
    SIBLING = "sibling"
    OTHER = "other"
    UNKNOWN = "unknown"


class UnitKind(StrEnum):
    HOUSEHOLD = "household"
    TAX_UNIT = "tax_unit"
    BENEFIT_UNIT = "benefit_unit"
    SPM_UNIT = "spm_unit"
    CHILD_CARE_UNIT = "child_care_unit"


class IncomeFrequency(StrEnum):
    HOURLY = "hourly"
    WEEKLY = "weekly"
    BIWEEKLY = "biweekly"
    TWICE_MONTHLY = "twice_monthly"
    MONTHLY = "monthly"
    ANNUAL = "annual"


class IncomeSource(StrEnum):
    NO_INCOME = "no_income"
    EMPLOYMENT = "employment"
    SELF_EMPLOYMENT = "self_employment"
    UNEMPLOYMENT = "unemployment"
    SOCIAL_SECURITY = "social_security"
    PENSION = "pension"
    CHILD_SUPPORT = "child_support"
    CASH_ASSISTANCE = "cash_assistance"
    OTHER = "other"


class ExpenseKind(StrEnum):
    RENT = "rent"
    MORTGAGE = "mortgage"
    UTILITIES = "utilities"
    CHILD_CARE = "child_care"
    MEDICAL = "medical"
    CHILD_SUPPORT = "child_support"
    OTHER = "other"


class AssetKind(StrEnum):
    CASH = "cash"
    BANK_ACCOUNT = "bank_account"
    VEHICLE = "vehicle"
    OTHER = "other"


class HouseholdMember(StrictModel):
    member_id: str = Field(pattern=r"^member_[1-9][0-9]{0,2}$")
    relationship: Relationship
    age: Answer[int]
    pregnancy: Answer[bool] = Field(default_factory=Answer.unknown)
    disability: Answer[bool] = Field(default_factory=Answer.unknown)
    student: Answer[bool] = Field(default_factory=Answer.unknown)
    veteran: Answer[bool] = Field(default_factory=Answer.unknown)

    @model_validator(mode="after")
    def age_in_range(self) -> "HouseholdMember":
        if self.age.value is not None and not 0 <= self.age.value <= 120:
            raise ValueError("age must be between 0 and 120")
        return self


class ProgramUnit(StrictModel):
    unit_id: str = Field(pattern=r"^unit_[a-z][a-z0-9_]{0,31}$")
    kind: UnitKind
    programs: list[ProgramId] = Field(min_length=1)
    member_ids: list[str] = Field(min_length=1)

    @model_validator(mode="after")
    def unique_members(self) -> "ProgramUnit":
        if len(self.member_ids) != len(set(self.member_ids)):
            raise ValueError("program unit member IDs must be unique")
        return self


class IncomeRecord(StrictModel):
    member_id: str
    unit_id: str
    source: IncomeSource
    gross_amount: Answer[Decimal]
    frequency: Answer[IncomeFrequency]
    hours_per_week: Answer[Decimal] = Field(default_factory=Answer.unknown)

    @model_validator(mode="after")
    def validate_amount_and_hourly_frequency(self) -> "IncomeRecord":
        if self.gross_amount.value is not None and self.gross_amount.value < 0:
            raise ValueError("income cannot be negative")
        if self.hours_per_week.value is not None and self.hours_per_week.value < 0:
            raise ValueError("hours per week cannot be negative")
        if self.frequency.value is IncomeFrequency.HOURLY and self.hours_per_week.value is None:
            raise ValueError("hourly income needs known hours per week to normalize")
        if self.source is IncomeSource.NO_INCOME and (
            self.gross_amount.value != Decimal("0")
            or self.frequency.value is not IncomeFrequency.ANNUAL
        ):
            raise ValueError("no_income must be recorded as a known annual amount of zero")
        return self


class ExpenseRecord(StrictModel):
    unit_id: str
    kind: ExpenseKind
    amount: Answer[Decimal]
    frequency: Answer[IncomeFrequency]

    @model_validator(mode="after")
    def nonnegative(self) -> "ExpenseRecord":
        if self.amount.value is not None and self.amount.value < 0:
            raise ValueError("expense cannot be negative")
        return self


class AssetRecord(StrictModel):
    unit_id: str
    kind: AssetKind
    value: Answer[Decimal]

    @model_validator(mode="after")
    def nonnegative(self) -> "AssetRecord":
        if self.value.value is not None and self.value.value < 0:
            raise ValueError("asset value cannot be negative")
        return self


class Household(StrictModel):
    schema_version: Literal["1.0"] = "1.0"
    state: str = Field(pattern=r"^[A-Z]{2}$")
    assessment_date: date
    members: list[HouseholdMember] = Field(min_length=1, max_length=30)
    units: list[ProgramUnit] = Field(default_factory=list)
    incomes: list[IncomeRecord] = Field(default_factory=list)
    expenses: list[ExpenseRecord] = Field(default_factory=list)
    assets: list[AssetRecord] = Field(default_factory=list)

    @model_validator(mode="after")
    def all_references_resolve(self) -> "Household":
        member_ids = [member.member_id for member in self.members]
        if len(member_ids) != len(set(member_ids)):
            raise ValueError("member IDs must be unique")
        units = {unit.unit_id: unit for unit in self.units}
        for unit in self.units:
            if not set(unit.member_ids).issubset(member_ids):
                raise ValueError(f"unit {unit.unit_id} references an unknown member")
        for income in self.incomes:
            if income.member_id not in member_ids or income.unit_id not in units:
                raise ValueError("income references an unknown member or unit")
            if income.member_id not in units[income.unit_id].member_ids:
                raise ValueError("income member must belong to the associated program unit")
        income_keys = [(item.member_id, item.unit_id, item.source) for item in self.incomes]
        if len(income_keys) != len(set(income_keys)):
            raise ValueError("each member and unit may have only one record per income source")
        for unit in self.units:
            for member_id in unit.member_ids:
                member_sources = {
                    item.source for item in self.incomes
                    if item.member_id == member_id and item.unit_id == unit.unit_id
                }
                if "no_income" in {source.value for source in member_sources} and len(member_sources) > 1:
                    raise ValueError("no_income cannot be combined with another income source")
        for record in [*self.expenses, *self.assets]:
            if record.unit_id not in units:
                raise ValueError("expense or asset references an unknown unit")
        return self
