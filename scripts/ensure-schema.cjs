/**
 * Brings the production database up to the schema this build expects, before
 * the build — run by `vercel-build` in package.json, on production only.
 *
 * Why not `prisma migrate deploy` here: what production's _prisma_migrations
 * table has recorded is not known from the repo, and a migrate deploy that
 * meets tables it thinks are new fails half-applied and blocks every deploy
 * after it. So this applies only the newest migration, whose SQL is
 * idempotent, and then records it in _prisma_migrations (when that table
 * exists) with the same checksum Prisma would write, so a later migrate
 * deploy treats it as done.
 *
 * Refuses to touch a database with no "Call" table: that is not Nspiire's.
 * Any failure fails the build, which leaves the previous deployment serving.
 */
const { readFileSync } = require("node:fs");
const { createHash, randomUUID } = require("node:crypto");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");

const MIGRATION = "20261128120000_call_visibility";

async function main() {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
    console.log(`[ensure-schema] ${process.env.VERCEL_ENV} build — skipped`);
    return;
  }
  if (!process.env.DATABASE_URL) {
    throw new Error("[ensure-schema] DATABASE_URL is not set for this build");
  }

  const file = path.join(__dirname, "..", "prisma", "migrations", MIGRATION, "migration.sql");
  const sql = readFileSync(file, "utf8");
  const checksum = createHash("sha256").update(sql).digest("hex");

  const prisma = new PrismaClient();
  try {
    const [{ has_call, has_ledger }] = await prisma.$queryRawUnsafe(`
      SELECT to_regclass('public."Call"') IS NOT NULL AS has_call,
             to_regclass('public."_prisma_migrations"') IS NOT NULL AS has_ledger`);
    if (!has_call) {
      throw new Error('[ensure-schema] no "Call" table — not the Nspiire database; changing nothing');
    }

    await prisma.$executeRawUnsafe(`DO $$ BEGIN
      CREATE TYPE "CallVisibility" AS ENUM ('PUBLIC', 'QUALIFIED');
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$`);
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "Call" ADD COLUMN IF NOT EXISTS "visibility" "CallVisibility" NOT NULL DEFAULT 'PUBLIC'`,
    );
    console.log(`[ensure-schema] Call.visibility present`);

    if (has_ledger) {
      const done = await prisma.$queryRawUnsafe(
        `SELECT 1 FROM "_prisma_migrations" WHERE migration_name = $1`,
        MIGRATION,
      );
      if (done.length === 0) {
        await prisma.$executeRawUnsafe(
          `INSERT INTO "_prisma_migrations"
             (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
           VALUES ($1, $2, $3, now(), now(), 1)`,
          randomUUID(),
          checksum,
          MIGRATION,
        );
        console.log(`[ensure-schema] recorded ${MIGRATION}`);
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
