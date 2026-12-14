import { Request, Response, NextFunction } from 'express';
import { storage } from './storage';
import { hasNoPlan, trialActive } from '@shared/plans';

// Adding data needs an active paid plan or a free trial that's still running.
// The "trial" tier means "hasn't paid"; trialEndsAt says whether the trial is on.
export const checkTrialExpired = async (req: Request, res: Response, next: NextFunction) => {
  const user = req.user as any;
  
  if (!user || !user.claims?.sub) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  const userData = await storage.getUser(user.claims.sub);
  
  if (!userData) {
    return res.status(401).json({ message: "User not found" });
  }

  // Admin users bypass all subscription checks
  if (userData.isAdmin) {
    return next();
  }

  if (hasNoPlan(userData)) {
    if (trialActive(userData)) return next();
    return res.status(402).json({
      message: userData.trialEndsAt ? "Your free trial has ended. Choose a plan to keep adding data." : "Choose a plan to continue",
      needsPlan: true,
      trialEnded: !!userData.trialEndsAt,
    });
  }

  // Check if a paid plan has run out (null expiry = no expiry)
  if (userData.subscriptionTier !== 'trial' && userData.planExpiresAt) {
    if (new Date() > new Date(userData.planExpiresAt)) {
      return res.status(402).json({
        message: "Plan expired",
        planExpired: true,
        planExpiredAt: userData.planExpiresAt
      });
    }
  }

  next();
};
