import { TRPCError } from "@trpc/server";
import { and, count, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import {
  auditLogs,
  categories,
  orderItems,
  orders,
  products,
  telegramProfiles,
  users,
} from "../../drizzle/schema";
import { adminProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

type AdminDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type AdminTransaction = Parameters<Parameters<AdminDb["transaction"]>[0]>[0];

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "The administration database is unavailable",
    });
  }
  return db;
}

async function writeAudit(
  tx: AdminTransaction,
  actorUserId: number,
  action: string,
  entityType: string,
  entityId: string | null = null,
  metadata: Record<string, unknown> | null = null
) {
  await tx.insert(auditLogs).values({
    actorUserId,
    action,
    entityType,
    entityId,
    metadata,
  });
}

export function slugifyCatalogValue(value: string, maxLength = 280): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLength)
    .replace(/-+$/g, "");
}

function isDuplicateEntry(error: unknown): boolean {
  const candidate = error as {
    code?: unknown;
    cause?: { code?: unknown };
  } | null;
  return (
    candidate?.code === "ER_DUP_ENTRY" ||
    candidate?.cause?.code === "ER_DUP_ENTRY"
  );
}

async function assertActiveCategory(
  db: AdminDb,
  categoryId: number | null
) {
  if (categoryId === null) return;
  const rows = await db
    .select({ id: categories.id, isActive: categories.isActive })
    .from(categories)
    .where(eq(categories.id, categoryId))
    .limit(1);
  if (!rows[0]) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
  }
  if (!rows[0].isActive) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Choose an active category",
    });
  }
}

const categoryFields = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(4000).nullable(),
  sortOrder: z.number().int().min(0).max(100000),
  isActive: z.boolean(),
});

const draftFields = z.object({
  title: z.string().trim().min(1).max(255),
  shortDescription: z.string().trim().max(500).nullable(),
  description: z.string().trim().max(20000).nullable(),
  categoryId: z.number().int().positive().nullable(),
  /** Admin-entered integer kobo; customer prices are rendered in Naira. */
  priceKobo: z.number().int().min(0).max(2147483647),
  coverImageUrl: z
    .string()
    .trim()
    .max(2048)
    .url()
    .refine(value => value.startsWith("https://"), "Cover images must use HTTPS")
    .nullable(),
  version: z.string().trim().max(64).nullable(),
  apkSizeBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).nullable(),
  androidMinVersion: z.string().trim().max(64).nullable(),
});

const categorySortSchema = z
  .array(
    z.object({
      id: z.number().int().positive(),
      sortOrder: z.number().int().min(0),
    })
  )
  .min(1)
  .max(200)
  .refine(items => new Set(items.map(item => item.id)).size === items.length);

