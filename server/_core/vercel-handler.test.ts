import { describe, expect, it } from "vitest";
import { restoreApiRequestUrl } from "../../api/handler";

describe("Vercel API rewrite restoration", () => {
  it("restores the public tRPC path for catalogue requests", () => {
    expect(
      restoreApiRequestUrl("/api/handler?__playnaija_path=/trpc/catalog.listCategories")
    ).toBe("/api/trpc/catalog.listCategories");
  });

  it("preserves tRPC query parameters after restoring the request path", () => {
    expect(
      restoreApiRequestUrl("/api/handler?__playnaija_path=/trpc/catalog.listProducts&input=%7B%7D")
    ).toBe("/api/trpc/catalog.listProducts?input=%7B%7D");
  });

  it("leaves requests without the internal rewrite marker unchanged", () => {
    expect(restoreApiRequestUrl("/api/health?ready=1")).toBe("/api/health?ready=1");
  });
});
