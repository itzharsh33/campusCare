from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from docx import Document
import pymupdf
import pytest

from app.config import ServiceError
from app.extraction import Paragraph, chunk, extract
from app.orchestration import answer_question, validate_ids
from app.provider import validate_vectors
from app.privacy import redact
from app.retrieval import Evidence, reciprocal_rank, scope_filter
from app.schemas import Citation, ConcernModel, ModelAnswer, Scope


def test_pdf_extraction_preserves_actual_page():
    sample = Path(__file__).parents[2] / "data/sample-notes/operating_system_notes.pdf"
    paragraphs, pages = extract(sample.read_bytes(), "application/pdf")
    assert pages == 2
    assert any(item.page == 2 and "circular wait" in item.text for item in paragraphs)


def test_scanned_pdf_is_reported():
    with pymupdf.open() as pdf:
        pdf.new_page()
        with pytest.raises(ServiceError, match="DOCUMENT_TEXT"):
            extract(pdf.tobytes(), "application/pdf")


def test_docx_heading_and_table_without_page_number():
    document = Document()
    document.add_heading("Eligibility", 1)
    document.add_paragraph("Current students can request a review.")
    table = document.add_table(rows=1, cols=2)
    table.cell(0, 0).text = "Evidence"
    table.cell(0, 1).text = "Student ID"
    output = BytesIO()
    document.save(output)
    paragraphs, pages = extract(output.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    assert pages is None
    assert paragraphs[-1] == Paragraph("Evidence | Student ID", heading="Eligibility")
    assert any(item.heading == "Eligibility" and "Current students" in item.text for item in paragraphs)


def test_txt_and_overlap_preserve_section_and_budget():
    text = "# Requirements\n\n" + " ".join(f"word{i}" for i in range(125))
    paragraphs, pages = extract(text.encode(), "text/plain")
    result = chunk(paragraphs, target=80, overlap=15, maximum=1000)
    assert pages is None and len(result) >= 3
    assert all(item.heading == "Requirements" and item.page is None and 0 < item.tokens <= 80 for item in result)
    for before, after in zip(result, result[1:]):
        left, right = before.text.split(), after.text.split()
        assert any(left[-words:] == right[:words] for words in range(3, 9))
    with pytest.raises(ServiceError, match="DOCUMENT_LIMIT"):
        chunk(paragraphs, target=80, overlap=15, maximum=10)


@pytest.mark.parametrize("vectors", [[[1]], [[1, float("nan")]], [[0, 0]], [[1, 2], [1, 2]]])
def test_embedding_validation_rejects_invalid_dimensions_and_values(vectors):
    with pytest.raises(ServiceError, match="AI_UNAVAILABLE"):
        validate_vectors(vectors, 2, 1)


def test_vector_validation_accepts_correct_dimension():
    validate_vectors([[1.0] * 1536], 1536, 1)


def test_rrf_rewards_consensus_and_ignores_duplicate_results():
    rankings = [[{"id": "a"}, {"id": "b"}, {"id": "b"}], [{"id": "c"}, {"id": "b"}]]
    assert [row["id"] for row in reciprocal_rank(rankings, 60)] == ["b", "a", "c"]


def evidence():
    return [Evidence(Citation(sourceId="S1", documentId="policy-id", documentTitle="Policy",
        pageNumber=None, sectionHeading="Eligibility", excerpt="Student ID"), "Student ID", "financial")]


def test_citations_must_be_real_and_deduplicated():
    assert not validate_ids(["S1", "S99"], evidence())
    assert [item.sourceId for item in validate_ids(["S1", "S1"], evidence())] == ["S1"]


def test_insufficient_evidence_returns_safe_response():
    scope = Scope(userId="member", collection="UNIVERSITY", question="When is the trip to Antarctica?")
    classified = ConcernModel(concerns=[], primaryConcern=None, clarificationRequired=False, urgent=False)
    with patch("app.orchestration.resolve_concerns", return_value=classified), patch("app.orchestration.search", return_value=[]):
        answer = answer_question(scope)
    assert answer.insufficientEvidence and not answer.citations


def test_bad_model_citation_drops_unsupported_answer():
    scope = Scope(userId="member", collection="UNIVERSITY", question="What is the hardship application?")
    classified = ConcernModel(concerns=[], primaryConcern=None, clarificationRequired=False, urgent=False)
    generated = ModelAnswer(answer="Made-up policy", citationIds=["S99"], resourceIds=[], nextSteps=[], insufficientEvidence=False, urgent=False)
    with patch("app.orchestration.resolve_concerns", return_value=classified), patch("app.orchestration.search", return_value=evidence()), patch("app.orchestration.grounded_catalog", return_value=[]), patch("app.orchestration.structured", return_value=generated):
        answer = answer_question(scope)
    assert answer.insufficientEvidence and "Made-up" not in answer.answer


def test_scope_filters_include_verified_collection_and_owner():
    personal = Scope(userId="member", collection="PERSONAL", question="What is deadlock?", documentIds=["owned"])
    sql, args = scope_filter(personal)
    assert "PERSONAL" in sql and '"ownerId" = %s' in sql and args == ("member", ["owned"])
    university = Scope(userId="member", collection="UNIVERSITY", question="What is available?")
    assert '"isPublished"' in scope_filter(university)[0]


def test_redacts_email_and_labelled_secrets_before_model_calls():
    text = "Email student@campuscare.example, password:secret, student ID=student123"
    assert "student@campuscare.example" not in redact(text)
    assert "secret" not in redact(text)
    assert "student123" not in redact(text)
