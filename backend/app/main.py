import json, uuid
import logging
import mimetypes
from pathlib import Path
from datetime import datetime, timezone, timedelta
from fastapi import FastAPI, Depends, HTTPException, UploadFile, File, Form
from fastapi.encoders import jsonable_encoder
from fastapi.responses import FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import func
from .config import get_settings
from .database import get_db
from .models import User, Document, Topic, Summary, ConceptMap, QuizAttempt, LearningActivity
from .core.dependencies import current_user
from .services.storage_service import ALLOWED_TYPES, upload, delete, local_file

cfg = get_settings()
app = FastAPI(title="SVLS API", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=cfg.origins, allow_credentials=True,
                   allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
                   allow_headers=["Authorization", "Content-Type"])

@app.get("/health")
def health():
    return {"status": "ok", "firebase": "configured" if cfg.firebase_project_id else "needs_configuration"}

def owned(doc_id, user, db):
    doc = db.query(Document).filter(Document.id == doc_id, Document.user_id == user.id).one_or_none()
    if not doc: raise HTTPException(404, "Document not found.")
    return doc

def document_json(doc):
    return {"id": doc.id, "document_name": doc.document_name, "file_type": doc.file_type,
            "file_size": doc.file_size, "upload_date": doc.upload_date,
            "last_accessed": doc.last_accessed, "processing_status": doc.processing_status,
            "analysis": doc.analysis_data}

@app.get("/api/auth/me")
def auth_me(user: User = Depends(current_user)):
    return {"id": user.id, "uid": user.firebase_uid, "full_name": user.full_name,
            "email": user.email, "profile_image": user.profile_image}

class ProfileInput(BaseModel):
    full_name: str = Field(min_length=1, max_length=160)
    profile_image: str | None = Field(default=None, max_length=2048)

@app.get("/api/users/profile")
def get_profile(user: User = Depends(current_user)):
    return {"id": user.id, "uid": user.firebase_uid, "full_name": user.full_name, "email": user.email, "profile_image": user.profile_image}

