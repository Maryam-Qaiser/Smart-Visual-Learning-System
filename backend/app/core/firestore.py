from functools import lru_cache

from firebase_admin import firestore
from google.cloud.firestore import Client

from .security import firebase_app


@lru_cache(maxsize=1)
def get_firestore_client() -> Client:
    return firestore.client(app=firebase_app())
