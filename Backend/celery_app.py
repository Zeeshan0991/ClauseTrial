
import os
import ssl
from pathlib import Path

from dotenv import load_dotenv
from celery import Celery

BACKEND_DIR = Path(__file__).resolve().parent
load_dotenv(BACKEND_DIR / ".env")

REDIS_URL = (os.getenv("REDIS_URL") or "").strip()

if not REDIS_URL:
    raise RuntimeError(
        "REDIS_URL is missing. Configure it in Backend/.env."
    )

celery_app = Celery(
    "lease_tasks",
    broker=REDIS_URL,
    backend=REDIS_URL,
    include=["tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    result_expires=3600,

    # Acknowledge a task only after it finishes.
    task_acks_late=True,

    # Re-queue tasks if a worker process is lost.
    task_reject_on_worker_lost=True,

    # Allow long-running tasks to be cancelled if the
    # broker connection is lost.
    worker_cancel_long_running_tasks_on_connection_loss=True,

    broker_use_ssl={
        "ssl_cert_reqs": ssl.CERT_NONE,
    },

    redis_backend_use_ssl={
        "ssl_cert_reqs": ssl.CERT_NONE,
    },
)
