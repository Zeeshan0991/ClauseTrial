
import os

from dotenv import load_dotenv
from sqlalchemy import (
    create_engine,
    Column,
    String,
    Integer,
    Date,
    ForeignKey,
    JSON,
)
from sqlalchemy.orm import declarative_base, sessionmaker, relationship
from pgvector.sqlalchemy import Vector
from sqlalchemy import DateTime, Text
from datetime import datetime, timezone

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    raise ValueError(
        "DATABASE_URL is not set. Please configure it in your .env file."
    )

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_recycle=1800,
)

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)

Base = declarative_base()


class Lease(Base):
    """
    Represents ONE physical property lease as the parent record.
    Stores property information and cached resolved lease fields.
    """

    __tablename__ = "leases"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True)
    property_name = Column(String, nullable=True)
    tenant_name = Column(String, nullable=True)
    active_baseline_version = Column(Integer, nullable=True, default=None)

    # Cached resolved fields for faster retrieval.
    resolved_cache = Column(JSON, nullable=True)

    documents = relationship(
        "LeaseDocument",
        back_populates="lease",
    )


class LeaseDocument(Base):
    """
    Represents the original lease or an amendment belonging to a lease.
    """

    __tablename__ = "lease_documents"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True)

    lease_id = Column(
        Integer,
        ForeignKey("leases.id"),
        nullable=True,
    )

    document_type = Column(String, nullable=True)
    effective_date = Column(Date, nullable=True)
    filename = Column(String, nullable=True)

    extracted_fields = Column(JSON, nullable=True)
    raw_text = Column(String, nullable=True)
    baseline_version = Column(Integer, nullable=True, default=None)

    status = Column(
        String,
        default="processing",
        nullable=False,
    )

    lease = relationship(
        "Lease",
        back_populates="documents",
    )


class FieldOverride(Base):
    """
    Stores a human-confirmed correction for a field on a lease.
    Human-confirmed values take precedence during resolution.
    """

    __tablename__ = "field_overrides"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True)

    lease_id = Column(
        Integer,
        ForeignKey("leases.id"),
        nullable=False,
    )

    field_name = Column(String, nullable=False)
    value = Column(String, nullable=True)
    reviewer_note = Column(String, nullable=True)

    lease = relationship("Lease")


class DocumentChunk(Base):
    """
    Stores chunks of lease documents and their embeddings
    for semantic retrieval.
    """

    __tablename__ = "document_chunks"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True)

    document_id = Column(
        Integer,
        ForeignKey("lease_documents.id"),
        nullable=False,
    )

    lease_id = Column(
        Integer,
        ForeignKey("leases.id"),
        nullable=False,
    )

    chunk_text = Column(String, nullable=False)
    chunk_index = Column(Integer, nullable=False)

    embedding = Column(
        Vector(384),
        nullable=True,
    )


class DocumentProcessingRun(Base):
    """
    Persistent history of each document-processing attempt.
    """

    __tablename__ = "document_processing_runs"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True)

    document_id = Column(
        Integer,
        ForeignKey("lease_documents.id"),
        nullable=False,
        index=True,
    )

    status = Column(
        String,
        nullable=False,
        default="processing",
    )

    attempt_number = Column(Integer, nullable=False, default=1)

    started_at = Column(
        DateTime(timezone=True),
        nullable=False,
    )

    completed_at = Column(
        DateTime(timezone=True),
        nullable=True,
    )

    error_message = Column(Text, nullable=True)

    chunks_created = Column(Integer, nullable=True)

    document = relationship("LeaseDocument")


class FieldResolutionHistory(Base):
    """
    Records changes to resolved lease fields, including
    automatic document-based changes and human overrides.
    """

    __tablename__ = "field_resolution_history"
    __table_args__ = {"extend_existing": True}

    id = Column(Integer, primary_key=True, index=True)

    lease_id = Column(
        Integer,
        ForeignKey("leases.id"),
        nullable=False,
        index=True,
    )

    field_name = Column(String, nullable=False, index=True)

    # JSON supports strings, numbers, dates, booleans, lists, etc.
    previous_value = Column(JSON, nullable=True)
    new_value = Column(JSON, nullable=True)

    source_document_id = Column(
        Integer,
        ForeignKey("lease_documents.id"),
        nullable=True,
    )

    # original, amendment, or override
    change_type = Column(String, nullable=False)

    effective_date = Column(Date, nullable=True)

    # Extraction/resolution explanation or human reviewer note.
    reason = Column(Text, nullable=True)

    # Supporting passage copied from the source document.
    evidence_excerpt = Column(Text, nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        nullable=False,
        default=lambda: datetime.now(timezone.utc),
    )

    lease = relationship("Lease")
    source_document = relationship("LeaseDocument")


# Create tables that do not already exist.
Base.metadata.create_all(bind=engine)
