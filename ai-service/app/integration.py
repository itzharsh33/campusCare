from contextlib import contextmanager
from functools import lru_cache
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

import httpx
from pgvector.psycopg import register_vector
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from .config import ServiceError, settings
from .schemas import CatalogResource


@lru_cache
def pool() -> ConnectionPool:
    parts = urlsplit(settings().database_url)
    params = [(k, v) for k, v in parse_qsl(parts.query) if k not in {"pgbouncer", "connection_limit", "pool_timeout", "schema"}]
    url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(params), parts.fragment))
    def configure(connection):
        with connection.cursor() as cursor:
            cursor.execute("SET search_path TO public, extensions")
        register_vector(connection)
    return ConnectionPool(url, min_size=0, max_size=5, open=False, kwargs={"autocommit": True, "prepare_threshold": None, "row_factory": dict_row, "connect_timeout": 5}, configure=configure)


@contextmanager
def connection():
    active = pool()
    if active.closed:
        active.open()
    with active.connection(timeout=9) as conn:
        yield conn


@lru_cache
def _backend() -> httpx.Client:
    return httpx.Client(base_url=settings().backend_internal_url, headers={"X-CampusCare-Service": settings().ai_service_key}, timeout=8, follow_redirects=False, trust_env=False)


def original(document_id: str, attempt: str) -> bytes:
    try:
        with _backend().stream("GET", f"/internal/documents/{document_id}", headers={"X-Index-Attempt": attempt}) as response:
            response.raise_for_status()
            result = bytearray()
            for part in response.iter_bytes():
                result.extend(part)
                if len(result) > settings().max_file_bytes:
                    raise ServiceError("DOCUMENT_LIMIT", 422)
            return bytes(result)
    except httpx.HTTPError as error:
        raise ServiceError("AI_UNAVAILABLE", 503) from error


def catalog() -> list[CatalogResource]:
    try:
        response = _backend().get("/internal/catalog")
        response.raise_for_status()
        return [CatalogResource.model_validate(item) for item in response.json()["data"]]
    except (httpx.HTTPError, ValueError, KeyError) as error:
        raise ServiceError("AI_UNAVAILABLE", 503) from error


def questionnaire(scheme_id: str) -> dict | None:
    try:
        response = _backend().get(f"/internal/eligibility/{scheme_id}")
        response.raise_for_status()
        payload = response.json()["data"]
        return {"id": payload["id"], "title": payload["title"], "questions": [q["question"] for q in payload["questions"]]}
    except (httpx.HTTPError, ValueError, KeyError):
        return None
