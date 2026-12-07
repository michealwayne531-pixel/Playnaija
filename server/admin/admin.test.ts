import { describe, expect, it } from "vitest";
import { slugifyCatalogValue } from ".";

describe("catalog administration helpers", () => {
  it("normalizes spacing, punctuation, and decomposed accents into stable slugs", () => {
    expect(slugifyCatalogValue("Élite Racing: Naija Edition")).toBe("elite-racing-naija-edition");
  });

  it("bounds slugs and avoids trailing separators after truncation", () => {
    expect(slugifyCatalogValue("alpha beta gamma", 8)).toBe("alpha-be");
  });

  it("returns an empty slug when input has no ASCII letters or numbers", () => {
    expect(slugifyCatalogValue("!!!")).toBe("");
  });
});
