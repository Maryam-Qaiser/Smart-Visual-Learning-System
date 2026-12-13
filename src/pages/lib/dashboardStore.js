/* Browser persistence for the combined Dashboard/Library/Progress view. */
const DOCS_KEY = "svls.documents.v1";
const EVENTS_KEY = "svls.activity.v1";
const QUIZZES_KEY = "svls.quiz-attempts.v1";
const FLASHCARDS_KEY = "svls.flashcard-bookmarks.v1";
const MAX_EVENTS = 10000;
const MAX_ATTEMPTS = 3000;
let activeScope = "local";

export function setDashboardScope(ownerUid = null) {
  activeScope = ownerUid ? `account.${encodeURIComponent(String(ownerUid))}` : "local";
}

function scopedKey(key) { return activeScope === "local" ? key : `${key}.${activeScope}`; }

function storage() {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}

function readList(key) {
  try { const value = storage()?.getItem(scopedKey(key)); const parsed = value ? JSON.parse(value) : []; return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

function writeList(key, list) {
  try { const store = storage(); if (!store) return false; store.setItem(scopedKey(key), JSON.stringify(list)); return true; } catch { return false; }
}

export function createDocumentId() {
  try { if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID(); } catch { /* use local fallback */ }
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  hex[12] = "4"; hex[16] = (8 + Math.floor(Math.random() * 4)).toString(16);
  return `${hex.slice(0, 8).join("")}-${hex.slice(8, 12).join("")}-${hex.slice(12, 16).join("")}-${hex.slice(16, 20).join("")}-${hex.slice(20).join("")}`;
}

export const getSavedDocuments = () => readList(DOCS_KEY);
export const getActivityEvents = () => readList(EVENTS_KEY);
export const getQuizAttempts = () => readList(QUIZZES_KEY);

function flashcardBookmarkKey(documentId, ownerUid) {
  const owner = ownerUid ? `account.${encodeURIComponent(String(ownerUid))}` : "local";
  return `${FLASHCARDS_KEY}.${owner}.${encodeURIComponent(String(documentId))}`;
}

export function flashcardId(card) {
  const value = `${String(card?.[0] || "").trim()}\u0000${String(card?.[1] || "").trim()}`.toLowerCase();
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `fc-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

export function getFlashcardBookmarks(documentId, ownerUid = null) {
  try {
    const raw = storage()?.getItem(flashcardBookmarkKey(documentId, ownerUid));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? [...new Set(parsed.filter((id) => typeof id === "string"))] : [];
  } catch { return []; }
}

export function saveFlashcardBookmarks(documentId, cardIds, ownerUid = null) {
  const ids = [...new Set((cardIds || []).filter((id) => typeof id === "string" && id.length <= 128))];
  try {
    const store = storage();
    if (!store) return false;
    store.setItem(flashcardBookmarkKey(documentId, ownerUid), JSON.stringify(ids));
    return true;
  } catch { return false; }
}

export function saveDocumentToLibrary(document) {
  const documents = [document, ...getSavedDocuments().filter((item) => item.documentId !== document.documentId)];
  return { documents, persisted: writeList(DOCS_KEY, documents) };
}

export function touchLibraryDocument(documentId, at = Date.now()) {
  const documents = getSavedDocuments().map((item) => item.documentId === documentId ? { ...item, lastAccessedAt: at } : item);
  return { documents, persisted: writeList(DOCS_KEY, documents) };
}

export function removeLibraryDocument(documentId) {
  const documents = getSavedDocuments().filter((item) => item.documentId !== documentId);
  return { documents, persisted: writeList(DOCS_KEY, documents) };
}

export function recordActivity(type, details = {}) {
  const events = [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, type, at: Date.now(), ...details }, ...getActivityEvents()].slice(0, MAX_EVENTS);
  return writeList(EVENTS_KEY, events);
}

export function saveQuizAttempt(attempt) {
  const attempts = [{ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, completedAt: Date.now(), ...attempt }, ...getQuizAttempts()].slice(0, MAX_ATTEMPTS);
  return writeList(QUIZZES_KEY, attempts);
}
