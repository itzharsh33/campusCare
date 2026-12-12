from hashlib import sha256
from uuid import uuid4
from pgvector import Vector

from .config import ServiceError, settings
from .extraction import chunk, extract
from .integration import connection, original
from .provider import embed
from .privacy import redact


INDEX_ERRORS = {
    "AI_CONFIGURATION": "The AI service needs a configured OpenAI API key.",
    "AI_LIMIT": "The AI provider is rate limited. Retry in a minute.",
    "DOCUMENT_TEXT": "This file has no extractable text or could not be read. Scanned PDFs require a text version.",
    "DOCUMENT_LIMIT": "The file contains too much text to index. Split it into smaller documents.",
}


def index(document_id: str) -> dict:
    attempt = uuid4().hex
    with connection() as conn:
        meta = conn.execute('''
            UPDATE "Document" SET "indexingStatus" = 'PROCESSING', "indexingError" = NULL,
                "indexingAttempt" = %s, "updatedAt" = NOW()
            WHERE id = %s AND NOT deleting AND ("indexingStatus" IN ('PENDING','FAILED')
                OR ("indexingStatus" = 'PROCESSING' AND "updatedAt" < NOW() - INTERVAL '3 minutes'))
            RETURNING "mimeType", "contentHash", collection
        ''', (attempt, document_id)).fetchone()
        if not meta:
            state = conn.execute('''SELECT "indexingStatus", (SELECT count(*) FROM "DocumentChunk" WHERE "documentId" = d.id) AS chunks
                FROM "Document" d WHERE id = %s AND NOT deleting''', (document_id,)).fetchone()
            if state and state["indexingStatus"] == "COMPLETED":
                return {"status": "COMPLETED", "chunks": state["chunks"]}
            raise ServiceError("INDEX_BUSY", 409)
    try:
        contents = original(document_id, attempt)
        if sha256(contents).hexdigest() != meta["contentHash"]:
            raise ServiceError("DOCUMENT_TEXT", 422)
        paragraphs, pages = extract(contents, meta["mimeType"])
        config = settings()
        chunks = chunk(paragraphs, config.chunk_size_tokens, config.chunk_overlap_tokens, config.max_document_tokens)
        if not chunks:
            raise ServiceError("DOCUMENT_TEXT", 422)
        if len(chunks) > 480:
            raise ServiceError("DOCUMENT_LIMIT", 422)
        texts = [f"{item.heading}\n{item.text}" if item.heading else item.text for item in chunks]
        if meta["collection"] == "PERSONAL":
            texts = [redact(text) for text in texts]
        vectors = embed(texts)
        with connection() as conn, conn.transaction():
            row = conn.execute('''SELECT id FROM "Document" WHERE id = %s AND "indexingAttempt" = %s AND NOT deleting FOR UPDATE''', (document_id, attempt)).fetchone()
            if not row:
                raise ServiceError("SCOPE", 404)
            conn.execute('DELETE FROM "DocumentChunk" WHERE "documentId" = %s', (document_id,))
            with conn.cursor() as cursor:
                cursor.executemany('''
                    INSERT INTO "DocumentChunk" (id, "documentId", "chunkIndex", content, "tokenCount", "pageNumber", "sectionHeading", embedding)
                    VALUES (%s,%s,%s,%s,%s,%s,%s,%s)
                ''', [(uuid4().hex, document_id, i, item.text, item.tokens, item.page, item.heading, Vector(vector)) for i, (item, vector) in enumerate(zip(chunks, vectors, strict=True))])
            conn.execute('''
                UPDATE "Document" SET "pageCount" = %s, "indexingStatus" = 'COMPLETED', "indexingError" = NULL,
                "indexingAttempt" = NULL, "updatedAt" = NOW() WHERE id = %s
            ''', (pages, document_id))
    except Exception as error:
        code = error.code if isinstance(error, ServiceError) else "AI_UNAVAILABLE"
        with connection() as conn:
            conn.execute('''UPDATE "Document" SET "indexingStatus" = 'FAILED', "indexingError" = %s, "indexingAttempt" = NULL,
                "updatedAt" = NOW() WHERE id = %s AND "indexingAttempt" = %s AND NOT deleting''',
                (INDEX_ERRORS.get(code, "Indexing could not finish. Try indexing the document again."), document_id, attempt))
        raise
    return {"status": "COMPLETED", "chunks": len(chunks)}
