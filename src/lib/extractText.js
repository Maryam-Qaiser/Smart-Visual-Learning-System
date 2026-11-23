/* Reads text out of an uploaded study file in the browser.
   PDF parsing is handled by PDF.js; DOCX/PPTX/TXT/MD retain the existing readers.
   Scanned/image-only PDFs, legacy .doc/.ppt and images need OCR or a backend. */
import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export const SUPPORTED = ["pdf", "docx", "pptx", "txt", "md"];
export class ExtractError extends Error {}
const MAX_EXPANDED_BYTES = 64 * 1024 * 1024;

const latin1 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); return s; };
const toBytes = (str) => { const b = new Uint8Array(str.length); for (let i = 0; i < str.length; i++) b[i] = str.charCodeAt(i) & 255; return b; };

async function inflate(bytes, format = "deflate", maxBytes = MAX_EXPANDED_BYTES) {
  if (typeof DecompressionStream === "undefined") throw new ExtractError("This browser cannot unpack compressed files. Try a current version of Chrome, Edge, Firefox or Safari.");
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format));
  const reader = stream.getReader(); const chunks = []; let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { await reader.cancel(); throw new ExtractError("This document expands beyond the 64 MB processing limit. Try a smaller or uncompressed file."); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const output = new Uint8Array(total); let offset = 0;
  chunks.forEach((chunk) => { output.set(chunk, offset); offset += chunk.byteLength; });
  return output;
}
async function inflateLoose(bytes, maxBytes = MAX_EXPANDED_BYTES) {
  try { return await inflate(bytes, "deflate", maxBytes); } catch (e) { if (e instanceof ExtractError && e.message.includes("64 MB")) throw e; /* some writers truncate the checksum; retry on the raw stream */ }
  try { return await inflate(bytes.subarray(2), "deflate-raw", maxBytes); } catch (e) { if (e instanceof ExtractError && e.message.includes("64 MB")) throw e; return null; }
}
function ascii85(str) {
  const s = str.replace(/\s+/g, "").replace(/^<~/, "").replace(/~>$/, ""); const out = []; let group = [];
  for (const ch of s) {
    if (ch === "z" && !group.length) { out.push(0, 0, 0, 0); continue; }
    group.push(ch.charCodeAt(0) - 33);
    if (group.length === 5) { let v = 0; group.forEach((g) => { v = v * 85 + g; }); out.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); group = []; }
  }
  if (group.length > 1) { const n = group.length; while (group.length < 5) group.push(84); let v = 0; group.forEach((g) => { v = v * 85 + g; }); const b = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; out.push(...b.slice(0, n - 1)); }
  return new Uint8Array(out);
}

/* ---------- ZIP (docx / pptx) ---------- */
async function readZip(buffer) {
  const dv = new DataView(buffer); const bytes = new Uint8Array(buffer);
  let eocd = -1; for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new ExtractError("This file is not a valid Office document.");
  const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true); const files = {};
  if (count > 5000) throw new ExtractError("This Office document contains too many archive entries to process safely.");
  let declaredTotal = 0; let expandedTotal = 0;
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true), nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    declaredTotal += usize;
    if (declaredTotal > MAX_EXPANDED_BYTES) throw new ExtractError("This Office document expands beyond the 64 MB processing limit. Try a smaller or uncompressed file.");
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nlen));
    const lnlen = dv.getUint16(off + 26, true), lelen = dv.getUint16(off + 28, true); const start = off + 30 + lnlen + lelen;
    files[name] = { method, usize, data: bytes.subarray(start, start + csize) };
    p += 46 + nlen + elen + clen;
  }
  return { files, async text(name) { const f = files[name]; if (!f) return null; const d = f.method === 0 ? f.data : f.method === 8 ? await inflate(f.data, "deflate-raw", MAX_EXPANDED_BYTES - expandedTotal) : null; if (!d) throw new ExtractError("This Office document uses an unsupported compression method."); expandedTotal += d.byteLength; if (expandedTotal > MAX_EXPANDED_BYTES) throw new ExtractError("This Office document expands beyond the 64 MB processing limit. Try a smaller or uncompressed file."); return new TextDecoder().decode(d); } };
}
const xmlText = (xml, para, run) => xml.split(para).slice(1).map((chunk) => { const out = []; chunk.replace(run, (_, t) => { out.push(t); return ""; }); return out.join(""); }).map((t) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&")).filter(Boolean);

async function readDocx(buffer) {
  const zip = await readZip(buffer); const xml = await zip.text("word/document.xml");
  if (!xml) throw new ExtractError("No text was found in this Word file.");
  return { text: xmlText(xml, /<w:p[ >]/g, /<w:t[^>]*>([^<]*)<\/w:t>/g).join("\n\n") };
}
async function readPptx(buffer) {
  const zip = await readZip(buffer);
  const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));
  if (!names.length) throw new ExtractError("No slides with text were found in this PowerPoint file.");
  const slides = []; for (const n of names) slides.push(xmlText(await zip.text(n), /<a:p[ >]/g, /<a:t[^>]*>([^<]*)<\/a:t>/g).join("\n"));
  return { text: slides.join("\n\n"), pageCount: names.length };
}

