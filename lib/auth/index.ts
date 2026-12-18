import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import type { Role, User } from "@/db/schema";
import { SESSION_COOKIE, userForSession } from "./core";

/** The signed-in user, or null. */
export async function currentUser(): Promise<User | null> {
  const jar = await cookies();
  return userForSession(await getDb(), jar.get(SESSION_COOKIE)?.value);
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
