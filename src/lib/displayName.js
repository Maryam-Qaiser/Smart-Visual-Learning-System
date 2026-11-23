/* Display-only name formatting. The stored account name is never modified. */
export function formatDisplayName(name) {
  if (typeof name !== "string") return "";
  return name.trim().split(/\s+/).filter(Boolean)
    .map((word) => word.charAt(0).toLocaleUpperCase() + word.slice(1))
    .join(" ");
}
export const firstNameOf = (name) => formatDisplayName(name).split(" ")[0] || "";
