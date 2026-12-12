from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Category = Literal["academic", "wellbeing", "financial", "accommodation", "social", "accessibility"]
Identifier = Annotated[str, StringConstraints(min_length=1, max_length=100, pattern=r"^[A-Za-z0-9_-]+$")]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class IndexRequest(Input):
    documentId: Identifier


class Turn(Input):
    question: str = Field(max_length=2500)
    answer: str = Field(max_length=9000)


class Question(Input):
    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=2500)]


class Scope(Question):
    userId: Identifier
    collection: Literal["UNIVERSITY", "PERSONAL"]
    documentIds: list[Identifier] = Field(default_factory=list, max_length=20)
    categories: list[Category] = Field(default_factory=list, max_length=6)
    history: list[Turn] = Field(default_factory=list, max_length=4)

    @model_validator(mode="after")
    def validate_scope(self):
        if (self.collection == "PERSONAL") != bool(self.documentIds):
            raise ValueError("Personal queries need specific documents and university queries use the full published collection.")
        return self


class Concern(Input):
    category: Category
    description: str


class ConcernModel(Input):
    concerns: list[Concern]
    primaryConcern: Category | None
    clarificationRequired: bool
    urgent: bool


class Citation(Input):
    sourceId: str
    documentId: Identifier
    documentTitle: str
    pageNumber: int | None
    sectionHeading: str | None
    excerpt: str


class ModelAnswer(Input):
    answer: str
    citationIds: list[str]
    resourceIds: list[str]
    nextSteps: list[str]
    insufficientEvidence: bool
    urgent: bool


class Answer(Input):
    answer: str
    concerns: list[Concern]
    clarificationRequired: bool
    citations: list[Citation]
    resourceIds: list[Identifier]
    nextSteps: list[str]
    insufficientEvidence: bool
    urgent: bool


class ModelStep(Input):
    title: str
    description: str
    category: Category
    resourceId: str
    actions: list[str]
    citationIds: list[str]


class ModelRoadmap(Input):
    title: str
    summary: str
    steps: list[ModelStep]


class Step(Input):
    title: str
    description: str
    category: Category
    resourceId: Identifier
    actions: list[str]
    sourceReferences: list[Citation]


class Roadmap(Input):
    title: str
    summary: str
    steps: list[Step]


class CatalogScheme(Input):
    id: Identifier
    title: str


class CatalogDepartment(Input):
    name: str
    email: str


class CatalogResource(Input):
    id: Identifier
    title: str
    category: Category
    documentIds: list[Identifier]
    department: CatalogDepartment
    schemes: list[CatalogScheme]
