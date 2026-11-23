const authPaths = new Set(["/login", "/signup", "/forgot-password"]);

export function postAuthRedirect(destination) {
  if (
    typeof destination !== "string"
    || !destination.startsWith("/")
    || destination.startsWith("//")
    || destination.includes("\\")
  ) {
    return "/dashboard";
  }
  const path = destination.split(/[?#]/, 1)[0];
  return authPaths.has(path) ? "/dashboard" : destination;
}
