import { sql } from 'drizzle-orm';
import {
  index,
  uniqueIndex,
  jsonb,
  pgTable,
  timestamp,
  varchar,
  text,
  decimal,
  integer,
  boolean,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Session storage table.
export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

// User storage table.
export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: varchar("email").unique(),
  passwordHash: text("password_hash"),
  authProvider: varchar("auth_provider").default("local"),
  lastLoginAt: timestamp("last_login_at"),
  firstName: varchar("first_name"),
  lastName: varchar("last_name"),
  profileImageUrl: varchar("profile_image_url"),
  subscriptionTier: varchar("subscription_tier").default("trial"), // "trial", "starter", "professional", "enterprise" (legacy)
  trialEndsAt: timestamp("trial_ends_at"),
  // End of the paid period. Null on a paid tier means no expiry (granted before plans expired).
  planExpiresAt: timestamp("plan_expires_at"),
  // Set when this user is a teammate on an Enterprise owner's account
  teamOwnerId: varchar("team_owner_id"),
  monthlyGoal: decimal("monthly_goal", { precision: 10, scale: 2 }).default("0.00"),
  isAdmin: boolean("is_admin").default(false),
  // Sales tax settings
  salesTaxRate: decimal("sales_tax_rate", { precision: 5, scale: 4 }).default("0.0000"), // e.g., 0.0825 for 8.25%
  taxInclusiveSales: boolean("tax_inclusive_sales").default(true), // true = tax included in sale price, false = tax added on top
  // When the last weekly summary email went out (so restarts never send twice)
  weeklyDigestSentAt: timestamp("weekly_digest_sent_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Inventory items table
export const inventoryItems = pgTable("inventory_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  palletId: varchar("pallet_id").references(() => pallets.id), // Link to pallet for cost allocation
  title: text("title").notNull(),
  sku: varchar("sku").notNull(),
  upc: varchar("upc"), // Added UPC support
  quantity: integer("quantity").default(1), // Added quantity tracking
  platform: varchar("platform"),
  category: varchar("category"),
  purchasePrice: decimal("purchase_price", { precision: 10, scale: 2 }).notNull(),
  listedPrice: decimal("listed_price", { precision: 10, scale: 2 }).notNull(),
  soldPrice: decimal("sold_price", { precision: 10, scale: 2 }), // Added sold price tracking
  status: varchar("status").default("unlisted"), // "unlisted", "listed", "sold", "returned"
  dateAcquired: timestamp("date_acquired").notNull(),
  dateListed: timestamp("date_listed"),
  dateSold: timestamp("date_sold"),
  condition: varchar("condition"),
  notes: text("notes"),
  tags: text("tags").array(),
  images: text("images").array(),
  barcode: varchar("barcode"),
  archived: boolean("archived").default(false),
  source: varchar("source"), // where it was bought: thrift store, garage sale, pallet supplier...
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Sales records table
export const salesRecords = pgTable("sales_records", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  inventoryItemId: varchar("inventory_item_id").references(() => inventoryItems.id),
  itemTitle: text("item_title").notNull(), // Denormalized for reporting
  purchasePrice: decimal("purchase_price", { precision: 10, scale: 2 }).default("0.00"), // For profit calculation
  salePrice: decimal("sale_price", { precision: 10, scale: 2 }).notNull(),
  platformFee: decimal("platform_fee", { precision: 10, scale: 2 }).default("0.00"),
  shippingCost: decimal("shipping_cost", { precision: 10, scale: 2 }).default("0.00"),
  otherFees: decimal("other_fees", { precision: 10, scale: 2 }).default("0.00"), // Additional fees
  profit: decimal("profit", { precision: 10, scale: 2 }).notNull(), // Auto-calculated profit
  saleDate: timestamp("sale_date").notNull(),
  platform: varchar("platform"),
  buyerInfo: text("buyer_info"),
  notes: text("notes"),
  tags: text("tags").array(),
  // Sales tax tracking
  salesTaxRate: decimal("sales_tax_rate", { precision: 5, scale: 4 }), // Tax rate used for this sale
  salesTaxAmount: decimal("sales_tax_amount", { precision: 10, scale: 2 }), // Actual tax amount for this sale
  taxIncluded: boolean("tax_included").default(true), // Whether tax was included in sale price
  // Returns: the sale's amounts are zeroed and the loss goes in otherFees, so every
  // total stays right; the original price is kept here for display.
  returnedAt: timestamp("returned_at"),
  returnedSalePrice: decimal("returned_sale_price", { precision: 10, scale: 2 }),
  // Set on sales imported from a marketplace report, e.g. "ebay:<order>:<item>", so re-imports skip them
  externalId: varchar("external_id"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Advanced Reminders table with notification features
export const reminders = pgTable("reminders", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  inventoryItemId: varchar("inventory_item_id").references(() => inventoryItems.id),
  salesRecordId: varchar("sales_record_id").references(() => salesRecords.id),
  title: text("title").notNull(),
  description: text("description"),
  dueDate: timestamp("due_date").notNull(),
  completed: boolean("completed").default(false),
  priority: varchar("priority").default("medium"), // low, medium, high, critical
  category: varchar("category"), // inventory, sales, marketing, admin, etc.
  isRecurring: boolean("is_recurring").default(false),
  recurringType: varchar("recurring_type"), // daily, weekly, monthly, yearly
  recurringInterval: integer("recurring_interval").default(1), // every X days/weeks/months
  recurringEndDate: timestamp("recurring_end_date"),
  lastNotified: timestamp("last_notified"),
  notificationMethods: text("notification_methods").array().default(sql`ARRAY['browser']`), // browser, email
  snoozedUntil: timestamp("snoozed_until"),
  relatedItemId: varchar("related_item_id"), // generic relation to any item
  relatedItemType: varchar("related_item_type"), // inventory, sale, expense, etc.
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Notification settings table for user preferences
export const notificationSettings = pgTable("notification_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().unique().references(() => users.id),
  browserNotifications: boolean("browser_notifications").default(true),
  emailNotifications: boolean("email_notifications").default(false),
  reminderLeadTime: integer("reminder_lead_time").default(60), // minutes before due date
  dailyDigest: boolean("daily_digest").default(false),
  weeklyReport: boolean("weekly_report").default(true),
  lowStockAlerts: boolean("low_stock_alerts").default(true),
  profitGoalAlerts: boolean("profit_goal_alerts").default(true),
  quietHoursStart: varchar("quiet_hours_start").default("22:00"),
  quietHoursEnd: varchar("quiet_hours_end").default("08:00"),
  timezone: varchar("timezone").default("UTC"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Relations
export const usersRelations = relations(users, ({ many, one }) => ({
  inventoryItems: many(inventoryItems),
  salesRecords: many(salesRecords),
  reminders: many(reminders),
  notificationSettings: one(notificationSettings),
}));

export const inventoryItemsRelations = relations(inventoryItems, ({ one, many }) => ({
  user: one(users, {
    fields: [inventoryItems.userId],
    references: [users.id],
  }),
  salesRecords: many(salesRecords),
  reminders: many(reminders),
}));

export const salesRecordsRelations = relations(salesRecords, ({ one, many }) => ({
  user: one(users, {
    fields: [salesRecords.userId],
    references: [users.id],
  }),
  inventoryItem: one(inventoryItems, {
    fields: [salesRecords.inventoryItemId],
    references: [inventoryItems.id],
  }),
  reminders: many(reminders),
}));

export const remindersRelations = relations(reminders, ({ one }) => ({
  user: one(users, {
    fields: [reminders.userId],
    references: [users.id],
  }),
  inventoryItem: one(inventoryItems, {
    fields: [reminders.inventoryItemId],
    references: [inventoryItems.id],
  }),
  salesRecord: one(salesRecords, {
    fields: [reminders.salesRecordId],
    references: [salesRecords.id],
  }),
}));

// Expense tracking table for business expenses beyond item costs
export const expenses = pgTable("expenses", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  title: text("title").notNull(),
  description: text("description"),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  category: varchar("category").notNull(), // shipping, packaging, storage, marketing, fees, equipment, etc.
  expenseDate: timestamp("expense_date").defaultNow(),
  vendor: varchar("vendor"), // who was paid
  receiptUrl: varchar("receipt_url"), // photo of receipt
  businessPurpose: text("business_purpose"), // for tax deduction documentation
  deductible: boolean("deductible").default(true),
  tags: text("tags").array(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const expensesRelations = relations(expenses, ({ one }) => ({
  user: one(users, {
    fields: [expenses.userId],
    references: [users.id],
  }),
}));

export const notificationSettingsRelations = relations(notificationSettings, ({ one }) => ({
  user: one(users, {
    fields: [notificationSettings.userId],
    references: [users.id],
  }),
}));

// Update inventory items relations to include pallet
export const updatedInventoryItemsRelations = relations(inventoryItems, ({ one, many }) => ({
  user: one(users, {
    fields: [inventoryItems.userId],
    references: [users.id],
  }),
  pallet: one(pallets, {
    fields: [inventoryItems.palletId],
    references: [pallets.id],
  }),
  salesRecords: many(salesRecords),
  reminders: many(reminders),
}));

// Update users relations to include expenses and pallets
export const updatedUsersRelations = relations(users, ({ many }) => ({
  inventoryItems: many(inventoryItems),
  salesRecords: many(salesRecords),
  reminders: many(reminders),
  expenses: many(expenses),
  pallets: many(pallets),
}));

// Insert schemas
export const insertInventoryItemSchema = createInsertSchema(inventoryItems).omit({
  id: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
});

export const insertSalesRecordSchema = createInsertSchema(salesRecords).omit({
  id: true,
  userId: true,
  returnedAt: true,
  returnedSalePrice: true,
  externalId: true,
  createdAt: true,
  updatedAt: true,
}).partial({
  salesTaxRate: true,
  salesTaxAmount: true,
  taxIncluded: true,
});

export const insertReminderSchema = createInsertSchema(reminders).omit({
  id: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
});

export const insertNotificationSettingsSchema = createInsertSchema(notificationSettings).omit({
  id: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
});

export const insertExpenseSchema = createInsertSchema(expenses).omit({
  id: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
});

// Pallets table for liquidation pallet tracking
export const pallets = pgTable("pallets", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  palletCode: varchar("pallet_code"), // Short code for SKU generation (e.g., PL01, PL02)
  name: varchar("name").notNull(),
  description: text("description"),
  supplier: varchar("supplier"),
  purchaseDate: timestamp("purchase_date").defaultNow(),
  totalCost: decimal("total_cost", { precision: 10, scale: 2 }).notNull(),
  totalItems: integer("total_items").notNull(),
  workingItems: integer("working_items"),
  damagedItems: integer("damaged_items"),
  status: varchar("status").notNull().default("active"), // active, depleted, archived
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertPalletSchema = createInsertSchema(pallets).omit({
  id: true,
  userId: true,
  createdAt: true,
  updatedAt: true,
});

export const upsertUserSchema = createInsertSchema(users).omit({
  createdAt: true,
  updatedAt: true,
});

// Types
export type UpsertUser = z.infer<typeof upsertUserSchema>;
export type User = typeof users.$inferSelect;

// Enterprise team invitations. The link only works for the invited email.
export const teamInvites = pgTable("team_invites", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  ownerId: varchar("owner_id").notNull().references(() => users.id),
  email: varchar("email").notNull(),
  token: varchar("token").notNull().unique(),
  createdAt: timestamp("created_at").defaultNow(),
  acceptedAt: timestamp("accepted_at"),
  acceptedBy: varchar("accepted_by"),
});

export type TeamInvite = typeof teamInvites.$inferSelect;

// Expenses that log themselves every month (store subscriptions, software, storage...)
export const recurringExpenses = pgTable("recurring_expenses", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  title: text("title").notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  category: varchar("category").notNull(),
  vendor: varchar("vendor"),
  deductible: boolean("deductible").default(true),
  dayOfMonth: integer("day_of_month").notNull(), // 1-31; short months use their last day
  lastLoggedMonth: varchar("last_logged_month").notNull(), // "YYYY-MM"
  createdAt: timestamp("created_at").defaultNow(),
});

export type RecurringExpense = typeof recurringExpenses.$inferSelect;

// Business miles driven (sourcing runs, post office, supply pickups) for the mileage deduction
export const mileageTrips = pgTable("mileage_trips", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  tripDate: timestamp("trip_date").notNull(),
  miles: decimal("miles", { precision: 8, scale: 1 }).notNull(),
  purpose: text("purpose").notNull(),
  route: text("route"), // e.g. "Home → Goodwill → Post office"
  ratePerMile: decimal("rate_per_mile", { precision: 5, scale: 3 }).notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export type MileageTrip = typeof mileageTrips.$inferSelect;

// Every PayPal payment for a plan (for the admin dashboard and refunds)
export const payments = pgTable("payments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  plan: varchar("plan").notNull(),
  period: varchar("period").notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  paypalOrderId: varchar("paypal_order_id"),
  paypalCaptureId: varchar("paypal_capture_id"),
  refundedAt: timestamp("refunded_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export type Payment = typeof payments.$inferSelect;

// One-time "forgot password" links. Only a hash of the token is stored.
export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  tokenHash: varchar("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const palletsRelations = relations(pallets, ({ one, many }) => ({
  user: one(users, {
    fields: [pallets.userId],
    references: [users.id],
  }),
  inventoryItems: many(inventoryItems),
}));

export type Pallet = typeof pallets.$inferSelect;
export type InsertPallet = typeof pallets.$inferInsert;
export type InsertPalletForm = z.infer<typeof insertPalletSchema>;
export type InsertInventoryItem = z.infer<typeof insertInventoryItemSchema>;
export type InventoryItem = typeof inventoryItems.$inferSelect;
export type InsertSalesRecord = z.infer<typeof insertSalesRecordSchema>;
export type SalesRecord = typeof salesRecords.$inferSelect;
export type InsertReminder = z.infer<typeof insertReminderSchema>;
export type Reminder = typeof reminders.$inferSelect;
export type InsertExpense = z.infer<typeof insertExpenseSchema>;
export type Expense = typeof expenses.$inferSelect;
export type InsertNotificationSettings = z.infer<typeof insertNotificationSettingsSchema>;
export type NotificationSettings = typeof notificationSettings.$inferSelect;

// Dashboard metrics types
export interface DashboardMetrics {
  totalSales: string;
  totalProfit: string;
  itemsSold: number;
  monthlyGoalProgress: number;
  monthlyGoal: string;
  recentSales: SalesRecord[];
  revenueData: Array<{ month: string; revenue: number }>;
  inventoryStats: {
    totalItems: number;
    activeListings: number;
    lowStock: number;
  };
  inventoryValue: {
    totalInvestment: string;
    potentialRevenue: string;
    potentialProfit: string;
    itemCount: number;
  };
  salesChange?: string;
  profitChange?: string;
  itemsSoldChange?: string;
}

// ---------- Email funnel ----------

// People who asked for the free cheat sheet on the homepage
export const leads = pgTable("leads", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  email: varchar("email").notNull().unique(), // lowercased
  source: varchar("source"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Every funnel email sent; the unique key means no one gets the same email twice
export const emailLog = pgTable(
  "email_log",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    recipient: varchar("recipient").notNull(), // lowercased email
    campaign: varchar("campaign").notNull(),
    step: varchar("step").notNull(),
    sentAt: timestamp("sent_at").defaultNow(),
  },
  (t) => [uniqueIndex("email_log_once").on(t.recipient, t.campaign, t.step)],
);

// Addresses that unsubscribed from funnel emails
export const emailSuppressions = pgTable("email_suppressions", {
  email: varchar("email").primaryKey(), // lowercased
  createdAt: timestamp("created_at").defaultNow(),
});

export type Lead = typeof leads.$inferSelect;

// ---------- Auto-renew (PayPal Subscriptions) ----------
export const subscriptions = pgTable("subscriptions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  paypalSubscriptionId: varchar("paypal_subscription_id").notNull().unique(),
  plan: varchar("plan").notNull(),
  period: varchar("period").notNull(),
  // PayPal status: APPROVAL_PENDING, APPROVED, ACTIVE, SUSPENDED, CANCELLED, EXPIRED (ABANDONED = never approved)
  status: varchar("status").notNull(),
  nextBillingAt: timestamp("next_billing_at"),
  // Time of the last PayPal payment applied to the plan, so each is applied once
  lastPaymentAt: timestamp("last_payment_at"),
  cancelledAt: timestamp("cancelled_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type Subscription = typeof subscriptions.$inferSelect;

// ---------- Site visits (first-party, anonymous) ----------
export const siteVisits = pgTable(
  "site_visits",
  {
    id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
    visitorId: varchar("visitor_id").notNull(), // random id kept in the visitor's browser
    userId: varchar("user_id"), // set once they're signed in
    path: varchar("path").notNull(),
    source: varchar("source").notNull(), // TikTok, Google, Email, Direct...
    referrerHost: varchar("referrer_host"),
    campaign: varchar("campaign"),
    device: varchar("device"),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [index("site_visits_created_at").on(t.createdAt), index("site_visits_visitor").on(t.visitorId)],
);
