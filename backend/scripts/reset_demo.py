"""Reset the database to the deterministic demo dataset (keeps the trained model file).

Usage (from backend/):  .venv/Scripts/python -m scripts.reset_demo   [--retrain]
"""
import sys

from app.database import SessionLocal, engine
from app.seed import reset_demo


def main() -> None:
    reset_demo(engine, SessionLocal)
    print("Demo data reset.")
    if "--retrain" in sys.argv:
        from scripts.train_model import main as train

        train()


if __name__ == "__main__":
    main()
