import {
  EQUIPMENT_DESCRIPTION_MAX,
  EQUIPMENT_NAME_MAX,
  equipmentFormSchema,
} from "@/lib/equipmentForm";

// The rules for an item's name and description. The create and edit actions
// check every form against them on the server (see actions.test.ts). LD-07
// uses the same schema in the browser.

// The messages for each field, or {} if the form is valid.
function errorsFor(form: Record<string, unknown>) {
  const result = equipmentFormSchema.safeParse(form);
  if (result.success) return {};
  const errors: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const field = String(issue.path[0]);
    (errors[field] ??= []).push(issue.message);
  }
  return errors;
}

describe("equipmentFormSchema", () => {
  it("allows names of up to 80 characters and descriptions of up to 500", () => {
    expect(EQUIPMENT_NAME_MAX).toBe(80);
    expect(EQUIPMENT_DESCRIPTION_MAX).toBe(500);
  });

  it("accepts a name and a description, and trims both", () => {
    expect(
      equipmentFormSchema.parse({
        name: "  Tent  ",
        description: "\n Sleeps four. \n",
      }),
    ).toEqual({ name: "Tent", description: "Sleeps four." });
  });

  it("keeps only the name and the description", () => {
    // Whatever else a form sends, such as a group or a status, is dropped, so
    // an action can't save it by mistake.
    expect(
      equipmentFormSchema.parse({
        name: "Tent",
        description: "",
        group: "64b000000000000000000000",
        status: "retired",
        createdBy: "64b000000000000000000001",
      }),
    ).toEqual({ name: "Tent", description: "" });
  });

  describe("name", () => {
    it.each(["", "   ", "\n\t"])("is required: %p is refused", (name) => {
      expect(errorsFor({ name, description: "" })).toEqual({
        name: ["Name is required."],
      });
    });

    it("is required: a form without one is refused", () => {
      expect(errorsFor({ description: "" })).toHaveProperty("name");
    });

    it("can be one character", () => {
      expect(errorsFor({ name: "A", description: "" })).toEqual({});
    });

    it("can be exactly 80 characters", () => {
      expect(errorsFor({ name: "x".repeat(80), description: "" })).toEqual({});
    });

    it("can't be 81 characters", () => {
      expect(errorsFor({ name: "x".repeat(81), description: "" })).toEqual({
        name: ["Name can be at most 80 characters."],
      });
    });

    it("is measured after trimming", () => {
      const result = equipmentFormSchema.parse({
        name: `   ${"x".repeat(80)}   `,
        description: "",
      });
      expect(result.name).toBe("x".repeat(80));
    });
  });

  describe("description", () => {
    it.each(["", "   "])("is optional: %p is accepted as empty", (description) => {
      expect(
        equipmentFormSchema.parse({ name: "Tent", description }),
      ).toEqual({ name: "Tent", description: "" });
    });

    it("can be exactly 500 characters", () => {
      expect(
        errorsFor({ name: "Tent", description: "x".repeat(500) }),
      ).toEqual({});
    });

    it("can't be 501 characters", () => {
      expect(
        errorsFor({ name: "Tent", description: "x".repeat(501) }),
      ).toEqual({
        description: ["Description can be at most 500 characters."],
      });
    });

    it("is measured after trimming", () => {
      const result = equipmentFormSchema.parse({
        name: "Tent",
        description: `  ${"x".repeat(500)}  `,
      });
      expect(result.description).toBe("x".repeat(500));
    });
  });

  it("reports a problem with each field at the same time", () => {
    expect(
      errorsFor({ name: "", description: "x".repeat(501) }),
    ).toEqual({
      name: ["Name is required."],
      description: ["Description can be at most 500 characters."],
    });
  });
});
