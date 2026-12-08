import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

const now = new Date();
const ordinaryUser = {
  id: 7,
  openId: "manus-user-7",
  name: "Regular user",
  email: null,
  loginMethod: "manus",
  role: "user" as const,
  createdAt: now,
  updatedAt: now,
  lastSignedIn: now,
};
const adminShapedUser = { ...ordinaryUser, id: 8, openId: "telegram:42", role: "admin" as const };

function callerFor(
  user: TrpcContext["user"],
  telegramCustomer: TrpcContext["telegramCustomer"] = null,
  localCustomer: TrpcContext["localCustomer"] = user?.role === "user" ? user : null
) {
  return appRouter.createCaller({
    req: {} as TrpcContext["req"],
    res: {} as TrpcContext["res"],
    user,
    ownerUser: null,
    localCustomer,
    telegramCustomer,
  });
}

describe("server-side role and identity boundaries", () => {
  it("rejects anonymous callers from administrator routes", async () => {
    const caller = callerFor(null);
    await expect(caller.admin.listCategories()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("rejects ordinary Manus users from administrator routes", async () => {
    const caller = callerFor(ordinaryUser);
    await expect(caller.admin.listCategories()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("does not treat Telegram customer identity or its row role as administrator authorization", async () => {
    const caller = callerFor(null, adminShapedUser);
    await expect(caller.admin.listCategories()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("does not treat an independent local customer session as an administrator session", async () => {
    const caller = callerFor(null, null, ordinaryUser);
    await expect(caller.admin.listCategories()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("fails customer procedures closed without a verified Telegram session", async () => {
    const caller = callerFor(ordinaryUser);
    await expect(caller.telegram.logout()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
