from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, ValidationError
import yaml

PROFILES_DIR = Path(__file__).resolve().parent / "profiles"


class YamlDecisionSlotSchema(BaseModel):
    slot_name: str = Field(..., min_length=2, max_length=64)
    category: str = Field(default="scope", min_length=2, max_length=40)
    priority: Literal["critical", "high", "medium", "low"] = "high"
    question_text: str = Field(..., min_length=8)
    reason: str = Field(..., min_length=4)
    always_check: bool = False
    trigger_keywords: list[str] = Field(default_factory=list)
    requires_explicit_keywords: list[str] = Field(default_factory=list)
    skip_if_keywords: list[str] = Field(default_factory=list)
    negated_patterns: list[str] = Field(default_factory=list)
    options: list[str] = Field(default_factory=list)
    contradiction_pairs: list[tuple[str, str]] = Field(default_factory=list)


class YamlSuggestedDefaultSchema(BaseModel):
    title: str = Field(..., min_length=3)
    description: str = Field(..., min_length=5)
    category: str = "functional"
    priority: Literal["critical", "high", "medium", "low"] = "medium"
    rationale: str = ""


class YamlDomainProfileSchema(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    aliases: list[str] = Field(default_factory=list)
    subdomains: list[str] = Field(default_factory=list)
    default_roles: list[str] = Field(default_factory=list)
    keywords: list[str] = Field(default_factory=list)
    strong_keywords: list[str] = Field(default_factory=list)
    compliance_frameworks: list[str] = Field(default_factory=list)
    module_keywords: dict[str, list[str]] = Field(default_factory=dict)
    suggested_defaults: list[YamlSuggestedDefaultSchema] = Field(default_factory=list)
    decision_slots: list[YamlDecisionSlotSchema] = Field(default_factory=list)


def load_yaml_profile_file(path: Path) -> YamlDomainProfileSchema:
    raw = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError(f"YAML profile '{path.name}' must be a mapping object.")
    try:
        return YamlDomainProfileSchema.model_validate(raw)
    except ValidationError as exc:
        raise ValueError(f"Invalid YAML profile '{path.name}': {exc}") from exc


@lru_cache(maxsize=1)
def load_all_yaml_profiles() -> dict[str, YamlDomainProfileSchema]:
    expected = ("core", "healthcare", "logistics", "education", "manufacturing", "retail")
    loaded: dict[str, YamlDomainProfileSchema] = {}
    for slug in expected:
        fp = PROFILES_DIR / f"{slug}.yaml"
        if not fp.exists():
            raise FileNotFoundError(f"Missing required YAML domain profile: {fp}")
        loaded[slug] = load_yaml_profile_file(fp)
    return loaded


def find_yaml_profile_for_domain(domain_name: str) -> YamlDomainProfileSchema:
    profiles = load_all_yaml_profiles()
    low = (domain_name or "").strip().lower()
    for prof in profiles.values():
        if prof.name.lower() == low or any(a.lower() == low for a in prof.aliases):
            return prof
    return profiles["core"]


def list_slots_for_domain(domain_name: str) -> list[YamlDecisionSlotSchema]:
    profiles = load_all_yaml_profiles()
    domain_prof = find_yaml_profile_for_domain(domain_name)
    slots: dict[str, YamlDecisionSlotSchema] = {}
    # Always start with validated core slots, then overlay domain-specific slots
    for slot in profiles["core"].decision_slots:
        slots[slot.slot_name] = slot
    if domain_prof.name != profiles["core"].name:
        for slot in domain_prof.decision_slots:
            slots[slot.slot_name] = slot
    return list(slots.values())
