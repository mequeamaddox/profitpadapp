// Subscription tier limits and feature access control
export interface SubscriptionLimits {
  inventoryLimit: number;
  salesLimit: number;
  remindersLimit: number;
  csvImport: boolean;
  advancedAnalytics: boolean;
  multiPlatform: boolean;
  teamAccess: boolean;
  customReporting: boolean;
  apiAccess: boolean;
  prioritySupport: boolean;
}

export const SUBSCRIPTION_LIMITS: Record<string, SubscriptionLimits> = {
  // Free trial: the full Professional feature set for TRIAL_DAYS. Once the
  // trial ends, checkTrialExpired blocks adding data until they pick a plan.
  trial: {
    inventoryLimit: -1,
    salesLimit: -1,
    remindersLimit: -1,
    csvImport: true,
    advancedAnalytics: true,
    multiPlatform: true,
    teamAccess: false,
    customReporting: true,
    apiAccess: false,
    prioritySupport: true,
  },
  starter: {
    inventoryLimit: 250,
    salesLimit: 250,
    remindersLimit: 50,
    csvImport: false,
    advancedAnalytics: false,
    multiPlatform: true,
    teamAccess: false,
    customReporting: false,
    apiAccess: false,
    prioritySupport: false,
  },
  professional: {
    inventoryLimit: -1, // unlimited
    salesLimit: -1,
    remindersLimit: -1,
    csvImport: true,
    advancedAnalytics: true,
    multiPlatform: true,
    teamAccess: false,
    customReporting: true,
    apiAccess: false,
    prioritySupport: true,
  },
  enterprise: {
    inventoryLimit: -1, // unlimited
    salesLimit: -1, // unlimited
    remindersLimit: -1, // unlimited
    csvImport: true,
    advancedAnalytics: true,
    multiPlatform: true,
    teamAccess: true,
    customReporting: true,
    apiAccess: false,
    prioritySupport: true,
  },
};

export function getSubscriptionLimits(tier: string): SubscriptionLimits {
  return SUBSCRIPTION_LIMITS[tier] || SUBSCRIPTION_LIMITS.trial;
}

export function canPerformAction(
  tier: string,
  action: keyof SubscriptionLimits,
  currentCount?: number
): boolean {
  const limits = getSubscriptionLimits(tier);
  const actionLimit = limits[action];
  
  if (typeof actionLimit === 'boolean') {
    return actionLimit;
  }
  
  if (typeof actionLimit === 'number') {
    if (actionLimit === -1) return true; // unlimited
    if (currentCount === undefined) return true;
    return currentCount < actionLimit;
  }
  
  return false;
}