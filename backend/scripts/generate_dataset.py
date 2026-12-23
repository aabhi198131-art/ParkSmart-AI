"""Export the SYNTHETIC demo history to CSV for inspection (backend/app/ai/data/parking_history_synthetic.csv)."""
from pathlib import Path

from app.ai.dataset_generator import generate_dataset
from app.demo_data import DEMO_FACILITIES


def main() -> None:
    facs = [{"id": i + 1, "capacity": f["car"] + f["bike"] + f["ev"], "category": f["category"], "scale": f["scale"]}
            for i, f in enumerate(DEMO_FACILITIES)]
    df = generate_dataset(facs, seed=42)
    out = Path(__file__).resolve().parent.parent / "app" / "ai" / "data" / "parking_history_synthetic.csv"
    out.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out, index=False)
    print(f"Wrote {len(df)} SYNTHETIC rows to {out}")


if __name__ == "__main__":
    main()
