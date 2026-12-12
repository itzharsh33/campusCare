from functools import lru_cache
import math
from typing import TypeVar

from openai import APIConnectionError, APITimeoutError, AuthenticationError, OpenAI, PermissionDeniedError, RateLimitError, OpenAIError
from pydantic import BaseModel, ValidationError

from .config import ServiceError, settings

Result = TypeVar("Result", bound=BaseModel)


@lru_cache
def client() -> OpenAI:
    key = settings().openai_api_key.strip()
    if not key:
        raise ServiceError("AI_CONFIGURATION", 503)
    return OpenAI(api_key=key, timeout=14, max_retries=1)


def provider_error(error: Exception) -> ServiceError:
    if isinstance(error, ServiceError):
        return error
    if isinstance(error, (AuthenticationError, PermissionDeniedError)):
        return ServiceError("AI_CONFIGURATION", 503)
    if isinstance(error, RateLimitError):
        return ServiceError("AI_LIMIT", 429)
    if isinstance(error, (APIConnectionError, APITimeoutError, OpenAIError, ValidationError, ValueError)):
        return ServiceError("AI_UNAVAILABLE", 502)
    return ServiceError("AI_UNAVAILABLE", 503)


def validate_vectors(vectors: list[list[float]], expected: int, count: int) -> None:
    if len(vectors) != count or any(len(v) != expected or not all(math.isfinite(x) for x in v) or not any(v) for v in vectors):
        raise ServiceError("AI_UNAVAILABLE", 502)


def embed(texts: list[str]) -> list[list[float]]:
    config = settings()
    vectors = []
    try:
        for offset in range(0, len(texts), config.embedding_batch_size):
            batch = texts[offset:offset + config.embedding_batch_size]
            result = client().embeddings.create(model=config.openai_embedding_model, dimensions=config.openai_embedding_dimensions, input=batch)
            records = sorted(result.data, key=lambda item: item.index)
            if [item.index for item in records] != list(range(len(batch))):
                raise ServiceError("AI_UNAVAILABLE", 502)
            current = [item.embedding for item in records]
            validate_vectors(current, config.openai_embedding_dimensions, len(batch))
            vectors.extend(current)
    except Exception as error:
        raise provider_error(error) from error
    return vectors


def structured(system: str, prompt: str, response: type[Result], limit: int = 1800) -> Result:
    try:
        result = client().chat.completions.parse(
            model=settings().openai_chat_model,
            messages=[{"role": "system", "content": system}, {"role": "user", "content": prompt}],
            response_format=response, max_completion_tokens=limit,
        )
        parsed = result.choices[0].message.parsed
        if parsed is None:
            raise ServiceError("AI_UNAVAILABLE", 502)
        return parsed
    except Exception as error:
        raise provider_error(error) from error
