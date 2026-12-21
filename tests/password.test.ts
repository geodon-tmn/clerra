import { beforeEach, describe, expect, it } from "vitest";
import { testDb, type Database } from "@/db";
import { choosePassword, createLoginToken, issueSetupCode, MAX_FAILED_SIGN_INS, signInWithPassword, userForSession } from "@/lib/auth/core";
import { hashPassword, passwordProblem, tidyCode, verifyPassword } from "@/lib/auth/password";
import { addPerson, createClient, newSetupCodeFor } from "@/lib/clients";
import type { User } from "@/db/schema";

let db: Database;
let admin: User;
let person: User;
let clientId: string;
const env = { adminEmail: "boss@clerra.test", adminCode: "owner-recovery-code" };

beforeEach(async () => {
  db = (await testDb()) as unknown as Database;
  admin = (await createLoginToken(db, "boss@clerra.test", "boss@clerra.test"))!.user;
  const c = await createClient(db, admin, { name: "Bay Street Kitchen", vatRegistered: true, currency: "BBD", booksType: "qbo", approvalMode: "client_approves" });
  clientId = c.id;
  person = await addPerson(db, admin, c.id, { name: "Dana Clarke", email: "dana@bay.test", role: "owner" });
});

describe("passwords (POR-01)", () => {
  it("hashes and checks passwords", async () => {
    const h = await hashPassword("correct horse battery");
    expect(h.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("correct horse battery", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
    expect(passwordProblem("short", "a@b.c")).toMatch(/10/);
    expect(passwordProblem("dana@bay.test", "Dana@bay.test")).toMatch(/email/);
    expect(passwordProblem("aaaaaaaaaaaa", "a@b.c")).not.toBeNull();
    expect(passwordProblem("bistro on bay street", "a@b.c")).toBeNull();
  });

  it("enrolled people can't sign in with any password before getting a setup code", async () => {
    expect(await signInWithPassword(db, "dana@bay.test", "anything at all", env)).toBeNull();
  });

  it("first sign-in: setup code, then choose a password, then sign in with it", async () => {
    const code = await newSetupCodeFor(db, admin, clientId, person.id);
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const r = await signInWithPassword(db, "DANA@bay.test", ` ${code.toLowerCase().replace("-", " ")} `, env);
    expect(r?.kind).toBe("choose");
    if (r?.kind !== "choose") return;
    expect(await choosePassword(db, r.token, "bistro on bay street", "bistro on bay streeT")).toEqual({ error: "The two passwords don't match." });
    expect(await choosePassword(db, r.token, "short", "short")).toHaveProperty("error");
    const done = await choosePassword(db, r.token, "bistro on bay street", "bistro on bay street");
    expect("sessionToken" in done && (await userForSession(db, done.sessionToken))?.id).toBe(person.id);
    expect(await choosePassword(db, r.token, "another long one", "another long one")).toEqual({ error: "expired" }); // token used
    expect(await signInWithPassword(db, "dana@bay.test", code, env)).toBeNull(); // code used up
    const again = await signInWithPassword(db, "dana@bay.test", "bistro on bay street", env);
    expect(again?.kind).toBe("session");
  });

  it("a reset clears the password, signs them out, and works the same way", async () => {
    const r = await signInWithPassword(db, "dana@bay.test", await issueSetupCode(db, person.id), env);
    if (r?.kind !== "choose") throw new Error("expected choose");
    const s = await choosePassword(db, r.token, "bistro on bay street", "bistro on bay street");
    if (!("sessionToken" in s)) throw new Error("expected session");
    const code = await newSetupCodeFor(db, admin, clientId, person.id);
    expect(await userForSession(db, s.sessionToken)).toBeNull();
    expect(await signInWithPassword(db, "dana@bay.test", "bistro on bay street", env)).toBeNull();
    expect((await signInWithPassword(db, "dana@bay.test", code, env))?.kind).toBe("choose");
  });

  it("locks the account after too many wrong tries", async () => {
    await issueSetupCode(db, person.id);
    for (let i = 0; i < MAX_FAILED_SIGN_INS; i++) expect(await signInWithPassword(db, "dana@bay.test", `WRONG-${i}`, env)).toBeNull();
    expect(await signInWithPassword(db, "dana@bay.test", "anything", env)).toEqual({ kind: "locked" });
  });

  it("the owner's admin account uses ADMIN_SETUP_CODE, and only that account", async () => {
    expect((await signInWithPassword(db, "boss@clerra.test", "owner-recovery-code", env))?.kind).toBe("choose");
    expect(await signInWithPassword(db, "dana@bay.test", "owner-recovery-code", env)).toBeNull();
    expect(await signInWithPassword(db, "boss@clerra.test", "owner-recovery-code", { adminEmail: "boss@clerra.test" })).toBeNull();
    // A brand-new database: the admin account is created on first sign-in with the code
    const fresh = (await testDb()) as unknown as Database;
    expect((await signInWithPassword(fresh, "boss@clerra.test", "owner-recovery-code", env))?.kind).toBe("choose");
  });

  it("only admins make setup codes", async () => {
    await expect(newSetupCodeFor(db, person, clientId, person.id)).rejects.toThrow();
    expect(tidyCode("ab-cd 12")).toBe("ABCD12");
  });
});
