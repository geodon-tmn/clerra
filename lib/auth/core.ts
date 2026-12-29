import { LEGAL } from "../legal";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Database } from "@/db";
import { loginTokens, sessions, users, type Role, type User } from "@/db/schema";
import { hashCode, hashPassword, newSetupCode, passwordProblem, verifyPassword } from "./password";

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
  return { sessionToken: await openSession(db, user), user };
}

/** Start a session for someone who has just proved who they are. Returns the cookie token. */
async function openSession(db: Database, user: User) {
  const sessionToken = newToken();
  await db.insert(sessions).values({
    userId: user.id,
    tokenHash: hashToken(sessionToken),
    expiresAt: new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000),
  });
  await db.update(users).set({ lastSignInAt: new Date(), failedSignIns: 0, lockedUntil: null }).where(eq(users.id, user.id));
  return sessionToken;
}

/* ---------- Passwords and setup codes (POR-01) ----------
 * An admin enrols each person by email. Clerra makes a one-time setup code that the admin passes on
 * (WhatsApp, phone). The person signs in with their email and that code, then chooses a password.
 * A reset makes a new code and clears the old password, so the same steps apply.
 * The ADMIN_EMAIL account uses the ADMIN_SETUP_CODE secret in place of a code, which also lets the
 * owner of the Replit get back in if they forget their password.
 */
export const SETUP_CODE_DAYS = 14;
export const MAX_FAILED_SIGN_INS = 8;
export const LOCK_MINUTES = 15;

const sameHex = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** A new setup code for this person. Clears their password and signs them out everywhere. */
export async function issueSetupCode(db: Database, userId: string) {
  const code = newSetupCode();
  await db
    .update(users)
    .set({ setupCodeHash: hashCode(code), setupCodeExpiresAt: new Date(Date.now() + SETUP_CODE_DAYS * 86_400_000), passwordHash: null, failedSignIns: 0, lockedUntil: null })
    .where(eq(users.id, userId));
  await db.delete(sessions).where(eq(sessions.userId, userId));
  return code;
}

export type SignInResult =
  | { kind: "session"; sessionToken: string; user: User }
  | { kind: "choose"; token: string; user: User }
  | { kind: "locked" }
  | null;

/**
 * Sign in with an email and a password, or a setup code when no password has been chosen.
 * A setup code leads to choosing a password (a 15-minute token). Wrong attempts are counted and
 * the account is locked for a while after too many. Null says nothing about whether the email exists.
 */
export async function signInWithPassword(
  db: Database,
  email: string,
  secret: string,
  env: { adminEmail?: string; adminCode?: string } = { adminEmail: process.env.ADMIN_EMAIL, adminCode: process.env.ADMIN_SETUP_CODE },
): Promise<SignInResult> {
  const now = new Date();
  const adminCode = env.adminCode?.trim();
  const isOwnerAdmin = !!env.adminEmail && normalizeEmail(env.adminEmail) === normalizeEmail(email);
  let user = await findUserByEmail(db, email);
  if (!user && isOwnerAdmin && adminCode) {
    [user] = await db.insert(users).values({ name: "Admin", email: normalizeEmail(email), role: "admin" }).returning();
  }
  if (!user || !user.active || !secret) return null;
  if (user.lockedUntil && user.lockedUntil > now) return { kind: "locked" };

  if (user.passwordHash && (await verifyPassword(secret, user.passwordHash))) {
    return { kind: "session", sessionToken: await openSession(db, user), user };
  }
  const codeOk = !user.passwordHash && !!user.setupCodeHash && !!user.setupCodeExpiresAt && user.setupCodeExpiresAt > now && sameHex(hashCode(secret), user.setupCodeHash);
  const ownerOk = isOwnerAdmin && user.role === "admin" && !!adminCode && adminCode.length >= 8 && sameHex(hashToken(secret.trim()), hashToken(adminCode));
  if (codeOk || ownerOk) {
    const token = newToken();
    await db.insert(loginTokens).values({ userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + LOGIN_TTL_MINUTES * 60_000) });
    await db.update(users).set({ failedSignIns: 0, lockedUntil: null }).where(eq(users.id, user.id));
    return { kind: "choose", token, user };
  }
  const failed = user.failedSignIns + 1;
  await db
    .update(users)
    .set(failed >= MAX_FAILED_SIGN_INS ? { failedSignIns: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } : { failedSignIns: failed })
    .where(eq(users.id, user.id));
  return null;
}

/** The person a choose-a-password token belongs to, if it's still good. Doesn't use it up. */
export async function userForChooseToken(db: Database, token: string) {
  const [row] = await db
    .select({ user: users })
    .from(loginTokens)
    .innerJoin(users, eq(users.id, loginTokens.userId))
    .where(and(eq(loginTokens.tokenHash, hashToken(token)), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, new Date())))
    .limit(1);
  return row?.user.active ? row.user : null;
}

/** Save the password they chose, use up the token and the setup code, and sign them in. */
export async function choosePassword(db: Database, token: string, password: string, confirm: string, acceptedTerms: boolean) {
  const user = await userForChooseToken(db, token);
  if (!user) return { error: "expired" as const };
  if (!acceptedTerms) return { error: "Please read and accept the Terms and Privacy statement to continue." };
  if (password !== confirm) return { error: "The two passwords don't match." };
  const problem = passwordProblem(password, user.email);
  if (problem) return { error: problem };
  const result = await redeemLoginToken(db, token);
  if (!result) return { error: "expired" as const };
  // Saving the password is where the person accepts the Terms and Privacy statement (WEB-05).
  await db.update(users).set({ passwordHash: await hashPassword(password), setupCodeHash: null, setupCodeExpiresAt: null, termsVersion: LEGAL.VERSION, termsAcceptedAt: new Date() }).where(eq(users.id, user.id));
  return { sessionToken: result.sessionToken, user: result.user };
}

/** Has the person accepted the current Terms and Privacy statement? (WEB-05) */
export const acceptedCurrentTerms = (user: Pick<User, "termsVersion">) => user.termsVersion === LEGAL.VERSION;

/** Record that the person accepted the current Terms and Privacy statement (WEB-05). */
export async function acceptTerms(db: Database, userId: string) {
  await db.update(users).set({ termsVersion: LEGAL.VERSION, termsAcceptedAt: new Date() }).where(eq(users.id, userId));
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
