"""Application configuration loaded from environment variables / .env file."""
from __future__ import annotations

import secrets
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BACKEND_DIR / "data"
MODEL_DIR = Path(__file__).resolve().parent / "ai" / "models"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", env_prefix="PARKSMART_", extra="ignore")

    app_name: str = "ParkSmart AI"
    environment: str = "demo"  # "demo" seeds demonstration data; "normal" starts with an empty database
    database_url: str = f"sqlite:///{(DATA_DIR / 'parksmart.db').as_posix()}"
    secret_key: str | None = None
    access_token_expire_minutes: int = 60 * 12
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    seed_demo_data: bool = True
    demo_random_seed: int = 42
    history_days: int = 42  # weeks of synthetic history for the demo dataset
    auto_train_model: bool = True  # train the ML model on startup if no model file exists
    enable_background_jobs: bool = True  # snapshot recorder + booking maintenance
    # Geoapify (https://www.geoapify.com, free tier): address search and reverse geocoding.
    # Called from the backend only, so the key never reaches the browser. Unset = built-in landmarks only.
    geoapify_api_key: str | None = None

    @property
    def is_demo(self) -> bool:
        return self.environment.lower() == "demo"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


def _resolve_secret(settings: Settings) -> str:
    """Use the configured secret, otherwise a random one persisted locally (never committed)."""
    if settings.secret_key:
        return settings.secret_key
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    secret_file = DATA_DIR / ".jwt_secret"
    if secret_file.exists():
        return secret_file.read_text().strip()
    value = secrets.token_urlsafe(48)
    secret_file.write_text(value)
    return value


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.secret_key = _resolve_secret(settings)
    return settings
