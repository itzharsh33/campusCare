from functools import lru_cache

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)
    database_url: str
    ai_service_key: str = Field(min_length=32)
    backend_internal_url: str = "http://127.0.0.1:4000"
    openai_api_key: str = ""
    openai_chat_model: str = "gpt-4o-mini"
    openai_embedding_model: str = "text-embedding-3-small"
    openai_embedding_dimensions: int = Field(default=1536, ge=1536, le=1536)
    chunk_size_tokens: int = Field(default=500, ge=80, le=1000)
    chunk_overlap_tokens: int = Field(default=75, ge=0, le=250)
    embedding_batch_size: int = Field(default=64, ge=1, le=64)
    vector_candidates: int = Field(default=15, ge=1, le=60)
    keyword_candidates: int = Field(default=15, ge=1, le=60)
    rag_top_k: int = Field(default=6, ge=3, le=12)
    rrf_k: int = Field(default=60, ge=1, le=500)
    max_document_tokens: int = Field(default=65_000, ge=500, le=100_000)
    max_file_bytes: int = 4 * 1024 * 1024

    @model_validator(mode="after")
    def valid_chunking(self):
        if self.chunk_overlap_tokens >= self.chunk_size_tokens // 2:
            raise ValueError("Chunk overlap must be less than half the chunk size.")
        return self


@lru_cache
def settings() -> Settings:
    return Settings()


class ServiceError(Exception):
    def __init__(self, code: str, status: int):
        self.code, self.status = code, status
        super().__init__(code)
