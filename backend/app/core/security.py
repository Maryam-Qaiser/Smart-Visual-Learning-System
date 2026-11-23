import json
from threading import Lock

import firebase_admin
from google.auth.exceptions import DefaultCredentialsError
from firebase_admin import auth, credentials
from fastapi import HTTPException

from ..config import get_settings

_APP_NAME = "svls"
_APP_LOCK = Lock()


def firebase_app():
    try:
        return firebase_admin.get_app(_APP_NAME)
    except ValueError:
        pass

    with _APP_LOCK:
        try:
            return firebase_admin.get_app(_APP_NAME)
        except ValueError:
            settings = get_settings()
            if not settings.firebase_project_id:
                raise HTTPException(503, "Firebase Admin SDK is not configured.")
            try:
                if settings.firebase_service_account_path:
                    credential = credentials.Certificate(settings.firebase_service_account_path)
                elif settings.firebase_service_account_json:
                    credential = credentials.Certificate(json.loads(settings.firebase_service_account_json))
                else:
                    credential = credentials.ApplicationDefault()
                return firebase_admin.initialize_app(
                    credential,
                    {"projectId": settings.firebase_project_id},
                    name=_APP_NAME,
                )
            except (DefaultCredentialsError, OSError, ValueError) as exc:
                raise HTTPException(503, "Firebase Admin SDK credentials could not be loaded.") from exc


def verify_id_token(token):
    app = firebase_app()
    try:
        return auth.verify_id_token(token, app=app, check_revoked=True)
    except Exception as exc:
        raise HTTPException(401, "Invalid or expired sign-in session.") from exc
