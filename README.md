# ClauseTrial

Commercial lease abstraction. Upload a lease and its amendments. ClauseTrial extracts about 40 fields,
resolves the current value of each across the amendment chain, cites the document that proves it, and
sends uncertain fields to a human review queue.

## What it does
- PDF text extraction, with Tesseract OCR for scanned pages
- Structured extraction with Pydantic and Instructor (any OpenAI-compatible model via OpenRouter)
- Amendment resolution by effective date, with citations and evidence highlighting
- Semantic retrieval (pgvector) for fields extraction missed; AI reasoning for same-date conflicts.
  Both are always flagged for human review
- Review queue with manual overrides, document comparison, Excel export
- Background processing (Celery and Redis) and LLM tracing (Langfuse)

## Stack
Next.js, TypeScript, Tailwind v4 · FastAPI, SQLAlchemy, Celery · Supabase Postgres + pgvector ·
Upstash Redis · OpenRouter · Tesseract · Langfuse

## Run locally
Copy `Backend/.env.example` to `Backend/.env` and fill it in. Install Tesseract. Then, in three terminals:

```
cd Backend && venv\Scripts\activate && uvicorn main:app --reload
cd Backend && venv\Scripts\activate && celery -A celery_app worker --loglevel=info --pool=solo
cd Frontend && npm install && npm run dev
```
The UI reads `NEXT_PUBLIC_API_URL` from `Frontend/.env.local` (`http://127.0.0.1:8000`).

## Known limitations
Single user, no authentication. Extraction quality depends on the model, and free models vary.
Confidence scores are self-reported by the model. A worker restart mid-task can leave a document
stuck; delete it and re-upload.