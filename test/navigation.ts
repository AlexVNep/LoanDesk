// Next.js's redirect() and notFound() never return. They throw an error whose
// `digest` says what should happen next, and Next.js acts on it. outcomeOf()
// runs a server action or page helper and reports which of the three happened.

export type Outcome =
  | { returned: unknown }
  | { redirect: string }
  | { notFound: true };

export async function outcomeOf(promise: Promise<unknown>): Promise<Outcome> {
  try {
    return { returned: await promise };
  } catch (error) {
    const digest = (error as { digest?: unknown } | null)?.digest;
    if (typeof digest === "string") {
      // For example "NEXT_REDIRECT;replace;/signin;307;"
      if (digest.startsWith("NEXT_REDIRECT;")) {
        return { redirect: digest.split(";").slice(2, -2).join(";") };
      }
      if (digest === "NEXT_HTTP_ERROR_FALLBACK;404") {
        return { notFound: true };
      }
    }
    // Anything else is a real error, so let the test fail with it.
    throw error;
  }
}
