"""Retrain the availability-prediction model from all ParkingHistory rows.

Usage (from backend/):  .venv/Scripts/python -m scripts.train_model
"""
import json

from app.ai.train_model import train_from_db
from app.database import SessionLocal, init_db


def main() -> None:
    init_db()
    db = SessionLocal()
    try:
        meta = train_from_db(db)
    finally:
        db.close()
    print(f"Model {meta['model_version']} trained in {meta['training_seconds']}s on {meta['split']['train_rows']} rows")
    print(json.dumps(meta["evaluation"], indent=2))


if __name__ == "__main__":
    main()
