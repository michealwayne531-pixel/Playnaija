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
  varchar,
} from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Keep openId as the stable external identity used by the existing auth flow.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/** Password hashes belong only to local customer accounts; never store plaintext. */
export const localCredentials = mysqlTable(
  "local_credentials",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    email: varchar("email", { length: 320 }).notNull(),
    passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    passwordChangedAt: timestamp("passwordChangedAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("local_credentials_user_uq").on(table.userId),
    uniqueIndex("local_credentials_email_uq").on(table.email),
  ],
);

/** Opaque browser sessions; only a SHA-256 digest of each bearer token is stored. */
export const webSessions = mysqlTable(
  "web_sessions",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionType: mysqlEnum("sessionType", ["customer", "owner"])
      .notNull(),
    tokenHash: varchar("tokenHash", { length: 64 }).notNull(),
    expiresAt: timestamp("expiresAt").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    revokedAt: timestamp("revokedAt"),
  },
  table => [
    uniqueIndex("web_sessions_token_uq").on(table.tokenHash),
    index("web_sessions_user_type_expiry_idx").on(
      table.userId,
      table.sessionType,
      table.expiresAt,
    ),
  ],
);

/** Persistent per-subject rate-limit state for login endpoints. */
export const loginRateLimits = mysqlTable("login_rate_limits", {
  keyHash: varchar("keyHash", { length: 64 }).primaryKey(),
  failureCount: int("failureCount").default(0).notNull(),
  windowStartedAt: timestamp("windowStartedAt").notNull(),
  lockedUntil: timestamp("lockedUntil"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const categories = mysqlTable(
  "categories",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 140 }).notNull(),
    description: text("description"),
    sortOrder: int("sortOrder").default(0).notNull(),
    isActive: boolean("isActive").default(true).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("categories_slug_uq").on(table.slug),
    index("categories_active_sort_idx").on(table.isActive, table.sortOrder),
  ]
);

