"""Geoapify proxy: the external API is mocked; no network access and no real key are used."""
from __future__ import annotations

import httpx
import pytest

from app.api import geo
from app.config import get_settings

FAKE_KEY = "test-geoapify-key-123"


class FakeResponse:
    def __init__(self, status_code: int, payload: dict | None = None):
        self.status_code, self._payload = status_code, payload or {}

    def json(self):
        return self._payload


@pytest.fixture
def geo_key(monkeypatch):
    monkeypatch.setattr(get_settings(), "geoapify_api_key", FAKE_KEY)
    geo._autocomplete.cache_clear()
    geo._reverse.cache_clear()
    yield
    geo._autocomplete.cache_clear()
    geo._reverse.cache_clear()


def test_status_without_key(client):
    assert client.get("/api/geo/status").json() == {"enabled": False, "provider": "Geoapify"}


def test_endpoints_need_a_key(client, driver_h):
    r = client.get("/api/geo/autocomplete", params={"text": "Mahaveera Circle"}, headers=driver_h)
    assert r.status_code == 503
    assert "PARKSMART_GEOAPIFY_API_KEY" in r.json()["detail"]


def test_endpoints_need_login(client, geo_key):
    assert client.get("/api/geo/autocomplete", params={"text": "Mahaveera Circle"}).status_code == 401
    assert client.get("/api/geo/reverse", params={"lat": 13.007, "lng": 76.099}).status_code == 401


def test_autocomplete_maps_results_and_biases_to_the_driver(client, driver_h, geo_key, monkeypatch):
    calls = []

    def fake_get(url, params, timeout):
        calls.append((url, params))
        return FakeResponse(200, {"results": [{"address_line1": "Mahaveera Circle", "address_line2": "Hassan, Karnataka, India",
                                               "formatted": "Mahaveera Circle, Hassan", "lat": 13.0069, "lon": 76.0985, "city": "Hassan",
                                               "country_code": "in"}]})

    monkeypatch.setattr(httpx, "get", fake_get)
    r = client.get("/api/geo/autocomplete", params={"text": "Mahaveera Circle", "lat": 13.0034, "lng": 76.1174}, headers=driver_h)
    assert r.status_code == 200
    place = r.json()["results"][0]
    assert place["name"] == "Mahaveera Circle" and place["latitude"] == 13.0069 and place["longitude"] == 76.0985
    url, params = calls[0]
    assert url.endswith("/geocode/autocomplete") and params["apiKey"] == FAKE_KEY
    assert params["bias"] == "proximity:76.12,13.0"
    assert FAKE_KEY not in r.text  # never echoed to the client
    # repeated identical query served from cache
    client.get("/api/geo/autocomplete", params={"text": "mahaveera circle ", "lat": 13.0034, "lng": 76.1174}, headers=driver_h)
    assert len(calls) == 1


def test_reverse_geocode(client, driver_h, geo_key, monkeypatch):
    monkeypatch.setattr(httpx, "get", lambda url, params, timeout: FakeResponse(200, {"results": [
        {"address_line1": "Racecourse Road", "address_line2": "Hassan, Karnataka", "formatted": "Racecourse Road, Hassan",
         "lat": 13.0130, "lon": 76.1029}]}))
    r = client.get("/api/geo/reverse", params={"lat": 13.01301, "lng": 76.10287}, headers=driver_h)
    assert r.status_code == 200 and r.json()["place"]["name"] == "Racecourse Road"


@pytest.mark.parametrize("status,expected", [(401, 502), (429, 429), (500, 502)])
def test_upstream_errors_are_reported_without_the_key(client, driver_h, geo_key, monkeypatch, status, expected):
    monkeypatch.setattr(httpx, "get", lambda url, params, timeout: FakeResponse(status))
    r = client.get("/api/geo/autocomplete", params={"text": f"error {status}"}, headers=driver_h)
    assert r.status_code == expected
    assert FAKE_KEY not in r.text


def test_network_failure(client, driver_h, geo_key, monkeypatch):
    def boom(url, params, timeout):
        raise httpx.ConnectError(f"failed {url}?apiKey={params['apiKey']}")

    monkeypatch.setattr(httpx, "get", boom)
    r = client.get("/api/geo/reverse", params={"lat": 1.0, "lng": 2.0}, headers=driver_h)
    assert r.status_code == 502 and FAKE_KEY not in r.text
