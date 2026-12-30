import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import type { Role, User } from "@/db/schema";
import { SESSION_COOKIE, userForSession } from "./core";

/** The signed-in user, or null. */
/** Looked up once per page render, however many layouts and pages ask (NFR-01). */
const userForToken = cache(async (token: string | undefined) => userForSession(await getDb(), token));

export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  return userForToken(jar.get(SESSION_COOKIE)?.value);
}

/** The signed-in user with one of these roles; otherwise off to sign-in or home (ADM-07). */
export async function requireUser(roles?: Role[]): Promise<User> {
  const user = await currentUser();
  if (!user) redirect("/signin");
  if (roles && !roles.includes(user.role)) redirect(user.role === "admin" || user.role === "reviewer" ? "/admin" : "/app");
  return user;
}

/** For API routes: the user if allowed, else null. */
export async function userWithRole(roles: Role[]): Promise<User | null> {
  const user = await currentUser();
  return user && roles.includes(user.role) ? user : null;
}

/** Set the sign-in cookie from a server action (same settings as setSessionCookie). */
export async function setSessionCookieFromAction(token: string) {
  const { headers } = await import("next/headers");
  const { SESSION_TTL_DAYS } = await import("./core");
  const h = await headers();
  const https = (h.get("x-forwarded-proto") ?? "").split(",")[0].trim() === "https";
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: https, path: "/", maxAge: SESSION_TTL_DAYS * 86_400 });
}
