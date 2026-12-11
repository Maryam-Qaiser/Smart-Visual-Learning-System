import logging

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import User
from .security import verify_id_token

bearer = HTTPBearer(auto_error=False)


def current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
):
    if not credentials:
        raise HTTPException(401, "Sign in to continue.")
    claims = verify_id_token(credentials.credentials)
    uid = str(claims.get("uid", ""))
    email = str(claims.get("email", ""))
    if not uid or not email:
        raise HTTPException(401, "Sign-in profile is incomplete.")
    if not claims.get("email_verified", False) and not get_settings().allow_unverified_email_access:
        raise HTTPException(403, "Verify your email before using SVLS.")
    user = db.query(User).filter(User.firebase_uid == uid).one_or_none()
    if user is None:
        user = User(
            firebase_uid=uid,
            email=email,
            full_name=claims.get("name", ""),
            profile_image=claims.get("picture"),
        )
        db.add(user)
        try:
            db.commit()
            db.refresh(user)
        except Exception as exc:
            try:
                db.rollback()
            except Exception:
                pass
            logging.getLogger(__name__).error(
                "Account profile synchronization failed (%s).", type(exc).__name__
            )
            raise HTTPException(
                503, "Your account profile could not be synchronized. Please retry shortly."
            ) from None
    return user
