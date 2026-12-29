import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { migrateDb, testDb } from "@/db";
import { missingColumns } from "@/db/repair";

describe("database self-repair (NFR-05)", () => {
  it("adds columns the update record claims were added but aren't there", async () => {
    const db = await testDb();
    expect(await missingColumns(db as never)).toEqual([]);
    // Production's state: every update recorded as applied, but these columns never made it.
    await db.execute(sql`alter table documents drop column exported_at`);
    await db.execute(sql`drop table exports`);
    await db.execute(sql`alter table users drop column terms_version`);
    await db.execute(sql`alter table users drop column terms_accepted_at`);
    expect(await missingColumns(db as never)).toEqual(
      expect.arrayContaining(["documents.exported_at", "users.terms_version", "exports.id"]),
    );
    await migrateDb(db as never);
    expect(await missingColumns(db as never)).toEqual([]);
    // The queries from the production log now work.
    await db.execute(sql`select exported_at from documents limit 1`);
    await db.execute(sql`select terms_version, terms_accepted_at from users limit 1`);
  });

  it("does nothing on a healthy database", async () => {
    const db = await testDb();
    await migrateDb(db as never);
    expect(await missingColumns(db as never)).toEqual([]);
  });
});
