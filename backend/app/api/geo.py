"""Geoapify geocoding proxy: address autocomplete and reverse geocoding.

The API key is read from PARKSMART_GEOAPIFY_API_KEY (backend/.env) and is only ever sent from this
server to api.geoapify.com: it never reaches the browser, the logs or an error message. Without a
key the endpoints answer 503 and the frontend keeps using the built-in demo landmarks.
"""
from __future__ import annotations

import logging
from functools import lru_cache

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

from ..config import get_settings
from ..demo_data import DEMO_CITY
from ..models import User
from ..security import get_current_user

log = logging.getLogger("parksmart.geo")
router = APIRouter(prefix="/api/geo", tags=["Geocoding (Geoapify)"])

GEOAPIFY_URL = "https://api.geoapify.com/v1/geocode"
CITY_CENTRE = (DEMO_CITY["latitude"], DEMO_CITY["longitude"])  # default search bias: the demo city
TIMEOUT_S = 6.0


class GeoapifyError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status, self.detail = status, detail


def _key() -> str:
    key = (get_settings().geoapify_api_key or "").strip()
    if not key:
        raise HTTPException(503, "Address search is not configured: set PARKSMART_GEOAPIFY_API_KEY in backend/.env")
    return key


def _call(path: str, params: dict) -> list[dict]:
    try:
        r = httpx.get(f"{GEOAPIFY_URL}/{path}", params={**params, "format": "json", "apiKey": _key()}, timeout=TIMEOUT_S)
    except httpx.HTTPError as exc:  # message would contain the URL (with the key): log the type only
        log.warning("Geoapify %s request failed: %s", path, type(exc).__name__)
        raise GeoapifyError(502, "Could not reach the Geoapify service. Check the internet connection.") from None
    if r.status_code in (401, 403):
        log.warning("Geoapify rejected the API key (HTTP %s)", r.status_code)
        raise GeoapifyError(502, "Geoapify rejected the API key. Check PARKSMART_GEOAPIFY_API_KEY in backend/.env.")
    if r.status_code == 429:
        raise GeoapifyError(429, "Geoapify free-tier rate limit reached. Try again shortly.")
    if r.status_code >= 400:
        log.warning("Geoapify %s returned HTTP %s", path, r.status_code)
        raise GeoapifyError(502, f"Geoapify returned an error (HTTP {r.status_code}).")
    return r.json().get("results", [])


def _place(p: dict) -> dict:
    line1 = p.get("address_line1") or p.get("name") or p.get("formatted", "")
    return {
        "name": line1,
        "address": p.get("address_line2") or p.get("formatted", ""),
        "formatted": p.get("formatted", line1),
        "latitude": p["lat"],
        "longitude": p["lon"],
        "city": p.get("city"),
        "country_code": p.get("country_code"),
    }


# Small in-process caches keep repeated keystrokes and position refreshes off the free-tier quota.
@lru_cache(maxsize=512)
def _autocomplete(text: str, bias_lat: float, bias_lng: float, limit: int) -> tuple[dict, ...]:
    rows = _call("autocomplete", {"text": text, "limit": limit, "bias": f"proximity:{bias_lng},{bias_lat}"})
    return tuple(_place(p) for p in rows if "lat" in p and "lon" in p)


@lru_cache(maxsize=512)
def _reverse(lat: float, lng: float) -> dict | None:
    rows = _call("reverse", {"lat": lat, "lon": lng})
    return _place(rows[0]) if rows else None


def _raise(e: GeoapifyError):
    raise HTTPException(e.status, e.detail)


@router.get("/status")
def status():
    """Whether address search is available (never reveals the key)."""
    return {"enabled": bool((get_settings().geoapify_api_key or "").strip()), "provider": "Geoapify"}


@router.get("/autocomplete")
def autocomplete(
    text: str = Query(..., min_length=2, max_length=120),
    lat: float | None = Query(None, ge=-90, le=90, description="bias results towards this point"),
    lng: float | None = Query(None, ge=-180, le=180),
    limit: int = Query(6, ge=1, le=10),
    _: User = Depends(get_current_user),
):
    """Address/place suggestions for the destination search box."""
    _key()
    bias = (round(lat, 2), round(lng, 2)) if lat is not None and lng is not None else CITY_CENTRE
    try:
        results = _autocomplete(text.strip().lower(), bias[0], bias[1], limit)
    except GeoapifyError as e:
        _raise(e)
    return {"results": list(results), "attribution": "Powered by Geoapify · © OpenStreetMap contributors"}


@router.get("/reverse")
def reverse(
    lat: float = Query(..., ge=-90, le=90),
    lng: float = Query(..., ge=-180, le=180),
    _: User = Depends(get_current_user),
):
    """Street address for a coordinate (used to label the driver's current location)."""
    _key()
    try:  # ~11 m rounding: good enough for a label, and makes the cache effective
        place = _reverse(round(lat, 4), round(lng, 4))
    except GeoapifyError as e:
        _raise(e)
    if place is None:
        raise HTTPException(404, "No address found for this point")
    return {"place": place, "attribution": "Powered by Geoapify · © OpenStreetMap contributors"}
