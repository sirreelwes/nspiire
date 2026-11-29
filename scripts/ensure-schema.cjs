/**
 * Brings the production database up to the schema this build expects, before
 * the build — run by `vercel-build` in package.json, on production only.
 *
 * Why not `prisma migrate deploy` here: what production's _prisma_migrations
 * table has recorded is not known from the repo, and a migrate deploy that
 * meets tables it thinks are new fails half-applied and blocks every deploy
 * after it. So this applies named migrations whose SQL is idempotent, and
 * records each in _prisma_migrations (when that table exists) with the same
 * checksum Prisma would write, so a later migrate deploy treats it as done.
 *
 *   1. call_visibility — Call.visibility.
 *   2. retire_scout — Nspiire stopped being an agency that searches the web
 *      for brands and pitches them; it is a place brands bring campaigns to.
 *      BEFORE its tables are dropped, the deals that came out of the old
 *      pipeline are purged: every Deal not born from a chosen CallApplication
 *      or an accepted BrandInterest, with its transitions, interactions,
 *      contracts, deliverables and submissions. A deal with any Funding or
 *      Invoice row is KEPT and listed in the build log, so no money trail is
 *      deleted — that decision is a person's. Then every Opportunity and
 *      Contact goes, and the migration drops them.
 *
 *      The purge runs only while the "Opportunity" table still exists, so it
 *      happens once: after the drop it can never fire again, and a deal
 *      created later is never at risk from it. Purge and drop run in one
 *      transaction — a failure leaves the database exactly as it was.
 *
 * Refuses to touch a database with no "Call" table: that is not Nspiire's.
 * Any failure fails the build, which leaves the previous deployment serving.
 */
const { readFileSync } = require("node:fs");
const { createHash, randomUUID } = require("node:crypto");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");

const VISIBILITY = "20261128120000_call_visibility";
const RETIRE_SCOUT = "20261129120000_retire_scout";

function migrationSql(name) {
  return readFileSync(
    path.join(__dirname, "..", "prisma", "migrations", name, "migration.sql"),
    "utf8",
  );
}

/** The statements of a migration file, comments stripped. No $$ bodies here. */
function statements(sql) {
  return sql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
}

async function record(db, hasLedger, name) {
  if (!hasLedger) return;
  const done = await db.$queryRawUnsafe(
    `SELECT 1 FROM "_prisma_migrations" WHERE migration_name = $1`,
    name,
  );
  if (done.length > 0) return;
  const checksum = createHash("sha256").update(migrationSql(name)).digest("hex");
  await db.$executeRawUnsafe(
    `INSERT INTO "_prisma_migrations"
       (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
     VALUES ($1, $2, $3, now(), now(), 1)`,
    randomUUID(),
    checksum,
    name,
  );
  console.log(`[ensure-schema] recorded ${name}`);
}

async function callVisibility(db, hasLedger) {
  await db.$executeRawUnsafe(`DO $$ BEGIN
    CREATE TYPE "CallVisibility" AS ENUM ('PUBLIC', 'QUALIFIED');
  EXCEPTION WHEN duplicate_object THEN NULL;
  END $$`);
  await db.$executeRawUnsafe(
    `ALTER TABLE "Call" ADD COLUMN IF NOT EXISTS "visibility" "CallVisibility" NOT NULL DEFAULT 'PUBLIC'`,
  );
  console.log(`[ensure-schema] Call.visibility present`);
  await record(db, hasLedger, VISIBILITY);
}

/** Deals from before Nspiire was a place brands bring campaigns to. */
async function purgeOldModel(tx) {
  const old = await tx.$queryRawUnsafe(`
    SELECT d.id, d.state::text AS state, b.name AS brand, c.name AS creator,
           EXISTS (SELECT 1 FROM "Funding" f WHERE f."dealId" = d.id) AS has_funding,
           EXISTS (SELECT 1 FROM "Invoice" i WHERE i."dealId" = d.id) AS has_invoice
      FROM "Deal" d
      JOIN "Brand" b ON b.id = d."brandId"
      JOIN "Creator" c ON c.id = d."creatorId"
     WHERE NOT EXISTS (SELECT 1 FROM "CallApplication" a WHERE a."dealId" = d.id)
       AND NOT EXISTS (SELECT 1 FROM "BrandInterest" x WHERE x."dealId" = d.id)`);

  const kept = old.filter((d) => d.has_funding || d.has_invoice);
  const purge = old.filter((d) => !d.has_funding && !d.has_invoice).map((d) => d.id);

  console.log(
    `[ensure-schema] old-model deals: ${old.length} found, ${purge.length} to delete, ${kept.length} kept for money records`,
  );
  for (const d of kept) {
    console.log(
      `[ensure-schema]   KEPT ${d.id} — ${d.brand} × ${d.creator} (${d.state})` +
        `${d.has_funding ? " funding" : ""}${d.has_invoice ? " invoice" : ""}`,
    );
  }

  if (purge.length > 0) {
    for (const table of ["DealTransition", "Interaction", "Contract", "Deliverable", "Submission"]) {
      const n = await tx.$executeRawUnsafe(
        `DELETE FROM "${table}" WHERE "dealId" = ANY($1::text[])`,
        purge,
      );
      console.log(`[ensure-schema]   deleted ${n} ${table}`);
    }
    const n = await tx.$executeRawUnsafe(`DELETE FROM "Deal" WHERE id = ANY($1::text[])`, purge);
    console.log(`[ensure-schema]   deleted ${n} Deal`);
  }

  const opps = await tx.$executeRawUnsafe(`DELETE FROM "Opportunity"`);
  const contacts = await tx.$executeRawUnsafe(`DELETE FROM "Contact"`);
  console.log(`[ensure-schema]   deleted ${opps} Opportunity, ${contacts} Contact`);
}

async function retireScout(db, hasLedger) {
  const [{ has_opportunity }] = await db.$queryRawUnsafe(
    `SELECT to_regclass('public."Opportunity"') IS NOT NULL AS has_opportunity`,
  );
  if (has_opportunity) {
    await db.$transaction(
      async (tx) => {
        await purgeOldModel(tx);
        // Deal.opportunityId's FK says ON DELETE SET NULL, but the column is
        // dropped next anyway; the statements are the migration file's own.
        for (const sql of statements(migrationSql(RETIRE_SCOUT))) {
          await tx.$executeRawUnsafe(sql);
        }
      },
      { timeout: 60_000 },
    );
    console.log(`[ensure-schema] old model retired`);
  } else {
    // Already gone: make sure every drop has happened, without purging.
    for (const sql of statements(migrationSql(RETIRE_SCOUT))) {
      await db.$executeRawUnsafe(sql);
    }
  }
  await record(db, hasLedger, RETIRE_SCOUT);
}

async function main() {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
    console.log(`[ensure-schema] ${process.env.VERCEL_ENV} build — skipped`);
    return;
  }
  if (!process.env.DATABASE_URL) {
    throw new Error("[ensure-schema] DATABASE_URL is not set for this build");
  }

  const prisma = new PrismaClient();
  try {
    const [{ has_call, has_ledger }] = await prisma.$queryRawUnsafe(`
      SELECT to_regclass('public."Call"') IS NOT NULL AS has_call,
             to_regclass('public."_prisma_migrations"') IS NOT NULL AS has_ledger`);
    if (!has_call) {
      throw new Error('[ensure-schema] no "Call" table — not the Nspiire database; changing nothing');
    }
    await callVisibility(prisma, has_ledger);
    await retireScout(prisma, has_ledger);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
