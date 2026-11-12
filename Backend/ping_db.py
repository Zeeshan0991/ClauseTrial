
import time
from sqlalchemy import text
from database import engine

# Establish a connection first so the measurements below
# focus on queries rather than the initial connection setup.
with engine.connect() as conn:
    conn.execute(text("SELECT 1"))

    for i in range(5):
        start = time.perf_counter()
        conn.execute(text("SELECT 1"))
        elapsed_ms = (time.perf_counter() - start) * 1000

        print(f"round trip {i + 1}: {elapsed_ms:.0f} ms")
