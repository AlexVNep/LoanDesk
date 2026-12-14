import type { Config } from "jest";
import nextJest from "next/jest.js";

const createJestConfig = nextJest({
  dir: "./",
});

const config: Config = {
  // One in-memory MongoDB for the whole run, started and stopped once.
  globalSetup: "<rootDir>/test/globalSetup.ts",
  globalTeardown: "<rootDir>/test/globalTearDown.ts",

  // Test values for the NextAuth variables, set before each test file loads.
  setupFiles: ["<rootDir>/test/setupEnv.ts"],

  // A fresh database for each test file, dropped when the file finishes.
  setupFilesAfterEnv: ["<rootDir>/test/setupDatabase.ts"],

  // Jest doesn't read tsconfig paths, so the @/ alias is repeated here.
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
  },

  // Server-side tests; Mongoose doesn't support jsdom.
  testEnvironment: "node",
};

export default createJestConfig(config);
