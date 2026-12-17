import { safeReturnTo } from "@/lib/returnTo";

// safeReturnTo(value) takes the returnTo query parameter from the sign-in or
// sign-up page and gives the path to go to afterwards. Only a page inside
// the app is allowed. Anything else gives /groups, so nobody can make a
// sign-in link that sends people to another site.

describe("safeReturnTo", () => {
  it.each([
    "/groups",
    "/invites/Zm9vYmFyYmF6",
    "/groups/65a1f0c2e4b0a1b2c3d4e5f6/invites",
    "/groups?page=2#latest",
  ])("keeps the path %s", (path) => {
    expect(safeReturnTo(path)).toBe(path);
  });

  it.each([
    ["nothing", undefined],
    ["an empty string", ""],
    ["a repeated parameter", ["/groups", "/invites/x"]],
    ["a full address on another site", "https://evil.example/signin"],
    ["an address that starts with //", "//evil.example/signin"],
    ["an address that starts with /\\", "/\\evil.example/signin"],
    ["a /\\ address with a tab hidden in it", "/\t/evil.example"],
    ["an address that starts with \\\\", "\\\\evil.example"],
    ["a javascript: link", "javascript:alert(1)"],
    ["a path that doesn't start with /", "groups"],
    ["a full address on this site", "http://localhost:3000/groups"],
  ])("gives /groups for %s", (_description, value) => {
    expect(safeReturnTo(value)).toBe("/groups");
  });
});
