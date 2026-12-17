// Where to send someone after they sign in or sign up: back to the page they
// were trying to open, which the proxy puts in the returnTo query parameter.
//
// Anyone can make a sign-in link with any returnTo, so it's only followed if
// it leads to a page inside this app. Anything else, such as
// https://evil.example or //evil.example, gives /groups instead. Otherwise a
// link to the real sign-in page could send people on to a fake one.
const FALLBACK = "/groups";

export function safeReturnTo(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) return FALLBACK;

  // Work out where the browser would go, starting from a made-up address.
  // A path inside the app stays on it. Anything that leaves it, however it's
  // written, ends up somewhere else.
  const base = "http://loandesk.invalid";
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    return FALLBACK;
  }
  if (url.origin !== base) return FALLBACK;

  return url.pathname + url.search + url.hash;
}
