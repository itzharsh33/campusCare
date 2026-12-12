from contextlib import asynccontextmanager
from hmac import compare_digest
import logging

from fastapi import APIRouter, Depends, FastAPI, Header, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.config import ServiceError, settings
from app.indexing import index
from app.integration import pool
from app.orchestration import answer_question, concerns, roadmap
from app.schemas import Answer, ConcernModel, IndexRequest, Question, Roadmap, Scope


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings()
    yield
    if pool.cache_info().currsize and not pool().closed:
        pool().close()
        pool.cache_clear()


app = FastAPI(title="CampusCare AI", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.exception_handler(ServiceError)
def handle_service_error(_request: Request, exc: ServiceError):
    return JSONResponse(status_code=exc.status, content={"detail": {"code": exc.code}})


@app.exception_handler(RequestValidationError)
def handle_validation(_request: Request, _exc: RequestValidationError):
    return JSONResponse(status_code=422, content={"detail": {"code": "REQUEST"}})


@app.exception_handler(Exception)
def handle_unexpected(_request: Request, exc: Exception):
    logging.getLogger("campuscare").error("AI operation failed [%s]", type(exc).__name__)
    return JSONResponse(status_code=503, content={"detail": {"code": "AI_UNAVAILABLE"}})


def authenticate(x_campuscare_service: str = Header(default="")):
    if not compare_digest(x_campuscare_service.encode(), settings().ai_service_key.encode()):
        raise ServiceError("SERVICE_AUTH", 401)


@app.get("/health")
def health():
    return {"status": "ok"}


ai = APIRouter(prefix="/ai", dependencies=[Depends(authenticate)])


@ai.post("/index")
def index_document(request: IndexRequest):
    return index(request.documentId)


@ai.post("/query", response_model=Answer)
def query(request: Scope):
    return answer_question(request)


@ai.post("/concerns", response_model=ConcernModel)
def identify_concerns(request: Question):
    return concerns(request.question)


@ai.post("/roadmap", response_model=Roadmap)
def create_roadmap(request: Scope):
    return roadmap(request)


app.include_router(ai)
