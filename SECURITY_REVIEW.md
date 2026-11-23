# Security review

The Codex Security Standard review identified one low-severity CWE-409 issue in the original supplied project snapshot: compressed Office/PDF content could expand without an output limit after a learner selected the file, potentially making the browser tab unresponsive.

The finding applies to the immutable pre-change snapshot captured at scan start. The scan reported that the project directory changed while it ran. The delivered source fixes the issue by limiting decompressed output and aggregate Office/PDF expansion to 64 MB, capping Office archive entries at 5,000, and rejecting archives whose declared expanded size exceeds the cap.

Validation performed on the delivered source:

- `npm run build` completed successfully.
- A compressed DOCX containing 66 MB of repeated text was rejected at the decompression cap.
- The production preview returned HTTP 200.

No full interactive browser session or PDF zip-bomb test was performed. The security report is a static review of the original snapshot, not a separate full scan of the delivered revision.
