import { describe, expect, it } from "vitest";
import { escapeLikePattern, isCatalogProductAvailable } from "./catalog";

describe("catalog query helpers", () => {
  it("escapes LIKE wildcard characters and backslashes", () => {
    expect(escapeLikePattern("100%_\\")).toBe("100\\%\\_\\\\");
  });

  it("requires both published status and explicit availability", () => {
    expect(isCatalogProductAvailable("published", true)).toBe(true);
    expect(isCatalogProductAvailable("draft", true)).toBe(false);
    expect(isCatalogProductAvailable("published", false)).toBe(false);
  });
});
