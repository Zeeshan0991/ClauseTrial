from database import SessionLocal, Lease
from resolved_service import recompute_resolved

db = SessionLocal()
ids = [l.id for l in db.query(Lease).all()]
db.close()

for lease_id in ids:
    print(f"Recomputing lease {lease_id}...")
    recompute_resolved(lease_id)
print("Done.")