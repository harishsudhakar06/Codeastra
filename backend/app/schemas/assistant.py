from datetime import datetime
from pydantic import BaseModel, Field


class AssistantChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    project_id: str | None = Field(default=None, max_length=64)
    stage: int | None = Field(default=None, ge=1, le=7)
    technical_view: bool = False
    context_state: dict = Field(default_factory=dict)


class AssistantActionLink(BaseModel):
    label: str
    to: str


class TeamRoleItem(BaseModel):
    role: str
    count: str
    why: str


class TeamRecommendationOut(BaseModel):
    tier_label: str
    indicative_note: str
    roles: list[TeamRoleItem] = Field(default_factory=list)
    tech_stack: list[str] = Field(default_factory=list)


class ExpertPublicOut(BaseModel):
    id: str
    full_name: str
    phone_number: str
    email: str
    domain: str
    specialization: str
    location: str
    experience_years: int
    availability: str
    bio_note: str

    model_config = {"from_attributes": True}


class ExpertAdminOut(ExpertPublicOut):
    is_verified: bool
    consent_to_list: bool
    created_at: datetime
    updated_at: datetime


class ExpertCreateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    phone_number: str = Field(..., min_length=6, max_length=40)
    email: str = Field(default="", max_length=255)
    domain: str = Field(..., min_length=2, max_length=120)
    specialization: str = Field(default="", max_length=180)
    location: str = Field(default="", max_length=120)
    experience_years: int = Field(default=3, ge=0, le=60)
    availability: str = Field(default="Weekdays", max_length=120)
    bio_note: str = Field(default="", max_length=1000)
    is_verified: bool = False
    consent_to_list: bool = False


class ExpertUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    phone_number: str | None = Field(default=None, min_length=6, max_length=40)
    email: str | None = Field(default=None, max_length=255)
    domain: str | None = Field(default=None, min_length=2, max_length=120)
    specialization: str | None = Field(default=None, max_length=180)
    location: str | None = Field(default=None, max_length=120)
    experience_years: int | None = Field(default=None, ge=0, le=60)
    availability: str | None = Field(default=None, max_length=120)
    bio_note: str | None = Field(default=None, max_length=1000)
    is_verified: bool | None = None
    consent_to_list: bool | None = None


class KnowledgeEntryCreate(BaseModel):
    domain: str = Field(..., min_length=2, max_length=120)
    topic: str = Field(..., min_length=3, max_length=160)
    keywords: list[str] = Field(default_factory=list)
    question_patterns: list[str] = Field(default_factory=list)
    answer_summary: str = Field(..., min_length=5, max_length=4000)
    example_text: str = Field(default="", max_length=2000)
    recommended_roles: list[str] = Field(default_factory=list)


class KnowledgeEntryOut(BaseModel):
    id: str
    domain: str
    topic: str
    keywords: list[str]
    question_patterns: list[str]
    answer_summary: str
    example_text: str
    recommended_roles: list[str]
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class AssistantChatResponse(BaseModel):
    reply: str
    intent: str
    detected_domain: str
    confidence_label: str
    suggested_questions: list[str] = Field(default_factory=list)
    suggested_actions: list[AssistantActionLink] = Field(default_factory=list)
    team_recommendation: TeamRecommendationOut | None = None
    expert_matches: list[ExpertPublicOut] = Field(default_factory=list)
    no_expert_note: str = ""
    updated_context: dict = Field(default_factory=dict)
