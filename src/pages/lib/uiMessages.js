/** Hide only user-facing Firebase Storage retrieval notices, retaining other warnings. */
export function withoutFirebaseStorageFetchNotice(value) {
  const isStorageFetchNotice = (part) =>
    /\bfirebase(?:\s+cloud)?\s+storage\b/i.test(part) &&
    /\b(?:fetch(?:ing)?|load(?:ing)?|download(?:ing)?|retriev(?:e|al|ing)|getDownloadURL)\b/i.test(part);

  return String(value || "")
    .split(/\n+/)
    .map((line) => line.split(/(?<=[.!?])\s+/).filter((part) => !isStorageFetchNotice(part)).join(" "))
    .filter(Boolean)
    .join(" ")
    .trim();
}
