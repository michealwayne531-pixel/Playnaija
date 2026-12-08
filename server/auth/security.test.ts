import { describe, expect, it } from "vitest";
import {
  createOpaqueSessionToken,
  hashPassword,
  hashSessionToken,
  validatePassword,
  verifyPassword,
} from "./security";

describe("authentication security primitives", () => {
  it("validates password length without modifying the value", () => {
    expect(validatePassword("synthetic-test-password-001")).toBe(true);
    expect(validatePassword("too-short")).toBe(false);
    expect(validatePassword("x".repeat(257))).toBe(false);
    expect(validatePassword(undefined)).toBe(false);
  });

  it("stores a scrypt hash and verifies only the matching password", async () => {
    const hash = await hashPassword("synthetic-test-password-001");
    expect(hash.startsWith("scrypt$16384$8$1$")).toBe(true);
    expect(await verifyPassword("synthetic-test-password-001", hash)).toBe(true);
    expect(await verifyPassword("a-different-synthetic-value", hash)).toBe(false);
    expect(await verifyPassword("value", "malformed")).toBe(false);
  });

  it("creates random opaque tokens and stores only their stable digest", () => {
    const first = createOpaqueSessionToken();
    const second = createOpaqueSessionToken();
    expect(first).not.toBe(second);
    expect(first.length).toBeGreaterThanOrEqual(40);
    expect(hashSessionToken(first)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSessionToken(first)).toBe(hashSessionToken(first));
    expect(hashSessionToken(first)).not.toBe(hashSessionToken(second));
  });
});
