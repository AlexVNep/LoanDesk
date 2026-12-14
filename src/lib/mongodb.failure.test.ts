import mongoose from "mongoose";
import dbConnect from "@/lib/mongodb";

// In its own file because it needs a dbConnect that hasn't connected yet.

// Same collection as mongodb.test.ts, so the two files would collide if they
// shared a database.
const SampleNote = mongoose.model(
  "SampleNote",
  new mongoose.Schema({ text: { type: String, required: true } }),
);

// Nothing listens on port 1, and the short timeout makes the attempt fail
// in about half a second instead of the default 30.
const UNREACHABLE_URI =
  "mongodb://127.0.0.1:1/unreachable?serverSelectionTimeoutMS=500";

describe("dbConnect after a failed attempt", () => {
  it("tries again on the next call instead of keeping the failure", async () => {
    const testUri = process.env.MONGODB_URI;
    process.env.MONGODB_URI = UNREACHABLE_URI;

    try {
      await expect(dbConnect()).rejects.toThrow();
    } finally {
      process.env.MONGODB_URI = testUri;
    }

    await expect(dbConnect()).resolves.toBe(mongoose);
    expect(mongoose.connection.readyState).toBe(
      mongoose.ConnectionStates.connected,
    );
  });

  it("sees only the documents this file wrote", async () => {
    await dbConnect();

    await SampleNote.create({ text: "from the failure test" });

    expect(await SampleNote.countDocuments()).toBe(1);
  });
});
