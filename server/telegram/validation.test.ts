import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyTelegramInitData, verifyTelegramLoginWidget } from "./validation";

const TOKEN = "123456:unit-test-token";
const NOW = 1_800_000_000;

function signedInitData(
  overrides: Record<string, string> = {},
  user: Record<string, unknown> = { id: 412345, first_name: "Ada", username: "ada_ng" }
) {
  const entries = new Map<string, string>([
    ["auth_date", String(NOW)],
    ["user", JSON.stringify(user)],
    ["query_id", "AAE-test-query"],
    ...Object.entries(overrides),
  ]);
  const dataCheckString = [...entries.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(TOKEN).digest();
  const hash = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  return `${[...entries.entries()]
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&")}&hash=${hash}`;
}

function signedWidgetPayload() {
  const payload = {
    id: 8584486823,
    first_name: "Owner",
    username: "rock",
    auth_date: NOW,
  };
  const dataCheckString = Object.entries(payload)
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join("\n");
  const secret = createHash("sha256").update(TOKEN).digest();
  const hash = createHmac("sha256", secret).update(dataCheckString).digest("hex");
  return { ...payload, hash };
}

describe("Telegram initData verification", () => {
  it("accepts valid signed launch data and returns bounded identity fields", () => {
    const result = verifyTelegramInitData(signedInitData(), TOKEN, {
      nowSeconds: NOW,
    });

    expect(result).toMatchObject({
      authDate: NOW,
      user: {
        id: "412345",
        firstName: "Ada",
        username: "ada_ng",
        lastName: null,
      },
    });
  });

  it("rejects a bad signature and tampered signed fields", () => {
    const signed = signedInitData();
    expect(verifyTelegramInitData(signed, "different-token", { nowSeconds: NOW })).toBeNull();
    expect(
      verifyTelegramInitData(signed.replace("ada_ng", "intruder"), TOKEN, {
        nowSeconds: NOW,
      })
    ).toBeNull();
  });

  it("rejects stale and implausibly future timestamps", () => {
    const stale = signedInitData({ auth_date: String(NOW - 301) });
    const future = signedInitData({ auth_date: String(NOW + 61) });
    expect(verifyTelegramInitData(stale, TOKEN, { nowSeconds: NOW })).toBeNull();
    expect(verifyTelegramInitData(future, TOKEN, { nowSeconds: NOW })).toBeNull();
  });

  it("rejects duplicate parameters and malformed users", () => {
    const valid = signedInitData();
    expect(
      verifyTelegramInitData(`${valid}&auth_date=${NOW}`, TOKEN, {
        nowSeconds: NOW,
      })
    ).toBeNull();
    expect(
      verifyTelegramInitData(
        signedInitData({}, { id: 0, first_name: "Nobody" }),
        TOKEN,
        { nowSeconds: NOW }
      )
    ).toBeNull();
  });

  it("rejects missing signatures and oversized payloads", () => {
    expect(verifyTelegramInitData("auth_date=1", TOKEN, { nowSeconds: NOW })).toBeNull();
    expect(verifyTelegramInitData("x".repeat(8193), TOKEN, { nowSeconds: NOW })).toBeNull();
  });
});

describe("Telegram Login Widget verification", () => {
  it("accepts a fresh server-verifiable owner identity proof", () => {
    expect(verifyTelegramLoginWidget(signedWidgetPayload(), TOKEN, { nowSeconds: NOW })).toMatchObject({
      authDate: NOW,
      user: { id: "8584486823", username: "rock", firstName: "Owner" },
    });
  });

  it("rejects tampering, stale proofs, and unexpected fields", () => {
    const valid = signedWidgetPayload();
    expect(verifyTelegramLoginWidget({ ...valid, id: 123 }, TOKEN, { nowSeconds: NOW })).toBeNull();
    expect(verifyTelegramLoginWidget(valid, TOKEN, { nowSeconds: NOW + 301 })).toBeNull();
    expect(verifyTelegramLoginWidget({ ...valid, admin: true }, TOKEN, { nowSeconds: NOW })).toBeNull();
  });
});
