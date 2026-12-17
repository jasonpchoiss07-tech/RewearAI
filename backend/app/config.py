"""Application configuration.

All configuration comes from environment variables (optionally via a .env file).
No secrets or credentials are hardcoded.
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# Directory that contains the `backend/` package (one level up from app/).
BACKEND_ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    """Typed, environment-driven settings."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        # Allow fields named `model_*` without pydantic protected-namespace warnings.
        protected_namespaces=(),
    )

    # Server / CORS
    allowed_origins: str = (
        "http://localhost:5175,http://127.0.0.1:5175,"
        "http://localhost:5173,http://127.0.0.1:5173"
    )

    # AI model & dataset
    model_path: str = "models/rewear_model.pth"
    dataset_dir: str = "datasets/processed"
    model_backbone: str = "mobilenet_v2"
    confidence_threshold: float = 0.55

    # Uploads
    max_upload_size: int = 5 * 1024 * 1024  # 5 MB
    max_damage_photos: int = 10

    # Points rule (configurable; awarded ONLY server-side once per verified item)
    points_per_verified_item: int = 10

    # Authorized staff emails allowlist (comma-separated, in addition to profiles.role in {'staff', 'admin'})
    staff_emails: str = ""

    # Supabase (never expose supabase_service_role_key to frontend clients)
    supabase_url: str = ""
    supabase_anon_key: str = ""
    supabase_service_role_key: str = ""

    @property
    def allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def staff_emails_list(self) -> set[str]:
        return {
            e.strip().lower() for e in self.staff_emails.split(",") if e.strip()
        }

    @property
    def supabase_configured(self) -> bool:
        url = self.supabase_url.strip()
        key = self.supabase_anon_key.strip()
        return bool(
            url
            and key
            and "your-project-ref" not in url
            and "your-supabase-anon-key" not in key
        )

    @property
    def supabase_admin_configured(self) -> bool:
        url = self.supabase_url.strip()
        key = self.supabase_service_role_key.strip()
        return bool(
            url
            and key
            and "your-project-ref" not in url
            and "your-supabase-service-role-key" not in key
        )

    @property
    def resolved_model_path(self) -> Path:
        """Resolve the model path relative to the backend root when not absolute."""
        p = Path(self.model_path)
        return p if p.is_absolute() else (BACKEND_ROOT / p)

    @property
    def resolved_dataset_dir(self) -> Path:
        """Resolve the processed dataset path relative to the backend root."""
        p = Path(self.dataset_dir)
        return p if p.is_absolute() else (BACKEND_ROOT / p)


@lru_cache
def get_settings() -> Settings:
    return Settings()
