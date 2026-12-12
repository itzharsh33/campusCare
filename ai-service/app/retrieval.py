from collections import defaultdict
from dataclasses import dataclass
import re

from pgvector import Vector

from .config import ServiceError, settings
from .integration import connection
from .provider import embed
from .schemas import Citation, Scope

BASE = '''
FROM "DocumentChunk" c JOIN "Document" d ON d.id = c."documentId"
WHERE NOT d.deleting AND d."indexingStatus" = 'COMPLETED'
'''
COLUMNS = '''SELECT c.id, c."documentId", d.title, c.content, d.category,
    c."pageNumber", c."sectionHeading", c."tokenCount"'''
KEYWORD = "to_tsvector('english'::regconfig, c.content)"


@dataclass
class Evidence:
    citation: Citation
    text: str
    category: str | None


def reciprocal_rank(rankings: list[list[dict]], k: int) -> list[dict]:
    scores: dict[str, float] = defaultdict(float)
    rows: dict[str, dict] = {}
    for results in rankings:
        seen = set()
        for rank, row in enumerate(results, 1):
            if row["id"] in seen:
                continue
            seen.add(row["id"])
            scores[row["id"]] += 1 / (k + rank)
            rows[row["id"]] = row
    return [rows[key] for key in sorted(scores, key=lambda key: (-scores[key], key))]


def scope_filter(scope: Scope, category: str | None = None) -> tuple[str, tuple]:
    if scope.collection == "PERSONAL":
        return ' AND d.collection = \'PERSONAL\' AND d."ownerId" = %s AND d.id = ANY(%s)', (scope.userId, scope.documentIds)
    clause = ' AND d.collection = \'UNIVERSITY\' AND d."isPublished" AND d."ownerId" IS NULL'
    return (clause + ' AND d.category = %s', (category,)) if category else (clause, ())


def validate_scope(scope: Scope) -> None:
    if scope.collection != "PERSONAL":
        return
    with connection() as conn:
        authorized = conn.execute('''
            SELECT count(*) AS count FROM "Document"
            WHERE collection = 'PERSONAL' AND "ownerId" = %s AND id = ANY(%s)
                AND NOT deleting AND "indexingStatus" = 'COMPLETED'
        ''', (scope.userId, scope.documentIds)).fetchone()["count"]
    if authorized != len(set(scope.documentIds)):
        raise ServiceError("SCOPE", 404)


def evidence_for(scope: Scope, queries: list[tuple[str, str | None]], mode: str = "hybrid") -> list[Evidence]:
    validate_scope(scope)
    config = settings()
    vectors = embed([query for query, _ in queries])
    per_query = []
    with connection() as conn:
        for (query, category), vector in zip(queries, vectors, strict=True):
            clause, args = scope_filter(scope, category)
            semantic = conn.execute(COLUMNS + BASE + clause + " ORDER BY c.embedding <=> %s, c.id LIMIT %s",
                (*args, Vector(vector), config.vector_candidates)).fetchall()
            if mode == "vector":
                per_query.append(semantic)
                continue
            # OR together bounded natural-language words. websearch's default AND
            # commonly misses long questions whose words span several policy sections.
            terms = list(dict.fromkeys(word for word in re.findall(r"[\w]+", query.lower()) if len(word) > 2))[:30]
            hints = " OR ".join(terms)
            keyword = conn.execute(COLUMNS + BASE + clause + f" AND {KEYWORD} @@ websearch_to_tsquery('english'::regconfig, %s)"
                + f" ORDER BY ts_rank_cd({KEYWORD}, websearch_to_tsquery('english'::regconfig, %s)) DESC, c.id LIMIT %s",
                (*args, hints, hints, config.keyword_candidates)).fetchall()
            per_query.append(reciprocal_rank([semantic, keyword], config.rrf_k))
    ranked = reciprocal_rank(per_query, config.rrf_k)
    # Give each confirmed concern one evidence slot before filling by fusion score.
    coverage = [result[0] for result in per_query[1:] if result]
    seen_ids, seen_text = set(), set()
    token_total = 0
    result = []
    for row in [*coverage, *ranked]:
        text = row["content"]
        if row["id"] in seen_ids or text in seen_text or token_total + row["tokenCount"] > 5500:
            continue
        seen_ids.add(row["id"])
        seen_text.add(text)
        token_total += row["tokenCount"]
        citation = Citation(sourceId=f"S{len(result)+1}", documentId=row["documentId"], documentTitle=row["title"],
            pageNumber=row["pageNumber"], sectionHeading=row["sectionHeading"], excerpt=text[:1250])
        result.append(Evidence(citation, text, row["category"]))
        if len(result) >= config.rag_top_k:
            break
    return result
