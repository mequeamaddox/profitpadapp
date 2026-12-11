import type { Express, RequestHandler } from "express";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "./db";
import { storage } from "./storage";
import { inventoryItems, pallets, salesRecords, type InventoryItem, type Pallet } from "@shared/schema";
import { getSubscriptionLimits } from "./subscriptionLimits";
import { effectiveTier } from "@shared/plans";

/*
 * Lots: a bin, pallet, bundle or "fill a bag" buy that cost one price for
 * many items. The lot's total cost is split across its items so every sale
 * shows real profit. Stored in the existing `pallets` table; items link to
 * it through inventory_items.pallet_id.
 *
 * purchasePrice on an item is the cost of ONE unit (quantity multiplies it),
 * the same as everywhere else in the app.
 */

export type SplitMethod = "even" | "value";

const cents = (n: number) => Math.round(n * 100);
const money = (c: number) => (c / 100).toFixed(2);
const num = (v: unknown) => {
  const n = parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};
const qtyOf = (i: { quantity: number | null }) => Math.max(1, i.quantity ?? 1);

/**
 * Items whose cost is already used by a sale keep the cost they had; only the
 * rest is re-split. Sold items (and items written off in a return) are locked.
 */
function isLocked(item: InventoryItem, soldItemIds: Set<string>) {
  return item.status === "sold" || item.status === "returned" || soldItemIds.has(item.id);
}

async function lotItems(lotId: string, userId: string) {
  return db
    .select()
    .from(inventoryItems)
    .where(and(eq(inventoryItems.palletId, lotId), eq(inventoryItems.userId, userId)))
    .orderBy(inventoryItems.createdAt);
}

async function lotSales(itemIds: string[], userId: string) {
  if (itemIds.length === 0) return [];
  return db
    .select()
    .from(salesRecords)
    .where(and(eq(salesRecords.userId, userId), inArray(salesRecords.inventoryItemId, itemIds)));
}

/**
 * Splits whatever of the lot's cost isn't already used by sales across its
 * unsold items, evenly per unit or in proportion to each item's price.
 * Returns the number of items updated.
 */
export async function reallocateLot(lot: Pallet, userId: string, method: SplitMethod): Promise<number> {
  const items = await lotItems(lot.id, userId);
  if (items.length === 0) return 0;
  const sales = await lotSales(
    items.map((i) => i.id),
    userId,
  );
  const soldIds = new Set(sales.filter((s) => !s.returnedAt && s.inventoryItemId).map((s) => s.inventoryItemId!));

  const locked = items.filter((i) => isLocked(i, soldIds));
  const open = items.filter((i) => !isLocked(i, soldIds));
  if (open.length === 0) return 0;

  const usedCents = locked.reduce((a, i) => a + cents(num(i.purchasePrice)) * qtyOf(i), 0);
  const remaining = Math.max(0, cents(num(lot.totalCost)) - usedCents);

  // By value only works if every open item has a price; otherwise split evenly
  const byValue = method === "value" && open.every((i) => num(i.listedPrice) > 0);
  const weight = (i: InventoryItem) => (byValue ? num(i.listedPrice) : 1);
  const totalWeight = open.reduce((a, i) => a + weight(i) * qtyOf(i), 0);

  const unitCents = open.map((i) => Math.floor((remaining * weight(i)) / totalWeight));
  // Put the rounding leftover on a single-quantity item so the total matches to the cent
  let leftover = remaining - open.reduce((a, i, k) => a + unitCents[k] * qtyOf(i), 0);
  for (let k = 0; k < open.length && leftover > 0; k++) {
    if (qtyOf(open[k]) === 1) {
      unitCents[k] += leftover;
      leftover = 0;
    }
  }

  let changed = 0;
  for (let k = 0; k < open.length; k++) {
    const next = money(unitCents[k]);
    if (num(open[k].purchasePrice).toFixed(2) === next) continue;
    await db
      .update(inventoryItems)
      .set({ purchasePrice: next, updatedAt: new Date() })
      .where(and(eq(inventoryItems.id, open[k].id), eq(inventoryItems.userId, userId)));
    changed++;
  }
  return changed;
}

