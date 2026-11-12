from sentence_transformers import SentenceTransformer

# Load the model once per process and reuse it for all embedding calls.
# all-MiniLM-L6-v2 generates 384-dimensional embeddings,
# matching Vector(384) in database.py.
_model = SentenceTransformer("all-MiniLM-L6-v2")


def embed_texts(texts: list[str]) -> list[list[float]]:
    """
    Generate embeddings for multiple texts efficiently.

    Args:
        texts: A list of text strings.

    Returns:
        A list of 384-dimensional embedding vectors.
    """
    if not texts:
        return []

    embeddings = _model.encode(
        texts,
        batch_size=32,
        convert_to_numpy=True,
        normalize_embeddings=True,
        show_progress_bar=False,
    )

    return embeddings.tolist()


def embed_text(text: str) -> list[float]:
    """
    Generate an embedding for a single text.

    Args:
        text: A text string.

    Returns:
        A normalized 384-dimensional embedding vector.
    """
    if not text or not text.strip():
        raise ValueError("Text must not be empty.")

    embedding = _model.encode(
        text,
        convert_to_numpy=True,
        normalize_embeddings=True,
        show_progress_bar=False,
    )

    return embedding.tolist()
