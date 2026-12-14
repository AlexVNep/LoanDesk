import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";

// A throwaway model for these tests only. mongodb.failure.test.ts writes to
// the same collection, which is how the "own database" test below would catch
// two test files sharing data.
const SampleNote = mongoose.model(
  "SampleNote",
  new mongoose.Schema({ text: { type: String, required: true } }),
);

// Set before anything connects, so it counts every connection this file opens.
const connectSpy = jest.spyOn(mongoose, "connect");

async function loadFreshCopyOfDbConnect(): Promise<typeof dbConnect> {
  let fresh: typeof dbConnect | undefined;
  await jest.isolateModulesAsync(async () => {
    fresh = (await import("@/lib/mongodb")).default;
  });
  if (!fresh) {
    throw new Error("Couldn't load a fresh copy of @/lib/mongodb.");
  }
  return fresh;
}

let sampleNotesAtStart: number;

beforeAll(async () => {
  await dbConnect();
  sampleNotesAtStart = await SampleNote.countDocuments();
});

describe("dbConnect", () => {
  it("gives this test file its own empty database", () => {
    expect(mongoose.connection.db?.databaseName).toMatch(/^test_[0-9a-f]{32}$/);
    expect(sampleNotesAtStart).toBe(0);
  });

  it("writes a document and reads it back", async () => {
    await dbConnect();

    const created = await SampleNote.create({ text: "hello" });
    const found = await SampleNote.findById(created._id).lean();

    expect(found?.text).toBe("hello");
  });

  it("opens one connection, however many times it's called", async () => {
    const results = await Promise.all([dbConnect(), dbConnect(), dbConnect()]);
    const later = await dbConnect();

    expect(new Set([...results, later]).size).toBe(1);
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it("keeps the connection when the module is loaded again, as after a hot reload", async () => {
    const connection = await dbConnect();

    const reloadedDbConnect = await loadFreshCopyOfDbConnect();

    await expect(reloadedDbConnect()).resolves.toBe(connection);
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it("rejects with a message naming MONGODB_URI when it isn't set", async () => {
    const testUri = process.env.MONGODB_URI;
    delete process.env.MONGODB_URI;

    try {
      await expect(dbConnect()).rejects.toThrow("MONGODB_URI");
    } finally {
      process.env.MONGODB_URI = testUri;
    }
  });
});
