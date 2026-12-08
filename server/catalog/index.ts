import { and, asc, eq, inArray, like, or } from "drizzle-orm";
import { z } from "zod";
import { categories, products } from "../../drizzle/schema";
import { getDb } from "../db";
import { publicProcedure, router } from "../_core/trpc";
import { TRPCError } from "@trpc/server";

export interface CatalogProduct {
  id: number;
  title: string;
  slug: string;
  shortDescription: string | null;
  description: string | null;
  priceKobo: number;
  coverImageUrl: string | null;
  categoryName: string | null;
  version: string | null;
  apkSizeBytes: number | null;
  androidMinVersion: string | null;
  available: boolean;
}

export interface CartQuoteLine {
  productId: number;
  title: string;
  priceKobo: number;
  coverImageUrl: string | null;
  available: boolean;
}

/** Escape LIKE wildcards while still passing the resulting pattern as a SQL parameter. */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export function isCatalogProductAvailable(
  status: string,
  isAvailable: boolean
): boolean {
  return status === "published" && isAvailable;
}

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Catalog database is unavailable",
    });
  }
  return db;
}

function logCatalogFailure(operation: string, error: unknown) {
  const candidate = error as { code?: unknown; cause?: { code?: unknown } } | null;
  const rawCode = candidate?.code ?? candidate?.cause?.code;
  const code = typeof rawCode === "string" && /^[A-Z0-9_]{1,64}$/i.test(rawCode)
    ? rawCode
    : "UNKNOWN";
  console.error(`[Catalog] ${operation} query failed`, { code });
}

const productSelection = {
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
  androidMinVersion: products.androidMinVersion,
};

export const catalogRouter = router({
  listCategories: publicProcedure.query(async () => {
    const db = await requireDb();
    try {
      return await db
        .select({
          id: categories.id,
          name: categories.name,
          slug: categories.slug,
          sortOrder: categories.sortOrder,
        })
        .from(categories)
        .where(eq(categories.isActive, true))
        .orderBy(asc(categories.sortOrder), asc(categories.id));
    } catch (error) {
      logCatalogFailure("listCategories", error);
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Categories are temporarily unavailable." });
    }
  }),

  listProducts: publicProcedure
    .input(
      z.object({
        search: z.string().trim().max(200).optional(),
        categorySlug: z.string().trim().min(1).max(140).optional(),
      })
    )
    .query(async ({ input }) => {
      const db = await requireDb();
      const conditions = [
        eq(products.status, "published"),
        eq(products.isAvailable, true),
      ];
      if (input.categorySlug) {
        conditions.push(
          eq(categories.slug, input.categorySlug),
          eq(categories.isActive, true)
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
          )!
        );
      }

      let rows;
      try {
        rows = await db
          .select({ ...productSelection, available: products.isAvailable })
          .from(products)
          .leftJoin(categories, eq(products.categoryId, categories.id))
          .where(and(...conditions))
          .orderBy(asc(products.title), asc(products.id));
      } catch (error) {
        logCatalogFailure("listProducts", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Games are temporarily unavailable." });
      }

      return rows.filter(row =>
        isCatalogProductAvailable("published", row.available)
      ) as CatalogProduct[];
    }),

  getProductBySlug: publicProcedure
    .input(z.object({ slug: z.string().trim().min(1).max(280) }))
    .query(async ({ input }): Promise<CatalogProduct | null> => {
      const db = await requireDb();
      const rows = await db
        .select({ ...productSelection, available: products.isAvailable })
        .from(products)
        .leftJoin(categories, eq(products.categoryId, categories.id))
        .where(
          and(eq(products.slug, input.slug), eq(products.status, "published"))
        )
        .limit(1);
      const row = rows[0];
      if (!row) return null;
      return row as CatalogProduct;
    }),

  quoteCart: publicProcedure
    .input(
      z.object({
        productIds: z
          .array(z.number().int().positive())
          .max(100)
          .refine(
            ids => new Set(ids).size === ids.length,
            "Product IDs must be unique"
          ),
      })
    )
    .query(
      async ({
        input,
      }): Promise<{
        lines: CartQuoteLine[];
        totalKobo: number;
        currency: "NGN";
      }> => {
        if (input.productIds.length === 0)
          return { lines: [], totalKobo: 0, currency: "NGN" };

        const db = await requireDb();
        // Only published products are eligible for a quote. Unavailable published
        // products remain represented with their current database price and a false
        // availability flag; hidden/draft/missing IDs receive a neutral unavailable line.
        const rows = await db
          .select({
            id: products.id,
            title: products.title,
            priceKobo: products.priceKobo,
            coverImageUrl: products.coverImageUrl,
            status: products.status,
            isAvailable: products.isAvailable,
          })
          .from(products)
          .where(
            and(
              inArray(products.id, input.productIds),
              eq(products.status, "published")
            )
          );
        const byId = new Map(rows.map(row => [row.id, row]));
        const lines = input.productIds.map(productId => {
          const product = byId.get(productId);
          if (!product) {
            return {
              productId,
              title: "Unavailable product",
              priceKobo: 0,
              coverImageUrl: null,
              available: false,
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
            ),
          };
        });

        return {
          lines,
          totalKobo: lines.reduce(
            (total, line) => total + (line.available ? line.priceKobo : 0),
            0
          ),
          currency: "NGN",
        };
      }
    ),
});
