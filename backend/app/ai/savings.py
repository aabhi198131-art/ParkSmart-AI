"""SMART SEARCH SAVINGS – transparent estimate of time/fuel saved by reduced parking search.

time_saved_min      = max(0, search_without - search_with)
distance_avoided_km = time_saved_min / 60 x cruising_speed_kmh
fuel_saved_l        = distance_avoided_km x consumption_l_per_100km / 100
money_saved         = fuel_saved_l x fuel_price  (+ optional value of time)
co2_avoided_kg      = fuel_saved_l x 2.31 (petrol combustion factor; illustrative only)

All inputs are user-adjustable ASSUMPTIONS; outputs are estimates, not measurements.
"""
from __future__ import annotations

PETROL_CO2_KG_PER_L = 2.31


def estimate_savings(
    search_time_without_min: float,
    search_time_with_min: float,
    cruising_speed_kmh: float,
    fuel_consumption_l_per_100km: float,
    fuel_price_per_l: float,
    trips_per_month: int = 1,
    value_of_time_per_hour: float = 0.0,
) -> dict:
    t = max(0.0, search_time_without_min - search_time_with_min)
    km = t / 60 * cruising_speed_kmh
    fuel = km * fuel_consumption_l_per_100km / 100
    money = fuel * fuel_price_per_l + t / 60 * value_of_time_per_hour
    per_trip = {
        "time_saved_min": round(t, 1),
        "distance_avoided_km": round(km, 2),
        "fuel_saved_l": round(fuel, 3),
        "money_saved": round(money, 2),
        "co2_avoided_kg": round(fuel * PETROL_CO2_KG_PER_L, 2),
    }
    n = max(trips_per_month, 0)
    monthly = {k: round(v * n, 2) for k, v in per_trip.items()}
    yearly = {k: round(v * n * 12, 1) for k, v in per_trip.items()}
    return {
        "per_trip": per_trip,
        "monthly": monthly,
        "yearly": yearly,
        "inputs": {
            "search_time_without_min": search_time_without_min,
            "search_time_with_min": search_time_with_min,
            "cruising_speed_kmh": cruising_speed_kmh,
            "fuel_consumption_l_per_100km": fuel_consumption_l_per_100km,
            "fuel_price_per_l": fuel_price_per_l,
            "trips_per_month": trips_per_month,
            "value_of_time_per_hour": value_of_time_per_hour,
        },
        "formulas": [
            "time saved = search time without app − search time with app",
            "distance avoided = time saved (h) × average cruising speed",
            "fuel saved = distance avoided × fuel consumption / 100",
            "money saved = fuel saved × fuel price (+ time saved × value of time)",
            "CO₂ avoided ≈ fuel saved × 2.31 kg/L (illustrative petrol factor)",
        ],
        "disclaimer": "Estimates based on the assumptions shown – not measured savings or verified environmental impact.",
    }
