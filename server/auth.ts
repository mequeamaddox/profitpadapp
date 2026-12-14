import bcrypt from "bcrypt";
import session from "express-session";
import connectPg from "connect-pg-simple";
import type { Express, RequestHandler } from "express";
import { pool } from "./db";
import { storage } from "./storage";
import { resolveAccount } from "./team";
import { db } from "./db";
import { payments, users } from "@shared/schema";
import { eq } from "drizzle-orm";
import { hasNoPlan, newTrialEnd } from "@shared/plans";

/**
 * Accounts made before the free trial existed never got one. Start it the
 * first time they come back, unless they've ever paid (a refunded customer
 * doesn't get a new trial). Teammates and admins never need one.
 */
async function startLegacyTrial(user: any) {
  if (!user || user.isAdmin || user.teamOwnerId || user.trialEndsAt || !hasNoPlan(user)) return user;
  const [paid] = await db.select({ id: payments.id }).from(payments).where(eq(payments.userId, user.id)).limit(1);
  if (paid) return user;
  const [updated] = await db
    .update(users)
    .set({ trialEndsAt: newTrialEnd(), updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .returning();
  return updated ?? user;
}

const PgSession = connectPg(session);

const SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET) {
  throw new Error("SESSION_SECRET must be set");
}

const SESSION_COOKIE_NAME = "profitpad.sid";

export function setupSession(app: Express) {
  app.set("trust proxy", 1);

  app.use(
    session({
      store: new PgSession({
        pool,
        tableName: "sessions",
        createTableIfMissing: true,
      }),
      secret: SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      name: SESSION_COOKIE_NAME,
      cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 1000 * 60 * 60 * 24 * 7,
      },
    }),
  );
}

function sanitizeUser(user: any) {
  if (!user) return null;

  const { passwordHash, ...safeUser } = user;
  return safeUser;
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

async function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash);
}

export const requireAuth: RequestHandler = async (req: any, res, next) => {
  const userId = req.session?.userId;

  if (!userId) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  try {
    const account = await resolveAccount(userId);
    if (!account) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    // sub is the account whose data is used (the owner's, for teammates);
    // userId is the person actually signed in.
    req.user = {
      claims: {
        sub: account.accountId,
        userId,
        teamRole: account.teamRole,
      },
    };
  } catch (error) {
    return next(error);
  }

  next();
};

export async function registerHandler(req: any, res: any) {
  try {
    const { email, password, firstName, lastName } = req.body ?? {};

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    if (String(password).length < 8) {
      return res.status(400).json({ message: "Use a password with at least 8 characters" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    const existingUser = await storage.getUserByEmail(normalizedEmail);
    if (existingUser) {
      return res.status(409).json({
        message: "An account with that email already exists",
      });
    }

    const passwordHash = await hashPassword(String(password));

    const user = await storage.createLocalUser({
      email: normalizedEmail,
      passwordHash,
      authProvider: "local",
      firstName: firstName || null,
      lastName: lastName || null,
      subscriptionTier: "trial",
      trialEndsAt: newTrialEnd(),
    });

    req.session.userId = user.id;

    return res.status(201).json(sanitizeUser(user));
  } catch (error) {
    console.error("Register error:", error);
    return res.status(500).json({
      message: "Failed to register user",
    });
  }
}

export async function loginHandler(req: any, res: any) {
  try {
    const { email, password } = req.body ?? {};

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    const user = await storage.getUserByEmail(normalizedEmail);
    if (!user || !user.passwordHash) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const isValid = await verifyPassword(String(password), user.passwordHash);
    if (!isValid) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    req.session.userId = user.id;
    await storage.updateUserLoginMetadata(user.id);

    const freshUser = await storage.getUser(user.id);

    return res.json(sanitizeUser(freshUser));
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({
      message: "Failed to login",
    });
  }
}

export async function logoutHandler(req: any, res: any) {
  try {
    req.session.destroy((err: any) => {
      if (err) {
        console.error("Logout session destroy error:", err);
        return res.status(500).json({
          message: "Failed to logout",
        });
      }

      res.clearCookie(SESSION_COOKIE_NAME);
      return res.json({ success: true });
    });
  } catch (error) {
    console.error("Logout error:", error);
    return res.status(500).json({
      message: "Failed to logout",
    });
  }
}

export async function currentUserHandler(req: any, res: any) {
  try {
    const userId = req.session?.userId;

    if (!userId) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const account = await resolveAccount(userId);
    if (!account) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    if (!account.owner) account.user = await startLegacyTrial(account.user);

    // Teammates see the owner's plan, since that's what applies to them
    const plan = account.owner
      ? {
          subscriptionTier: account.owner.subscriptionTier,
          trialEndsAt: account.owner.trialEndsAt,
          planExpiresAt: account.owner.planExpiresAt,
        }
      : {};

    return res.json({
      ...sanitizeUser(account.user),
      ...plan,
      teamRole: account.teamRole,
      teamOwnerName: account.owner
        ? [account.owner.firstName, account.owner.lastName].filter(Boolean).join(" ") ||
          account.owner.email
        : null,
    });
  } catch (error) {
    console.error("Current user error:", error);
    return res.status(500).json({
      message: "Failed to load current user",
    });
  }
}