async function lotSummary(lot: Pallet, userId: string, withItems: boolean) {
  const items = await lotItems(lot.id, userId);
  const sales = await lotSales(
    items.map((i) => i.id),
    userId,
  );
  const soldIds = new Set(sales.filter((s) => !s.returnedAt && s.inventoryItemId).map((s) => s.inventoryItemId!));

  const units = items.reduce((a, i) => a + qtyOf(i), 0);
  const soldUnits = items.filter((i) => isLocked(i, soldIds) && i.status !== "returned").reduce((a, i) => a + qtyOf(i), 0);
  const revenue = sales.reduce((a, s) => a + num(s.salePrice), 0);
  const profit = sales.reduce((a, s) => a + num(s.profit), 0);
  // Money back in your pocket from this lot's sales after fees and shipping
  const netBack = sales.reduce((a, s) => a + num(s.salePrice) - num(s.platformFee) - num(s.shippingCost) - num(s.otherFees), 0);
  const totalCost = num(lot.totalCost);
  const allocated = items.reduce((a, i) => a + num(i.purchasePrice) * qtyOf(i), 0);
  const listedValue = items
    .filter((i) => !isLocked(i, soldIds))
    .reduce((a, i) => a + num(i.listedPrice) * qtyOf(i), 0);

  return {
    ...lot,
    stats: {
      itemCount: items.length,
      units,
      soldUnits,
      revenue: Number(revenue.toFixed(2)),
      profit: Number(profit.toFixed(2)),
      netBack: Number(netBack.toFixed(2)),
      costCoveredPct: totalCost > 0 ? Math.round((netBack / totalCost) * 100) : 0,
      unallocated: Number(Math.max(0, totalCost - allocated).toFixed(2)),
      unsoldListedValue: Number(listedValue.toFixed(2)),
    },
    ...(withItems
      ? {
          items: items.map((i) => {
            const sale = sales.find((s) => s.inventoryItemId === i.id && !s.returnedAt);
            return { ...i, locked: isLocked(i, soldIds), sale: sale ?? null };
          }),
        }
      : {}),
  };
}

async function nextLotCode(userId: string) {
  const existing = await db.select({ code: pallets.palletCode }).from(pallets).where(eq(pallets.userId, userId));
  let n = existing.length + 1;
  const codes = new Set(existing.map((e) => e.code));
  while (codes.has(`L${String(n).padStart(2, "0")}`)) n++;
  return `L${String(n).padStart(2, "0")}`;
}

function parseMethod(v: unknown): SplitMethod {
  return v === "even" ? "even" : "value";
}

