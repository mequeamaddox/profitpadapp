import crypto from "crypto";
import express, { type Express, type RequestHandler } from "express";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "./db";
import { storage } from "./storage";
import { inventoryItems, salesRecords } from "@shared/schema";
import { getSubscriptionLimits } from "./subscriptionLimits";
import { effectiveTier } from "@shared/plans";

/* ---------- CSV ---------- */

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** "$1,234.50", "(12.00)", "-3.5" -> number */
function amount(v: string | undefined): number {
  if (!v) return 0;
  let s = v.trim();
  const negative = /^\(.*\)$/.test(s) || s.startsWith("-") || s.startsWith("–");
  s = s.replace(/[^0-9.]/g, "");
  const n = parseFloat(s);
  if (isNaN(n)) return 0;
  return negative ? -n : n;
}

function parseDate(v: string | undefined): Date | null {
  if (!v) return null;
  // Amazon: "Nov 3, 2026 10:15:02 AM PST" (drop the zone name, keep the clock time)
  const cleaned = v.replace(/\s+[A-Z]{2,4}$/, "").trim();
  const d = new Date(cleaned);
  return isNaN(d.getTime()) ? null : d;
}

/** Finds the header row (reports start with a few lines of notes) and returns a column lookup. */
function table(rows: string[][], required: string[][]) {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const headers = rows[i].map(norm);
    const ok = required.every((alts) => alts.some((a) => headers.includes(norm(a))));
    if (ok) {
      const col = (...names: string[]) => {
        for (const n of names) {
          const idx = headers.indexOf(norm(n));
          if (idx >= 0) return idx;
        }
        return -1;
      };
      return { col, data: rows.slice(i + 1) };
    }
  }
  return null;
}

/* ---------- report formats ---------- */

export interface ImportedSale {
  externalId: string;
  orderId: string;
  saleDate: string;
  itemTitle: string;
  sku: string;
  quantity: number;
  salePrice: number; // what the buyer paid for the item + shipping, before tax
  platformFee: number;
  shippingCost: number;
}