export const products = mysqlTable(
  "products",
  {
    id: int("id").autoincrement().primaryKey(),
    categoryId: int("categoryId").references(() => categories.id, {
      onDelete: "set null",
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
    status: mysqlEnum("status", ["draft", "published", "archived"])
      .default("draft")
      .notNull(),
    isAvailable: boolean("isAvailable").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("products_slug_uq").on(table.slug),
    index("products_catalog_idx").on(
      table.status,
      table.isAvailable,
      table.categoryId
    ),
    index("products_category_idx").on(table.categoryId),
  ]
);

export const productImages = mysqlTable(
  "product_images",
  {
    id: int("id").autoincrement().primaryKey(),
    productId: int("productId")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    imageUrl: varchar("imageUrl", { length: 2048 }).notNull(),
    altText: varchar("altText", { length: 255 }),
    kind: mysqlEnum("kind", ["screenshot", "gallery"])
      .default("screenshot")
      .notNull(),
    sortOrder: int("sortOrder").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("product_images_product_sort_idx").on(
      table.productId,
      table.sortOrder
    ),
  ]
);

export const productVersions = mysqlTable(
  "product_versions",
  {
    id: int("id").autoincrement().primaryKey(),
    productId: int("productId")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    version: varchar("version", { length: 64 }).notNull(),
    releaseNotes: text("releaseNotes"),
    androidMinVersion: varchar("androidMinVersion", { length: 64 }),
    androidRecommendedVersion: varchar("androidRecommendedVersion", {
      length: 64,
    }),
    architecture: varchar("architecture", { length: 64 }),
    status: mysqlEnum("status", ["draft", "review", "available", "withdrawn"])
      .default("draft")
      .notNull(),
    releasedAt: timestamp("releasedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("product_versions_product_version_arch_uq").on(
      table.productId,
      table.version,
      table.architecture
    ),
    index("product_versions_product_status_idx").on(
      table.productId,
      table.status
    ),
  ]
);

export const apkFiles = mysqlTable(
  "apk_files",
  {
    id: int("id").autoincrement().primaryKey(),
    productVersionId: int("productVersionId")
      .notNull()
      .references(() => productVersions.id, { onDelete: "cascade" }),
    /** Private object-storage key only; never a public download URL. */
    storageKey: varchar("storageKey", { length: 700 }).notNull(),
    originalFileName: varchar("originalFileName", { length: 255 }),
    sha256: varchar("sha256", { length: 64 }).notNull(),
    sizeBytes: bigint("sizeBytes", {
      mode: "number",
      unsigned: true,
    }).notNull(),
    packageName: varchar("packageName", { length: 255 }),
    signingCertificateSha256: varchar("signingCertificateSha256", {
      length: 64,
    }),
    scanStatus: mysqlEnum("scanStatus", [
      "pending",
      "clean",
      "rejected",
      "failed",
    ])
      .default("pending")
      .notNull(),
    status: mysqlEnum("status", ["quarantined", "available", "withdrawn"])
      .default("quarantined")
      .notNull(),
    uploadedAt: timestamp("uploadedAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("apk_files_storage_key_uq").on(table.storageKey),
    index("apk_files_version_status_idx").on(
      table.productVersionId,
      table.status
    ),
    index("apk_files_scan_status_idx").on(table.scanStatus),
  ],
);

/** Free-download activity is independent of the legacy order-linked downloads table. */
export const freeDownloadEvents = mysqlTable(
  "free_download_events",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    apkFileId: int("apkFileId")
      .notNull()
      .references(() => apkFiles.id, { onDelete: "restrict" }),
    status: mysqlEnum("status", ["issued", "completed", "failed"])
      .default("issued")
      .notNull(),
    requestedAt: timestamp("requestedAt").defaultNow().notNull(),
    completedAt: timestamp("completedAt"),
  },
  table => [
    index("free_download_events_user_created_idx").on(
      table.userId,
      table.requestedAt,
    ),
    index("free_download_events_apk_status_idx").on(
      table.apkFileId,
      table.status,
    ),
  ],
);

export const carts = mysqlTable(
  "carts",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: mysqlEnum("status", ["active", "converted", "abandoned"])
      .default("active")
      .notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [index("carts_user_status_idx").on(table.userId, table.status)]
);

export const cartItems = mysqlTable(
  "cart_items",
  {
    id: int("id").autoincrement().primaryKey(),
    cartId: int("cartId")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    productId: int("productId")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    quantity: int("quantity", { unsigned: true }).default(1).notNull(),
    addedAt: timestamp("addedAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("cart_items_cart_product_uq").on(table.cartId, table.productId),
    index("cart_items_product_idx").on(table.productId),
  ]
);

export const orders = mysqlTable(
  "orders",
  {
    id: int("id").autoincrement().primaryKey(),
    orderNumber: varchar("orderNumber", { length: 80 }).notNull(),
    userId: int("userId")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: mysqlEnum("status", [
      "pending",
      "paid",
      "cancelled",
      "refunded",
      "under_review",
    ])
      .default("pending")
      .notNull(),
    paymentStatus: mysqlEnum("paymentStatus", [
      "pending",
      "successful",
      "failed",
      "cancelled",
      "refunded",
      "under_review",
    ])
      .default("pending")
      .notNull(),
    deliveryStatus: mysqlEnum("deliveryStatus", [
      "pending",
      "complete",
      "failed",
      "revoked",
    ])
      .default("pending")
      .notNull(),
    totalKobo: int("totalKobo", { unsigned: true }).notNull(),
    currency: mysqlEnum("currency", ["NGN"]).default("NGN").notNull(),
    paymentReference: varchar("paymentReference", { length: 160 }),
    paymentConfirmedAt: timestamp("paymentConfirmedAt"),
    deliveredAt: timestamp("deliveredAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("orders_order_number_uq").on(table.orderNumber),
    uniqueIndex("orders_payment_reference_uq").on(table.paymentReference),
    index("orders_user_created_idx").on(table.userId, table.createdAt),
    index("orders_status_created_idx").on(table.status, table.createdAt),
    index("orders_payment_status_idx").on(table.paymentStatus),
  ]
);

export const orderItems = mysqlTable(
  "order_items",
  {
    id: int("id").autoincrement().primaryKey(),
    orderId: int("orderId")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: int("productId")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    /** Snapshot fields preserve the purchased item if its catalog record later changes. */
    productTitle: varchar("productTitle", { length: 255 }).notNull(),
    productSlug: varchar("productSlug", { length: 280 }).notNull(),
    version: varchar("version", { length: 64 }),
    unitPriceKobo: int("unitPriceKobo", { unsigned: true }).notNull(),
    quantity: int("quantity", { unsigned: true }).default(1).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("order_items_order_idx").on(table.orderId),
    index("order_items_product_idx").on(table.productId),
  ]
);

export const payments = mysqlTable(
  "payments",
  {
    id: int("id").autoincrement().primaryKey(),
    orderId: int("orderId")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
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
      "under_review",
    ])
      .default("pending")
      .notNull(),
    providerResponse: json("providerResponse"),
    confirmedAt: timestamp("confirmedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("payments_provider_reference_uq").on(
      table.provider,
      table.providerReference
    ),
    index("payments_order_idx").on(table.orderId),
    index("payments_status_created_idx").on(table.status, table.createdAt),
  ]
);

export const refunds = mysqlTable(
  "refunds",
  {
    id: int("id").autoincrement().primaryKey(),
    paymentId: int("paymentId")
      .notNull()
      .references(() => payments.id, { onDelete: "restrict" }),
    orderId: int("orderId")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    amountKobo: int("amountKobo", { unsigned: true }).notNull(),
    status: mysqlEnum("status", [
      "requested",
      "processing",
      "succeeded",
      "failed",
      "rejected",
    ])
      .default("requested")
      .notNull(),
    providerReference: varchar("providerReference", { length: 160 }),
    reason: text("reason"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("refunds_provider_reference_uq").on(table.providerReference),
    index("refunds_payment_status_idx").on(table.paymentId, table.status),
    index("refunds_order_idx").on(table.orderId),
  ]
);

export const downloads = mysqlTable(
  "downloads",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    orderItemId: int("orderItemId")
      .notNull()
      .references(() => orderItems.id, { onDelete: "restrict" }),
    apkFileId: int("apkFileId")
      .notNull()
      .references(() => apkFiles.id, { onDelete: "restrict" }),
    status: mysqlEnum("status", [
      "requested",
      "ready",
      "completed",
      "failed",
      "revoked",
    ])
      .default("requested")
      .notNull(),
    expiresAt: timestamp("expiresAt"),
    downloadedAt: timestamp("downloadedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("downloads_user_created_idx").on(table.userId, table.createdAt),
    index("downloads_order_item_idx").on(table.orderItemId),
    index("downloads_apk_status_idx").on(table.apkFileId, table.status),
  ]
);

export const supportTickets = mysqlTable(
  "support_tickets",
  {
    id: int("id").autoincrement().primaryKey(),
    ticketNumber: varchar("ticketNumber", { length: 80 }).notNull(),
    userId: int("userId")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    orderId: int("orderId").references(() => orders.id, {
      onDelete: "set null",
    }),
    subject: varchar("subject", { length: 255 }).notNull(),
    description: text("description").notNull(),
    category: varchar("category", { length: 80 }),
    priority: mysqlEnum("priority", ["low", "normal", "high", "urgent"])
      .default("normal")
      .notNull(),
    status: mysqlEnum("status", ["open", "in_progress", "resolved", "closed"])
      .default("open")
      .notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
    resolvedAt: timestamp("resolvedAt"),
  },
  table => [
    uniqueIndex("support_tickets_ticket_number_uq").on(table.ticketNumber),
    index("support_tickets_user_status_idx").on(table.userId, table.status),
    index("support_tickets_order_idx").on(table.orderId),
  ]
);

export const supportTicketMessages = mysqlTable(
  "support_ticket_messages",
  {
    id: int("id").autoincrement().primaryKey(),
    ticketId: int("ticketId")
      .notNull()
      .references(() => supportTickets.id, { onDelete: "cascade" }),
    authorUserId: int("authorUserId").references(() => users.id, {
      onDelete: "set null",
    }),
    authorType: mysqlEnum("authorType", ["customer", "admin", "system"])
      .default("customer")
      .notNull(),
    message: text("message").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("support_ticket_messages_ticket_created_idx").on(
      table.ticketId,
      table.createdAt
    ),
  ]
);

export const notifications = mysqlTable(
  "notifications",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").references(() => users.id, { onDelete: "cascade" }),
    eventType: varchar("eventType", { length: 80 }).notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    body: text("body"),
    payload: json("payload"),
    idempotencyKey: varchar("idempotencyKey", { length: 180 }),
    status: mysqlEnum("status", ["pending", "sent", "failed", "read"])
      .default("pending")
      .notNull(),
    sentAt: timestamp("sentAt"),
    readAt: timestamp("readAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("notifications_idempotency_key_uq").on(table.idempotencyKey),
    index("notifications_user_created_idx").on(table.userId, table.createdAt),
    index("notifications_status_created_idx").on(table.status, table.createdAt),
  ]
);

export const auditLogs = mysqlTable(
  "audit_logs",
  {
    id: int("id").autoincrement().primaryKey(),
    actorUserId: int("actorUserId").references(() => users.id, {
      onDelete: "set null",
    }),
    action: varchar("action", { length: 120 }).notNull(),
    entityType: varchar("entityType", { length: 80 }).notNull(),
    entityId: varchar("entityId", { length: 100 }),
    metadata: json("metadata"),
    ipAddress: varchar("ipAddress", { length: 45 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("audit_logs_actor_created_idx").on(
      table.actorUserId,
      table.createdAt
    ),
    index("audit_logs_entity_idx").on(table.entityType, table.entityId),
    index("audit_logs_action_created_idx").on(table.action, table.createdAt),
  ]
);

export const telegramProfiles = mysqlTable(
  "telegram_profiles",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    telegramId: varchar("telegramId", { length: 32 }).notNull(),
    username: varchar("username", { length: 64 }),
    firstName: varchar("firstName", { length: 128 }).notNull(),
    lastName: varchar("lastName", { length: 128 }),
    languageCode: varchar("languageCode", { length: 32 }),
    photoUrl: varchar("photoUrl", { length: 2048 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => [
    uniqueIndex("telegram_profiles_user_uq").on(table.userId),
    uniqueIndex("telegram_profiles_telegram_id_uq").on(table.telegramId),
    index("telegram_profiles_username_idx").on(table.username),
  ]
);

/** Stores a digest of initData's signed hash for single-use exchange protection. */
export const telegramAuthExchanges = mysqlTable(
  "telegram_auth_exchanges",
  {
    id: int("id").autoincrement().primaryKey(),
    initDataHash: varchar("initDataHash", { length: 64 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("telegram_auth_exchanges_hash_uq").on(table.initDataHash),
    index("telegram_auth_exchanges_created_idx").on(table.createdAt),
  ]
);

/** Opaque tokens are returned only through an HttpOnly cookie; only hashes persist. */
export const telegramCustomerSessions = mysqlTable(
  "telegram_customer_sessions",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: varchar("tokenHash", { length: 64 }).notNull(),
    expiresAt: timestamp("expiresAt").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("telegram_customer_sessions_token_uq").on(table.tokenHash),
    index("telegram_customer_sessions_user_expiry_idx").on(
      table.userId,
      table.expiresAt
    ),
    index("telegram_customer_sessions_expiry_idx").on(table.expiresAt),
  ]
);

/** Persistent deduplication for Telegram webhook update delivery. */
export const telegramBotUpdates = mysqlTable(
  "telegram_bot_updates",
  {
    id: int("id").autoincrement().primaryKey(),
    updateId: varchar("updateId", { length: 32 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    uniqueIndex("telegram_bot_updates_update_id_uq").on(table.updateId),
    index("telegram_bot_updates_created_idx").on(table.createdAt),
  ]
);
