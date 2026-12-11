from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    app_env: str = "production"
    allow_unverified_emails: bool = False
    database_url: str = "postgresql+psycopg://svls:svls@localhost:5432/svls"
    firebase_project_id: str = ""
    firebase_service_account_path: str = ""
    firebase_service_account_json: str = ""
    cors_allowed_origins: str = "http://localhost:5173,http://localhost:5174,http://localhost:5175"
    max_upload_bytes: int = 20 * 1024 * 1024
    local_storage_dir: Path = Path("data/uploads")
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    @property
    def origins(self): return [origin.strip() for origin in self.cors_allowed_origins.split(",") if origin.strip()]
    @property
    def allow_unverified_email_access(self):
        return self.app_env.strip().lower() == "development" and self.allow_unverified_emails

@lru_cache
def get_settings(): return Settings()
