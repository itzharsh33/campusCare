"""Runs on a migrated test database. Embedding output is a test fixture only."""
from hashlib import sha256
import os
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest

from app.config import ServiceError, settings
from app.indexing import index
from app.integration import connection
from app.retrieval import evidence_for
from app.schemas import Scope
from main import app

pytestmark = pytest.mark.skipif(os.getenv("RUN_DB_INTEGRATION") != "1", reason="Set RUN_DB_INTEGRATION=1 with a migrated disposable database.")
VECTOR = [1.0] + [0.0] * 1535


@pytest.fixture
def records():
    prefix = "test-" + uuid4().hex
    owners = [prefix + "-owner-" + str(number) for number in range(2)]
    filenames = [prefix + "-university", prefix + "-personal", prefix + "-other", prefix + "-draft"]
    content = f"# Reference\n\nThe project studies harbour semaphore flags and their applications. Fixture {prefix}.".encode()
    with connection() as conn, conn.transaction():
        conn.execute('INSERT INTO "User" (id, name, email, "passwordHash", "updatedAt") VALUES (%s, %s, %s, %s, NOW()), (%s, %s, %s, %s, NOW())',
            (*[owners[0], "Fixture A", owners[0]+"@example.com", "invalid"], *[owners[1], "Fixture B", owners[1]+"@example.com", "invalid"]))
        for document, owner, published in zip(filenames, [None, *owners, None], [True, False, False, False], strict=True):
            conn.execute('''
                INSERT INTO "Document" (id, title, "originalFileName", "ownerId", collection, category, "storageBucket",
                    "storagePath", "mimeType", "fileSize", "contentHash", "isPublished", "updatedAt")
                VALUES (%s, %s, 'test.txt', %s, %s, 'academic', 'integration-fixture', %s, 'text/plain', %s, %s, %s, NOW())
            ''', (document, "Index Test Policy", owner, "PERSONAL" if owner else "UNIVERSITY", document, len(content), sha256(content if document == filenames[0] else content + document.encode()).hexdigest(), published))
    try:
        yield owners, filenames, content
    finally:
        with connection() as conn:
            conn.execute('DELETE FROM "Document" WHERE id = ANY(%s)', (filenames,))
            conn.execute('DELETE FROM "User" WHERE id = ANY(%s)', (owners,))


def test_indexing_recovers_atomically_and_returns_existing_chunks(records):
    _, documents, content = records
    doc = documents[0]
    with patch("app.indexing.original", return_value=content), patch("app.indexing.embed", side_effect=ServiceError("AI_CONFIGURATION", 503)):
        with pytest.raises(ServiceError, match="AI_CONFIGURATION"):
            index(doc)
    with connection() as conn:
        status = conn.execute('SELECT "indexingStatus" FROM "Document" WHERE id = %s', (doc,)).fetchone()
        assert status["indexingStatus"] == "FAILED"
        assert not conn.execute('SELECT id FROM "DocumentChunk" WHERE "documentId" = %s', (doc,)).fetchall()
    with patch("app.indexing.original", return_value=content), patch("app.indexing.embed", side_effect=lambda texts: [VECTOR for _ in texts]):
        result = index(doc)
    assert result["status"] == "COMPLETED" and result["chunks"] >= 1
    assert index(doc) == result


def test_hybrid_and_vector_retrieval_isolate_personal_published_and_drafts(records):
    owners, documents, content = records
    university, mine, other, draft = documents
    with patch("app.indexing.original", side_effect=lambda document, _attempt: content.replace(b"project", document.split("-")[-1].encode())), patch("app.indexing.embed", side_effect=lambda texts: [VECTOR for _ in texts]):
        with connection() as conn:
            for document in documents:
                original = content.replace(b"project", document.split("-")[-1].encode())
                conn.execute('UPDATE "Document" SET "contentHash" = %s WHERE id = %s', (sha256(original).hexdigest(), document))
                index(document)
    query = "Where are the harbour semaphore flags?"
    personal = Scope(userId=owners[0], collection="PERSONAL", question=query, documentIds=[mine])
    official = Scope(userId=owners[0], collection="UNIVERSITY", question=query)
    forged = personal.model_copy(update={"documentIds": [other]})
    with patch("app.retrieval.embed", side_effect=lambda texts: [VECTOR for _ in texts]):
        for mode in ("hybrid", "vector"):
            assert {row.citation.documentId for row in evidence_for(personal, [(query, None)], mode)} == {mine}
            found = {row.citation.documentId for row in evidence_for(official, [(query, None)], mode)}
            assert university in found and not found.intersection({mine, other, draft})
        with pytest.raises(ServiceError, match="SCOPE"):
            evidence_for(forged, [(query, None)])


def test_fastapi_rejects_untrusted_service_requests(records):
    owners, documents, _ = records
    payload = {"question": "What is in my notes?", "userId": owners[0], "collection": "PERSONAL", "documentIds": [documents[2]]}
    with TestClient(app) as client:
        assert client.post("/ai/query", json=payload).status_code == 401
        response = client.post("/ai/query", json=payload, headers={"X-CampusCare-Service": settings().ai_service_key})
        assert response.status_code == 404 and response.json()["detail"]["code"] == "SCOPE"
