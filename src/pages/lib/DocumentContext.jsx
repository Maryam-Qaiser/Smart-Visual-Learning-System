import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ExtractError } from "./extractText.js";
import { analyzeText } from "./analyze.js";
import { createDocumentId, getSavedDocuments, recordActivity, removeLibraryDocument, saveDocumentToLibrary, setDashboardScope, touchLibraryDocument } from "./dashboardStore.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { apiConfigured, apiRequest } from "./api.js";
import { setRobotMode } from "./robotState.js";

/* Browser-side processing stays available even when account synchronization is unavailable. */
const KEY = "svls.document.v1";
// Temporarily hidden for Phase 1 submission. Restore when backend error UI is ready.
// Set to true to show upload/sync/storage error text in the UI again.
const SHOW_ERROR_MESSAGES = false;
const Ctx = createContext(null);
export const useDocument = () => useContext(Ctx);

const formatSize = (bytes) => (bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`);
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 30)));
const scopeForUser = (user) => user?.uid ? `account.${encodeURIComponent(String(user.uid))}` : "local";
const sessionKey = (scope) => scope === "local" ? KEY : `${KEY}.${scope}`;

function load(scope) {
  try {
    const raw = sessionStorage.getItem(sessionKey(scope));
    if (raw) return JSON.parse(raw);
    // Preserve old browser-only sessions, but never expose them inside an account scope.
    if (scope === "local") return JSON.parse(sessionStorage.getItem(KEY) || "null");
    return null;
  } catch { return null; }
}

export function DocumentProvider({ children }) {
  const { user } = useAuth();
  const scope = scopeForUser(user);
  const [loadedScope, setLoadedScope] = useState("");
  const [doc, setDoc] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [storageWarning, setStorageWarning] = useState("");
  const [status, setStatus] = useState({ state: "idle", stage: 0, error: "" });
  const run = useRef(0);
  const userRef = useRef(user);
  const documentsRef = useRef(documents);
  userRef.current = user;
  documentsRef.current = documents;

  useEffect(() => {
    run.current++;
    setDashboardScope(user?.uid || null);
    setLoadedScope("");
    setDoc(null);
    setDocuments([]);
    setStorageWarning("");
    const restored = load(scope);
    setDoc(restored);
    setDocuments(getSavedDocuments());
    setStatus({ state: restored ? "ready" : "idle", stage: restored ? 3 : 0, error: "" });
    setLoadedScope(scope);
  }, [scope, user?.uid]);

  useEffect(() => {
    if (loadedScope !== scope) return;
    try {
      const key = sessionKey(scope);
      if (doc) sessionStorage.setItem(key, JSON.stringify(doc));
      else sessionStorage.removeItem(key);
      if (scope === "local") sessionStorage.removeItem(`${KEY}.account`);
    } catch { /* the open workspace remains available for this visit */ }
  }, [doc, loadedScope, scope]);

  useEffect(() => {
    if (loadedScope !== scope || !doc) return;
    const compatible = { ...doc, documentId: doc.documentId || createDocumentId(), uploadedAt: doc.uploadedAt || doc.analyzedAt || Date.now(), lastAccessedAt: doc.lastAccessedAt || null, ownerUid: doc.ownerUid ?? (user?.uid || null) };
    if (compatible.documentId !== doc.documentId || compatible.ownerUid !== doc.ownerUid) setDoc(compatible);
    if (!documents.some((item) => item.documentId === compatible.documentId)) {
      const result = saveDocumentToLibrary(compatible);
      setDocuments(result.documents);
      if (!result.persisted) setStorageWarning("This document is open for this session, but browser storage could not save it to My Learning.");
    }
  // Restore older saved workspace records once after the account scope has loaded.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.documentId, loadedScope, scope]);

  const reportSyncWarning = useCallback((message, ownerUid = userRef.current?.uid || null) => {
    if ((userRef.current?.uid || null) !== ownerUid) return;
    if (message) setStorageWarning((previous) => previous && !previous.includes(message) ? `${previous} ${message}` : (previous || message));
  }, []);

  const openFile = useCallback(async (file) => {
    const id = ++run.current;
    const ownerUid = userRef.current?.uid || null;
    const requestedScope = scopeForUser(userRef.current);
    setDashboardScope(ownerUid);
    const stashForOwner = (document) => {
      setDashboardScope(ownerUid);
      const result = saveDocumentToLibrary(document);
      recordActivity("document_uploaded", { documentId: document.documentId, documentTitle: document.title });
      // An upload can finish after logout or account switching. Save it under its
      // original owner, then restore the active scope before any later reads/writes.
      setDashboardScope(userRef.current?.uid || null);
      return result;
    };
    const scopeChanged = () => requestedScope !== scopeForUser(userRef.current);
    const stage = (n) => run.current === id && setStatus({ state: "processing", stage: n, error: "" });
    try {
      if (!file) return false;
      if (file.size === 0) throw new ExtractError("This file is empty. Choose another file.");
      if (file.size > MAX_FILE_SIZE) throw new ExtractError("This file is larger than 20 MB. Choose a smaller file.");
      setRobotMode("thinking");
      stage(0); await nextPaint();
      // Load PDF/Office parsers only when the user starts an upload, keeping the
      // public and dashboard entry chunks smaller without changing processing.
      const { extractText } = await import("./extractText.js");
      const { text, pageCount, pageTexts } = await extractText(file);
      stage(1); await nextPaint();
      const result = analyzeText(text, { fileName: file.name, pageCount, pageTexts });
      if (!result.ok) throw new ExtractError(result.reason);
      if (run.current === id && !scopeChanged() && result.analysis.questions?.length) setRobotMode("explaining", { durationMs: 1800 });
      stage(2); await nextPaint();
      if (run.current !== id && !scopeChanged()) return false;
      stage(3); await nextPaint();
      const now = Date.now();
      let saved = { ...result.analysis, documentId: createDocumentId(), fileName: file.name, fileSize: formatSize(file.size), analyzedAt: now, uploadedAt: now, lastAccessedAt: null, ownerUid, remoteSynced: false, syncWarning: "", processingStatus: "ready" };
      if (scopeChanged()) { stashForOwner(saved); if (run.current === id) setRobotMode("idle"); return false; }
      let syncWarning = "";
      if (ownerUid && apiConfigured) {
        const form = new FormData(); form.append("file", file); form.append("analysis_json", JSON.stringify(result.analysis)); form.append("document_id", saved.documentId);
        try {
          const remote = await apiRequest("/api/documents/upload", { method: "POST", body: form });
          saved = { ...result.analysis, documentId: remote.id, fileName: remote.document_name, fileSize: formatSize(remote.file_size), analyzedAt: new Date(remote.upload_date).getTime(), uploadedAt: new Date(remote.upload_date).getTime(), lastAccessedAt: null, ownerUid, remoteSynced: true, syncWarning: "", processingStatus: remote.processing_status || "ready" };
          if (scopeChanged()) { stashForOwner(saved); if (run.current === id) setRobotMode("idle"); return false; }
        } catch (error) {
          syncWarning = `Your document was processed in this browser, but account sync failed. It is saved locally and can be reopened here: ${error.message}`;
          saved.syncWarning = syncWarning;
          if (scopeChanged()) { stashForOwner(saved); if (run.current === id) setRobotMode("idle"); return false; }
        }
      }
      if (scopeChanged()) { stashForOwner(saved); if (run.current === id) setRobotMode("idle"); return false; }
      const library = stashForOwner(saved);
      setDocuments(library.documents);
      setDoc(saved);
      if (!library.persisted) {
        setStorageWarning(syncWarning ? `${syncWarning} Browser storage also could not retain it, so it is available only until this page session ends.` : saved.remoteSynced ? "The document is saved to your account, but this browser could not cache it for offline access." : "The document is open for this session, but browser storage could not retain it for reopening.");
      } else if (syncWarning) setStorageWarning(syncWarning);
      else setStorageWarning("");
      setStatus({ state: "ready", stage: 4, error: "" });
      setRobotMode("waving", { durationMs: 2400 });
      return saved;
    } catch (error) {
      if (run.current === id) { setStatus({ state: "error", stage: 0, error: error instanceof ExtractError ? error.message : error?.message || "Something went wrong while reading this file. Try another file." }); setRobotMode("idle"); }
      return false;
    }
  }, []);

  const clear = useCallback(() => { run.current++; setDoc(null); setStatus({ state: "idle", stage: 0, error: "" }); }, []);
  const openSavedDocument = useCallback((document) => {
    const saved = typeof document === "object" ? document : documents.find((item) => item.documentId === document);
    const currentUid = userRef.current?.uid || null;
    if (!saved || (saved.ownerUid && saved.ownerUid !== currentUid)) return false;
    const owned = { ...saved, ownerUid: currentUid };
    setDoc(owned); setStorageWarning(owned.syncWarning || ""); setStatus({ state: "ready", stage: 3, error: "" });
    return true;
  }, [documents]);

  const loadDocumentById = useCallback(async (documentId) => {
    const currentUser = userRef.current;
    const requestedScope = scopeForUser(currentUser);
    setDashboardScope(currentUser?.uid || null);
    const local = documentsRef.current.find((item) => item.documentId === documentId && (item.ownerUid ?? null) === (currentUser?.uid || null));
    const useLocal = (cached, warning = "") => {
      if (requestedScope !== scopeForUser(userRef.current)) return false;
      setDoc(cached); touchDocument(documentId);
      setStorageWarning(warning || cached.syncWarning || "");
      setStatus({ state: "ready", stage: 3, error: "" }); return true;
    };
    if (local && !local.remoteSynced) return useLocal(local);
    if (!currentUser || !apiConfigured) {
      if (local) return useLocal(local);
      setStatus({ state: "error", stage: 0, error: "This document is not saved in this browser." }); return false;
    }
    try {
      const remote = await apiRequest(`/api/documents/${encodeURIComponent(documentId)}`);
      if (requestedScope !== scopeForUser(userRef.current)) return false;
      if (!remote?.analysis || remote.id !== documentId) throw new Error("The account returned an incomplete document record.");
      const uploadedAt = remote.upload_date ? new Date(remote.upload_date).getTime() : Date.now();
      const loaded = { ...remote.analysis, documentId: remote.id, fileName: remote.document_name,
        fileSize: formatSize(remote.file_size), analyzedAt: uploadedAt, uploadedAt,
        lastAccessedAt: remote.last_accessed ? new Date(remote.last_accessed).getTime() : null,
        ownerUid: currentUser.uid, remoteSynced: true };
      const result = saveDocumentToLibrary(loaded); setDocuments(result.documents); setDoc(loaded);
      setStorageWarning(result.persisted ? "" : "This document is saved to your account and open now, but browser storage could not cache it for offline access.");
      setStatus({ state: "ready", stage: 3, error: "" }); return true;
    } catch (error) {
      if (requestedScope !== scopeForUser(userRef.current)) return false;
      if (local && (error.status == null || error.status === 0 || error.status >= 500)) {
        return useLocal(local, `Showing your last browser copy because account sync is unavailable. Changes made here may not be current. ${error.message}`);
      }
      if (local && (error.status === 403 || error.status === 404)) setStorageWarning("The account server no longer confirms access to this document. Its browser copy has been retained, but it was not opened.");
      setStatus({ state: "error", stage: 0, error: error.message || "This document could not be loaded." }); return false;
    }
  }, []);

  const touchDocument = useCallback((documentId) => {
    const saved = getSavedDocuments().find((item) => item.documentId === documentId);
    if (!saved) return;
    const result = touchLibraryDocument(documentId); setDocuments(result.documents);
    const updated = result.documents.find((item) => item.documentId === documentId) || { ...saved, lastAccessedAt: Date.now() };
    setDoc((current) => current?.documentId === documentId ? updated : current);
    recordActivity("document_opened", { documentId, documentTitle: saved.title });
    if (!result.persisted) reportSyncWarning("Browser storage could not update the last accessed time.");
  }, [reportSyncWarning]);

  const deleteDocument = useCallback((documentId) => {
    const result = removeLibraryDocument(documentId);
    if (!result.persisted) { reportSyncWarning("Browser storage could not delete this document. Try again."); return false; }
    setDocuments(result.documents); setStorageWarning("");
    if (doc?.documentId === documentId) { setDoc(null); setStatus({ state: "idle", stage: 0, error: "" }); }
    return true;
  }, [doc, reportSyncWarning]);

  const visibleDoc = loadedScope === scope ? doc : null;
  const visibleDocuments = loadedScope === scope ? documents : [];
  // Temporarily hidden for Phase 1 submission. Restore when backend error UI is ready.
  // Internal state (status.state, storageWarning) is untouched; only the text exposed to the UI is blanked.
  const exposedStatus = SHOW_ERROR_MESSAGES ? status : (status.error ? { ...status, error: "" } : status);
  const exposedWarning = SHOW_ERROR_MESSAGES && loadedScope === scope ? storageWarning : "";
  // doc.syncWarning is also rendered by the UI; the stored/saved document keeps it, only the exposed copy is blanked.
  const exposedDoc = useMemo(() => (SHOW_ERROR_MESSAGES || !visibleDoc?.syncWarning ? visibleDoc : { ...visibleDoc, syncWarning: "" }), [visibleDoc]);
  const exposedDocuments = useMemo(() => (SHOW_ERROR_MESSAGES ? visibleDocuments : visibleDocuments.map((item) => (item?.syncWarning ? { ...item, syncWarning: "" } : item))), [visibleDocuments]);
  const value = useMemo(() => ({ doc: exposedDoc, documents: exposedDocuments, scopeReady: loadedScope === scope, status: exposedStatus, storageWarning: exposedWarning, openFile, openSavedDocument, loadDocumentById, touchDocument, deleteDocument, clear, reportSyncWarning }), [exposedDoc, exposedDocuments, loadedScope, scope, exposedStatus, exposedWarning, openFile, openSavedDocument, loadDocumentById, touchDocument, deleteDocument, clear, reportSyncWarning]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export { formatSize };
