import { parseEnv } from "@/lib/env";

// parseEnv(env) takes an environment object (process.env, when the app starts)
// and returns the validated settings. If anything is missing or invalid it
// throws an Error whose message names each bad variable without repeating its
// value, because connection strings can contain passwords.

const validEnv = {
  MONGODB_URI: "mongodb://localhost:27017/loandesk",
};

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

  it("leaves out variables it doesn't know about", () => {
    const env = { ...validEnv, PATH: "/usr/bin", HOME: "/home/someone" };

    expect(parseEnv(env)).toEqual(validEnv);
  });

  it("names MONGODB_URI when it's missing", () => {
    expect(messageThrownBy(() => parseEnv({}))).toContain("MONGODB_URI");
  });

  it("names MONGODB_URI when it's empty", () => {
    const env = { ...validEnv, MONGODB_URI: "" };

    expect(messageThrownBy(() => parseEnv(env))).toContain("MONGODB_URI");
  });

  it.each([
    ["has no scheme", "localhost:27017/loandesk"],
    ["uses another database's scheme", "postgres://localhost:5432/loandesk"],
  ])("names MONGODB_URI when it %s", (_case, value) => {
    const env = { ...validEnv, MONGODB_URI: value };

    expect(messageThrownBy(() => parseEnv(env))).toContain("MONGODB_URI");
  });

  it("doesn't repeat the invalid value in the error", () => {
    const env = {
      ...validEnv,
      MONGODB_URI: "postgres://admin:not-a-real-password@db.example.com/app",
    };

    const message = messageThrownBy(() => parseEnv(env));

    expect(message).toContain("MONGODB_URI");
    expect(message).not.toContain("not-a-real-password");
  });
});
