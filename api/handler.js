// server/_core/app.ts
import express from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";

// shared/const.ts
var COOKIE_NAME = "webdev_app_session";
var ONE_YEAR_MS = 1e3 * 60 * 60 * 24 * 365;
var AXIOS_TIMEOUT_MS = 3e4;
var UNAUTHED_ERR_MSG = "Please login (10001)";
var NOT_ADMIN_ERR_MSG = "You do not have required permission (10002)";
var OAUTH_STATE_COOKIE = "__Host-oauth_state";
var decodeOAuthState = (state) => {
  let decoded;
  try {
    decoded = atob(state);
  } catch {
    return { redirectUri: "" };
  }
  try {
    const parsed = JSON.parse(decoded);
    if (parsed && typeof parsed.redirectUri === "string") return parsed;
  } catch {
  }
  return { redirectUri: decoded };
};

// server/_core/oauth.ts
import { parse as parseCookieHeader2 } from "cookie";

// server/db.ts
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";

// drizzle/schema.ts
import {
  bigint,
  boolean,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar
} from "drizzle-orm/mysql-core";
var users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull()
});
var localCredentials = mysqlTable(
  "local_credentials",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    email: varchar("email", { length: 320 }).notNull(),
    passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    passwordChangedAt: timestamp("passwordChangedAt").defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("local_credentials_user_uq").on(table.userId),
    uniqueIndex("local_credentials_email_uq").on(table.email)
  ]
);
var webSessions = mysqlTable(
  "web_sessions",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    sessionType: mysqlEnum("sessionType", ["customer", "owner"]).notNull(),
    tokenHash: varchar("tokenHash", { length: 64 }).notNull(),
    expiresAt: timestamp("expiresAt").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    revokedAt: timestamp("revokedAt")
  },
  (table) => [
    uniqueIndex("web_sessions_token_uq").on(table.tokenHash),
    index("web_sessions_user_type_expiry_idx").on(
      table.userId,
      table.sessionType,
      table.expiresAt
    )
  ]
);
var loginRateLimits = mysqlTable("login_rate_limits", {
  keyHash: varchar("keyHash", { length: 64 }).primaryKey(),
  failureCount: int("failureCount").default(0).notNull(),
  windowStartedAt: timestamp("windowStartedAt").notNull(),
  lockedUntil: timestamp("lockedUntil"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
});
var categories = mysqlTable(
  "categories",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 140 }).notNull(),
    description: text("description"),
    sortOrder: int("sortOrder").default(0).notNull(),
    isActive: boolean("isActive").default(true).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [
    uniqueIndex("categories_slug_uq").on(table.slug),
    index("categories_active_sort_idx").on(table.isActive, table.sortOrder)
  ]
);
var products = mysqlTable(
  "products",
  {
    id: int("id").autoincrement().primaryKey(),
    categoryId: int("categoryId").references(() => categories.id, {
      onDelete: "set null"
    }),
    title: varchar("title", { length: 255 }).notNull(),
    slug: varchar("slug", { length: 280 }).notNull(),
    shortDescription: varchar("shortDescription", { length: 500 }),
    description: text("description"),
    /** All monetary values are integer kobo; 100 kobo = ₦1. */
    priceKobo: int("priceKobo", { unsigned: true }).notNull(),
    currency: mysqlEnum("currency", ["NGN"]).default("NGN").notNull(),
    coverImageUrl: varchar("coverImageUrl", { length: 2048 }),
    version: varchar("version", { length: 64 }),
    apkSizeBytes: bigint("apkSizeBytes", { mode: "number", unsigned: true }),
    androidMinVersion: varchar("androidMinVersion", { length: 64 }),
    status: mysqlEnum("status", ["draft", "published", "archived"]).default("draft").notNull(),
    isAvailable: boolean("isAvailable").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [
    uniqueIndex("products_slug_uq").on(table.slug),
    index("products_catalog_idx").on(
      table.status,
      table.isAvailable,
      table.categoryId
    ),
    index("products_category_idx").on(table.categoryId)
  ]
);
var productImages = mysqlTable(
  "product_images",
  {
    id: int("id").autoincrement().primaryKey(),
    productId: int("productId").notNull().references(() => products.id, { onDelete: "cascade" }),
    imageUrl: varchar("imageUrl", { length: 2048 }).notNull(),
    altText: varchar("altText", { length: 255 }),
    kind: mysqlEnum("kind", ["screenshot", "gallery"]).default("screenshot").notNull(),
    sortOrder: int("sortOrder").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [
    index("product_images_product_sort_idx").on(
      table.productId,
      table.sortOrder
    )
  ]
);
var productVersions = mysqlTable(
  "product_versions",
  {
    id: int("id").autoincrement().primaryKey(),
    productId: int("productId").notNull().references(() => products.id, { onDelete: "cascade" }),
    version: varchar("version", { length: 64 }).notNull(),
    releaseNotes: text("releaseNotes"),
    androidMinVersion: varchar("androidMinVersion", { length: 64 }),
    androidRecommendedVersion: varchar("androidRecommendedVersion", {
      length: 64
    }),
    architecture: varchar("architecture", { length: 64 }),
    status: mysqlEnum("status", ["draft", "review", "available", "withdrawn"]).default("draft").notNull(),
    releasedAt: timestamp("releasedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("product_versions_product_version_arch_uq").on(
      table.productId,
      table.version,
      table.architecture
    ),
    index("product_versions_product_status_idx").on(
      table.productId,
      table.status
    )
  ]
);
var apkFiles = mysqlTable(
  "apk_files",
  {
    id: int("id").autoincrement().primaryKey(),
    productVersionId: int("productVersionId").notNull().references(() => productVersions.id, { onDelete: "cascade" }),
    /** Private object-storage key only; never a public download URL. */
    storageKey: varchar("storageKey", { length: 700 }).notNull(),
    originalFileName: varchar("originalFileName", { length: 255 }),
    sha256: varchar("sha256", { length: 64 }).notNull(),
    sizeBytes: bigint("sizeBytes", {
      mode: "number",
      unsigned: true
    }).notNull(),
    packageName: varchar("packageName", { length: 255 }),
    signingCertificateSha256: varchar("signingCertificateSha256", {
      length: 64
    }),
    scanStatus: mysqlEnum("scanStatus", [
      "pending",
      "clean",
      "rejected",
      "failed"
    ]).default("pending").notNull(),
    status: mysqlEnum("status", ["quarantined", "available", "withdrawn"]).default("quarantined").notNull(),
    uploadedAt: timestamp("uploadedAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [
    uniqueIndex("apk_files_storage_key_uq").on(table.storageKey),
    index("apk_files_version_status_idx").on(
      table.productVersionId,
      table.status
    ),
    index("apk_files_scan_status_idx").on(table.scanStatus)
  ]
);
var freeDownloadEvents = mysqlTable(
  "free_download_events",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "restrict" }),
    apkFileId: int("apkFileId").notNull().references(() => apkFiles.id, { onDelete: "restrict" }),
    status: mysqlEnum("status", ["issued", "completed", "failed"]).default("issued").notNull(),
    requestedAt: timestamp("requestedAt").defaultNow().notNull(),
    completedAt: timestamp("completedAt")
  },
  (table) => [
    index("free_download_events_user_created_idx").on(
      table.userId,
      table.requestedAt
    ),
    index("free_download_events_apk_status_idx").on(
      table.apkFileId,
      table.status
    )
  ]
);
var carts = mysqlTable(
  "carts",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    status: mysqlEnum("status", ["active", "converted", "abandoned"]).default("active").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [index("carts_user_status_idx").on(table.userId, table.status)]
);
var cartItems = mysqlTable(
  "cart_items",
  {
    id: int("id").autoincrement().primaryKey(),
    cartId: int("cartId").notNull().references(() => carts.id, { onDelete: "cascade" }),
    productId: int("productId").notNull().references(() => products.id, { onDelete: "restrict" }),
    quantity: int("quantity", { unsigned: true }).default(1).notNull(),
    addedAt: timestamp("addedAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [
    uniqueIndex("cart_items_cart_product_uq").on(table.cartId, table.productId),
    index("cart_items_product_idx").on(table.productId)
  ]
);
var orders = mysqlTable(
  "orders",
  {
    id: int("id").autoincrement().primaryKey(),
    orderNumber: varchar("orderNumber", { length: 80 }).notNull(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "restrict" }),
    status: mysqlEnum("status", [
      "pending",
      "paid",
      "cancelled",
      "refunded",
      "under_review"
    ]).default("pending").notNull(),
    paymentStatus: mysqlEnum("paymentStatus", [
      "pending",
      "successful",
      "failed",
      "cancelled",
      "refunded",
      "under_review"
    ]).default("pending").notNull(),
    deliveryStatus: mysqlEnum("deliveryStatus", [
      "pending",
      "complete",
      "failed",
      "revoked"
    ]).default("pending").notNull(),
    totalKobo: int("totalKobo", { unsigned: true }).notNull(),
    currency: mysqlEnum("currency", ["NGN"]).default("NGN").notNull(),
    paymentReference: varchar("paymentReference", { length: 160 }),
    paymentConfirmedAt: timestamp("paymentConfirmedAt"),
    deliveredAt: timestamp("deliveredAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [
    uniqueIndex("orders_order_number_uq").on(table.orderNumber),
    uniqueIndex("orders_payment_reference_uq").on(table.paymentReference),
    index("orders_user_created_idx").on(table.userId, table.createdAt),
    index("orders_status_created_idx").on(table.status, table.createdAt),
    index("orders_payment_status_idx").on(table.paymentStatus)
  ]
);
var orderItems = mysqlTable(
  "order_items",
  {
    id: int("id").autoincrement().primaryKey(),
    orderId: int("orderId").notNull().references(() => orders.id, { onDelete: "cascade" }),
    productId: int("productId").notNull().references(() => products.id, { onDelete: "restrict" }),
    /** Snapshot fields preserve the purchased item if its catalog record later changes. */
    productTitle: varchar("productTitle", { length: 255 }).notNull(),
    productSlug: varchar("productSlug", { length: 280 }).notNull(),
    version: varchar("version", { length: 64 }),
    unitPriceKobo: int("unitPriceKobo", { unsigned: true }).notNull(),
    quantity: int("quantity", { unsigned: true }).default(1).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [
    index("order_items_order_idx").on(table.orderId),
    index("order_items_product_idx").on(table.productId)
  ]
);
var payments = mysqlTable(
  "payments",
  {
    id: int("id").autoincrement().primaryKey(),
    orderId: int("orderId").notNull().references(() => orders.id, { onDelete: "restrict" }),
    provider: varchar("provider", { length: 40 }).notNull(),
    providerReference: varchar("providerReference", { length: 160 }).notNull(),
    amountKobo: int("amountKobo", { unsigned: true }).notNull(),
    currency: mysqlEnum("currency", ["NGN"]).default("NGN").notNull(),
    status: mysqlEnum("status", [
      "pending",
      "successful",
      "failed",
      "cancelled",
      "refunded",
      "under_review"
    ]).default("pending").notNull(),
    providerResponse: json("providerResponse"),
    confirmedAt: timestamp("confirmedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [
    uniqueIndex("payments_provider_reference_uq").on(
      table.provider,
      table.providerReference
    ),
    index("payments_order_idx").on(table.orderId),
    index("payments_status_created_idx").on(table.status, table.createdAt)
  ]
);
var refunds = mysqlTable(
  "refunds",
  {
    id: int("id").autoincrement().primaryKey(),
    paymentId: int("paymentId").notNull().references(() => payments.id, { onDelete: "restrict" }),
    orderId: int("orderId").notNull().references(() => orders.id, { onDelete: "restrict" }),
    amountKobo: int("amountKobo", { unsigned: true }).notNull(),
    status: mysqlEnum("status", [
      "requested",
      "processing",
      "succeeded",
      "failed",
      "rejected"
    ]).default("requested").notNull(),
    providerReference: varchar("providerReference", { length: 160 }),
    reason: text("reason"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [
    uniqueIndex("refunds_provider_reference_uq").on(table.providerReference),
    index("refunds_payment_status_idx").on(table.paymentId, table.status),
    index("refunds_order_idx").on(table.orderId)
  ]
);
var downloads = mysqlTable(
  "downloads",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "restrict" }),
    orderItemId: int("orderItemId").notNull().references(() => orderItems.id, { onDelete: "restrict" }),
    apkFileId: int("apkFileId").notNull().references(() => apkFiles.id, { onDelete: "restrict" }),
    status: mysqlEnum("status", [
      "requested",
      "ready",
      "completed",
      "failed",
      "revoked"
    ]).default("requested").notNull(),
    expiresAt: timestamp("expiresAt"),
    downloadedAt: timestamp("downloadedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [
    index("downloads_user_created_idx").on(table.userId, table.createdAt),
    index("downloads_order_item_idx").on(table.orderItemId),
    index("downloads_apk_status_idx").on(table.apkFileId, table.status)
  ]
);
var supportTickets = mysqlTable(
  "support_tickets",
  {
    id: int("id").autoincrement().primaryKey(),
    ticketNumber: varchar("ticketNumber", { length: 80 }).notNull(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "restrict" }),
    orderId: int("orderId").references(() => orders.id, {
      onDelete: "set null"
    }),
    subject: varchar("subject", { length: 255 }).notNull(),
    description: text("description").notNull(),
    category: varchar("category", { length: 80 }),
    priority: mysqlEnum("priority", ["low", "normal", "high", "urgent"]).default("normal").notNull(),
    status: mysqlEnum("status", ["open", "in_progress", "resolved", "closed"]).default("open").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
    resolvedAt: timestamp("resolvedAt")
  },
  (table) => [
    uniqueIndex("support_tickets_ticket_number_uq").on(table.ticketNumber),
    index("support_tickets_user_status_idx").on(table.userId, table.status),
    index("support_tickets_order_idx").on(table.orderId)
  ]
);
var supportTicketMessages = mysqlTable(
  "support_ticket_messages",
  {
    id: int("id").autoincrement().primaryKey(),
    ticketId: int("ticketId").notNull().references(() => supportTickets.id, { onDelete: "cascade" }),
    authorUserId: int("authorUserId").references(() => users.id, {
      onDelete: "set null"
    }),
    authorType: mysqlEnum("authorType", ["customer", "admin", "system"]).default("customer").notNull(),
    message: text("message").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [
    index("support_ticket_messages_ticket_created_idx").on(
      table.ticketId,
      table.createdAt
    )
  ]
);
var notifications = mysqlTable(
  "notifications",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").references(() => users.id, { onDelete: "cascade" }),
    eventType: varchar("eventType", { length: 80 }).notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    body: text("body"),
    payload: json("payload"),
    idempotencyKey: varchar("idempotencyKey", { length: 180 }),
    status: mysqlEnum("status", ["pending", "sent", "failed", "read"]).default("pending").notNull(),
    sentAt: timestamp("sentAt"),
    readAt: timestamp("readAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("notifications_idempotency_key_uq").on(table.idempotencyKey),
    index("notifications_user_created_idx").on(table.userId, table.createdAt),
    index("notifications_status_created_idx").on(table.status, table.createdAt)
  ]
);
var auditLogs = mysqlTable(
  "audit_logs",
  {
    id: int("id").autoincrement().primaryKey(),
    actorUserId: int("actorUserId").references(() => users.id, {
      onDelete: "set null"
    }),
    action: varchar("action", { length: 120 }).notNull(),
    entityType: varchar("entityType", { length: 80 }).notNull(),
    entityId: varchar("entityId", { length: 100 }),
    metadata: json("metadata"),
    ipAddress: varchar("ipAddress", { length: 45 }),
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [
    index("audit_logs_actor_created_idx").on(
      table.actorUserId,
      table.createdAt
    ),
    index("audit_logs_entity_idx").on(table.entityType, table.entityId),
    index("audit_logs_action_created_idx").on(table.action, table.createdAt)
  ]
);
var telegramProfiles = mysqlTable(
  "telegram_profiles",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    telegramId: varchar("telegramId", { length: 32 }).notNull(),
    username: varchar("username", { length: 64 }),
    firstName: varchar("firstName", { length: 128 }).notNull(),
    lastName: varchar("lastName", { length: 128 }),
    languageCode: varchar("languageCode", { length: 32 }),
    photoUrl: varchar("photoUrl", { length: 2048 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => [
    uniqueIndex("telegram_profiles_user_uq").on(table.userId),
    uniqueIndex("telegram_profiles_telegram_id_uq").on(table.telegramId),
    index("telegram_profiles_username_idx").on(table.username)
  ]
);
var telegramAuthExchanges = mysqlTable(
  "telegram_auth_exchanges",
  {
    id: int("id").autoincrement().primaryKey(),
    initDataHash: varchar("initDataHash", { length: 64 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("telegram_auth_exchanges_hash_uq").on(table.initDataHash),
    index("telegram_auth_exchanges_created_idx").on(table.createdAt)
  ]
);
var telegramCustomerSessions = mysqlTable(
  "telegram_customer_sessions",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
    tokenHash: varchar("tokenHash", { length: 64 }).notNull(),
    expiresAt: timestamp("expiresAt").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("telegram_customer_sessions_token_uq").on(table.tokenHash),
    index("telegram_customer_sessions_user_expiry_idx").on(
      table.userId,
      table.expiresAt
    ),
    index("telegram_customer_sessions_expiry_idx").on(table.expiresAt)
  ]
);
var telegramBotUpdates = mysqlTable(
  "telegram_bot_updates",
  {
    id: int("id").autoincrement().primaryKey(),
    updateId: varchar("updateId", { length: 32 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull()
  },
  (table) => [
    uniqueIndex("telegram_bot_updates_update_id_uq").on(table.updateId),
    index("telegram_bot_updates_created_idx").on(table.createdAt)
  ]
);

// server/_core/env.ts
var ENV = {
  get appId() {
    return process.env.MANUS_PROJECT_ID ?? "";
  },
  get cookieSecret() {
    return process.env.MANUS_JWT_SECRET ?? "";
  },
  get databaseUrl() {
    return process.env.DATABASE_URL ?? "";
  },
  get oAuthServerUrl() {
    return process.env.MANUS_OAUTH_API_URL ?? "";
  },
  // Preserve the legacy hint when supplied; otherwise roles remain application data.
  get ownerOpenId() {
    return process.env.OWNER_OPEN_ID ?? "";
  },
  get isProduction() {
    return process.env.NODE_ENV === "production";
  },
  get forgeApiUrl() {
    return process.env.MANUS_API_URL ?? "";
  },
  get forgeApiKey() {
    return process.env.MANUS_API_KEY ?? "";
  }
};

// server/db.ts
var IDLE_TIMEOUT_MS = 24e4;
var CONNECTION_LOST_CODES = /* @__PURE__ */ new Set(["PROTOCOL_CONNECTION_LOST", "ECONNRESET", "EPIPE"]);
function isConnectionLost(error) {
  const code = error?.code;
  return typeof code === "string" && CONNECTION_LOST_CODES.has(code);
}
function isReadStatement(query) {
  const sql3 = typeof query === "string" ? query : query?.sql;
  return typeof sql3 === "string" && /^\s*(select|show)\b/i.test(sql3);
}
function createDb(uri) {
  const pool = mysql.createPool({
    uri,
    connectionLimit: 10,
    // mysql2 closes idle connections only when maxIdle is below connectionLimit.
    maxIdle: 5,
    idleTimeout: IDLE_TIMEOUT_MS
  });
  for (const method of ["query", "execute"]) {
    const run = pool[method].bind(pool);
    const runWithRetry = async (...args) => {
      try {
        return await run(...args);
      } catch (error) {
        if (!isReadStatement(args[0]) || !isConnectionLost(error)) throw error;
        return run(...args);
      }
    };
    Object.assign(pool, { [method]: runWithRetry });
  }
  return drizzle(pool);
}
var _db = null;
async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = createDb(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}
async function upsertUser(user) {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }
  const db = await getDb();
  if (!db) {
    throw new Error("Database is not available");
  }
  try {
    const values = {
      openId: user.openId
    };
    const updateSet = {};
    const textFields = ["name", "email", "loginMethod"];
    const assignNullable = (field) => {
      const value = user[field];
      if (value === void 0) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };
    textFields.forEach(assignNullable);
    if (user.lastSignedIn !== void 0) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== void 0) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = "admin";
      updateSet.role = "admin";
    }
    if (!values.lastSignedIn) {
      values.lastSignedIn = /* @__PURE__ */ new Date();
    }
    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = /* @__PURE__ */ new Date();
    }
    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}
async function getUserByOpenId(openId) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return void 0;
  }
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result.length > 0 ? result[0] : void 0;
}

// server/_core/cookies.ts
function getSessionCookieOptions(_req) {
  return { httpOnly: true, path: "/", sameSite: "none", secure: true };
}

// shared/_core/errors.ts
var HttpError = class extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
    this.name = "HttpError";
  }
};
var ForbiddenError = (msg) => new HttpError(403, msg);

// server/_core/sdk.ts
import axios from "axios";
import { parse as parseCookieHeader } from "cookie";
import { SignJWT, jwtVerify } from "jose";
var isNonEmptyString = (value) => typeof value === "string" && value.length > 0;
var EXCHANGE_TOKEN_PATH = `/webdev.v1.WebDevAuthPublicService/ExchangeToken`;
var GET_USER_INFO_PATH = `/webdev.v1.WebDevAuthPublicService/GetUserInfo`;
var GET_USER_INFO_WITH_JWT_PATH = `/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt`;
var OAuthService = class {
  constructor(client) {
    this.client = client;
    console.log("[OAuth] Initialized with baseURL:", ENV.oAuthServerUrl);
    if (!ENV.oAuthServerUrl) {
      console.error(
        "[OAuth] ERROR: MANUS_OAUTH_API_URL is not configured! Set MANUS_OAUTH_API_URL environment variable."
      );
    }
  }
  decodeState(state) {
    return decodeOAuthState(state).redirectUri;
  }
  async getTokenByCode(code, state) {
    const payload = {
      clientId: ENV.appId,
      grantType: "authorization_code",
      code,
      redirectUri: this.decodeState(state)
    };
    const { data } = await this.client.post(
      EXCHANGE_TOKEN_PATH,
      payload
    );
    return data;
  }
  async getUserInfoByToken(token) {
    const { data } = await this.client.post(
      GET_USER_INFO_PATH,
      {
        accessToken: token.accessToken
      }
    );
    return data;
  }
};
var createOAuthHttpClient = () => axios.create({
  baseURL: ENV.oAuthServerUrl,
  timeout: AXIOS_TIMEOUT_MS
});
var SDKServer = class {
  client;
  oauthService;
  constructor(client = createOAuthHttpClient()) {
    this.client = client;
    this.oauthService = new OAuthService(this.client);
  }
  deriveLoginMethod(platforms, fallback) {
    if (fallback && fallback.length > 0) return fallback;
    if (!Array.isArray(platforms) || platforms.length === 0) return null;
    const set = new Set(
      platforms.filter((p) => typeof p === "string")
    );
    if (set.has("REGISTERED_PLATFORM_EMAIL")) return "email";
    if (set.has("REGISTERED_PLATFORM_GOOGLE")) return "google";
    if (set.has("REGISTERED_PLATFORM_APPLE")) return "apple";
    if (set.has("REGISTERED_PLATFORM_MICROSOFT") || set.has("REGISTERED_PLATFORM_AZURE"))
      return "microsoft";
    if (set.has("REGISTERED_PLATFORM_GITHUB")) return "github";
    const first = Array.from(set)[0];
    return first ? first.toLowerCase() : null;
  }
  /**
   * Exchange OAuth authorization code for access token
   * @example
   * const tokenResponse = await sdk.exchangeCodeForToken(code, state);
   */
  async exchangeCodeForToken(code, state) {
    return this.oauthService.getTokenByCode(code, state);
  }
  /**
   * Get user information using access token
   * @example
   * const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);
   */
  async getUserInfo(accessToken) {
    const data = await this.oauthService.getUserInfoByToken({
      accessToken
    });
    const loginMethod = this.deriveLoginMethod(
      data?.platforms,
      data?.platform ?? data.platform ?? null
    );
    return {
      ...data,
      platform: loginMethod,
      loginMethod
    };
  }
  parseCookies(cookieHeader) {
    if (!cookieHeader) {
      return /* @__PURE__ */ new Map();
    }
    const parsed = parseCookieHeader(cookieHeader);
    return new Map(Object.entries(parsed));
  }
  getSessionSecret() {
    const secret = ENV.cookieSecret;
    if (!secret) throw new Error("MANUS_JWT_SECRET is unavailable");
    return new TextEncoder().encode(secret);
  }
  /**
   * Create a session token for a Manus user openId
   * @example
   * const sessionToken = await sdk.createSessionToken(userInfo.openId);
   */
  async createSessionToken(openId, options = {}) {
    return this.signSession(
      {
        openId,
        appId: ENV.appId,
        name: options.name || ""
      },
      options
    );
  }
  async signSession(payload, options = {}) {
    const issuedAt = Date.now();
    const expiresInMs = options.expiresInMs ?? ONE_YEAR_MS;
    const expirationSeconds = Math.floor((issuedAt + expiresInMs) / 1e3);
    const secretKey = this.getSessionSecret();
    return new SignJWT({
      openId: payload.openId,
      appId: payload.appId,
      name: payload.name
    }).setProtectedHeader({ alg: "HS256", typ: "JWT" }).setIssuedAt(Math.floor(issuedAt / 1e3)).setExpirationTime(expirationSeconds).sign(secretKey);
  }
  async verifySession(cookieValue) {
    if (!cookieValue) {
      console.warn("[Auth] Missing session cookie");
      return null;
    }
    try {
      const secretKey = this.getSessionSecret();
      const { payload } = await jwtVerify(cookieValue, secretKey, {
        algorithms: ["HS256"]
      });
      const { openId, appId, name } = payload;
      if (!isNonEmptyString(openId) || (!isNonEmptyString(appId) || appId !== ENV.appId) || typeof name !== "string") {
        console.warn("[Auth] Session payload missing required fields");
        return null;
      }
      return {
        openId,
        appId,
        name
      };
    } catch (error) {
      console.warn("[Auth] Session verification failed", String(error));
      return null;
    }
  }
  async getUserInfoWithJwt(jwtToken) {
    const payload = {
      jwtToken,
      projectId: ENV.appId
    };
    const { data } = await this.client.post(
      GET_USER_INFO_WITH_JWT_PATH,
      payload
    );
    const loginMethod = this.deriveLoginMethod(
      data?.platforms,
      data?.platform ?? data.platform ?? null
    );
    return {
      ...data,
      platform: loginMethod,
      loginMethod
    };
  }
  async authenticateRequest(req) {
    const cookies = this.parseCookies(req.headers.cookie);
    let sessionToken = cookies.get(COOKIE_NAME);
    if (!sessionToken && req.path.startsWith("/api/scheduled/")) {
      const ticket = cookies.get("app_session_id");
      const identity = await this.verifySession(ticket);
      if (identity?.openId.startsWith(CRON_OPEN_ID_PREFIX)) sessionToken = ticket;
    }
    if (!sessionToken) {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
        sessionToken = authHeader.slice(7);
      }
    }
    const session = await this.verifySession(sessionToken);
    if (!session) {
      throw ForbiddenError("Invalid session cookie");
    }
    if (session.openId.startsWith(CRON_OPEN_ID_PREFIX)) {
      const userInfo = await this.getUserInfoWithJwt(sessionToken ?? "");
      const taskUid = userInfo.taskUid ?? null;
      if (!taskUid) {
        throw ForbiddenError("Cron session missing task_uid");
      }
      return buildCronUser(userInfo);
    }
    const sessionUserId = session.openId;
    const signedInAt = /* @__PURE__ */ new Date();
    let user = await getUserByOpenId(sessionUserId);
    if (!user) {
      try {
        const userInfo = await this.getUserInfoWithJwt(sessionToken ?? "");
        await upsertUser({
          openId: userInfo.openId,
          name: userInfo.name || null,
          email: userInfo.email ?? null,
          loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
          lastSignedIn: signedInAt
        });
        user = await getUserByOpenId(userInfo.openId);
      } catch (error) {
        console.error("[Auth] Failed to sync user from OAuth:", error);
        throw ForbiddenError("Failed to sync user info");
      }
    }
    if (!user) {
      throw ForbiddenError("User not found");
    }
    await upsertUser({
      openId: user.openId,
      lastSignedIn: signedInAt
    });
    return user;
  }
};
var CRON_OPEN_ID_PREFIX = "cron_";
function buildCronUser(userInfo) {
  const now = /* @__PURE__ */ new Date();
  return {
    id: -1,
    openId: userInfo.openId,
    name: userInfo.name || "Manus Scheduled Task",
    email: null,
    loginMethod: null,
    role: "user",
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
    taskUid: userInfo.taskUid ?? void 0,
    isCron: true
  };
}
var sdk = new SDKServer();

// server/_core/oauth.ts
function getQueryParam(req, key) {
  const value = req.query[key];
  return typeof value === "string" ? value : void 0;
}
function registerOAuthRoutes(app2) {
  app2.get("/api/oauth/callback", async (req, res) => {
    const code = getQueryParam(req, "code");
    const state = getQueryParam(req, "state");
    if (!code || !state) {
      res.status(400).json({ error: "code and state are required" });
      return;
    }
    const { nonce } = decodeOAuthState(state);
    const expectedNonce = parseCookieHeader2(req.headers.cookie ?? "")[OAUTH_STATE_COOKIE];
    if (!nonce || nonce !== expectedNonce) {
      res.status(403).json({ error: "invalid oauth state" });
      return;
    }
    res.clearCookie(OAUTH_STATE_COOKIE, { path: "/", secure: true, sameSite: "none" });
    try {
      const tokenResponse = await sdk.exchangeCodeForToken(code, state);
      const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);
      if (!userInfo.openId) {
        res.status(400).json({ error: "openId missing from user info" });
        return;
      }
      await upsertUser({
        openId: userInfo.openId,
        name: userInfo.name || null,
        email: userInfo.email ?? null,
        loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
        lastSignedIn: /* @__PURE__ */ new Date()
      });
      const sessionToken = await sdk.createSessionToken(userInfo.openId, {
        name: userInfo.name || "",
        expiresInMs: ONE_YEAR_MS
      });
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      res.redirect(302, "/");
    } catch (error) {
      console.error("[OAuth] Callback failed", error instanceof Error ? error.message : "unknown error");
      res.status(500).json({ error: "OAuth callback failed" });
    }
  });
}