@app.put("/api/users/profile")
def update_profile(payload: ProfileInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    user.full_name = payload.full_name.strip()
    user.profile_image = payload.profile_image
    db.commit()
    return get_profile(user)

@app.post("/api/documents/upload", status_code=201)
async def upload_document(file: UploadFile = File(...), analysis_json: str = Form("{}"),
                          document_id: str | None = Form(None),
                          user: User = Depends(current_user), db: Session = Depends(get_db)):
    ext = Path(file.filename or "").suffix.lower().lstrip(".")
    if ext not in ALLOWED_TYPES: raise HTTPException(415, "Upload PDF, DOCX, PPTX, TXT, or MD.")
    data = await file.read(cfg.max_upload_bytes + 1)
    if not data: raise HTTPException(400, "File is empty.")
    if len(data) > cfg.max_upload_bytes: raise HTTPException(413, "File exceeds the 20 MB limit.")
    if ext == "pdf" and b"%PDF-" not in data[:1024]: raise HTTPException(415, "The uploaded file is not a readable PDF.")
    if ext in {"docx", "pptx"} and not data.startswith(b"PK\x03\x04"): raise HTTPException(415, "The uploaded Office file is not a valid ZIP-based document.")
    if ext in {"txt", "md"} and b"\x00" in data[:4096]: raise HTTPException(415, "The uploaded text file contains binary data.")
    if len(analysis_json) > 5_000_000: raise HTTPException(413, "Analysis data exceeds the 5 MB limit.")
    try: analysis = json.loads(analysis_json)
    except Exception: raise HTTPException(422, "Invalid analysis data.")
    if not isinstance(analysis, dict): raise HTTPException(422, "Analysis must be an object.")
    try: doc_id = str(uuid.UUID(document_id)) if document_id else str(uuid.uuid4())
    except (ValueError, AttributeError): raise HTTPException(422, "Invalid document ID.")
    existing = db.query(Document).filter(Document.id == doc_id).one_or_none()
    if existing:
        if existing.user_id != user.id: raise HTTPException(409, "This document ID is already in use.")
        # Retrying after a lost upload response returns the first committed document instead of creating a duplicate.
        return JSONResponse(status_code=200, content=jsonable_encoder(document_json(existing)))
    name = Path((file.filename or "notes").replace("\\", "/")).name[:255]
    path = f"users/{user.firebase_uid}/documents/{doc_id}/{name}"
    try: stored_path = upload(path, data)
    except OSError as exc: raise HTTPException(503, "Local file storage is unavailable.") from exc
    doc = Document(id=doc_id, user_id=user.id, document_name=name, file_type=ext,
                   file_size=len(data), storage_path=stored_path, processing_status="ready",
                   analysis_data=analysis)
    db.add(doc)
    for concept in analysis.get("concepts", []):
        if isinstance(concept, dict) and concept.get("id") and concept.get("name"):
            db.add(Topic(id=f"{doc_id}:{str(concept['id'])[:80]}", document_id=doc_id,
                         topic_name=str(concept["name"])[:255],
                         topic_description=str(concept.get("description", ""))))
    db.add(LearningActivity(user_id=user.id, document_id=doc_id, activity_type="document_uploaded",
                            activity_metadata={"document_name": name}))
    try: db.commit()
    except Exception:
        db.rollback()
        try: delete(stored_path)
        except Exception: pass
        raise HTTPException(500, "Could not save document metadata.")
    return document_json(doc)

@app.get("/api/documents")
def list_documents(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.query(Document).filter(Document.user_id == user.id).order_by(
        func.coalesce(Document.last_accessed, Document.upload_date).desc()).all()
    return [document_json(row) for row in rows]

@app.get("/api/documents/{doc_id}")
def get_document(doc_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    doc = owned(doc_id, user, db)
    doc.last_accessed = datetime.now(timezone.utc)
    db.add(LearningActivity(user_id=user.id, document_id=doc.id, activity_type="document_opened"))
    db.commit()
    return document_json(doc)

@app.get("/api/documents/{doc_id}/file")
def get_document_file(doc_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    doc = owned(doc_id, user, db)
    return {"download_url": f"/api/documents/{doc_id}/file/download", "expires_in_seconds": None}

@app.get("/api/documents/{doc_id}/file/download")
def download_document_file(doc_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    doc = owned(doc_id, user, db)
    try: path = local_file(doc.storage_path)
    except FileNotFoundError as exc: raise HTTPException(404, "Stored file not found.") from exc
    except ValueError as exc: raise HTTPException(500, "Invalid stored file path.") from exc
    return FileResponse(path, filename=doc.document_name,
                        media_type=mimetypes.guess_type(doc.document_name)[0] or "application/octet-stream")

@app.delete("/api/documents/{doc_id}")
def remove_document(doc_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    doc = owned(doc_id, user, db)
    storage_path = doc.storage_path
    db.delete(doc)
    try: db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(500, "Could not delete document metadata.") from exc
    try: delete(storage_path)
    except OSError:
        logging.getLogger(__name__).exception("Document row deleted but local file cleanup failed")
        return JSONResponse(status_code=202, content={"deleted": True, "storage_cleanup_pending": True})
    return JSONResponse(status_code=200, content={"deleted": True})

class MaterialInput(BaseModel):
    content: dict

@app.get("/api/documents/{doc_id}/summaries")
def list_summaries(doc_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    owned(doc_id, user, db)
    rows = db.query(Summary).filter(Summary.document_id == doc_id, Summary.user_id == user.id).order_by(Summary.created_at.desc()).all()
    return [{"id": row.id, "content": row.summary_content, "created_at": row.created_at} for row in rows]

@app.post("/api/documents/{doc_id}/summaries", status_code=201)
def save_summary(doc_id: str, payload: MaterialInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    owned(doc_id, user, db)
    row = Summary(document_id=doc_id, user_id=user.id, summary_content=payload.content)
    db.add(row); db.commit(); db.refresh(row)
    return {"id": row.id, "content": row.summary_content, "created_at": row.created_at}

@app.get("/api/documents/{doc_id}/concept-map")
def get_concept_map(doc_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    owned(doc_id, user, db)
    row = db.query(ConceptMap).filter(ConceptMap.document_id == doc_id, ConceptMap.user_id == user.id).order_by(ConceptMap.created_at.desc()).first()
    return {"data": row.concept_map_data if row else None}

@app.post("/api/documents/{doc_id}/concept-map", status_code=201)
def save_concept_map(doc_id: str, payload: MaterialInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    owned(doc_id, user, db)
    db.add(ConceptMap(document_id=doc_id, user_id=user.id, concept_map_data=payload.content)); db.commit()
    return {"saved": True}

class QuizInput(BaseModel):
    document_id: str
    total_questions: int = Field(gt=0, le=200)
    correct_answers: int = Field(ge=0)
    answers_data: list[dict] = Field(default_factory=list)

@app.post("/api/quizzes/attempts", status_code=201)
def save_quiz(payload: QuizInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    owned(payload.document_id, user, db)
    if payload.correct_answers > payload.total_questions: raise HTTPException(422, "Correct answer count is too high.")
    score = round(payload.correct_answers / payload.total_questions * 100, 2)
    row = QuizAttempt(user_id=user.id, document_id=payload.document_id, total_questions=payload.total_questions,
                      correct_answers=payload.correct_answers, score_percentage=score, answers_data=payload.answers_data)
    db.add(row); db.add(LearningActivity(user_id=user.id, document_id=payload.document_id,
              activity_type="quiz_completed", activity_metadata={"percentage": score}))
    db.commit(); db.refresh(row)
    return {"id": row.id, "score_percentage": score, "completed_at": row.completed_at}

def quiz_json(row):
    return {"id": row.id, "document_id": row.document_id, "total_questions": row.total_questions,
            "correct_answers": row.correct_answers, "score_percentage": row.score_percentage,
            "answers_data": row.answers_data, "completed_at": row.completed_at}

@app.get("/api/quizzes/attempts")
def list_quizzes(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [quiz_json(row) for row in db.query(QuizAttempt).filter(QuizAttempt.user_id == user.id).order_by(QuizAttempt.completed_at.desc()).all()]

@app.get("/api/quizzes/attempts/{attempt_id}")
def get_quiz(attempt_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = db.query(QuizAttempt).filter(QuizAttempt.id == attempt_id, QuizAttempt.user_id == user.id).one_or_none()
    if not row: raise HTTPException(404, "Quiz attempt not found.")
    return quiz_json(row)

@app.post("/api/activity", status_code=201)
def add_activity(payload: dict, user: User = Depends(current_user), db: Session = Depends(get_db)):
    doc_id = payload.get("document_id")
    if doc_id: owned(str(doc_id), user, db)
    kind = str(payload.get("activity_type", ""))
    if kind not in {"topic_view", "summary_view", "concept_map_view"}: raise HTTPException(422, "Unsupported activity.")
    db.add(LearningActivity(user_id=user.id, document_id=doc_id, activity_type=kind,
                            topic_id=payload.get("topic_id"), activity_metadata=payload.get("metadata", {})))
    db.commit()
    return {"saved": True}

@app.get("/api/dashboard/overview")
def dashboard_overview(user: User = Depends(current_user), db: Session = Depends(get_db)):
    docs = db.query(Document).filter(Document.user_id == user.id).all()
    attempts = db.query(QuizAttempt).filter(QuizAttempt.user_id == user.id).all()
    average = round(sum(row.score_percentage for row in attempts) / len(attempts), 1) if attempts else None
    topics = db.query(func.count(func.distinct(func.concat(LearningActivity.document_id, ":", LearningActivity.topic_id)))).filter(
        LearningActivity.user_id == user.id, LearningActivity.activity_type == "topic_view",
        LearningActivity.topic_id.isnot(None)).scalar() or 0
    recent = sorted(docs, key=lambda row: row.last_accessed or row.upload_date, reverse=True)[:8]
    quizzes = sorted(attempts, key=lambda row: row.completed_at, reverse=True)[:20]
    return {"total_documents": len(docs), "topics_explored": topics, "quizzes_completed": len(attempts),
            "average_quiz_score": average, "recent_documents": [document_json(row) for row in recent],
            "best_quiz_score": max((row.score_percentage for row in attempts), default=None),
            "quiz_attempts": [quiz_json(row) for row in quizzes]}

@app.get("/api/dashboard/documents")
def dashboard_documents(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return list_documents(user, db)

@app.get("/api/dashboard/activity")
def dashboard_activity(days: int = 30, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if days not in (7, 30, 90): raise HTTPException(422, "Choose 7, 30, or 90 days.")
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = db.query(LearningActivity).filter(LearningActivity.user_id == user.id,
        LearningActivity.created_at >= since).order_by(LearningActivity.created_at.asc()).all()
    return [{"id": row.id, "document_id": row.document_id, "activity_type": row.activity_type,
             "topic_id": row.topic_id, "metadata": row.activity_metadata, "created_at": row.created_at} for row in rows]

@app.get("/api/dashboard/performance")
def dashboard_performance(user: User = Depends(current_user), db: Session = Depends(get_db)):
    rows = db.query(QuizAttempt).filter(QuizAttempt.user_id == user.id).order_by(QuizAttempt.completed_at.asc()).all()
    return [quiz_json(row) for row in rows]

@app.get("/api/dashboard/topics-to-revise")
def topics_to_revise(user: User = Depends(current_user), db: Session = Depends(get_db)):
    result = {}
    attempts = db.query(QuizAttempt).filter(QuizAttempt.user_id == user.id).order_by(QuizAttempt.completed_at.desc()).all()
    for attempt in attempts:
        for answer in attempt.answers_data or []:
            key = (attempt.document_id, answer.get("topic_id") or answer.get("topic_name"))
            if key[1]:
                item = result.setdefault(key, {"document_id": attempt.document_id, "topic_id": answer.get("topic_id"),
                    "topic_name": answer.get("topic_name") or "Review topic", "missed": 0, "total": 0, "correct": 0})
                item["total"] += 1
                item["correct"] += int(answer.get("correct") is True)
                item["missed"] += int(answer.get("correct") is not True)
    return [{**item, "percentage": round(item["correct"] / item["total"] * 100) if item["total"] else 0}
            for item in result.values() if item["missed"]]
