// Runs before each test file, before anything else is loaded. Sets the
// NextAuth variables to values that only exist in tests, overriding any .env
// file, so the tests behave the same on every machine.
process.env.NEXTAUTH_SECRET = "test-only-secret-that-is-at-least-32-characters";
process.env.NEXTAUTH_URL = "http://localhost:3000";
