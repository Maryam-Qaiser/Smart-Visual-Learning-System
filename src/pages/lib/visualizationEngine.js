/* Small, deterministic renderer selector for source-grounded learning visuals. */
const clean = (value) => String(value || "").replace(/\s+/g, " ").trim();

function uniqueEvidence(concept) {
  const advanced = clean(concept?.advanced);
  const advancedParts = advanced ? advanced.split(/(?<=[.!?])\s+/) : [];
  return [concept?.definition, ...(concept?.supporting || []), ...advancedParts]
    .map(clean)
    .filter((text, index, all) => text.length >= 24 && all.indexOf(text) === index)
    .slice(0, 5);
}

function splitContrast(evidence) {
  const cue = /\b(in contrast to|whereas|unlike|versus|vs\.?|however|but)\b/i;
  for (const sentence of evidence) {
    const match = cue.exec(sentence);
    if (!match) continue;
    const left = clean(sentence.slice(0, match.index).replace(/[,;:]$/, ""));
    const right = clean(sentence.slice(match.index + match[0].length).replace(/^[,;:]\s*/, ""));
    if (left.length >= 18 && right.length >= 18) return { left, right, source: sentence };
  }
  return null;
}

export function deriveVisualization(concept, byId = {}) {
  if (!concept) return null;
  const evidence = uniqueEvidence(concept);
  const joined = evidence.join(" ");
  const contrast = splitContrast(evidence);
  const related = (concept.related || []).map((id) => byId[id]).filter(Boolean);

  // A cycle diagram is shown only when the source describes recurrence, not merely a list.
  if (/\b(cycle|cyclic|feedback loop|repeats?|recurs?|loops?)\b/i.test(joined) && evidence.length >= 2) {
    return { type: "cycle", title: "Cycle described in the source", description: "The source mentions a recurring cycle or loop. Each node below is an extracted passage, arranged as a cycle for exploration.", evidence, nodes: evidence.slice(0, 4).map((text, i) => ({ id: `cycle-${i}`, title: `Source passage ${i + 1}`, text })) };
  }

  // Comparison visuals require an explicit contrast phrase in a source sentence.
  if (contrast) {
    return { type: "comparison", title: "Comparison from the source", description: "Two sides of an explicit contrast are shown as written in the source.", evidence, contrast, nodes: [{ id: "comparison-a", title: "Passage A", text: contrast.left }, { id: "comparison-b", title: "Passage B", text: contrast.right }] };
  }

  // Render a sequence only when the document signals order or process.
  const numberedSteps = (joined.match(/\bstep\s*\d+\b/gi) || []).length >= 2;
  const ordered = numberedSteps || /\b(first(?:ly)?\b.{0,180}\b(then|next|finally)\b|\b(before|after)\b.{0,140}\b(then|next|finally)\b|followed by|subsequently|afterwards)\b/i.test(joined);
  if (ordered && evidence.length >= 2) {
    return { type: "flow", title: "Sequence described in the source", description: "The passages are shown in document order. The arrows indicate sequence for reading and do not add causal claims.", evidence, nodes: evidence.slice(0, 5).map((text, i) => ({ id: `step-${i}`, title: `Passage ${i + 1}`, text })) };
  }

  // Show a hierarchy only when a source sentence names parts and those terms were extracted.
  const structureCue = /\b(consists? of|is composed of|are composed of|is made up of|are made up of|comprises|includes)\b/i.test(joined);
  const namedParts = related.filter((item) => evidence.some((text) => text.toLowerCase().includes(item.name.toLowerCase())));
  if (structureCue && namedParts.length >= 2) {
    return { type: "structure", title: "Structure named in the source", description: "Only extracted concepts explicitly named alongside a structure phrase are shown as parts.", evidence, nodes: namedParts.slice(0, 6).map((item) => ({ id: item.id, title: item.name, text: evidence.find((text) => text.toLowerCase().includes(item.name.toLowerCase())) })) };
  }

  // Honest fallback: evidence cards and co-occurrence links, never an invented process.
  return { type: "evidence", title: "Source-grounded concept view", description: "The source does not provide enough explicit order, cycle, contrast, or part language for a specific diagram. Explore the extracted passages and document connections below.", evidence, nodes: evidence.map((text, i) => ({ id: `evidence-${i}`, title: i === 0 ? "Definition passage" : `Supporting passage ${i}`, text })), related };
}
