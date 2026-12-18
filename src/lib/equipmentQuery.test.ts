import {
  EQUIPMENT_PAGE_SIZE,
  type EquipmentQuery,
  equipmentListHref,
  parseEquipmentQuery,
  showingText,
} from "@/lib/equipmentQuery";

// The equipment list keeps its search, filter and page in the URL. These
// tests cover reading them back, whatever the URL says, and writing them.

const plainList: EquipmentQuery = { q: "", status: "active", page: 1 };

describe("parseEquipmentQuery", () => {
  it("gives the plain list when the URL has no parameters", () => {
    expect(parseEquipmentQuery({})).toEqual(plainList);
  });

  it("reads the search, the filter and the page", () => {
    expect(
      parseEquipmentQuery({ q: "tent", status: "retired", page: "3" }),
    ).toEqual({ q: "tent", status: "retired", page: 3 });
  });

  it("trims the search", () => {
    expect(parseEquipmentQuery({ q: "  big tent  " }).q).toBe("big tent");
  });

  it.each(["active", "retired", "all"] as const)(
    "accepts the status %s",
    (status) => {
      expect(parseEquipmentQuery({ status }).status).toBe(status);
    },
  );

  it.each(["deleted", "ALL", "Active", ""])(
    "treats the status %p as active",
    (status) => {
      expect(parseEquipmentQuery({ status }).status).toBe("active");
    },
  );

  it.each(["0", "-1", "abc", "1.5", "", "99999999999999999999"])(
    "treats the page %p as page 1",
    (page) => {
      expect(parseEquipmentQuery({ page }).page).toBe(1);
    },
  );

  it("ignores a parameter that's given twice", () => {
    expect(
      parseEquipmentQuery({
        q: ["tent", "bike"],
        status: ["retired", "all"],
        page: ["2", "3"],
      }),
    ).toEqual(plainList);
  });

  it("ignores parameters it doesn't know", () => {
    expect(parseEquipmentQuery({ q: "tent", sort: "newest" })).toEqual({
      ...plainList,
      q: "tent",
    });
  });
});

describe("equipmentListHref", () => {
  it("leaves the defaults out of the address", () => {
    expect(equipmentListHref("g1", plainList)).toBe("/groups/g1/equipment");
  });

  it("adds the search, the filter and the page", () => {
    expect(equipmentListHref("g1", { q: "tent", status: "all", page: 2 })).toBe(
      "/groups/g1/equipment?q=tent&status=all&page=2",
    );
  });

  it("encodes characters that mean something in an address", () => {
    expect(
      equipmentListHref("g1", { ...plainList, q: "pots & pans #2?" }),
    ).toBe("/groups/g1/equipment?q=pots+%26+pans+%232%3F");
  });

  it.each<EquipmentQuery>([
    plainList,
    { q: "pots & pans #2?", status: "retired", page: 7 },
    { q: "(", status: "all", page: 1 },
  ])("gives an address that reads back as the same query: %p", (query) => {
    const url = new URL(equipmentListHref("g1", query), "http://localhost");
    expect(parseEquipmentQuery(Object.fromEntries(url.searchParams))).toEqual(
      query,
    );
  });
});

describe("showingText", () => {
  it("puts 20 items on a page", () => {
    expect(EQUIPMENT_PAGE_SIZE).toBe(20);
  });

  it.each([
    [1, 53, "Showing 1–20 of 53"],
    [2, 53, "Showing 21–40 of 53"],
    [3, 53, "Showing 41–53 of 53"],
    [1, 20, "Showing 1–20 of 20"],
    [2, 21, "Showing 21 of 21"],
    [1, 1, "Showing 1 of 1"],
  ])("page %i of %i items: %p", (page, total, text) => {
    expect(showingText(page, total)).toBe(text);
  });
});
