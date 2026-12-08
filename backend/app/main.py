"""ReWear AI — FastAPI application entrypoint.

Run (from the backend/ directory):
    uvicorn app.main:app --reload --port 8000
"""
from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.routers import account, analyze, leaderboard, submissions
from app.utils.errors import ReWearError

logger = logging.getLogger("rewear")
logging.basicConfig(level=logging.INFO)

settings = get_settings()

app = FastAPI(
    title="ReWear AI API",
    version="0.1.0",
    description=(
        "Clothing-condition classification backend for ReWear AI. "
        "Classifies GOOD / MINOR_DAMAGE / SEVERE_DAMAGE and maps to "
        "DONATE / REPAIR / RECYCLE. Never fabricates predictions."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)

app.include_router(analyze.router)
app.include_router(account.router)
app.include_router(leaderboard.router)
app.include_router(submissions.router)


@app.exception_handler(ReWearError)
async def rewear_error_handler(_: Request, exc: ReWearError) -> JSONResponse:
    """Return safe, structured errors. Never leak stack traces."""
    payload: dict = {"code": exc.code, "message": exc.message}
    if exc.details:
        payload["details"] = exc.details
    return JSONResponse(
        status_code=exc.status_code,
        content={"error": payload},
    )


@app.exception_handler(Exception)
async def unexpected_error_handler(_: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unexpected server error: %s", exc)
    return JSONResponse(
        status_code=500,
        content={
            "error": {
                "code": "internal_error",
                "message": "An unexpected error occurred. Please try again later.",
            }
        },
    )


@app.get("/", tags=["health"])
def root() -> dict:
    return {"service": "ReWear AI API", "status": "ok", "version": "0.1.0"}


@app.get("/health", tags=["health"])
def health() -> dict:
    return {"status": "ok"}