// server/_core/publicConfig.ts
function publicPlatformConfig(env = process.env) {
  return {
    projectId: env.MANUS_PROJECT_ID ?? "",
    oauthPortalUrl: env.MANUS_OAUTH_PORTAL_URL ?? "",
    apiUrl: env.MANUS_API_URL ?? "",
    apiBrowserKey: env.MANUS_API_BROWSER_KEY ?? "",
    telegramBotUsername: (env.TELEGRAM_BOT_USERNAME ?? "").replace(/^@/, "")
  };
}
function publicPlatformScript(env = process.env) {
  const json2 = JSON.stringify(publicPlatformConfig(env)).replaceAll("<", "\\u003c");
  return `window.__MANUS_CONFIG__=${json2};`;
}

// server/_core/systemRouter.ts
import { z } from "zod";

// server/_core/notification.ts
import { TRPCError } from "@trpc/server";
var TITLE_MAX_LENGTH = 1200;
var CONTENT_MAX_LENGTH = 2e4;
var trimValue = (value) => value.trim();
var isNonEmptyString2 = (value) => typeof value === "string" && value.trim().length > 0;
var buildEndpointUrl = (baseUrl) => {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return new URL(
    "webdevtoken.v1.WebDevService/SendNotification",
    normalizedBase
  ).toString();
};
var validatePayload = (input) => {
  if (!isNonEmptyString2(input.title)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Notification title is required."
    });
  }
  if (!isNonEmptyString2(input.content)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Notification content is required."
    });
  }
  const title = trimValue(input.title);
  const content = trimValue(input.content);
  if (title.length > TITLE_MAX_LENGTH) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Notification title must be at most ${TITLE_MAX_LENGTH} characters.`
    });
  }
  if (content.length > CONTENT_MAX_LENGTH) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Notification content must be at most ${CONTENT_MAX_LENGTH} characters.`
    });
  }
  return { title, content };
};
async function notifyOwner(payload) {
  const { title, content } = validatePayload(payload);
  if (!ENV.forgeApiUrl) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Notification service URL is not configured."
    });
  }
  if (!ENV.forgeApiKey) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Notification service API key is not configured."
    });
  }
  const endpoint = buildEndpointUrl(ENV.forgeApiUrl);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${ENV.forgeApiKey}`,
        "content-type": "application/json",
        "connect-protocol-version": "1"
      },
      body: JSON.stringify({ title, content })
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.warn(
        `[Notification] Failed to notify owner (${response.status} ${response.statusText})${detail ? `: ${detail}` : ""}`
      );
      return false;
    }
    return true;
  } catch (error) {
    console.warn("[Notification] Error calling notification service:", error);
    return false;
  }
}

// server/_core/trpc.ts
import { initTRPC, TRPCError as TRPCError2 } from "@trpc/server";
import superjson from "superjson";
var t = initTRPC.context().create({
  transformer: superjson
});
var router = t.router;
var publicProcedure = t.procedure;
var requireUser = t.middleware(async (opts) => {
  const { ctx, next } = opts;
  if (!ctx.user) {
    throw new TRPCError2({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }
  return next({
    ctx: {
      ...ctx,
      user: ctx.user
    }
  });
});
var protectedProcedure = t.procedure.use(requireUser);
var requireTelegramCustomer = t.middleware(async (opts) => {
  const { ctx, next } = opts;
  if (!ctx.telegramCustomer) {
    throw new TRPCError2({
      code: "UNAUTHORIZED",
      message: "Open the PlayNaija Mini App from Telegram to access your account."
    });
  }
  return next({
    ctx: {
      ...ctx,
      telegramCustomer: ctx.telegramCustomer
    }
  });
});
var customerProcedure = t.procedure.use(requireTelegramCustomer);
var requireLocalCustomer = t.middleware(async (opts) => {
  const { ctx, next } = opts;
  if (!ctx.localCustomer) {
    throw new TRPCError2({
      code: "UNAUTHORIZED",
      message: "Sign in to your PlayNaija customer account to continue."
    });
  }
  return next({ ctx: { ...ctx, localCustomer: ctx.localCustomer } });
});
var localCustomerProcedure = t.procedure.use(requireLocalCustomer);
var adminProcedure = t.procedure.use(
  t.middleware(async (opts) => {
    const { ctx, next } = opts;
    const administrator = ctx.ownerUser ?? ctx.user;
    if (!administrator || administrator.role !== "admin") {
      throw new TRPCError2({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    return next({
      ctx: {
        ...ctx,
        user: administrator
      }
    });
  })
);

// server/_core/systemRouter.ts
var systemRouter = router({
  health: publicProcedure.input(
    z.object({
      timestamp: z.number().min(0, "timestamp cannot be negative")
    })
  ).query(() => ({
    ok: true
  })),
  notifyOwner: adminProcedure.input(
    z.object({
      title: z.string().min(1, "title is required"),
      content: z.string().min(1, "content is required")
    })
  ).mutation(async ({ input }) => {
    const delivered = await notifyOwner(input);
    return {
      success: delivered
    };
  })
});

// server/catalog/index.ts
import { and, asc, eq as eq2, inArray, like, or } from "drizzle-orm";
import { z as z2 } from "zod";
import { TRPCError as TRPCError3 } from "@trpc/server";
function escapeLikePattern(value) {
  return value.replace(/[\\%_]/g, "\\$&");
}
function isCatalogProductAvailable(status, isAvailable) {
  return status === "published" && isAvailable;
}
async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError3({
      code: "INTERNAL_SERVER_ERROR",
      message: "Catalog database is unavailable"
    });
  }
  return db;
}
function logCatalogFailure(operation, error) {
  const candidate = error;
  const rawCode = candidate?.code ?? candidate?.cause?.code;
  const code = typeof rawCode === "string" && /^[A-Z0-9_]{1,64}$/i.test(rawCode) ? rawCode : "UNKNOWN";
  console.error(`[Catalog] ${operation} query failed`, { code });
}
var productSelection = {
  id: products.id,
  title: products.title,
  slug: products.slug,
  shortDescription: products.shortDescription,
  description: products.description,
  priceKobo: products.priceKobo,
  coverImageUrl: products.coverImageUrl,
  categoryName: categories.name,
  version: products.version,
  apkSizeBytes: products.apkSizeBytes,
  androidMinVersion: products.androidMinVersion
};
var catalogRouter = router({
  listCategories: publicProcedure.query(async () => {
    const db = await requireDb();
    try {
      return await db.select({
        id: categories.id,
        name: categories.name,
        slug: categories.slug,
        sortOrder: categories.sortOrder
      }).from(categories).where(eq2(categories.isActive, true)).orderBy(asc(categories.sortOrder), asc(categories.id));
    } catch (error) {
      logCatalogFailure("listCategories", error);
      throw new TRPCError3({ code: "INTERNAL_SERVER_ERROR", message: "Categories are temporarily unavailable." });
    }
  }),
  listProducts: publicProcedure.input(
    z2.object({
      search: z2.string().trim().max(200).optional(),
      categorySlug: z2.string().trim().min(1).max(140).optional()
    })
  ).query(async ({ input }) => {
    const db = await requireDb();
    const conditions = [
      eq2(products.status, "published"),
      eq2(products.isAvailable, true)
    ];
    if (input.categorySlug) {
      conditions.push(
        eq2(categories.slug, input.categorySlug),
        eq2(categories.isActive, true)
      );
    }
    const search = input.search?.trim();
    if (search) {
      const pattern = `%${escapeLikePattern(search)}%`;
      conditions.push(
        or(
          like(products.title, pattern),
          like(products.shortDescription, pattern),
          like(products.description, pattern),
          like(categories.name, pattern)
        )
      );
    }
    let rows;
    try {
      rows = await db.select({ ...productSelection, available: products.isAvailable }).from(products).leftJoin(categories, eq2(products.categoryId, categories.id)).where(and(...conditions)).orderBy(asc(products.title), asc(products.id));
    } catch (error) {
      logCatalogFailure("listProducts", error);
      throw new TRPCError3({ code: "INTERNAL_SERVER_ERROR", message: "Games are temporarily unavailable." });
    }
    return rows.filter(
      (row) => isCatalogProductAvailable("published", row.available)
    );
  }),
  getProductBySlug: publicProcedure.input(z2.object({ slug: z2.string().trim().min(1).max(280) })).query(async ({ input }) => {
    const db = await requireDb();
    const rows = await db.select({ ...productSelection, available: products.isAvailable }).from(products).leftJoin(categories, eq2(products.categoryId, categories.id)).where(
      and(eq2(products.slug, input.slug), eq2(products.status, "published"))
    ).limit(1);
    const row = rows[0];
    if (!row) return null;
    return row;
  }),
  quoteCart: publicProcedure.input(
    z2.object({
      productIds: z2.array(z2.number().int().positive()).max(100).refine(
        (ids) => new Set(ids).size === ids.length,
        "Product IDs must be unique"
      )
    })
  ).query(
    async ({
      input
    }) => {
      if (input.productIds.length === 0)
        return { lines: [], totalKobo: 0, currency: "NGN" };
      const db = await requireDb();
      const rows = await db.select({
        id: products.id,
        title: products.title,
        priceKobo: products.priceKobo,
        coverImageUrl: products.coverImageUrl,
        status: products.status,
        isAvailable: products.isAvailable
      }).from(products).where(
        and(
          inArray(products.id, input.productIds),
          eq2(products.status, "published")
        )
      );
      const byId = new Map(rows.map((row) => [row.id, row]));
      const lines = input.productIds.map((productId) => {
        const product = byId.get(productId);
        if (!product) {
          return {
            productId,
            title: "Unavailable product",
            priceKobo: 0,
            coverImageUrl: null,
            available: false
          };
        }
        return {
          productId,
          title: product.title,
          priceKobo: product.priceKobo,
          coverImageUrl: product.coverImageUrl,
          available: isCatalogProductAvailable(
            product.status,
            product.isAvailable
          )
        };
      });
      return {
        lines,
        totalKobo: lines.reduce(
          (total, line) => total + (line.available ? line.priceKobo : 0),
          0
        ),
        currency: "NGN"
      };
    }
  )
});

// server/admin/index.ts
import { TRPCError as TRPCError4 } from "@trpc/server";
import { and as and2, count, desc, eq as eq3, gte, inArray as inArray2, sql } from "drizzle-orm";
import { z as z3 } from "zod";
async function requireDb2() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError4({
      code: "INTERNAL_SERVER_ERROR",
      message: "The administration database is unavailable"
    });
  }
  return db;
}
async function writeAudit(tx, actorUserId, action, entityType, entityId = null, metadata = null) {
  await tx.insert(auditLogs).values({
    actorUserId,
    action,
    entityType,
    entityId,
    metadata
  });
}
function slugifyCatalogValue(value, maxLength = 280) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, maxLength).replace(/-+$/g, "");
}
function isDuplicateEntry(error) {
  const candidate = error;
  return candidate?.code === "ER_DUP_ENTRY" || candidate?.cause?.code === "ER_DUP_ENTRY";
}
async function assertActiveCategory(db, categoryId) {
  if (categoryId === null) return;
  const rows = await db.select({ id: categories.id, isActive: categories.isActive }).from(categories).where(eq3(categories.id, categoryId)).limit(1);
  if (!rows[0]) {
    throw new TRPCError4({ code: "NOT_FOUND", message: "Category not found" });
  }
  if (!rows[0].isActive) {
    throw new TRPCError4({
      code: "BAD_REQUEST",
      message: "Choose an active category"
    });
  }
}
var categoryFields = z3.object({
  name: z3.string().trim().min(1).max(120),
  description: z3.string().trim().max(4e3).nullable(),
  sortOrder: z3.number().int().min(0).max(1e5),
  isActive: z3.boolean()
});
var draftFields = z3.object({
  title: z3.string().trim().min(1).max(255),
  shortDescription: z3.string().trim().max(500).nullable(),
  description: z3.string().trim().max(2e4).nullable(),
  categoryId: z3.number().int().positive().nullable(),
  /** Admin-entered integer kobo; customer prices are rendered in Naira. */
  priceKobo: z3.number().int().min(0).max(2147483647),
  coverImageUrl: z3.string().trim().max(2048).url().refine((value) => value.startsWith("https://"), "Cover images must use HTTPS").nullable(),
  version: z3.string().trim().max(64).nullable(),
  apkSizeBytes: z3.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
  androidMinVersion: z3.string().trim().max(64).nullable()
});
var categorySortSchema = z3.array(
  z3.object({
    id: z3.number().int().positive(),
    sortOrder: z3.number().int().min(0)
  })
).min(1).max(200).refine((items) => new Set(items.map((item) => item.id)).size === items.length);
var adminRouter = router({
  summary: adminProcedure.query(async () => {
    const db = await requireDb2();
    const startOfUtcDay = /* @__PURE__ */ new Date();
    startOfUtcDay.setUTCHours(0, 0, 0, 0);
    const [
      productTotals,
      categoryTotals,
      customerTotals,
      orderTotals,
      revenueTotals,
      todayRevenue
    ] = await Promise.all([
      db.select({ total: count() }).from(products),
      db.select({ total: count() }).from(categories),
      db.select({ total: count() }).from(telegramProfiles),
      db.select({
        total: count(),
        pending: sql`COALESCE(SUM(${orders.paymentStatus} = 'pending'), 0)`,
        successful: sql`COALESCE(SUM(${orders.paymentStatus} = 'successful'), 0)`,
        failed: sql`COALESCE(SUM(${orders.paymentStatus} = 'failed'), 0)`
      }).from(orders),
      db.select({ kobo: sql`COALESCE(SUM(${orders.totalKobo}), 0)` }).from(orders).where(eq3(orders.status, "paid")),
      db.select({ kobo: sql`COALESCE(SUM(${orders.totalKobo}), 0)` }).from(orders).where(
        and2(
          eq3(orders.status, "paid"),
          gte(orders.paymentConfirmedAt, startOfUtcDay)
        )
      )
    ]);
    const [productsByStatus, recentOrders, bestSellers] = await Promise.all([
      db.select({ status: products.status, total: count() }).from(products).groupBy(products.status),
      db.select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        status: orders.status,
        paymentStatus: orders.paymentStatus,
        deliveryStatus: orders.deliveryStatus,
        totalKobo: orders.totalKobo,
        createdAt: orders.createdAt,
        customerName: users.name,
        telegramId: telegramProfiles.telegramId
      }).from(orders).innerJoin(users, eq3(orders.userId, users.id)).leftJoin(telegramProfiles, eq3(telegramProfiles.userId, users.id)).orderBy(desc(orders.createdAt)).limit(8),
      db.select({
        productId: orderItems.productId,
        title: orderItems.productTitle,
        units: sql`CAST(COALESCE(SUM(${orderItems.quantity}), 0) AS CHAR)`,
        revenueKobo: sql`CAST(COALESCE(SUM(${orderItems.unitPriceKobo} * ${orderItems.quantity}), 0) AS CHAR)`
      }).from(orderItems).innerJoin(orders, eq3(orderItems.orderId, orders.id)).where(eq3(orders.status, "paid")).groupBy(orderItems.productId, orderItems.productTitle).orderBy(desc(sql`SUM(${orderItems.quantity})`)).limit(5)
    ]);
    const publishedProducts = productsByStatus.find((row) => row.status === "published")?.total ?? 0;
    return {
      totalRevenueKobo: Number(revenueTotals[0]?.kobo ?? 0),
      todayRevenueKobo: Number(todayRevenue[0]?.kobo ?? 0),
      totalOrders: Number(orderTotals[0]?.total ?? 0),
      successfulPayments: Number(orderTotals[0]?.successful ?? 0),
      pendingPayments: Number(orderTotals[0]?.pending ?? 0),
      failedPayments: Number(orderTotals[0]?.failed ?? 0),
      totalCustomers: Number(customerTotals[0]?.total ?? 0),
      totalGames: Number(productTotals[0]?.total ?? 0),
      publishedGames: Number(publishedProducts),
      totalCategories: Number(categoryTotals[0]?.total ?? 0),
      recentOrders,
      bestSellers: bestSellers.map((row) => ({
        productId: row.productId,
        title: row.title,
        units: Number(row.units ?? 0),
        revenueKobo: Number(row.revenueKobo ?? 0)
      }))
    };
  }),
  listCategories: adminProcedure.query(async () => {
    const db = await requireDb2();
    return db.select().from(categories).orderBy(categories.sortOrder, categories.id);
  }),
  createCategory: adminProcedure.input(categoryFields).mutation(async ({ input, ctx }) => {
    const db = await requireDb2();
    const slug = slugifyCatalogValue(input.name, 140);
    if (!slug) {
      throw new TRPCError4({
        code: "BAD_REQUEST",
        message: "Category name needs at least one letter or number"
      });
    }
    try {
      await db.transaction(async (tx) => {
        await tx.insert(categories).values({ ...input, slug });
        await writeAudit(tx, ctx.user.id, "category.created", "category", slug, {
          name: input.name
        });
      });
    } catch (error) {
      if (isDuplicateEntry(error)) {
        throw new TRPCError4({
          code: "CONFLICT",
          message: "A category with this name already exists"
        });
      }
      throw error;
    }
    return { success: true };
  }),
  updateCategory: adminProcedure.input(z3.object({ id: z3.number().int().positive(), ...categoryFields.shape })).mutation(async ({ input, ctx }) => {
    const db = await requireDb2();
    const slug = slugifyCatalogValue(input.name, 140);
    if (!slug) {
      throw new TRPCError4({
        code: "BAD_REQUEST",
        message: "Category name needs at least one letter or number"
      });
    }
    try {
      await db.transaction(async (tx) => {
        const existing = await tx.select({ id: categories.id }).from(categories).where(eq3(categories.id, input.id)).limit(1);
        if (!existing[0]) {
          throw new TRPCError4({ code: "NOT_FOUND", message: "Category not found" });
        }
        await tx.update(categories).set({
          name: input.name,
          slug,
          description: input.description,
          sortOrder: input.sortOrder,
          isActive: input.isActive
        }).where(eq3(categories.id, input.id));
        await writeAudit(
          tx,
          ctx.user.id,
          "category.updated",
          "category",
          String(input.id),
          { name: input.name, isActive: input.isActive, sortOrder: input.sortOrder }
        );
      });
    } catch (error) {
      if (isDuplicateEntry(error)) {
        throw new TRPCError4({
          code: "CONFLICT",
          message: "A category with this name already exists"
        });
      }
      throw error;
    }
    return { success: true };
  }),
  reorderCategories: adminProcedure.input(categorySortSchema).mutation(async ({ input, ctx }) => {
    const db = await requireDb2();
    await db.transaction(async (tx) => {
      const requestedIds = input.map((item) => item.id);
      const existing = await tx.select({ id: categories.id }).from(categories).where(inArray2(categories.id, requestedIds));
      if (existing.length !== requestedIds.length) {
        throw new TRPCError4({ code: "NOT_FOUND", message: "One or more categories no longer exist" });
      }
      for (const item of input) {
        await tx.update(categories).set({ sortOrder: item.sortOrder }).where(eq3(categories.id, item.id));
      }
      await writeAudit(tx, ctx.user.id, "category.reordered", "category", null, {
        categoryIds: requestedIds
      });
    });
    return { success: true };
  }),
  deleteCategory: adminProcedure.input(z3.object({ id: z3.number().int().positive() })).mutation(async ({ input, ctx }) => {
    const db = await requireDb2();
    await db.transaction(async (tx) => {
      const assigned = await tx.select({ id: products.id }).from(products).where(eq3(products.categoryId, input.id)).limit(1);
      if (assigned.length > 0) {
        throw new TRPCError4({
          code: "CONFLICT",
          message: "This category still has products. Reassign or archive those records first."
        });
      }
      const existing = await tx.select({ id: categories.id, name: categories.name }).from(categories).where(eq3(categories.id, input.id)).limit(1);
      if (!existing[0]) {
        throw new TRPCError4({ code: "NOT_FOUND", message: "Category not found" });
      }
      await tx.delete(categories).where(eq3(categories.id, input.id));
      await writeAudit(
        tx,
        ctx.user.id,
        "category.deleted",
        "category",
        String(input.id),
        { name: existing[0].name }
      );
    });
    return { success: true };
  }),
  listProducts: adminProcedure.query(async () => {
    const db = await requireDb2();
    return db.select({
      id: products.id,
      title: products.title,
      slug: products.slug,
      shortDescription: products.shortDescription,
      description: products.description,
      priceKobo: products.priceKobo,
      coverImageUrl: products.coverImageUrl,
      categoryId: products.categoryId,
      categoryName: categories.name,
      version: products.version,
      apkSizeBytes: products.apkSizeBytes,
      androidMinVersion: products.androidMinVersion,
      status: products.status,
      isAvailable: products.isAvailable,
      updatedAt: products.updatedAt
    }).from(products).leftJoin(categories, eq3(products.categoryId, categories.id)).orderBy(desc(products.updatedAt), desc(products.id));
  }),
  createDraft: adminProcedure.input(draftFields).mutation(async ({ input, ctx }) => {
    const db = await requireDb2();
    const slug = slugifyCatalogValue(input.title);
    if (!slug) {
      throw new TRPCError4({
        code: "BAD_REQUEST",
        message: "Game title needs at least one letter or number"
      });
    }
    await assertActiveCategory(db, input.categoryId);
    try {
      await db.transaction(async (tx) => {
        await tx.insert(products).values({
          ...input,
          slug,
          status: "draft",
          isAvailable: false,
          currency: "NGN"
        });
        await writeAudit(tx, ctx.user.id, "product.draft_created", "product", slug, {
          title: input.title
        });
      });
    } catch (error) {
      if (isDuplicateEntry(error)) {
        throw new TRPCError4({
          code: "CONFLICT",
          message: "A game with this title already exists"
        });
      }
      throw error;
    }
    return { success: true };
  }),
  updateDraft: adminProcedure.input(z3.object({ id: z3.number().int().positive(), ...draftFields.shape })).mutation(async ({ input, ctx }) => {
    const db = await requireDb2();
    const slug = slugifyCatalogValue(input.title);
    if (!slug) {
      throw new TRPCError4({
        code: "BAD_REQUEST",
        message: "Game title needs at least one letter or number"
      });
    }
    await assertActiveCategory(db, input.categoryId);
    try {
      await db.transaction(async (tx) => {
        const existing = await tx.select({ status: products.status }).from(products).where(eq3(products.id, input.id)).limit(1);
        if (!existing[0]) {
          throw new TRPCError4({ code: "NOT_FOUND", message: "Game listing not found" });
        }
        if (existing[0].status !== "draft") {
          throw new TRPCError4({
            code: "CONFLICT",
            message: "Only draft listings can be edited in this setup. Publishing and live-listing changes require the verified APK workflow."
          });
        }
        const { id, ...fields } = input;
        await tx.update(products).set({ ...fields, slug }).where(eq3(products.id, id));
        await writeAudit(
          tx,
          ctx.user.id,
          "product.draft_updated",
          "product",
          String(input.id),
          { title: input.title }
        );
      });
    } catch (error) {
      if (isDuplicateEntry(error)) {
        throw new TRPCError4({
          code: "CONFLICT",
          message: "A game with this title already exists"
        });
      }
      throw error;
    }
    return { success: true };
  }),
  archiveProduct: adminProcedure.input(z3.object({ id: z3.number().int().positive() })).mutation(async ({ input, ctx }) => {
    const db = await requireDb2();
    await db.transaction(async (tx) => {
      const existing = await tx.select({ title: products.title }).from(products).where(eq3(products.id, input.id)).limit(1);
      if (!existing[0]) {
        throw new TRPCError4({ code: "NOT_FOUND", message: "Game listing not found" });
      }
      await tx.update(products).set({ status: "archived", isAvailable: false }).where(eq3(products.id, input.id));
      await writeAudit(
        tx,
        ctx.user.id,
        "product.archived",
        "product",
        String(input.id),
        { title: existing[0].title }
      );
    });
    return { success: true };
  })
});

// server/telegram/index.ts
import { createHash as createHash3, randomBytes } from "node:crypto";
import { TRPCError as TRPCError5 } from "@trpc/server";
import { and as and3, eq as eq4, gt, lt } from "drizzle-orm";
import { z as z4 } from "zod";

// server/telegram/session.ts
import { createHash } from "node:crypto";
var TELEGRAM_SESSION_COOKIE = "__Host-playnaija-telegram-session";
function readTelegramSessionCookie(header) {
  if (!header) return null;
  const prefix = `${TELEGRAM_SESSION_COOKIE}=`;
  const entry = header.split(";").map((value) => value.trim()).find((value) => value.startsWith(prefix));
  if (!entry) return null;
  const token = entry.slice(prefix.length);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}
function hashTelegramSessionToken(token) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

// server/telegram/validation.ts
import { createHash as createHash2, createHmac, timingSafeEqual } from "node:crypto";
var DEFAULT_MAX_AGE_SECONDS = 5 * 60;
var ALLOWED_CLOCK_SKEW_SECONDS = 60;
var MAX_INIT_DATA_LENGTH = 8192;
function verifyTelegramInitData(initData, botToken2, options = {}) {
  if (typeof initData !== "string" || initData.length === 0 || initData.length > MAX_INIT_DATA_LENGTH || typeof botToken2 !== "string" || botToken2.length === 0) {
    return null;
  }
  let params;
  try {
    params = new URLSearchParams(initData);
  } catch {
    return null;
  }
  const seen = /* @__PURE__ */ new Set();
  for (const key of params.keys()) {
    if (seen.has(key)) return null;
    seen.add(key);
  }
  const suppliedHash = params.get("hash");
  if (!suppliedHash || !/^[a-f0-9]{64}$/i.test(suppliedHash)) return null;
  const dataCheckString = Array.from(params.entries()).filter(([key]) => key !== "hash").sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => `${key}=${value}`).join("\n");
  const secretKey = createHmac("sha256", "WebAppData").update(botToken2, "utf8").digest();
  const expectedHash = createHmac("sha256", secretKey).update(dataCheckString, "utf8").digest();
  const receivedHash = Buffer.from(suppliedHash, "hex");
  if (receivedHash.length !== expectedHash.length || !timingSafeEqual(expectedHash, receivedHash)) {
    return null;
  }
  const authDateText = params.get("auth_date");
  if (!authDateText || !/^\d{1,12}$/.test(authDateText)) return null;
  const authDate = Number(authDateText);
  if (!Number.isSafeInteger(authDate)) return null;
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1e3);
  const maxAgeSeconds = options.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;
  if (!Number.isSafeInteger(nowSeconds) || !Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds <= 0) {
    return null;
  }
  const ageSeconds = nowSeconds - authDate;
  if (ageSeconds > maxAgeSeconds || ageSeconds < -ALLOWED_CLOCK_SKEW_SECONDS) {
    return null;
  }
  const userText = params.get("user");
  if (!userText || userText.length > 4096) return null;
  let parsedUser;
  try {
    parsedUser = JSON.parse(userText);
  } catch {
    return null;
  }
  if (!parsedUser || typeof parsedUser !== "object") return null;
  const rawUser = parsedUser;
  if (typeof rawUser.id !== "number" || !Number.isSafeInteger(rawUser.id) || rawUser.id <= 0) {
    return null;
  }
  const boundedText = (value, maxLength) => typeof value === "string" && value.trim().length > 0 && value.length <= maxLength ? value.trim() : null;
  const firstName = boundedText(rawUser.first_name, 128);
  if (!firstName) return null;
  return {
    hash: suppliedHash.toLowerCase(),
    authDate,
    user: {
      id: String(rawUser.id),
      username: boundedText(rawUser.username, 64),
      firstName,
      lastName: boundedText(rawUser.last_name, 128),
      languageCode: boundedText(rawUser.language_code, 32),
      photoUrl: boundedText(rawUser.photo_url, 2048)
    }
  };
}
function verifyTelegramLoginWidget(payload, botToken2, options = {}) {
  if (!payload || typeof payload !== "object" || !botToken2) return null;
  const data = payload;
  const allowed = /* @__PURE__ */ new Set(["id", "first_name", "last_name", "username", "photo_url", "auth_date", "hash"]);
  if (Object.keys(data).some((key) => !allowed.has(key))) return null;
  if (typeof data.id !== "number" || !Number.isSafeInteger(data.id) || data.id <= 0 || typeof data.first_name !== "string" || data.first_name.trim().length === 0 || data.first_name.length > 128 || typeof data.auth_date !== "number" || !Number.isSafeInteger(data.auth_date) || typeof data.hash !== "string" || !/^[a-f0-9]{64}$/i.test(data.hash)) return null;
  for (const key of ["last_name", "username", "photo_url"]) {
    const value = data[key];
    if (value !== void 0 && (typeof value !== "string" || value.length > (key === "photo_url" ? 2048 : 128))) return null;
  }
  const fields = Object.entries(data).filter(([key]) => key !== "hash").map(([key, value]) => `${key}=${String(value)}`).sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  const secretKey = createHash2("sha256").update(botToken2, "utf8").digest();
  const expectedHash = createHmac("sha256", secretKey).update(fields.join("\n"), "utf8").digest();
  const suppliedHash = Buffer.from(data.hash, "hex");
  if (suppliedHash.length !== expectedHash.length || !timingSafeEqual(expectedHash, suppliedHash)) return null;
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1e3);
  const maxAgeSeconds = options.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;
  if (!Number.isSafeInteger(nowSeconds) || !Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds <= 0) return null;
  const age = nowSeconds - data.auth_date;
  if (age > maxAgeSeconds || age < -ALLOWED_CLOCK_SKEW_SECONDS) return null;
  return {
    hash: data.hash.toLowerCase(),
    authDate: data.auth_date,
    user: {
      id: String(data.id),
      username: typeof data.username === "string" && data.username.trim() ? data.username.trim() : null,
      firstName: data.first_name.trim(),
      lastName: typeof data.last_name === "string" && data.last_name.trim() ? data.last_name.trim() : null,
      languageCode: null,
      photoUrl: typeof data.photo_url === "string" && data.photo_url.trim() ? data.photo_url.trim() : null
    }
  };
}

// server/telegram/index.ts
var SESSION_LIFETIME_MS = 8 * 60 * 60 * 1e3;
var EXCHANGE_REPLAY_WINDOW_MS = 10 * 60 * 1e3;
function setSessionCookie(res, token) {
  res.cookie(TELEGRAM_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/",
    maxAge: SESSION_LIFETIME_MS
  });
}
function clearSessionCookie(res) {
  res.clearCookie(TELEGRAM_SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/"
  });
}
function isDuplicateEntry2(error) {
  const candidate = error;
  return candidate?.code === "ER_DUP_ENTRY" || candidate?.cause?.code === "ER_DUP_ENTRY";
}
async function requireDb3() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError5({
      code: "INTERNAL_SERVER_ERROR",
      message: "Account storage is unavailable"
    });
  }
  return db;
}
var telegramRouter = router({
  /** Exchange fresh signed Telegram launch data for a server-side session. */
  exchangeSession: publicProcedure.input(z4.object({ initData: z4.string().min(1).max(8192) })).mutation(async ({ input, ctx }) => {
    const botToken2 = process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken2) {
      throw new TRPCError5({
        code: "PRECONDITION_FAILED",
        message: "Telegram sign-in is not configured by the store owner yet."
      });
    }
    const verified = verifyTelegramInitData(input.initData, botToken2);
    if (!verified) {
      throw new TRPCError5({
        code: "UNAUTHORIZED",
        message: "Telegram launch data could not be verified. Reopen the Mini App from Telegram."
      });
    }
    const db = await requireDb3();
    const token = randomBytes(32).toString("base64url");
    const tokenHash = hashTelegramSessionToken(token);
    const initDataHash = createHash3("sha256").update(verified.hash, "utf8").digest("hex");
    const now = /* @__PURE__ */ new Date();
    const expiresAt = new Date(now.getTime() + SESSION_LIFETIME_MS);
    const openId = `telegram:${verified.user.id}`;
    const displayName = [verified.user.firstName, verified.user.lastName].filter(Boolean).join(" ");
    try {
      await db.transaction(async (tx) => {
        await tx.delete(telegramAuthExchanges).where(
          lt(
            telegramAuthExchanges.createdAt,
            new Date(now.getTime() - EXCHANGE_REPLAY_WINDOW_MS)
          )
        );
        await tx.delete(telegramCustomerSessions).where(lt(telegramCustomerSessions.expiresAt, now));
        await tx.insert(telegramAuthExchanges).values({ initDataHash });
        await tx.insert(users).values({
          openId,
          name: displayName,
          loginMethod: "telegram",
          lastSignedIn: now
        }).onDuplicateKeyUpdate({
          set: {
            name: displayName,
            loginMethod: "telegram",
            lastSignedIn: now
          }
        });
        const userRows = await tx.select({ id: users.id }).from(users).where(eq4(users.openId, openId)).limit(1);
        const userId = userRows[0]?.id;
        if (!userId) throw new Error("Telegram user record was not created");
        await tx.insert(telegramProfiles).values({
          userId,
          telegramId: verified.user.id,
          username: verified.user.username,
          firstName: verified.user.firstName,
          lastName: verified.user.lastName,
          languageCode: verified.user.languageCode,
          photoUrl: verified.user.photoUrl
        }).onDuplicateKeyUpdate({
          set: {
            username: verified.user.username,
            firstName: verified.user.firstName,
            lastName: verified.user.lastName,
            languageCode: verified.user.languageCode,
            photoUrl: verified.user.photoUrl
          }
        });
        await tx.insert(telegramCustomerSessions).values({
          userId,
          tokenHash,
          expiresAt
        });
      });
    } catch (error) {
      if (isDuplicateEntry2(error)) {
        throw new TRPCError5({
          code: "CONFLICT",
          message: "This Telegram launch has already been used. Reopen the Mini App to sign in again."
        });
      }
      throw error;
    }
    setSessionCookie(ctx.res, token);
    return { success: true, expiresAt };
  }),
  me: publicProcedure.input(z4.object({ initData: z4.string().min(1).max(8192) })).query(async ({ input, ctx }) => {
    const botToken2 = process.env.TELEGRAM_BOT_TOKEN;
    const verified = botToken2 ? verifyTelegramInitData(input.initData, botToken2) : null;
    const token = readTelegramSessionCookie(ctx.req.headers.cookie);
    if (!verified || !token) {
      throw new TRPCError5({
        code: "UNAUTHORIZED",
        message: "Open the PlayNaija Mini App from Telegram to access your account."
      });
    }
    const db = await requireDb3();
    const now = /* @__PURE__ */ new Date();
    const rows = await db.select({
      telegramId: telegramProfiles.telegramId,
      username: telegramProfiles.username,
      firstName: telegramProfiles.firstName,
      lastName: telegramProfiles.lastName,
      languageCode: telegramProfiles.languageCode,
      photoUrl: telegramProfiles.photoUrl,
      registeredAt: users.createdAt
    }).from(telegramCustomerSessions).innerJoin(telegramProfiles, eq4(telegramCustomerSessions.userId, telegramProfiles.userId)).innerJoin(users, eq4(telegramProfiles.userId, users.id)).where(
      and3(
        eq4(telegramCustomerSessions.tokenHash, hashTelegramSessionToken(token)),
        gt(telegramCustomerSessions.expiresAt, now)
      )
    ).limit(1);
    const profile = rows[0];
    if (!profile || profile.telegramId !== verified.user.id) {
      throw new TRPCError5({
        code: "UNAUTHORIZED",
        message: "This Telegram session belongs to a different account."
      });
    }
    return {
      ...profile,
      displayName: [profile.firstName, profile.lastName].filter(Boolean).join(" ")
    };
  }),
  logout: customerProcedure.mutation(async ({ ctx }) => {
    const token = readTelegramSessionCookie(ctx.req.headers.cookie);
    if (token) {
      const db = await requireDb3();
      await db.delete(telegramCustomerSessions).where(
        and3(
          eq4(telegramCustomerSessions.userId, ctx.telegramCustomer.id),
          eq4(telegramCustomerSessions.tokenHash, hashTelegramSessionToken(token))
        )
      );
    }
    clearSessionCookie(ctx.res);
    return { success: true };
  })
});

// server/auth/router.ts
import { createHash as createHash5 } from "node:crypto";
import { and as and4, eq as eq5, isNull, sql as sql2 } from "drizzle-orm";
import { TRPCError as TRPCError6 } from "@trpc/server";
import { z as z5 } from "zod";

// server/auth/security.ts
import {
  createHash as createHash4,
  randomBytes as randomBytes2,
  scrypt as scryptCallback,
  timingSafeEqual as timingSafeEqual2
} from "node:crypto";
var SCRYPT_COST = 16384;
var SCRYPT_BLOCK_SIZE = 8;
var SCRYPT_PARALLEL = 1;
var KEY_LENGTH = 64;
var MAX_MEMORY = 64 * 1024 * 1024;
function deriveKey(password, salt) {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      KEY_LENGTH,
      {
        N: SCRYPT_COST,
        r: SCRYPT_BLOCK_SIZE,
        p: SCRYPT_PARALLEL,
        maxmem: MAX_MEMORY
      },
      (error, derivedKey) => {
        if (error) reject(error);
        else resolve(derivedKey);
      }
    );
  });
}
var MIN_PASSWORD_LENGTH = 12;
var MAX_PASSWORD_LENGTH = 256;
function validatePassword(password) {
  return typeof password === "string" && password.length >= MIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH;
}
async function hashPassword(password) {
  if (!validatePassword(password)) {
    throw new Error(`Password must be ${MIN_PASSWORD_LENGTH}\u2013${MAX_PASSWORD_LENGTH} characters`);
  }
  const salt = randomBytes2(16);
  const derived = await deriveKey(password, salt);
  return ["scrypt", SCRYPT_COST, SCRYPT_BLOCK_SIZE, SCRYPT_PARALLEL, salt.toString("hex"), derived.toString("hex")].join("$");
}
async function verifyPassword(password, encodedHash) {
  if (typeof password !== "string" || password.length === 0 || password.length > MAX_PASSWORD_LENGTH || typeof encodedHash !== "string") {
    return false;
  }
  const parts = encodedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [cost, blockSize, parallel] = parts.slice(1, 4).map(Number);
  const saltHex = parts[4];
  const digestHex = parts[5];
  if (cost !== SCRYPT_COST || blockSize !== SCRYPT_BLOCK_SIZE || parallel !== SCRYPT_PARALLEL || !/^[0-9a-f]{32}$/i.test(saltHex) || !/^[0-9a-f]{128}$/i.test(digestHex)) {
    return false;
  }
  const expected = Buffer.from(digestHex, "hex");
  const actual = await deriveKey(password, Buffer.from(saltHex, "hex"));
  return actual.length === expected.length && timingSafeEqual2(actual, expected);
}
function createOpaqueSessionToken() {
  return randomBytes2(32).toString("base64url");
}
function hashSessionToken(token) {
  return createHash4("sha256").update(token, "utf8").digest("hex");
}

// server/auth/session.ts
var WEB_SESSION_COOKIE = "__Host-playnaija-session";
function readWebSessionCookie(header) {
  if (!header) return null;
  const prefix = `${WEB_SESSION_COOKIE}=`;
  const entry = header.split(";").map((value) => value.trim()).find((value) => value.startsWith(prefix));
  if (!entry) return null;
  const token = entry.slice(prefix.length);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

// server/auth/router.ts
var OWNER_TELEGRAM_ID = process.env.OWNER_TELEGRAM_ID ?? "8584486823";
var OWNER_OPEN_ID = `telegram:${OWNER_TELEGRAM_ID}`;
var CUSTOMER_SESSION_MS = 30 * 24 * 60 * 60 * 1e3;
var OWNER_SESSION_MS = 6 * 60 * 60 * 1e3;
var RATE_WINDOW_MS = 15 * 60 * 1e3;
var RATE_LOCK_MS = 15 * 60 * 1e3;
var RATE_LIMIT = 8;
async function requireDb4() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError6({ code: "PRECONDITION_FAILED", message: "Account services are not configured." });
  }
  return db;
}
function rateKey(kind, subject, ip) {
  return createHash5("sha256").update(`${kind}\0${subject.toLowerCase()}\0${ip ?? "unknown"}`, "utf8").digest("hex");
}
function getRequestIp(req) {
  return req.ip?.slice(0, 128);
}
async function assertNotRateLimited(db, keyHash) {
  const rows = await db.select({ lockedUntil: loginRateLimits.lockedUntil, windowStartedAt: loginRateLimits.windowStartedAt, failureCount: loginRateLimits.failureCount }).from(loginRateLimits).where(eq5(loginRateLimits.keyHash, keyHash)).limit(1);
  const row = rows[0];
  if (!row) return;
  const now = Date.now();
  if (row.lockedUntil && row.lockedUntil.getTime() > now) {
    throw new TRPCError6({ code: "TOO_MANY_REQUESTS", message: "Too many unsuccessful sign-in attempts. Try again later." });
  }
  if (now - row.windowStartedAt.getTime() < RATE_WINDOW_MS && row.failureCount >= RATE_LIMIT) {
    throw new TRPCError6({ code: "TOO_MANY_REQUESTS", message: "Too many unsuccessful sign-in attempts. Try again later." });
  }
}
async function recordFailure(db, keyHash) {
  const now = /* @__PURE__ */ new Date();
  const windowStart = new Date(now.getTime() - RATE_WINDOW_MS);
  const lockedUntil = new Date(now.getTime() + RATE_LOCK_MS);
  await db.insert(loginRateLimits).values({ keyHash, failureCount: 1, windowStartedAt: now }).onDuplicateKeyUpdate({
    set: {
      failureCount: sql2`IF(${loginRateLimits.windowStartedAt} < ${windowStart}, 1, ${loginRateLimits.failureCount} + 1)`,
      windowStartedAt: sql2`IF(${loginRateLimits.windowStartedAt} < ${windowStart}, ${now}, ${loginRateLimits.windowStartedAt})`,
      lockedUntil: sql2`IF(${loginRateLimits.windowStartedAt} < ${windowStart}, NULL, IF(${loginRateLimits.failureCount} + 1 >= ${RATE_LIMIT}, ${lockedUntil}, ${loginRateLimits.lockedUntil}))`
    }
  });
}
async function clearFailures(db, keyHash) {
  await db.update(loginRateLimits).set({ failureCount: 0, lockedUntil: null }).where(eq5(loginRateLimits.keyHash, keyHash));
}
function setSessionCookie2(res, token, maxAge) {
  res.cookie(WEB_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/",
    maxAge
  });
}
function clearSessionCookie2(res) {
  res.clearCookie(WEB_SESSION_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: "/"
  });
}
function duplicateEntry(error) {
  const candidate = error;
  return candidate?.code === "ER_DUP_ENTRY" || candidate?.cause?.code === "ER_DUP_ENTRY";
}
async function createSession(db, userId, sessionType, ctx) {
  const token = createOpaqueSessionToken();
  const maxAge = sessionType === "owner" ? OWNER_SESSION_MS : CUSTOMER_SESSION_MS;
  const expiresAt = new Date(Date.now() + maxAge);
  await db.insert(webSessions).values({
    userId,
    sessionType,
    tokenHash: hashSessionToken(token),
    expiresAt
  });
  setSessionCookie2(ctx.res, token, maxAge);
  return { success: true, expiresAt };
}
var emailSchema = z5.string().trim().email().max(320).transform((value) => value.toLowerCase());
var passwordSchema = z5.string().refine(validatePassword, "Password must be 12\u2013256 characters.");
var independentAuthRouter = router({
  register: publicProcedure.input(z5.object({
    name: z5.string().trim().min(1).max(160),
    email: emailSchema,
    password: passwordSchema
  })).mutation(async ({ input, ctx }) => {
    const db = await requireDb4();
    const passwordHash = await hashPassword(input.password);
    const openId = `local:${createHash5("sha256").update(input.email).digest("hex").slice(0, 58)}`;
    try {
      return await db.transaction(async (tx) => {
        await tx.insert(users).values({
          openId,
          name: input.name,
          email: input.email,
          loginMethod: "email_password",
          role: "user"
        });
        const rows = await tx.select({ id: users.id }).from(users).where(eq5(users.openId, openId)).limit(1);
        const userId = rows[0]?.id;
        if (!userId) throw new Error("Customer account creation failed");
        await tx.insert(localCredentials).values({ userId, email: input.email, passwordHash });
        const token = createOpaqueSessionToken();
        const expiresAt = new Date(Date.now() + CUSTOMER_SESSION_MS);
        await tx.insert(webSessions).values({
          userId,
          sessionType: "customer",
          tokenHash: hashSessionToken(token),
          expiresAt
        });
        setSessionCookie2(ctx.res, token, CUSTOMER_SESSION_MS);
        return { success: true, expiresAt };
      });
    } catch (error) {
      if (duplicateEntry(error)) {
        throw new TRPCError6({ code: "CONFLICT", message: "An account with this email already exists." });
      }
      throw error;
    }
  }),
  login: publicProcedure.input(z5.object({ email: emailSchema, password: z5.string().min(1).max(256) })).mutation(async ({ input, ctx }) => {
    const db = await requireDb4();
    const keyHash = rateKey("customer", input.email, getRequestIp(ctx.req));
    await assertNotRateLimited(db, keyHash);
    const rows = await db.select({ user: users, credential: localCredentials }).from(localCredentials).innerJoin(users, eq5(localCredentials.userId, users.id)).where(eq5(localCredentials.email, input.email)).limit(1);
    const row = rows[0];
    const valid = row ? await verifyPassword(input.password, row.credential.passwordHash) : false;
    if (!row || !valid || row.user.role !== "user") {
      await recordFailure(db, keyHash);
      throw new TRPCError6({ code: "UNAUTHORIZED", message: "Email or password is incorrect." });
    }
    await clearFailures(db, keyHash);
    await db.update(users).set({ lastSignedIn: /* @__PURE__ */ new Date() }).where(eq5(users.id, row.user.id));
    await db.update(webSessions).set({ revokedAt: /* @__PURE__ */ new Date() }).where(and4(
      eq5(webSessions.userId, row.user.id),
      eq5(webSessions.sessionType, "customer"),
      isNull(webSessions.revokedAt)
    ));
    return createSession(db, row.user.id, "customer", ctx);
  }),
  ownerLogin: publicProcedure.input(z5.object({
    telegramId: z5.string().regex(/^\d{5,20}$/),
    initData: z5.string().min(1).max(8192).optional(),
    authData: z5.object({
      id: z5.number().int().positive(),
      first_name: z5.string().min(1).max(128),
      last_name: z5.string().max(128).optional(),
      username: z5.string().max(128).optional(),
      photo_url: z5.string().max(2048).optional(),
      auth_date: z5.number().int().positive(),
      hash: z5.string().regex(/^[a-f0-9]{64}$/i)
    }).strict().optional(),
    password: z5.string().min(1).max(256)
  }).refine((value) => Boolean(value.initData || value.authData), "Telegram verification data is required.")).mutation(async ({ input, ctx }) => {
    const db = await requireDb4();
    const keyHash = rateKey("owner", OWNER_TELEGRAM_ID, getRequestIp(ctx.req));
    await assertNotRateLimited(db, keyHash);
    const botToken2 = process.env.TELEGRAM_BOT_TOKEN;
    const passwordHash = process.env.OWNER_ADMIN_PASSWORD_HASH;
    const verified = botToken2 ? input.initData ? verifyTelegramInitData(input.initData, botToken2) : verifyTelegramLoginWidget(input.authData, botToken2) : null;
    const identityMatches = input.telegramId === OWNER_TELEGRAM_ID && verified?.user.id === OWNER_TELEGRAM_ID && (!verified.user.username || verified.user.username.toLowerCase() === "rock");
    const validPassword = passwordHash ? await verifyPassword(input.password, passwordHash) : false;
    if (!identityMatches || !validPassword) {
      await recordFailure(db, keyHash);
      throw new TRPCError6({ code: "UNAUTHORIZED", message: "Owner identity or password could not be verified." });
    }
    await clearFailures(db, keyHash);
    const displayName = [verified.user.firstName, verified.user.lastName].filter(Boolean).join(" ");
    await db.insert(users).values({
      openId: OWNER_OPEN_ID,
      name: displayName,
      loginMethod: "telegram_owner",
      role: "admin",
      lastSignedIn: /* @__PURE__ */ new Date()
    }).onDuplicateKeyUpdate({
      set: { name: displayName, loginMethod: "telegram_owner", role: "admin", lastSignedIn: /* @__PURE__ */ new Date() }
    });
    const ownerRows = await db.select({ id: users.id }).from(users).where(eq5(users.openId, OWNER_OPEN_ID)).limit(1);
    const ownerId = ownerRows[0]?.id;
    if (!ownerId) throw new TRPCError6({ code: "INTERNAL_SERVER_ERROR", message: "Owner account could not be initialized." });
    await db.update(webSessions).set({ revokedAt: /* @__PURE__ */ new Date() }).where(and4(
      eq5(webSessions.userId, ownerId),
      eq5(webSessions.sessionType, "owner"),
      isNull(webSessions.revokedAt)
    ));
    return createSession(db, ownerId, "owner", ctx);
  }),
  ownerMe: publicProcedure.query(({ ctx }) => {
    if (!ctx.ownerUser || ctx.ownerUser.role !== "admin") {
      throw new TRPCError6({ code: "UNAUTHORIZED", message: "Owner sign-in is required." });
    }
    return {
      id: ctx.ownerUser.id,
      name: ctx.ownerUser.name,
      role: "admin"
    };
  }),
  me: localCustomerProcedure.query(({ ctx }) => ({
    id: ctx.localCustomer.id,
    name: ctx.localCustomer.name,
    email: ctx.localCustomer.email,
    createdAt: ctx.localCustomer.createdAt,
    role: "customer"
  })),
  logout: publicProcedure.mutation(async ({ ctx }) => {
    const token = readWebSessionCookie(ctx.req.headers.cookie);
    if (token) {
      const db = await requireDb4();
      await db.update(webSessions).set({ revokedAt: /* @__PURE__ */ new Date() }).where(and4(
        eq5(webSessions.tokenHash, hashSessionToken(token)),
        isNull(webSessions.revokedAt)
      ));
    }
    clearSessionCookie2(ctx.res);
    return { success: true };
  })
});

// server/routers.ts
var appRouter = router({
  // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true
      };
    })
  }),
  catalog: catalogRouter,
  admin: adminRouter,
  telegram: telegramRouter,
  accounts: independentAuthRouter
  // TODO: add feature routers here, e.g.
  // todo: router({
  //   list: protectedProcedure.query(({ ctx }) =>
  //     db.getUserTodos(ctx.user.id)
  //   ),
  // }),
});

// server/_core/context.ts
import { and as and5, eq as eq6, gt as gt3, isNull as isNull2 } from "drizzle-orm";
async function authenticateTelegramCustomer(cookieHeader) {
  const token = readTelegramSessionCookie(cookieHeader);
  if (!token) return null;
  try {
    const db = await getDb();
    if (!db) return null;
    const rows = await db.select({
      id: users.id,
      openId: users.openId,
      name: users.name,
      email: users.email,
      loginMethod: users.loginMethod,
      role: users.role,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
      lastSignedIn: users.lastSignedIn
    }).from(telegramCustomerSessions).innerJoin(users, eq6(telegramCustomerSessions.userId, users.id)).where(
      and5(
        eq6(telegramCustomerSessions.tokenHash, hashTelegramSessionToken(token)),
        gt3(telegramCustomerSessions.expiresAt, /* @__PURE__ */ new Date())
      )
    ).limit(1);
    return rows[0] ?? null;
  } catch {
    return null;
  }
}
async function authenticateWebSession(cookieHeader) {
  const token = readWebSessionCookie(cookieHeader);
  if (!token) return { customer: null, owner: null };
  try {
    const db = await getDb();
    if (!db) return { customer: null, owner: null };
    const rows = await db.select({ user: users, sessionType: webSessions.sessionType }).from(webSessions).innerJoin(users, eq6(webSessions.userId, users.id)).where(
      and5(
        eq6(webSessions.tokenHash, hashSessionToken(token)),
        gt3(webSessions.expiresAt, /* @__PURE__ */ new Date()),
        isNull2(webSessions.revokedAt)
      )
    ).limit(1);
    const row = rows[0];
    if (!row) return { customer: null, owner: null };
    if (row.sessionType === "owner" && row.user.role === "admin") {
      return { customer: null, owner: row.user };
    }
    if (row.sessionType === "customer" && row.user.role === "user") {
      return { customer: row.user, owner: null };
    }
    return { customer: null, owner: null };
  } catch {
    return { customer: null, owner: null };
  }
}
async function createContext(opts) {
  let user = null;
  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch {
    user = null;
  }
  const [telegramCustomer, webSession] = await Promise.all([
    authenticateTelegramCustomer(opts.req.headers.cookie),
    authenticateWebSession(opts.req.headers.cookie)
  ]);
  return {
    req: opts.req,
    res: opts.res,
    user,
    ownerUser: webSession.owner,
    localCustomer: webSession.customer,
    telegramCustomer
  };
}

// server/telegram/bot.ts
import { createHmac as createHmac2, timingSafeEqual as timingSafeEqual3 } from "node:crypto";
import { and as and6, desc as desc2, eq as eq7, like as like2, lt as lt2 } from "drizzle-orm";
import { TRPCError as TRPCError7 } from "@trpc/server";
var API_ROOT = "https://api.telegram.org/bot";
var TelegramApiFailure = class extends Error {
  constructor(method, status) {
    super(`telegram_api_${method}_${status}`);
    this.method = method;
    this.status = status;
    this.name = "TelegramApiFailure";
  }
};
function webAppUrl() {
  const value = process.env.TELEGRAM_WEB_APP_URL?.trim();
  if (!value) {
    throw new TRPCError7({ code: "PRECONDITION_FAILED", message: "TELEGRAM_WEB_APP_URL is not configured." });
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new TRPCError7({ code: "PRECONDITION_FAILED", message: "TELEGRAM_WEB_APP_URL must be an absolute URL." });
  }
  if (parsed.protocol !== "https:") throw new TRPCError7({ code: "PRECONDITION_FAILED", message: "TELEGRAM_WEB_APP_URL must use HTTPS." });
  if (parsed.username || parsed.password) throw new TRPCError7({ code: "PRECONDITION_FAILED", message: "TELEGRAM_WEB_APP_URL must not include credentials." });
  if (parsed.search || parsed.hash) throw new TRPCError7({ code: "PRECONDITION_FAILED", message: "TELEGRAM_WEB_APP_URL must not include a query or fragment." });
  if (parsed.pathname !== "/") throw new TRPCError7({ code: "PRECONDITION_FAILED", message: "TELEGRAM_WEB_APP_URL must use the site root path." });
  return parsed.toString().replace(/\/$/, "");
}
function botToken() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw new TRPCError7({ code: "PRECONDITION_FAILED", message: "TELEGRAM_BOT_TOKEN is not configured." });
  return token;
}
function webhookSecret(token = botToken()) {
  return createHmac2("sha256", token).update("playnaija:telegram-webhook:v1").digest("hex");
}
function secretMatches(received, expected) {
  if (!received) return false;
  const left = Buffer.from(received, "utf8");
  const right = Buffer.from(expected, "utf8");
  return left.length === right.length && timingSafeEqual3(left, right);
}
async function telegramCall(method, body) {
  const token = botToken();
  let response;
  try {
    response = await fetch(`${API_ROOT}${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(1e4)
    });
  } catch {
    throw new TelegramApiFailure(method, 0);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.ok !== true) {
    throw new TelegramApiFailure(method, response.status);
  }
  return payload.result;
}
function storeMarkup() {
  const url = webAppUrl();
  return {
    inline_keyboard: [
      [{ text: "START SHOPPING", web_app: { url } }],
      [
        { text: "Browse games", callback_data: "games" },
        { text: "My orders", callback_data: "orders" }
      ],
      [{ text: "Customer support", callback_data: "support" }]
    ]
  };
}
async function sendTelegramMessage(chatId, text2, replyMarkup) {
  return telegramCall("sendMessage", {
    chat_id: chatId,
    text: text2.slice(0, 4e3),
    ...replyMarkup ? { reply_markup: replyMarkup } : {},
    link_preview_options: { is_disabled: true }
  });
}
async function getTelegramBotStatus() {
  const expectedUrl = `${webAppUrl()}/api/telegram/webhook`;
  const [me, webhook] = await Promise.all([
    telegramCall("getMe", {}),
    telegramCall("getWebhookInfo", {})
  ]);
  return {
    botApiReachable: true,
    botUsername: me.username ?? null,
    webhookConfigured: webhook.url === expectedUrl,
    pendingUpdateCount: webhook.pending_update_count
  };
}
function safeTelegramFailureCode(error) {
  if (error instanceof TelegramApiFailure) return `telegram_api_${error.method}_${error.status}`;
  if (error instanceof TRPCError7) {
    const message = error.message;
    if (message === "TELEGRAM_WEB_APP_URL is not configured.") return "configuration_web_app_url_missing";
    if (message === "TELEGRAM_WEB_APP_URL must be an absolute URL.") return "configuration_web_app_url_invalid_absolute_url";
    if (message === "TELEGRAM_WEB_APP_URL must use HTTPS.") return "configuration_web_app_url_must_use_https";
    if (message === "TELEGRAM_WEB_APP_URL must not include credentials.") return "configuration_web_app_url_has_credentials";
    if (message === "TELEGRAM_WEB_APP_URL must not include a query or fragment.") return "configuration_web_app_url_has_query_or_fragment";
    if (message === "TELEGRAM_WEB_APP_URL must use the site root path.") return "configuration_web_app_url_not_site_root";
    if (error.message === "TELEGRAM_BOT_TOKEN is not configured.") return "configuration_bot_token_missing";
    if (message.startsWith("TELEGRAM_WEB_APP_URL")) return "configuration_web_app_url_invalid";
    return `configuration_${error.code.toLowerCase()}`;
  }
  return "telegram_configuration_or_network_error";
}
async function linkedUser(telegramId) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const rows = await db.select({ userId: telegramProfiles.userId, name: users.name, username: telegramProfiles.username }).from(telegramProfiles).innerJoin(users, eq7(telegramProfiles.userId, users.id)).where(eq7(telegramProfiles.telegramId, telegramId)).limit(1);
  return rows[0] ?? null;
}
function escapeLike(value) {
  return value.replace(/[\\%_]/g, "\\$&");
}
async function commandReply(telegramId, text2) {
  const command = text2.trim().match(/^\/?([a-z]+)(?:@[\w]+)?(?:\s+([\s\S]*))?$/i);
  const name = command?.[1]?.toLowerCase() ?? "help";
  const arg = (command?.[2] ?? "").trim();
  const db = await getDb();
  if (!db) return "PlayNaija is temporarily unable to reach the catalogue. Please try again shortly.";
  if (name === "start") {
    return "Welcome to PlayNaija \u2014 your Nigeria-focused Android game store. Browse current listings, check game details, and manage your cart in the Mini App. Only games shown as available can be purchased; checkout and delivery depend on verified payment and authorized files.";
  }
  if (name === "games") {
    const rows = await db.select({ title: products.title, priceKobo: products.priceKobo, slug: products.slug }).from(products).where(and6(eq7(products.status, "published"), eq7(products.isAvailable, true))).orderBy(desc2(products.updatedAt)).limit(8);
    if (!rows.length) return "There are no published games available in the catalogue right now. Open the store to check again later.";
    return `Available games:
${rows.map((row) => `\u2022 ${row.title} \u2014 \u20A6${(row.priceKobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}`).join("\n")}

Open START SHOPPING to see full details.`;
  }
  if (name === "categories") {
    const rows = await db.select({ name: categories.name }).from(categories).where(eq7(categories.isActive, true)).orderBy(categories.sortOrder, categories.id).limit(30);
    return rows.length ? `Browse by category:
${rows.map((row) => `\u2022 ${row.name}`).join("\n")}

Use START SHOPPING to filter the catalogue.` : "No active categories are available yet.";
  }
  if (name === "search") {
    if (!arg) return "Use /search followed by a game title or keyword.";
    const rows = await db.select({ title: products.title, priceKobo: products.priceKobo }).from(products).where(and6(eq7(products.status, "published"), eq7(products.isAvailable, true), like2(products.title, `%${escapeLike(arg)}%`))).orderBy(products.title).limit(8);
    return rows.length ? `Search results for \u201C${arg.slice(0, 100)}\u201D:
${rows.map((row) => `\u2022 ${row.title} \u2014 \u20A6${(row.priceKobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}`).join("\n")}

Open START SHOPPING for full details.` : `No available games matched \u201C${arg.slice(0, 100)}\u201D.`;
  }
  if (name === "orders" || name === "profile" || name === "cart") {
    const customer = await linkedUser(telegramId);
    if (!customer) return "Your Telegram shopping account is not linked yet. Tap START SHOPPING and open the Mini App from this bot to create or link your account.";
    if (name === "profile") return `Linked PlayNaija profile: ${customer.name || "Customer"}${customer.username ? ` (@${customer.username})` : ""}. Your Telegram identity is verified by the Mini App; account data stays private to your account.`;
    if (name === "cart") return "Open START SHOPPING to view and manage your current cart. Cart changes are not yet synchronized between bot chat and the store.";
    const rows = await db.select({ orderNumber: orders.orderNumber, status: orders.status, paymentStatus: orders.paymentStatus, deliveryStatus: orders.deliveryStatus, totalKobo: orders.totalKobo, createdAt: orders.createdAt }).from(orders).where(eq7(orders.userId, customer.userId)).orderBy(desc2(orders.createdAt)).limit(10);
    return rows.length ? `Your recent orders:
${rows.map((row) => `\u2022 ${row.orderNumber} \u2014 ${row.paymentStatus}/${row.deliveryStatus} \u2014 \u20A6${(row.totalKobo / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}`).join("\n")}` : "No orders are recorded for your linked PlayNaija account.";
  }
  if (name === "support") {
    const handle = process.env.TELEGRAM_SUPPORT_USERNAME?.trim().replace(/^@/, "");
    return handle && /^[A-Za-z0-9_]{5,32}$/.test(handle) ? `For customer support, message @${handle}. Include your order number if you have one. Do not send payment card details.` : "Customer support contact has not been configured by the store owner yet. Please reopen this command later; do not send card details in Telegram.";
  }
  if (name === "terms") return "Store terms are not yet published. Do not proceed with a purchase until the store publishes its terms.";
  if (name === "privacy") return "The store privacy notice is not yet published. It will be linked here before customer account services are enabled.";
  return `PlayNaija commands:
/start \u2014 welcome and store button
/games \u2014 available listings
/categories \u2014 active categories
/search <words> \u2014 search listings
/cart \u2014 open cart
/orders \u2014 your order history
/profile \u2014 linked profile
/support \u2014 support contact
/terms and /privacy \u2014 policy status`;
}
async function processUpdate(update) {
  if (update.message?.text) {
    const message = update.message;
    const messageText = message.text ?? "";
    const text2 = await commandReply(String(message.from?.id ?? ""), messageText);
    const isStart = /^\/?start(?:@[\w]+)?(?:\s|$)/i.test(messageText.trim());
    await sendTelegramMessage(message.chat.id, text2, isStart ? storeMarkup() : void 0);
    return;
  }
  const callback = update.callback_query;
  if (callback?.message && callback.data) {
    await telegramCall("answerCallbackQuery", { callback_query_id: callback.id });
    const text2 = await commandReply(String(callback.from.id), `/${callback.data}`);
    await sendTelegramMessage(callback.message.chat.id, text2, callback.data === "games" ? storeMarkup() : void 0);
  }
}
async function telegramWebhook(req, res) {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return res.status(503).json({ ok: false });
  if (!secretMatches(req.get("x-telegram-bot-api-secret-token"), webhookSecret(token))) {
    return res.status(401).json({ ok: false });
  }
  const update = req.body;
  if (!update || !Number.isSafeInteger(update.update_id) || update.update_id < 0) {
    return res.status(400).json({ ok: false });
  }
  const db = await getDb();
  if (!db) return res.status(503).json({ ok: false });
  const updateId = String(update.update_id);
  try {
    await db.delete(telegramBotUpdates).where(
      lt2(telegramBotUpdates.createdAt, new Date(Date.now() - 30 * 24 * 60 * 60 * 1e3))
    );
    await db.insert(telegramBotUpdates).values({ updateId });
  } catch (error) {
    const candidate = error;
    if (candidate?.code === "ER_DUP_ENTRY" || candidate?.cause?.code === "ER_DUP_ENTRY") {
      return res.status(200).json({ ok: true, duplicate: true });
    }
    return res.status(503).json({ ok: false });
  }
  try {
    await processUpdate(update);
    return res.status(200).json({ ok: true });
  } catch {
    await db.delete(telegramBotUpdates).where(eq7(telegramBotUpdates.updateId, updateId)).catch(() => void 0);
    return res.status(503).json({ ok: false });
  }
}

// server/_core/app.ts
function createApp() {
  const app2 = express();
  app2.set("trust proxy", 1);
  app2.use(express.json({ limit: "50mb" }));
  app2.use(express.urlencoded({ limit: "50mb", extended: true }));
  app2.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  app2.post("/api/telegram/webhook", telegramWebhook);
  app2.get("/api/telegram/health", async (_req, res) => {
    try {
      const status = await getTelegramBotStatus();
      return res.json(status);
    } catch (error) {
      return res.status(503).json({
        botApiReachable: false,
        webhookConfigured: false,
        errorCode: safeTelegramFailureCode(error)
      });
    }
  });
  app2.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  registerOAuthRoutes(app2);
  app2.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext
    })
  );
  return app2;
}

// server/_core/vercel-handler.ts
var app = createApp();
var INTERNAL_PATH_PARAM = "__playnaija_path";
function restoreApiRequestUrl(rewrittenUrl) {
  const url = new URL(rewrittenUrl, "https://playnaija.invalid");
  const routedPath = url.searchParams.get(INTERNAL_PATH_PARAM);
  if (routedPath === null) return rewrittenUrl;
  url.searchParams.delete(INTERNAL_PATH_PARAM);
  const path = routedPath.startsWith("/api/") ? routedPath : `/api${routedPath.startsWith("/") ? routedPath : `/${routedPath}`}`;
  const query = url.searchParams.toString();
  return query ? `${path}?${query}` : path;
}
function handler(request, response) {
  request.url = restoreApiRequestUrl(request.url ?? "/");
  return app(request, response);
}
export {
  handler as default,
  restoreApiRequestUrl
};
