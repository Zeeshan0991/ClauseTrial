# ClauseTrial — AI-Powered Lease Intelligence

**Transform complex commercial lease documents into structured, traceable and reviewable lease data.**

ClauseTrial is an AI-powered commercial lease abstraction platform designed to extract important contractual information from lease documents, track changes across amendments, and identify the latest resolved lease terms.

Upload an original lease and its amendments. ClauseTrial extracts approximately 40 lease fields, evaluates changes across the amendment chain, links extracted values to their source documents and supporting evidence, and flags uncertain results for human review.

---

## Application Preview

ClauseTrial provides a centralized workspace for managing leases, reviewing extracted information, tracking amendments and exporting resolved lease data.

### Dashboard

The main workspace provides an overview of lease activity and the application's review workflow.

![ClauseTrial Dashboard](docs/screenshots/Dashboard.PNG)

### Lease Management

Browse and manage lease records, access individual lease details and follow the documents associated with each lease.

![ClauseTrial Lease Management](docs/screenshots/Lease.PNG)

### Document Management

View uploaded lease documents and amendments, monitor their processing status and manage document records.

![ClauseTrial Documents](docs/screenshots/Document.PNG)

### Lease Review

Review extracted lease fields, inspect uncertain results and make manual corrections where necessary.

![ClauseTrial Review Interface](docs/screenshots/Review.PNG)

### Document Upload

Upload original lease documents and amendments for extraction and processing.

![ClauseTrial Document Upload](docs/screenshots/upload.PNG)

### Exports

Access exported lease information for further analysis and reporting.

![ClauseTrial Exports](docs/screenshots/Export.PNG)

### Settings

Configure the application workspace through its settings interface.

![ClauseTrial Settings](docs/screenshots/settings.PNG)

---

## The Problem

Commercial leases often contain important information spread across lengthy documents and multiple amendments.

Manually identifying contractual terms, tracking changes and determining which version is currently applicable can be time-consuming and error-prone.

ClauseTrial addresses this problem by combining document extraction, structured AI processing, amendment resolution, semantic retrieval and human review in one application.

## Key Features

### 1. Intelligent PDF Processing

- Extracts text from PDF lease documents.
- Uses Tesseract OCR for scanned pages.
- Supports original leases and subsequent amendments.
- Processes documents asynchronously in the background.

### 2. Structured AI Extraction

- Extracts approximately 40 structured lease fields.
- Uses Pydantic schemas and Instructor for structured LLM responses.
- Supports OpenAI-compatible models through OpenRouter.
- Organizes extracted information into consistent lease attributes.

### 3. Amendment-Aware Resolution

- Tracks changes across the lease amendment chain.
- Resolves current lease values using amendment effective dates.
- Identifies conflicts between documents.
- Maintains source-document references for resolved values.

### 4. Evidence-Based Resolution

- Associates extracted information with its source document.
- Stores supporting evidence excerpts.
- Uses semantic retrieval with PostgreSQL pgvector when initial extraction misses relevant fields.
- Applies AI reasoning to same-date conflicts.
- Flags uncertain results and conflicts for human review.

### 5. Human-in-the-Loop Review

- Provides a centralized review queue.
- Identifies fields requiring additional verification.
- Allows reviewers to apply manual overrides.
- Maintains a record of changes and reviewer notes.

### 6. Resolution History

- Tracks changes to resolved lease terms.
- Displays previous and updated values.
- Records change types, effective dates and source documents.
- Preserves supporting explanations and evidence where available.

### 7. Export and Document Management

- Exports structured lease information to Excel.
- Supports document comparison.
- Allows document and lease management.
- Provides visibility into document-processing status.

### 8. Background Processing and Observability

- Uses Celery for asynchronous document processing.
- Uses Redis as the task broker.
- Integrates Langfuse for LLM tracing and observability.

---

## How It Works

The application follows a document-processing and lease-resolution workflow.

1. **Upload:** The user uploads an original lease or amendment PDF.
2. **Text Extraction:** The backend extracts PDF text and applies OCR when needed.
3. **AI Extraction:** The extracted content is processed into structured lease fields.
4. **Semantic Retrieval:** Relevant document chunks can be retrieved using vector similarity when additional evidence is required.
5. **Amendment Resolution:** Extracted information is evaluated across the amendment chain to determine current lease terms.
6. **Human Review:** Conflicting or uncertain fields are flagged for reviewer verification.
7. **History and Export:** Resolved values, changes and supporting information can be reviewed and exported.

## System Architecture

```mermaid
flowchart TD
    A[User] --> B[Next.js Frontend]
    B --> C[FastAPI Backend]

    C --> D[Document Processing]
    D --> E[PDF Text Extraction]
    D --> F[Tesseract OCR]

    E --> G[Structured AI Extraction]
    F --> G

    G --> H[Instructor and Pydantic]
    H --> I[OpenRouter LLM]

    C --> J[Celery Task Queue]
    J --> K[Redis]
    K --> L[Background Worker]

    L --> M[Lease Resolution]
    M --> N[PostgreSQL and pgvector]

    N --> O[Resolved Lease Data]
    O --> P[Human Review]
    P --> Q[Resolution History and Excel Export]

    G --> R[Langfuse Tracing]
    M --> R