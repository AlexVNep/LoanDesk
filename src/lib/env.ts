import { z } from "zod";

const envSchema = z.object({
  MONGODB_URI: z
    .string({ error: "is required" })
    .min(1, "is required")
    .regex(
      /^mongodb(\+srv)?:\/\//,
      "must start with mongodb:// or mongodb+srv://",
    ),
});

export type Env = z.infer<typeof envSchema>;

// Validates the environment and returns only the variables the app uses.
// Throws one error naming every missing or invalid variable. The messages
// never include the values, because connection strings can hold passwords.
export function parseEnv(env: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(env);

  if (!result.success) {
    // One line per variable: an empty value fails several checks, and the
    // first one says the most.
    const problems = new Map<string, string>();
    for (const issue of result.error.issues) {
      const name = String(issue.path[0]);
      if (!problems.has(name)) {
        problems.set(name, issue.message);
      }
    }

    const lines = [...problems].map(([name, message]) => `  ${name} ${message}`);
    throw new Error(
      [
        "Invalid environment variables:",
        ...lines,
        "See .env.example for the variables the app needs.",
      ].join("\n"),
    );
  }

  return result.data;
}