export function registerLotRoutes(app: Express, requireAuth: RequestHandler, checkTrialExpired: RequestHandler) {
  app.get("/api/lots", requireAuth, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const lots = await db.select().from(pallets).where(eq(pallets.userId, userId)).orderBy(desc(pallets.createdAt));
      res.json(await Promise.all(lots.map((l) => lotSummary(l, userId, false))));
    } catch (error) {
      console.error("Error fetching lots:", error);
      res.status(500).json({ message: "Failed to fetch lots" });
    }
  });

  app.get("/api/lots/:id", requireAuth, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const lot = await storage.getPallet(req.params.id, userId);
      if (!lot) return res.status(404).json({ message: "Lot not found" });
      res.json(await lotSummary(lot, userId, true));
    } catch (error) {
      console.error("Error fetching lot:", error);
      res.status(500).json({ message: "Failed to fetch lot" });
    }
  });

  app.post("/api/lots", requireAuth, checkTrialExpired, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const name = String(req.body?.name ?? "").trim();
      const totalCost = num(req.body?.totalCost);
      if (!name) return res.status(400).json({ message: "Give the lot a name" });
      if (totalCost < 0) return res.status(400).json({ message: "Cost can't be negative" });
      const purchaseDate = req.body?.purchaseDate ? new Date(req.body.purchaseDate) : new Date();
      if (Number.isNaN(purchaseDate.getTime())) return res.status(400).json({ message: "Invalid purchase date" });

      const lot = await storage.createPallet({
        userId,
        name,
        palletCode: await nextLotCode(userId),
        supplier: String(req.body?.supplier ?? "").trim() || null,
        notes: String(req.body?.notes ?? "").trim() || null,
        totalCost: totalCost.toFixed(2),
        totalItems: Math.max(0, parseInt(req.body?.totalItems ?? "0", 10) || 0),
        purchaseDate,
        status: "active",
      });
      res.status(201).json(await lotSummary(lot, userId, true));
    } catch (error) {
      console.error("Error creating lot:", error);
      res.status(500).json({ message: "Failed to create lot" });
    }
  });

  app.put("/api/lots/:id", requireAuth, checkTrialExpired, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const lot = await storage.getPallet(req.params.id, userId);
      if (!lot) return res.status(404).json({ message: "Lot not found" });

      const patch: Record<string, unknown> = {};
      if (req.body?.name !== undefined) {
        const name = String(req.body.name).trim();
        if (!name) return res.status(400).json({ message: "Give the lot a name" });
        patch.name = name;
      }
      if (req.body?.supplier !== undefined) patch.supplier = String(req.body.supplier).trim() || null;
      if (req.body?.notes !== undefined) patch.notes = String(req.body.notes).trim() || null;
      if (req.body?.totalCost !== undefined) {
        const c = num(req.body.totalCost);
        if (c < 0) return res.status(400).json({ message: "Cost can't be negative" });
        patch.totalCost = c.toFixed(2);
      }
      if (req.body?.purchaseDate) {
        const d = new Date(req.body.purchaseDate);
        if (Number.isNaN(d.getTime())) return res.status(400).json({ message: "Invalid purchase date" });
        patch.purchaseDate = d;
      }
      if (req.body?.status && ["active", "depleted", "archived"].includes(req.body.status)) patch.status = req.body.status;

      const updated = (await storage.updatePallet(lot.id, userId, patch as any)) ?? lot;
      if (patch.totalCost !== undefined || req.body?.splitMethod) {
        await reallocateLot(updated, userId, parseMethod(req.body?.splitMethod));
      }
      res.json(await lotSummary(updated, userId, true));
    } catch (error) {
      console.error("Error updating lot:", error);
      res.status(500).json({ message: "Failed to update lot" });
    }
  });

  // Adds several items to a lot at once and re-splits the cost
  app.post("/api/lots/:id/items", requireAuth, checkTrialExpired, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const lot = await storage.getPallet(req.params.id, userId);
      if (!lot) return res.status(404).json({ message: "Lot not found" });

      const rows: any[] = Array.isArray(req.body?.items) ? req.body.items : [];
      const clean = rows
        .map((r) => ({
          title: String(r?.title ?? "").trim(),
          listedPrice: Math.max(0, num(r?.listedPrice)),
          quantity: Math.max(1, Math.min(9999, parseInt(r?.quantity ?? "1", 10) || 1)),
          condition: String(r?.condition ?? "").trim() || null,
          category: String(r?.category ?? "").trim() || null,
          platform: String(r?.platform ?? "").trim() || null,
        }))
        .filter((r) => r.title);
      if (clean.length === 0) return res.status(400).json({ message: "Add at least one item with a name" });
      if (clean.length > 200) return res.status(400).json({ message: "Add up to 200 items at a time" });

      // Same item limit as adding items one by one
      const user = await storage.getUser(userId);
      if (!user?.isAdmin) {
        const limit = getSubscriptionLimits(effectiveTier(user)).inventoryLimit;
        if (typeof limit === "number" && limit >= 0) {
          const current = (await storage.getInventoryByUserId(userId)).length;
          if (current + clean.length > limit) {
            return res.status(403).json({
              message: `Your plan allows ${limit} items and you have ${current}. Upgrade to add ${clean.length} more.`,
              limit,
              current,
            });
          }
        }
      }

      const code = lot.palletCode || "LOT";
      const existing = await lotItems(lot.id, userId);
      const stamp = Date.now().toString(36).slice(-4).toUpperCase();
      const acquired = lot.purchaseDate ?? new Date();
      for (let k = 0; k < clean.length; k++) {
        const r = clean[k];
        await storage.createInventoryItem({
          userId,
          palletId: lot.id,
          title: r.title,
          sku: `${code}-${String(existing.length + k + 1).padStart(3, "0")}-${stamp}`,
          quantity: r.quantity,
          listedPrice: r.listedPrice.toFixed(2),
          purchasePrice: "0.00", // set by the split below
          condition: r.condition,
          category: r.category,
          platform: r.platform,
          status: "unlisted",
          dateAcquired: acquired,
          source: lot.supplier || lot.name,
        } as any);
      }

      await reallocateLot(lot, userId, parseMethod(req.body?.splitMethod));
      res.status(201).json(await lotSummary(lot, userId, true));
    } catch (error) {
      console.error("Error adding lot items:", error);
      res.status(500).json({ message: "Failed to add items" });
    }
  });

  app.post("/api/lots/:id/split", requireAuth, checkTrialExpired, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const lot = await storage.getPallet(req.params.id, userId);
      if (!lot) return res.status(404).json({ message: "Lot not found" });
      const changed = await reallocateLot(lot, userId, parseMethod(req.body?.splitMethod));
      res.json({ changed, lot: await lotSummary(lot, userId, true) });
    } catch (error) {
      console.error("Error splitting lot cost:", error);
      res.status(500).json({ message: "Failed to split cost" });
    }
  });

  // Removes an item from the lot (the item stays in inventory) and re-splits
  app.post("/api/lots/:id/items/:itemId/remove", requireAuth, checkTrialExpired, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const lot = await storage.getPallet(req.params.id, userId);
      if (!lot) return res.status(404).json({ message: "Lot not found" });
      await db
        .update(inventoryItems)
        .set({ palletId: null, updatedAt: new Date() })
        .where(
          and(
            eq(inventoryItems.id, req.params.itemId),
            eq(inventoryItems.userId, userId),
            eq(inventoryItems.palletId, lot.id),
          ),
        );
      await reallocateLot(lot, userId, parseMethod(req.body?.splitMethod));
      res.json(await lotSummary(lot, userId, true));
    } catch (error) {
      console.error("Error removing lot item:", error);
      res.status(500).json({ message: "Failed to remove item" });
    }
  });

  // Deletes the lot; its items stay in inventory with the cost they have now
  app.delete("/api/lots/:id", requireAuth, checkTrialExpired, async (req: any, res) => {
    try {
      const userId = req.user.claims.sub;
      const lot = await storage.getPallet(req.params.id, userId);
      if (!lot) return res.status(404).json({ message: "Lot not found" });
      await db
        .update(inventoryItems)
        .set({ palletId: null, updatedAt: new Date() })
        .where(and(eq(inventoryItems.palletId, lot.id), eq(inventoryItems.userId, userId), isNotNull(inventoryItems.palletId)));
      await storage.deletePallet(lot.id, userId);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting lot:", error);
      res.status(500).json({ message: "Failed to delete lot" });
    }
  });
}
