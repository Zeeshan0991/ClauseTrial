
"""Shared OpenRouter client and model configuration for ClauseTrial."""

import os
from pathlib import Path

import instructor
from dotenv import load_dotenv
from openai import OpenAI

# Always load the Backend/.env file, regardless of the working directory.
BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(BACKEND_DIR / ".env")

OPENROUTER_API_KEY = (os.getenv("OPENROUTER_API_KEY") or "").strip()
MODEL = (os.getenv("OPENROUTER_MODEL") or "openrouter/free").strip()

if not OPENROUTER_API_KEY:
    raise RuntimeError(
        "OPENROUTER_API_KEY is missing. Add it to the Backend/.env file."
    )

if not MODEL:
    raise RuntimeError(
        "OPENROUTER_MODEL is missing. Add a model ID to Backend/.env."
    )

client = instructor.from_openai(
    OpenAI(
        base_url="https://openrouter.ai/api/v1",
        api_key=OPENROUTER_API_KEY,
        timeout=120.0,
        max_retries=2,
    ),
    mode=instructor.Mode.JSON,
)
