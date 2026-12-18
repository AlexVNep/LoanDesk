import type { Config } from "jest";
import nextJest from "next/jest.js";

const createJestConfig = nextJest({
  dir: "./",
});

// Jest doesn't read tsconfig paths, so the @/ alias is repeated here.
const moduleNameMapper = { "^@/(.*)$": "<rootDir>/src/$1" };

// Server-side tests (*.test.ts) run in Node against a real MongoDB.
const server: Config = {
  displayName: "server",
  testMatch: ["<rootDir>/src/**/*.test.ts"],
  testEnvironment: "node",

  // One in-memory MongoDB for the whole run, started and stopped once.
  globalSetup: "<rootDir>/test/globalSetup.ts",
  globalTeardown: "<rootDir>/test/globalTearDown.ts",

  // Test values for the NextAuth variables, set before each test file loads.
  setupFiles: ["<rootDir>/test/setupEnv.ts"],

  // A fresh database for each test file, dropped when the file finishes.
  setupFilesAfterEnv: ["<rootDir>/test/setupDatabase.ts"],

  moduleNameMapper,
};

// Component tests (*.test.tsx) run in jsdom, a browser simulated in Node.
// They have no database: Mongoose doesn't work in jsdom, and the tests
// replace the server actions a component calls.
const components: Config = {
  displayName: "components",
  testMatch: ["<rootDir>/src/**/*.test.tsx"],
  testEnvironment: "jsdom",
  moduleNameMapper,
};

// Two projects, so each kind of test runs in its own environment. next/jest
// adds what Next.js needs to each one, such as compiling TypeScript and JSX.
export default async function jestConfig(): Promise<Config> {
  return {
    projects: [
      await createJestConfig(server)(),
      await createJestConfig(components)(),
    ],
  };
}
