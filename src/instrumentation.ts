import { parseEnv } from "@/lib/env";

// Next.js calls register() once when the server starts, before it handles any
// request. Validating here means a missing or invalid variable stops the
// server straight away with a message naming it, instead of a database
// connection error on the first request.
export function register() {
  parseEnv(process.env);
}
