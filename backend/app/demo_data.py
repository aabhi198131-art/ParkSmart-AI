"""Demonstration city, facilities, landmarks and users.

IMPORTANT: every facility below is a FICTIONAL demonstration record placed at illustrative coordinates
near real landmarks in Hassan, Karnataka. They are not verified real parking facilities.
Landmark coordinates come from OpenStreetMap data (© OpenStreetMap contributors, looked up via Geoapify)
and are only used as search destinations.
"""
from __future__ import annotations

from datetime import time

# The demo city. Change it here (and in frontend/src/config/city.ts), then reset the demo data.
DEMO_CITY = {"name": "Hassan", "state": "Karnataka", "latitude": 13.0072, "longitude": 76.0990}
# Venue of the "public event" what-if scenario (a landmark below).
DEMO_EVENT_VENUE = "District Stadium"

DEMO_FACILITIES: list[dict] = [
    {
        "name": "City Centre Parking",
        "address": "Demo facility near Mahaveera Circle, central Hassan",
        "latitude": 13.0075, "longitude": 76.0978,
        "hourly_price": 30, "bike_hourly_price": 10,
        "opening_time": time(0, 0), "closing_time": time(23, 59),
        "category": "business", "car": 16, "bike": 6, "ev": 2, "scale": 1.0,
    },
    {
        "name": "B M Road Mall Parking",
        "address": "Demo facility near the B M Road shopping area",
        "latitude": 13.0031, "longitude": 76.1006,
        "hourly_price": 25, "bike_hourly_price": 10,
        "opening_time": time(8, 0), "closing_time": time(23, 59),
        "category": "mall", "car": 14, "bike": 4, "ev": 4, "scale": 1.0,
    },
    {
        "name": "Bus Stand Parking",
        "address": "Demo facility near the KSRTC bus station, NH373",
        "latitude": 12.9988, "longitude": 76.1040,
        "hourly_price": 15, "bike_hourly_price": 5,
        "opening_time": time(5, 0), "closing_time": time(23, 59),
        "category": "commuter", "car": 8, "bike": 10, "ev": 0, "scale": 0.97,
    },
    {
        "name": "Railway Station Parking",
        "address": "Demo facility near Hassan Junction railway station",
        "latitude": 13.0040, "longitude": 76.1165,
        "hourly_price": 20, "bike_hourly_price": 10,
        "opening_time": time(0, 0), "closing_time": time(23, 59),
        "category": "station", "car": 12, "bike": 8, "ev": 0, "scale": 1.0,
    },
    {
        "name": "Racecourse Road Parking",
        "address": "Demo facility near Racecourse Road hospitals and offices",
        "latitude": 13.0083, "longitude": 76.1027,
        "hourly_price": 40, "bike_hourly_price": 15,
        "opening_time": time(6, 0), "closing_time": time(23, 0),
        "category": "business", "car": 12, "bike": 0, "ev": 4, "scale": 1.04,
    },
    {
        "name": "Market Parking",
        "address": "Demo facility near Kattina Kere market",
        "latitude": 13.0052, "longitude": 76.0978,
        "hourly_price": 20, "bike_hourly_price": 10,
        "opening_time": time(8, 0), "closing_time": time(23, 0),
        "category": "retail", "car": 6, "bike": 6, "ev": 0, "scale": 1.02,
    },
    {
        "name": "Salagame Road Shopping Parking",
        "address": "Demo facility near Salagame Road shops and theatres",
        "latitude": 13.0118, "longitude": 76.0998,
        "hourly_price": 25, "bike_hourly_price": 10,
        "opening_time": time(8, 0), "closing_time": time(23, 59),
        "category": "mall", "car": 10, "bike": 2, "ev": 2, "scale": 0.9,
    },
]

# Hassan landmarks used as destinations (no geocoding API is required at runtime).
# Coordinates: OpenStreetMap data via Geoapify, looked up on 23 Dec 2026.
DEMO_LANDMARKS: list[dict] = [
    {"name": "Mahaveera Circle", "latitude": 13.0069, "longitude": 76.0985},
    {"name": "Sri Hasanamba Temple", "latitude": 13.0028, "longitude": 76.0946},
    {"name": "Hassan Junction (Railway Station)", "latitude": 13.0034, "longitude": 76.1174},
    {"name": "KSRTC Bus Station", "latitude": 12.9982, "longitude": 76.1046},
    {"name": "Old Bus Stand", "latitude": 13.0064, "longitude": 76.0990},
    {"name": "B M Road", "latitude": 13.0038, "longitude": 76.0997},
    {"name": "Kattina Kere Market", "latitude": 13.0049, "longitude": 76.0990},
    {"name": "District Hospital (HIMS)", "latitude": 13.0052, "longitude": 76.1040},
    {"name": "Salagame Road", "latitude": 13.0116, "longitude": 76.0995},
    {"name": "District Stadium", "latitude": 13.0191, "longitude": 76.1042},
    {"name": "Malnad College of Engineering", "latitude": 13.0237, "longitude": 76.1022},
    {"name": "Dairy Circle", "latitude": 13.0099, "longitude": 76.1235},
]

DEMO_ADMIN = {"full_name": "ParkSmart Admin", "email": "admin@parksmart.ai", "password": "Admin@123", "phone": "+91 90000 00001"}
DEMO_DRIVER = {"full_name": "Asha Driver", "email": "driver@parksmart.ai", "password": "Driver@123", "phone": "+91 90000 00002"}
DEMO_EXTRA_DRIVERS = [
    {"full_name": "Rahul Menon", "email": "rahul@parksmart.ai", "password": "Driver@123", "phone": "+91 90000 00003"},
    {"full_name": "Priya Nair", "email": "priya@parksmart.ai", "password": "Driver@123", "phone": "+91 90000 00004"},
    {"full_name": "Simulation Bot", "email": "simulation@parksmart.ai", "password": "SimBot@12345", "phone": None},
]
SIMULATION_USER_EMAIL = "simulation@parksmart.ai"