/* ---------- PDF (PDF.js) ---------- */
async function readPdf(buffer) {
  if (buffer.byteLength < 8) throw new ExtractError("This PDF is empty or incomplete. Choose another file.");
  const header = new TextDecoder("latin1").decode(new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 1024)));
  if (!header.includes("%PDF-")) throw new ExtractError("This file is not a valid PDF.");

  let loadingTask;
  try {
    loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      isEvalSupported: false,
      useSystemFonts: true,
      verbosity: pdfjsLib.VerbosityLevel.ERROR,
    });
    const pdf = await loadingTask.promise;
    if (!pdf.numPages) throw new ExtractError("This PDF does not contain any pages.");

    const pageTexts = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent({ includeMarkedContent: false, disableNormalization: false });
      const parts = [];
      for (const item of content.items) {
        if (!item || typeof item.str !== "string" || !item.str) continue;
        parts.push(item.str);
        if (item.hasEOL) parts.push("\n");
        else parts.push(" ");
      }
      pageTexts.push(parts.join("").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim());
      page.cleanup();
    }

    const readablePages = pageTexts.filter((pageText) => pageText.length > 0);
    const text = pageTexts.map((pageText, index) => `\n\n[Page ${index + 1}]\n${pageText}`).join("\n").trim();
    const letters = (text.match(/[A-Za-z]/g) || []).length;
    if (!readablePages.length || letters < 40 || letters / Math.max(1, text.replace(/\s/g, "").length) < 0.35) {
      throw new ExtractError("No readable text layer was found in this PDF. It may be scanned or image-only. OCR is not currently included, so please upload a text-based PDF or an editable DOCX/PPTX file.");
    }
    return { text, pageCount: pdf.numPages, pageTexts };
  } catch (error) {
    if (error instanceof ExtractError) throw error;
    if (error?.name === "PasswordException") throw new ExtractError("This PDF is password-protected. Remove the password and upload it again.");
    if (error?.name === "InvalidPDFException" || error?.name === "FormatError") throw new ExtractError("This PDF is corrupted, incomplete or uses an unsupported PDF structure. Try exporting it again as a standard PDF.");
    if (error?.name === "MissingPDFException") throw new ExtractError("The PDF file could not be read. Please select it again.");
    if (error?.name === "AbortException") throw new ExtractError("PDF processing was interrupted. Please try uploading it again.");
    throw new ExtractError(error?.message || "The PDF could not be processed. Try exporting it again as a standard PDF.");
  } finally {
    if (loadingTask) { try { await loadingTask.destroy(); } catch { /* worker may already be closed */ } }
  }
}

export async function extractText(file) {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (!SUPPORTED.includes(ext)) throw new ExtractError(["doc", "ppt"].includes(ext) ? "Older .doc and .ppt files cannot be read here. Save the file as .docx or .pptx, or export it to PDF." : ["png", "jpg", "jpeg"].includes(ext) ? "Images need OCR, which is not part of this frontend. Upload a PDF, DOCX, PPTX or TXT file." : "Unsupported file type. Choose a PDF, DOCX, PPTX, TXT or MD file.");
  if (ext === "txt" || ext === "md") return { text: await file.text() };
  const buffer = await file.arrayBuffer();
  if (ext === "pdf") return readPdf(buffer);
  if (ext === "docx") return readDocx(buffer);
  return readPptx(buffer);
}
