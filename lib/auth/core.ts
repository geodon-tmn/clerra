import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { loginTokens, sessions, users, type Role, type User } from "@/db/schema";

export const LOGIN_TTL_MINUTES = 15;
export const SESSION_TTL_DAYS = 30;
export const SESSION_COOKIE = "clerra_session";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(32).toString("base64url");

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export async function findUserByEmail(db: Database, email: string): Promise<User | undefined> {
  const [u] = await db.select().from(users).where(sql`lower(${users.email}) = ${normalizeEmail(email)}`).limit(1);
  return u;
}

/**
 * Create a one-time sign-in token for an active user. The first sign-in with
 * ADMIN_EMAIL creates the admin account. Returns null for unknown emails; the
 * caller must not reveal which emails exist.
 */
export async function createLoginToken(db: Database, email: string, adminEmail = process.env.ADMIN_EMAIL) {
  let user = await findUserByEmail(db, email);
  if (!user && adminEmail && normalizeEmail(adminEmail) === normalizeEmail(email)) {
    [user] = await db.insert(users).values({ name: "Admin", email: normalizeEmail(email), role: "admin" }).returning();
  }
  if (!user || !user.active) return null;
  const token = newToken();
  await db.insert(loginTokens).values({
    userId: user.id,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + LOGIN_TTL_MINUTES * 60_000),
  });
  return { token, user };
}

/** Use a sign-in token once and open a session. Returns the session token for the cookie. */
export async function redeemLoginToken(db: Database, token: string) {
  const now = new Date();
  const [row] = await db
    .update(loginTokens)
    .set({ usedAt: now })
    .where(and(eq(loginTokens.tokenHash, hashToken(token)), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, now)))
    .returning();
  if (!row) return null;
  const [user] = await db.select().from(users).where(eq(users.id, row.userId)).limit(1);
  if (!user?.active) return null;
  const sessionToken = newToken();
  await db.insert(sessions).values({
    userId: user.id,
    tokenHash: hashToken(sessionToken),
    expiresAt: new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000),
  });
  await db.update(users).set({ lastSignInAt: now }).where(eq(users.id, user.id));
  return { sessionToken, user };
}

export async function userForSession(db: Database, sessionToken: string | undefined): Promise<User | null> {
  if (!sessionToken) return null;
  const [row] = await db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(sessionToken)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return row && row.user.active ? row.user : null;
}

export async function endSession(db: Database, sessionToken: string | undefined) {
  if (sessionToken) await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(sessionToken)));
}

/** Staff roles see every business; owners and staff see only their own (NFR-03). */
export const isStaffRole = (r: Role) => r === "admin" || r === "reviewer";

export function canSeeClient(user: Pick<User, "role" | "clientId">, clientId: string) {
  return isStaffRole(user.role) || user.clientId === clientId;
}

/** Where a user lands after signing in. */
export const homeFor = (r: Role) => (isStaffRole(r) ? "/admin" : "/app");