export const adminRouter = router({
  summary: adminProcedure.query(async () => {
    const db = await requireDb();
    const startOfUtcDay = new Date();
    startOfUtcDay.setUTCHours(0, 0, 0, 0);

    const [
      productTotals,
      categoryTotals,
      customerTotals,
      orderTotals,
      revenueTotals,
      todayRevenue,
    ] = await Promise.all([
      db.select({ total: count() }).from(products),
      db.select({ total: count() }).from(categories),
      db.select({ total: count() }).from(telegramProfiles),
      db
        .select({
          total: count(),
          pending: sql<number>`COALESCE(SUM(${orders.paymentStatus} = 'pending'), 0)`,
          successful: sql<number>`COALESCE(SUM(${orders.paymentStatus} = 'successful'), 0)`,
          failed: sql<number>`COALESCE(SUM(${orders.paymentStatus} = 'failed'), 0)`,
        })
        .from(orders),
      db
        .select({ kobo: sql<number>`COALESCE(SUM(${orders.totalKobo}), 0)` })
        .from(orders)
        .where(eq(orders.status, "paid")),
      db
        .select({ kobo: sql<number>`COALESCE(SUM(${orders.totalKobo}), 0)` })
        .from(orders)
        .where(
          and(
            eq(orders.status, "paid"),
            gte(orders.paymentConfirmedAt, startOfUtcDay)
          )
        ),
    ]);

    const [productsByStatus, recentOrders, bestSellers] = await Promise.all([
      db
        .select({ status: products.status, total: count() })
        .from(products)
        .groupBy(products.status),
      db
        .select({
          id: orders.id,
          orderNumber: orders.orderNumber,
          status: orders.status,
          paymentStatus: orders.paymentStatus,
          deliveryStatus: orders.deliveryStatus,
          totalKobo: orders.totalKobo,
          createdAt: orders.createdAt,
          customerName: users.name,
          telegramId: telegramProfiles.telegramId,
        })
        .from(orders)
        .innerJoin(users, eq(orders.userId, users.id))
        .leftJoin(telegramProfiles, eq(telegramProfiles.userId, users.id))
        .orderBy(desc(orders.createdAt))
        .limit(8),
      db
        .select({
          productId: orderItems.productId,
          title: orderItems.productTitle,
          units: sql<string>`CAST(COALESCE(SUM(${orderItems.quantity}), 0) AS CHAR)`,
          revenueKobo: sql<string>`CAST(COALESCE(SUM(${orderItems.unitPriceKobo} * ${orderItems.quantity}), 0) AS CHAR)`,
        })
        .from(orderItems)
        .innerJoin(orders, eq(orderItems.orderId, orders.id))
        .where(eq(orders.status, "paid"))
        .groupBy(orderItems.productId, orderItems.productTitle)
        .orderBy(desc(sql`SUM(${orderItems.quantity})`))
        .limit(5),
    ]);

    const publishedProducts =
      productsByStatus.find(row => row.status === "published")?.total ?? 0;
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
      bestSellers: bestSellers.map(row => ({
        productId: row.productId,
        title: row.title,
        units: Number(row.units ?? 0),
        revenueKobo: Number(row.revenueKobo ?? 0),
      })),
    };
  }),

  listCategories: adminProcedure.query(async () => {
    const db = await requireDb();
    return db
      .select()
      .from(categories)
      .orderBy(categories.sortOrder, categories.id);
  }),

  createCategory: adminProcedure
    .input(categoryFields)
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      const slug = slugifyCatalogValue(input.name, 140);
      if (!slug) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Category name needs at least one letter or number",
        });
      }
      try {
        await db.transaction(async tx => {
          await tx.insert(categories).values({ ...input, slug });
          await writeAudit(tx, ctx.user.id, "category.created", "category", slug, {
            name: input.name,
          });
        });
      } catch (error) {
        if (isDuplicateEntry(error)) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "A category with this name already exists",
          });
        }
        throw error;
      }
      return { success: true } as const;
    }),

  updateCategory: adminProcedure
    .input(z.object({ id: z.number().int().positive(), ...categoryFields.shape }))
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      const slug = slugifyCatalogValue(input.name, 140);
      if (!slug) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Category name needs at least one letter or number",
        });
      }
      try {
        await db.transaction(async tx => {
          const existing = await tx
            .select({ id: categories.id })
            .from(categories)
            .where(eq(categories.id, input.id))
            .limit(1);
          if (!existing[0]) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
          }
          await tx
            .update(categories)
            .set({
              name: input.name,
              slug,
              description: input.description,
              sortOrder: input.sortOrder,
              isActive: input.isActive,
            })
            .where(eq(categories.id, input.id));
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
          throw new TRPCError({
            code: "CONFLICT",
            message: "A category with this name already exists",
          });
        }
        throw error;
      }
      return { success: true } as const;
    }),

  reorderCategories: adminProcedure
    .input(categorySortSchema)
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      await db.transaction(async tx => {
        const requestedIds = input.map(item => item.id);
        const existing = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(inArray(categories.id, requestedIds));
        if (existing.length !== requestedIds.length) {
          throw new TRPCError({ code: "NOT_FOUND", message: "One or more categories no longer exist" });
        }
        for (const item of input) {
          await tx
            .update(categories)
            .set({ sortOrder: item.sortOrder })
            .where(eq(categories.id, item.id));
        }
        await writeAudit(tx, ctx.user.id, "category.reordered", "category", null, {
          categoryIds: requestedIds,
        });
      });
      return { success: true } as const;
    }),

  deleteCategory: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      await db.transaction(async tx => {
        const assigned = await tx
          .select({ id: products.id })
          .from(products)
          .where(eq(products.categoryId, input.id))
          .limit(1);
        if (assigned.length > 0) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "This category still has products. Reassign or archive those records first.",
          });
        }
        const existing = await tx
          .select({ id: categories.id, name: categories.name })
          .from(categories)
          .where(eq(categories.id, input.id))
          .limit(1);
        if (!existing[0]) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Category not found" });
        }
        await tx.delete(categories).where(eq(categories.id, input.id));
        await writeAudit(
          tx,
          ctx.user.id,
          "category.deleted",
          "category",
          String(input.id),
          { name: existing[0].name }
        );
      });
      return { success: true } as const;
    }),

  listProducts: adminProcedure.query(async () => {
    const db = await requireDb();
    return db
      .select({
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
        updatedAt: products.updatedAt,
      })
      .from(products)
      .leftJoin(categories, eq(products.categoryId, categories.id))
      .orderBy(desc(products.updatedAt), desc(products.id));
  }),

  createDraft: adminProcedure
    .input(draftFields)
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      const slug = slugifyCatalogValue(input.title);
      if (!slug) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Game title needs at least one letter or number",
        });
      }
      await assertActiveCategory(db, input.categoryId);
      try {
        await db.transaction(async tx => {
          await tx.insert(products).values({
            ...input,
            slug,
            status: "draft",
            isAvailable: false,
            currency: "NGN",
          });
          await writeAudit(tx, ctx.user.id, "product.draft_created", "product", slug, {
            title: input.title,
          });
        });
      } catch (error) {
        if (isDuplicateEntry(error)) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "A game with this title already exists",
          });
        }
        throw error;
      }
      return { success: true } as const;
    }),

  updateDraft: adminProcedure
    .input(z.object({ id: z.number().int().positive(), ...draftFields.shape }))
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      const slug = slugifyCatalogValue(input.title);
      if (!slug) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Game title needs at least one letter or number",
        });
      }
      await assertActiveCategory(db, input.categoryId);
      try {
        await db.transaction(async tx => {
          const existing = await tx
            .select({ status: products.status })
            .from(products)
            .where(eq(products.id, input.id))
            .limit(1);
          if (!existing[0]) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Game listing not found" });
          }
          if (existing[0].status !== "draft") {
            throw new TRPCError({
              code: "CONFLICT",
              message:
                "Only draft listings can be edited in this setup. Publishing and live-listing changes require the verified APK workflow.",
            });
          }
          const { id, ...fields } = input;
          await tx.update(products).set({ ...fields, slug }).where(eq(products.id, id));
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
          throw new TRPCError({
            code: "CONFLICT",
            message: "A game with this title already exists",
          });
        }
        throw error;
      }
      return { success: true } as const;
    }),

  archiveProduct: adminProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      await db.transaction(async tx => {
        const existing = await tx
          .select({ title: products.title })
          .from(products)
          .where(eq(products.id, input.id))
          .limit(1);
        if (!existing[0]) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Game listing not found" });
        }
        await tx
          .update(products)
          .set({ status: "archived", isAvailable: false })
          .where(eq(products.id, input.id));
        await writeAudit(
          tx,
          ctx.user.id,
          "product.archived",
          "product",
          String(input.id),
          { title: existing[0].title }
        );
      });
      return { success: true } as const;
    }),
});
