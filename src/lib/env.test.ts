import { parseEnv } from "@/lib/env";

// parseEnv(env) takes an environment object (process.env, when the app starts)
// and returns the validated settings. If anything is missing or invalid it
// throws an Error whose message names each bad variable without repeating its
// value, because connection strings and secrets must not end up in logs.

const validEnv = {
  MONGODB_URI: "mongodb://localhost:27017/loandesk",
  NEXTAUTH_SECRET: "a-random-secret-that-is-at-least-32-characters",
  NEXTAUTH_URL: "http://localhost:3000",
};

type Name = keyof typeof validEnv;
const names = Object.keys(validEnv) as Name[];

function without(name: Name): Record<string, string> {
  const env: Record<string, string> = { ...validEnv };
  delete env[name];
  return env;
}

function messageThrownBy(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("Expected an error to be thrown, but none was.");
}

describe("parseEnv", () => {
  it("returns the settings when every variable is valid", () => {
    expect(parseEnv(validEnv)).toEqual(validEnv);
  });

  it("accepts a mongodb+srv:// URI", () => {
    const env = {
      ...validEnv,
      MONGODB_URI: "mongodb+srv://cluster0.example.mongodb.net/loandesk",
    };

    expect(parseEnv(env)).toEqual(env);
  });

  it("accepts an https:// NEXTAUTH_URL", () => {
    const env = { ...validEnv, NEXTAUTH_URL: "https://loandesk.example.com" };

    expect(parseEnv(env)).toEqual(env);
  });

  it("accepts a NEXTAUTH_SECRET of exactly 32 characters", () => {
    const env = { ...validEnv, NEXTAUTH_SECRET: "x".repeat(32) };

    expect(parseEnv(env)).toEqual(env);
  });

  it("leaves out variables it doesn't know about", () => {
    const env = { ...validEnv, PATH: "/usr/bin", HOME: "/home/someone" };

    expect(parseEnv(env)).toEqual(validEnv);
  });

  it.each(names)("names %s when it's missing", (name) => {
    expect(messageThrownBy(() => parseEnv(without(name)))).toContain(name);
  });

  it.each(names)("names %s when it's empty", (name) => {
    const env = { ...validEnv, [name]: "" };

    expect(messageThrownBy(() => parseEnv(env))).toContain(name);
  });

  it("names every bad variable in one error", () => {
    const message = messageThrownBy(() => parseEnv({}));

    for (const name of names) {
      expect(message).toContain(name);
    }
  });

  it.each([
    ["has no scheme", "localhost:27017/loandesk"],
    ["uses another database's scheme", "postgres://localhost:5432/loandesk"],
  ])("names MONGODB_URI when it %s", (_case, value) => {
    const env = { ...validEnv, MONGODB_URI: value };

    expect(messageThrownBy(() => parseEnv(env))).toContain("MONGODB_URI");
  });

  it("names NEXTAUTH_SECRET when it's shorter than 32 characters", () => {
    const env = { ...validEnv, NEXTAUTH_SECRET: "x".repeat(31) };

    expect(messageThrownBy(() => parseEnv(env))).toContain("NEXTAUTH_SECRET");
  });

  it.each([
    ["has no scheme", "localhost:3000"],
    ["isn't a web address", "mongodb://localhost:3000"],
  ])("names NEXTAUTH_URL when it %s", (_case, value) => {
    const env = { ...validEnv, NEXTAUTH_URL: value };

    expect(messageThrownBy(() => parseEnv(env))).toContain("NEXTAUTH_URL");
  });

  it.each([
    [
      "MONGODB_URI",
      "postgres://admin:not-a-real-password@db.example.com/app",
      "not-a-real-password",
    ],
    ["NEXTAUTH_SECRET", "short-secret-value", "short-secret-value"],
  ] as const)(
    "doesn't repeat the value of %s in the error",
    (name, value, secretPart) => {
      const env = { ...validEnv, [name]: value };

      const message = messageThrownBy(() => parseEnv(env));

      expect(message).toContain(name);
      expect(message).not.toContain(secretPart);
    },
  );
});
