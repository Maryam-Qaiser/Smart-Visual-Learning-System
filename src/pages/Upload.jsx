import React, { useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { AlertCircle, Check, FileText, Loader2, Sparkles, UploadCloud } from "lucide-react";
import { useDocument } from "../lib/DocumentContext.jsx";
import { useAuth } from "../auth/AuthContext.jsx";
import { apiConfigured } from "../lib/api.js";

const STAGES = ["Reading the file", "Extracting text and concepts", "Building summary, map and quiz", "Saving your document"];

function syncWarningCopy(message) {
  const raw = String(message || "");
  if (/only until this page session ends/i.test(raw)) return "This document is available for this browser session, but it could not be saved for reopening.";
  if (/account sync failed|account sync is unavailable|changes made here may not be current/i.test(raw)) return "Your document is available in this browser, but account sync needs attention.";
  if (/could not cache it for offline access|could not cache it for offline/i.test(raw)) return "Your document is saved to your account, but an offline copy is not available in this browser.";
  if (/no longer confirms access|was not opened/i.test(raw)) return "The account service could not confirm access, so this document was not opened.";
  return raw.length > 150 ? "Your document is available, but its sync status needs attention." : raw;
}

/* One job: pick a file and open its workspace. Progress shown here is the real processing state. */
export default function Upload() {
  const inputRef = useRef(null); const navigate = useNavigate();
  const { openFile, status, doc, storageWarning } = useDocument();
  const { user } = useAuth();
  const [dragging, setDragging] = useState(false);
  const [picked, setPicked] = useState(null);
  const busy = status.state === "processing";
  const friendlySyncWarning = syncWarningCopy(storageWarning);

  const handle = async (file) => { if (!file || busy) return; setPicked({ name: file.name, size: file.size }); const saved = await openFile(file); if (saved) navigate(`/workspace/${encodeURIComponent(saved.documentId)}`); };
  const onKey = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); inputRef.current?.click(); } };

  return (
    <section className="upload-page wrap" aria-labelledby="upload-title">
      <div className="upload-heading">
        <span className="upload-eyebrow"><Sparkles size={14} aria-hidden="true" /> DOCUMENT-BASED LEARNING</span>
        <h1 id="upload-title">Upload your lecture notes</h1>
        <p className="upload-lead">SVLS reads the file, finds its key concepts and opens a workspace built only from that document.</p>
      </div>

      <div className={`drop upload-drop${dragging ? " is-dragging" : ""}${status.state === "error" ? " has-error" : ""}`} role="button" tabIndex={busy ? -1 : 0} aria-disabled={busy} aria-label="Choose a study file or drop it here"
        onClick={() => !busy && inputRef.current?.click()} onKeyDown={onKey}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(e) => { e.preventDefault(); setDragging(false); handle(e.dataTransfer.files?.[0]); }}>
        <input ref={inputRef} type="file" accept=".pdf,.docx,.pptx,.txt,.md" tabIndex={-1} aria-label="Select study material" onClick={(e) => e.stopPropagation()} onChange={(e) => { handle(e.target.files?.[0]); e.target.value = ""; }} />
        {busy ? <Loader2 className="spin" aria-hidden="true" /> : <UploadCloud aria-hidden="true" />}
        <b>{busy ? "Processing your document" : "Drop a file here, or choose one"}</b>
        <small>PDF, DOCX, PPTX, TXT or MD · up to 20 MB</small>
        <ul className="upload-types" aria-label="Supported file types">{["PDF", "DOCX", "PPTX", "TXT", "MD"].map((t) => <li key={t} className={`type-${t.toLowerCase()}`}>{t}</li>)}</ul>
      </div>

      {picked && (busy || status.state === "error") && <div className={`upload-selected${status.state === "error" ? " is-error" : ""}`}>
        <span className="upload-selected-icon"><FileText size={20} aria-hidden="true" /></span>
        <div><b title={picked.name}>{picked.name}</b><small>{picked.size >= 1048576 ? `${(picked.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(picked.size / 1024))} KB`} · {busy ? STAGES[Math.min(status.stage, STAGES.length - 1)] : "Could not be processed"}</small></div>
        {busy && <div className="upload-progress" role="progressbar" aria-label="Processing progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((Math.min(status.stage, STAGES.length) / STAGES.length) * 100)}><i style={{ width: `${(Math.min(status.stage, STAGES.length) / STAGES.length) * 100}%` }} /></div>}
      </div>}

      {busy && (
        <ol className="upload-stages" role="status" aria-live="polite">
          {STAGES.map((s, i) => <li key={s} className={i < status.stage ? "done" : i === status.stage ? "now" : ""}>{i < status.stage ? <Check size={15} aria-hidden="true" /> : i === status.stage ? <Loader2 size={15} className="spin" aria-hidden="true" /> : <i aria-hidden="true" />}{s}</li>)}
        </ol>
      )}
      {status.state === "error" && <p className="upload-error" role="alert"><AlertCircle size={16} aria-hidden="true" />{status.error}</p>}
      {storageWarning && <aside className="upload-sync-notice" role="status" aria-live="polite">
        <span className="upload-sync-icon"><AlertCircle size={17} aria-hidden="true" /></span>
        <div className="upload-sync-copy">
          <b>Sync status</b>
          <p>{friendlySyncWarning}</p>
          <details><summary>Details</summary><p>{storageWarning}</p></details>
        </div>
      </aside>}
      {!busy && <button type="button" className="btn upload-cta" onClick={() => inputRef.current?.click()}><UploadCloud size={16} aria-hidden="true" /> Choose a file</button>}
      {doc && !busy && status.state === "ready" && <p className="upload-success" role="status"><Check size={15} aria-hidden="true" /> Document processed and saved. Your workspace is ready.</p>}
      {doc && !busy && <p className="upload-current"><FileText size={15} aria-hidden="true" /> Currently open: <b>{doc.fileName}</b>. <Link to={doc.documentId ? `/workspace/${encodeURIComponent(doc.documentId)}` : "/dashboard"}>Go back to it</Link> or upload a new file to replace it.</p>}
      <small className="privacy">{user && apiConfigured ? "SVLS reads and analyzes the file in your browser, then sends the original file and generated analysis to your account. If account sync is unavailable, the processed copy stays in this browser." : "SVLS reads the file in your browser and keeps a local copy for this browser. Scanned or image-only files need OCR and cannot be read yet."}</small>
    </section>
  );
}