export interface ParseResult {
  sales: ImportedSale[];
  skippedRefunds: number;
  skippedOther: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** eBay Seller Hub > Payments > Reports > Transaction report (CSV). */
export function parseEbayTransactionReport(text: string): ParseResult | null {
  const t = table(parseCsv(text), [["Type"], ["Order number"]]);
  if (!t) return null;
  const { col, data } = t;
  const c = {
    date: col("Transaction creation date", "Transaction date", "Date"),
    type: col("Type"),
    order: col("Order number"),
    itemId: col("Item ID"),
    title: col("Item title", "Description"),
    sku: col("Custom label", "SKU"),
    qty: col("Quantity"),
    subtotal: col("Item subtotal"),
    shipping: col("Shipping and handling"),
    fvfFixed: col("Final Value Fee - fixed", "Final value fee fixed"),
    fvfVariable: col("Final Value Fee - variable", "Final value fee variable"),
    inadFee: col('Very high "item not as described" fee', "Very high item not as described fee"),
    belowStdFee: col("Below standard performance fee"),
    intlFee: col("International fee"),
    gross: col("Gross transaction amount"),
    net: col("Net amount"),
    sellerTax: col("Seller collected tax"),
  };
  const get = (r: string[], i: number) => (i >= 0 ? r[i] ?? "" : "");

  const orders: ImportedSale[] = [];
  const labelCost = new Map<string, number>();
  let skippedRefunds = 0;
  let skippedOther = 0;

  for (const r of data) {
    const type = norm(get(r, c.type));
    const order = get(r, c.order).trim();
    if (type === "order") {
      if (!order) continue;
      const subtotal = amount(get(r, c.subtotal));
      const shipping = amount(get(r, c.shipping));
      let fees = [c.fvfFixed, c.fvfVariable, c.inadFee, c.belowStdFee, c.intlFee].reduce(
        (t, i) => t + Math.abs(amount(get(r, i))),
        0,
      );
      // Older layouts without fee columns: what eBay kept = gross - net - seller-collected tax
      if (fees === 0 && c.gross >= 0 && c.net >= 0) {
        fees = Math.max(0, amount(get(r, c.gross)) - amount(get(r, c.net)) - amount(get(r, c.sellerTax)));
      }
      const itemId = get(r, c.itemId).trim();
      const date = parseDate(get(r, c.date));
      orders.push({
        externalId: `ebay:${order}:${itemId || orders.length}`,
        orderId: order,
        saleDate: (date ?? new Date()).toISOString(),
        itemTitle: get(r, c.title).trim() || `eBay order ${order}`,
        sku: get(r, c.sku).trim(),
        quantity: Math.max(1, parseInt(get(r, c.qty)) || 1),
        salePrice: round(subtotal + shipping),
        platformFee: round(fees),
        shippingCost: 0,
      });
    } else if (type === "shipping label") {
      if (order) labelCost.set(order, (labelCost.get(order) ?? 0) + Math.abs(amount(get(r, c.net))));
    } else if (type === "refund") {
      skippedRefunds++;
    } else if (type) {
      skippedOther++;
    }
  }

  // Shipping labels are separate rows; put each order's label cost on its first item
  const seen = new Set<string>();
  for (const o of orders) {
    if (!seen.has(o.orderId)) {
      o.shippingCost = round(labelCost.get(o.orderId) ?? 0);
      seen.add(o.orderId);
    }
  }
  return { sales: orders, skippedRefunds, skippedOther };
}

/** Amazon Seller Central > Payments > Reports Repository > Transaction "Date Range Report" (CSV). */
export function parseAmazonDateRangeReport(text: string): ParseResult | null {
  const t = table(parseCsv(text), [["type"], ["order id"], ["total"]]);
  if (!t) return null;
  const { col, data } = t;
  const c = {
    date: col("date/time", "date time", "date"),
    type: col("type"),
    order: col("order id"),
    sku: col("sku"),
    title: col("description"),
    qty: col("quantity"),
    productSales: col("product sales"),
    shippingCredits: col("shipping credits"),
    giftWrap: col("gift wrap credits", "giftwrap credits"),
    rebates: col("promotional rebates"),
    sellingFees: col("selling fees"),
    fbaFees: col("fba fees"),
    otherTxnFees: col("other transaction fees"),
    other: col("other"),
    total: col("total"),
  };
  const get = (r: string[], i: number) => (i >= 0 ? r[i] ?? "" : "");

  const sales: ImportedSale[] = [];
  let skippedRefunds = 0;
  let skippedOther = 0;

  for (const r of data) {
    const type = norm(get(r, c.type));
    const order = get(r, c.order).trim();
    if (type === "order" && order) {
      const revenue =
        amount(get(r, c.productSales)) +
        amount(get(r, c.shippingCredits)) +
        amount(get(r, c.giftWrap)) +
        amount(get(r, c.rebates)); // rebates are negative
      const fees = Math.abs(amount(get(r, c.sellingFees))) + Math.abs(amount(get(r, c.otherTxnFees))) - amount(get(r, c.other));
      const fba = Math.abs(amount(get(r, c.fbaFees)));
      const sku = get(r, c.sku).trim();
      const date = parseDate(get(r, c.date));
      sales.push({
        externalId: `amazon:${order}:${sku || sales.length}`,
        orderId: order,
        saleDate: (date ?? new Date()).toISOString(),
        itemTitle: get(r, c.title).trim() || `Amazon order ${order}`,
        sku,
        quantity: Math.max(1, parseInt(get(r, c.qty)) || 1),
        salePrice: round(revenue),
        platformFee: round(Math.max(0, fees)),
        shippingCost: round(fba), // FBA fulfilment fees play the role of shipping
      });
    } else if (type === "refund") {
      skippedRefunds++;
    } else if (type) {
      skippedOther++;
    }
  }
  return { sales, skippedRefunds, skippedOther };
}

/* ---------- route ---------- */

export interface PreviewRow extends ImportedSale {
  matchedItemId: string | null;
  matchedItemTitle: string | null;
  cost: number;
  profit: number;
  duplicate: boolean;
}

export function registerMarketplaceImportRoutes(
  app: Express,
  requireAuth: RequestHandler,
  checkTrialExpired: RequestHandler,
) {
  // The report is posted as plain text (it can be a few MB); ?source=ebay|amazon&commit=1
  app.post(
    "/api/import/marketplace",
    express.text({ type: ["text/plain", "text/csv"], limit: "15mb" }),
    requireAuth,
    checkTrialExpired,
    async (req: any, res) => {
      const source = req.query.source === "amazon" ? "amazon" : req.query.source === "ebay" ? "ebay" : null;
      const commit = req.query.commit === "1";
      const text = typeof req.body === "string" ? req.body : "";
      if (!source) return res.status(400).json({ message: "Choose eBay or Amazon" });
      if (!text.trim()) return res.status(400).json({ message: "The file is empty" });

      const parsed = source === "ebay" ? parseEbayTransactionReport(text) : parseAmazonDateRangeReport(text);
      if (!parsed) {
        return res.status(400).json({
          message:
            source === "ebay"
              ? "This doesn't look like an eBay Transaction report. Download it from Seller Hub > Payments > Reports."
              : "This doesn't look like an Amazon Date Range Report. Download it from Payments > Reports Repository.",
        });
      }

      const userId = req.user.claims.sub;
      const platform = source === "ebay" ? "eBay" : "Amazon";

      // Skip anything already imported
      const ids = parsed.sales.map((s) => s.externalId);
      const existing = ids.length
        ? await db
            .select({ externalId: salesRecords.externalId })
            .from(salesRecords)
            .where(and(eq(salesRecords.userId, userId), isNotNull(salesRecords.externalId), inArray(salesRecords.externalId, ids)))
        : [];
      const already = new Set(existing.map((e) => e.externalId));

      // Match inventory by SKU
      const items = await storage.getInventoryByUserId(userId);
      const bySku = new Map(
        items.filter((i) => i.sku?.trim() && !i.archived).map((i) => [i.sku.trim().toLowerCase(), i]),
      );

      const rows: PreviewRow[] = parsed.sales.map((s) => {
        const item = s.sku ? bySku.get(s.sku.toLowerCase()) : undefined;
        const cost = item ? round((parseFloat(item.purchasePrice || "0") || 0) * s.quantity) : 0;
        return {
          ...s,
          matchedItemId: item?.id ?? null,
          matchedItemTitle: item?.title ?? null,
          cost,
          profit: round(s.salePrice - s.platformFee - s.shippingCost - cost),
          duplicate: already.has(s.externalId),
        };
      });
      const fresh = rows.filter((r) => !r.duplicate);

      const summary = {
        source: platform,
        total: rows.length,
        newSales: fresh.length,
        duplicates: rows.length - fresh.length,
        matched: fresh.filter((r) => r.matchedItemId).length,
        revenue: round(fresh.reduce((t, r) => t + r.salePrice, 0)),
        fees: round(fresh.reduce((t, r) => t + r.platformFee + r.shippingCost, 0)),
        profit: round(fresh.reduce((t, r) => t + r.profit, 0)),
        skippedRefunds: parsed.skippedRefunds,
        skippedOther: parsed.skippedOther,
      };

      if (!commit) return res.json({ summary, rows: rows.slice(0, 500) });

      // Plan limits (Starter caps sales)
      const user = await storage.getUser(userId);
      if (user && !user.isAdmin) {
        const limit = getSubscriptionLimits(effectiveTier(user)).salesLimit;
        if (limit !== -1) {
          const current = (await storage.getSalesByUserId(userId)).length;
          if (current + fresh.length > limit) {
            return res.status(403).json({
              message: `This would take you to ${current + fresh.length} sales, over your plan's ${limit}. Upgrade to Professional for unlimited sales.`,
              upgradeRequired: true,
            });
          }
        }
      }

      const batchId = crypto.randomBytes(4).toString("hex");
      let imported = 0;
      for (const r of fresh) {
        await db.insert(salesRecords).values({
          userId,
          inventoryItemId: r.matchedItemId,
          itemTitle: r.itemTitle.slice(0, 500),
          purchasePrice: r.cost.toFixed(2),
          salePrice: r.salePrice.toFixed(2),
          platformFee: r.platformFee.toFixed(2),
          shippingCost: r.shippingCost.toFixed(2),
          otherFees: "0.00",
          profit: r.profit.toFixed(2),
          saleDate: new Date(r.saleDate),
          platform,
          notes: `Imported from ${platform} report (order ${r.orderId})`,
          tags: ["imported", `import-${batchId}`],
          externalId: r.externalId,
        });
        if (r.matchedItemId) {
          await db
            .update(inventoryItems)
            .set({ status: "sold", soldPrice: r.salePrice.toFixed(2), dateSold: new Date(r.saleDate), updatedAt: new Date() })
            .where(and(eq(inventoryItems.id, r.matchedItemId), eq(inventoryItems.userId, userId)));
        }
        imported++;
      }
      res.json({ summary: { ...summary, imported } });
    },
  );
}
