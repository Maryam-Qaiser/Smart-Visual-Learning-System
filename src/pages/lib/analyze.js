/* Local, extractive document analysis. No AI model is involved: concepts, summary, levels,
   flashcards and quiz questions are all derived from the text of the uploaded document.
   Output follows one schema so the sample (demo) content and real documents render identically. */

const STOP = new Set(("a about above after again against all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its itself just me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their theirs them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours may might must shall using used use uses called also however thus therefore etc eg ie e.g i.e one two three first second third fig figure table page slide chapter section lecture example examples note notes").split(" "));
const DEF_VERBS = "(?:is|are|refers? to|means?|is defined as|are defined as|can be defined as|is known as|are known as|describes?|denotes?|represents?|consists? of|is called|are called)";

const clean = (s) => s.replace(/\s+/g, " ").trim();
const stem = (w) => (w.length > 4 && /ies$/.test(w) ? w.slice(0, -3) + "y" : w.length > 4 && /[^suí]s$/.test(w) && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w);
const words = (s) => (s.toLowerCase().match(/[a-z][a-z0-9'-]*/g) || []).map(stem);
const titleCase = (s) => s.replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bAnd\b|\bOf\b|\bThe\b|\bIn\b|\bTo\b|\bFor\b/g, (m) => m.toLowerCase());
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function prepareText(raw) {
  let text = String(raw || "").replace(/\r/g, "").replace(/\u00ad/g, "").replace(/-\n(?=[a-z])/g, "");
  const lines = text.split("\n").map((l) => l.trim());
  const counts = new Map();
  lines.forEach((l) => { if (l && l.length < 80) counts.set(l, (counts.get(l) || 0) + 1); });
  const kept = lines.filter((l) => !(l.length < 80 && counts.get(l) >= 4) && !/^(page\s*)?\d{1,3}(\s*(\/|of)\s*\d{1,3})?$/i.test(l));
  return kept;
}

function isHeading(line) {
  if (!line || line.length < 3 || line.length > 70) return false;
  if (/[.!?;,]$/.test(line)) return false;
  const w = line.split(/\s+/);
  if (w.length > 8) return false;
  const letters = line.replace(/[^A-Za-z]/g, "");
  if (letters.length < 3) return false;
  const upper = letters === letters.toUpperCase();
  const capWords = w.filter((x) => /^[A-Z0-9]/.test(x)).length;
  return upper || capWords / w.length >= 0.6 || /^\d+(\.\d+)*[.)]?\s+\S/.test(line);
}

function splitSentences(lines) {
  const sentences = [];
  const headings = [];
  let buf = "";
  const flush = () => {
    const t = clean(buf); buf = "";
    if (!t) return;
    const parts = t.replace(/([.!?])\s+(?=[A-Z0-9"(])/g, "$1\u0001").split("\u0001");
    parts.forEach((p) => { p = clean(p); if (p.split(" ").length >= 4 && p.length >= 20 && p.length <= 400) sentences.push(p); });
  };
  lines.forEach((line) => {
    if (!line) { flush(); return; }
    if (isHeading(line)) { flush(); headings.push(line.replace(/^\d+(\.\d+)*[.)]?\s+/, "").replace(/^[-•*]\s*/, "")); return; }
    buf += (buf ? " " : "") + line.replace(/^[-•*●▪]\s*/, "");
    if (/[.!?]$/.test(line) && /^[-•*●▪]/.test(line)) flush();
  });
  flush();
  return { sentences, headings };
}

function candidateTerms(sentences, headings) {
  const freq = new Map();
  const bump = (term, by) => { const e = freq.get(term) || { n: 0, bonus: 0 }; e.n += by; freq.set(term, e); };
  const bonus = (term, by) => { const e = freq.get(term) || { n: 0, bonus: 0 }; e.bonus += by; freq.set(term, e); };
  sentences.forEach((s) => {
    const toks = words(s);
    for (let n = 1; n <= 3; n++) {
      for (let i = 0; i + n <= toks.length; i++) {
        const g = toks.slice(i, i + n);
        if (STOP.has(g[0]) || STOP.has(g[n - 1]) || g.some((t) => t.length < 3 && n === 1)) continue;
        if (n === 1 && g[0].length < 4) continue;
        bump(g.join(" "), 1);
      }
    }
    const m = s.match(new RegExp(`^(?:An? |The )?([A-Za-z][A-Za-z0-9 \\-]{2,48}?),? (?:\\([^)]*\\) )?${DEF_VERBS}\\b`));
    if (m) { const t = words(m[1]).filter((x) => !STOP.has(x)).join(" "); if (t) bonus(t, 6); }
  });
  headings.forEach((h) => {
    const t = words(h).filter((x) => !STOP.has(x)).join(" ");
    if (t && t.split(" ").length <= 3) bonus(t, 5);
    words(h).forEach((w) => { if (!STOP.has(w) && w.length > 3) bonus(w, 1.5); });
  });
  return freq;
}

export function analyzeText(raw, { fileName = "Document", pageCount = null, pageTexts = null } = {}) {
  const lines = prepareText(raw);
  const { sentences, headings } = splitSentences(lines);
  const totalWords = sentences.reduce((a, s) => a + s.split(" ").length, 0);
  if (sentences.length < 3 || totalWords < 40) {
    return { ok: false, reason: "Not enough readable text was found in this file to build a study workspace. If it is a scanned or image-only document, it needs OCR, which is not part of this frontend." };
  }
  const freq = candidateTerms(sentences, headings);
  const all = [...freq.entries()].map(([term, e]) => {
    const n = term.split(" ").length;
    return { term, n, count: e.n, score: (e.n >= 2 || e.bonus >= 5 ? e.n * (1 + 0.6 * (n - 1)) : 0) + e.bonus };
  });
  let scored = all.filter((c) => c.score >= 4 && (c.count >= 2 || c.score >= 6));
  // Short documents (a few slides, a one-page handout) repeat fewer terms, so relax the thresholds.
  if (scored.length < 5) scored = all.filter((c) => c.score >= 2 && c.count >= 2);
  scored.sort((a, b) => b.score - a.score);
  // Prefer the longest phrase when a shorter term mostly appears inside it.
  const chosen = [];
  scored.forEach((c) => {
    if (chosen.length >= 40) return;
    const inside = chosen.find((o) => o.term !== c.term && (` ${o.term} `.includes(` ${c.term} `) && o.count >= c.count * 0.55));
    if (inside) return;
    const contains = chosen.findIndex((o) => ` ${c.term} `.includes(` ${o.term} `) && c.count >= o.count * 0.55);
    if (contains >= 0) { chosen.splice(contains, 1, c); return; }
    chosen.push(c);
  });
  const limit = Math.max(6, Math.min(12, Math.round(Math.sqrt(sentences.length) * 1.7)));
  const parts = chosen.filter((c) => c.n === 1 && chosen.some((o) => o.n > 1 && o.term.split(" ").includes(c.term) && o.score >= c.score * 0.4));
  const top = chosen.filter((c) => !parts.includes(c)).sort((a, b) => b.score - a.score).slice(0, limit);
  if (top.length < 3) return { ok: false, reason: "No repeated key terms were found in this file, so concepts could not be extracted. Try a longer document or one with clear topic headings." };

  const hasTerm = (s, term) => ` ${words(s).join(" ")} `.includes(` ${term} `);
  const defRe = (term) => new RegExp(`^(?:An? |The )?${term.split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[ -]")}s?,? (?:\\([^)]*\\) )?${DEF_VERBS}\\b`, "i");
  const maxScore = top[0].score;
  const concepts = top.map((c, i) => {
    const mentions = sentences.map((s, idx) => ({ s, idx })).filter(({ s }) => hasTerm(s, c.term));
    const defined = mentions.find(({ s }) => defRe(c.term).test(s));
    const byLen = [...mentions].sort((a, b) => Math.abs(a.s.split(" ").length - 22) - Math.abs(b.s.split(" ").length - 22));
    const main = (defined || byLen[0] || { s: sentences[0], idx: 0 });
    const rest = mentions.filter((m) => m.idx !== main.idx);
    const short = [...mentions].sort((a, b) => a.s.length - b.s.length)[0] || main;
    const long = [...rest].sort((a, b) => b.s.length - a.s.length)[0];
    const firstClause = clean(main.s.split(/[;:]| — | - |, (?:which|where|so|but) /)[0]);
    return {
      id: slug(c.term) || `concept-${i}`,
      name: titleCase(c.term),
      term: c.term,
      importance: c.score / maxScore,
      mentions: mentions.length,
      firstIndex: main.idx,
      definition: main.s,
      beginner: (short.s.length <= 160 ? short.s : firstClause.length >= 25 ? firstClause + "." : short.s),
      intermediate: main.s,
      advanced: [main.s, long && long.s].filter(Boolean).join(" "),
      supporting: rest.slice(0, 3).map((m) => m.s),
      related: [],
    };
  });
  // Relations: concepts that share sentences are linked; the most-shared pairs become edges.
  const pair = new Map();
  sentences.forEach((s) => {
    const present = concepts.filter((c) => hasTerm(s, c.term));
    for (let a = 0; a < present.length; a++) for (let b = a + 1; b < present.length; b++) {
      const k = present[a].id + "|" + present[b].id; pair.set(k, (pair.get(k) || 0) + 1);
    }
  });
  let edges = [...pair.entries()].map(([k, w]) => { const [a, b] = k.split("|"); return { a, b, weight: w }; }).sort((x, y) => y.weight - x.weight);
  const degree = new Map(concepts.map((c) => [c.id, 0]));
  const kept = [];
  edges.forEach((e) => { if (kept.length < concepts.length * 2 && ((degree.get(e.a) < 4 && degree.get(e.b) < 4) || kept.length < concepts.length)) { kept.push(e); degree.set(e.a, degree.get(e.a) + 1); degree.set(e.b, degree.get(e.b) + 1); } });
  concepts.forEach((c, i) => { // never leave a concept isolated
    if (!degree.get(c.id)) { const partner = concepts.find((o) => o.id !== c.id && degree.get(o.id)) || concepts[i === 0 ? 1 : 0]; kept.push({ a: c.id, b: partner.id, weight: 0 }); degree.set(c.id, 1); degree.set(partner.id, (degree.get(partner.id) || 0) + 1); }
  });
  kept.forEach((e) => { concepts.find((c) => c.id === e.a).related.push(e.b); concepts.find((c) => c.id === e.b).related.push(e.a); });

  // Extractive summary: sentences carrying the most important concepts, shown in document order.
  const weight = Object.fromEntries(concepts.map((c) => [c.term, c.importance]));
  const ranked = sentences.map((s, idx) => {
    const len = s.split(" ").length;
    const sc = concepts.reduce((a, c) => a + (hasTerm(s, c.term) ? weight[c.term] : 0), 0);
    return { s, idx, sc: len < 8 || len > 45 ? 0 : sc / Math.sqrt(len) };
  }).filter((x) => x.sc > 0).sort((a, b) => b.sc - a.sc);
  const picks = (n) => ranked.slice(0, n).sort((a, b) => a.idx - b.idx).map((x) => x.s);
  const title = headings[0] && headings[0].length < 60 ? titleCase(headings[0].toLowerCase()) : titleCase(fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim());
  return {
    ok: true,
    analysis: {
      id: slug(fileName) + "-" + sentences.length,
      source: "document",
      title,
      stats: { words: totalWords, sentences: sentences.length, concepts: concepts.length, pages: pageCount },
      ...(Array.isArray(pageTexts) ? { pageTexts } : {}),
      concepts,
      edges: kept,
      summary: {
        overview: picks(4).join(" "),
        keyPoints: picks(6).slice(0, 6),
        terms: [...concepts].sort((a, b) => b.importance - a.importance).slice(0, 8).map((c) => ({ term: c.name, meaning: c.beginner })),
        core: concepts.slice(0, 4).map((c) => c.definition),
      },
      flashcards: buildFlashcards(concepts),
      questions: buildQuestions(concepts, sentences),
    },
  };
}

export function buildFlashcards(concepts) {
  return concepts.slice(0, 10).map((c) => [`What is ${c.name}?`, c.beginner]);
}

function blank(sentence, term) {
  const re = new RegExp(term.split(" ").map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[ -]") + "s?", "i");
  return re.test(sentence) ? sentence.replace(re, "_____") : null;
}

export function buildQuestions(concepts, sentences) {
  const pool = concepts.map((c) => c.name);
  const questions = [];
  const pickOthers = (name, seed) => {
    const others = pool.filter((n) => n !== name);
    const out = [];
    for (let i = 0; out.length < Math.min(3, others.length) && i < others.length * 2; i++) { const o = others[(seed * 3 + i * 2 + i) % others.length]; if (!out.includes(o)) out.push(o); }
    return out;
  };
  concepts.forEach((c, i) => {
    const gap = blank(c.definition, c.term);
    if (!gap || gap.split(" ").length < 6 || questions.length >= 8) return;
    const options = [...pickOthers(c.name, i), c.name];
    const at = (i * 2 + 1) % options.length;
    options.splice(at, 0, options.pop());
    if (options.length < 2) return;
    questions.push({ prompt: `Which concept completes this statement? “${gap}”`, options, answer: c.name, explain: `${c.name}: ${c.definition}` });
  });
  return questions;
}
