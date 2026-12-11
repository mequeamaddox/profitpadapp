import { Request, Response, NextFunction } from 'express';
import { storage } from './storage';
import { isTrialActive, isTrialEnded } from '@shared/plans';

// Adding data needs an active free trial or an active paid plan. New accounts
// are "trial" with trialEndsAt set (see TRIAL_DAYS); once it passes, or for
// older "trial" accounts with no trialEndsAt, they must pick a plan.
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

  // Free trial: full access until trialEndsAt
  if (isTrialActive(userData)) {
    return next();
  }

  if (!userData.subscriptionTier || userData.subscriptionTier === 'trial') {
    const trialEnded = isTrialEnded(userData);
    return res.status(402).json({
      message: trialEnded ? "Your free trial has ended. Choose a plan to continue" : "Choose a plan to continue",
      needsPlan: true,
      trialEnded,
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
