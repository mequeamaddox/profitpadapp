import crypto from "crypto";
import type { Express } from "express";
import { appUrl } from "./email";

/**
 * eBay Marketplace Account Deletion notifications. eBay requires every
 * production app to have this endpoint before it issues API keys.
 *
 * - GET  ?challenge_code=...  -> prove we own the endpoint
 * - POST                       -> an eBay user closed their account
 *
 * Setup (Railway): EBAY_VERIFICATION_TOKEN = the same 32-80 character token
 * entered in the eBay developer portal. The endpoint URL entered there must be
 * exactly https://profitpadapp.com/api/ebay/account-deletion
 */
export const EBAY_DELETION_PATH = "/api/ebay/account-deletion";

export function registerEbayRoutes(app: Express) {
  app.get(EBAY_DELETION_PATH, (req, res) => {
    const challengeCode = String(req.query.challenge_code ?? "");
    const token = process.env.EBAY_VERIFICATION_TOKEN;
    if (!challengeCode || !token) {
      return res.status(400).json({ message: "Missing challenge code or verification token" });
    }
    const endpoint = process.env.EBAY_DELETION_ENDPOINT || `${appUrl()}${EBAY_DELETION_PATH}`;
    const challengeResponse = crypto
      .createHash("sha256")
      .update(challengeCode)
      .update(token)
      .update(endpoint)
      .digest("hex");
    res.json({ challengeResponse });
  });

  app.post(EBAY_DELETION_PATH, (req, res) => {
    // ProfitPad doesn't store eBay account data yet. Once "Connect eBay" is
    // built, this is where that user's eBay tokens get deleted.
    const userId = req.body?.notification?.data?.userId;
    console.log(`eBay account deletion notice received${userId ? ` for eBay user ${userId}` : ""}`);
    res.status(204).end();
  });
}
