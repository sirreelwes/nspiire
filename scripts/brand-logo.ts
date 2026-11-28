/**
 * Take a company's wordmark off their own website.
 *
 *   node scripts/brand-logo.ts "Peppermayo" https://www.peppermayo.com
 *       fetch and report, touching nothing
 *   node scripts/brand-logo.ts --out mark.svg "Peppermayo" https://…
 *       and write the rebuilt SVG to a file, to look at it
 *   node scripts/brand-logo.ts --write "Peppermayo" https://…
 *       and store it on the Brand row of that name
 *
 * Dry by default, and --write names the database host it is about to touch,
 * because DATABASE_URL in this repo points at production unless somebody has
 * pointed it somewhere else. A logo is going on a customer's own portal, so
 * the check worth having is a person looking at the thing first: run it with
 * --out, open the file, then run it again with --write.
 */
import { writeFileSync } from "node:fs";
import { fetchWordmark, isLogo } from "../src/lib/brands/logo.ts";

const argv = process.argv.slice(2);
const take = (flag: string): string | null => {
  const i = argv.indexOf(flag);
  if (i === -1) return null;
  const v = argv[i + 1] ?? "";
  argv.splice(i, 2);
  return v;
};
const out = take("--out");
const write = argv.includes("--write");
if (write) argv.splice(argv.indexOf("--write"), 1);

const [name, website] = argv;
if (!name || !website) {
  console.error('usage: node scripts/brand-logo.ts [--out file.svg] [--write] "<Company>" <https://site>');
  process.exit(2);
}

const result = await fetchWordmark(website, name);
if (!isLogo(result)) {
  console.log(`${name}: no — ${result.reason}${result.detail ? ` (${result.detail})` : ""}`);
  process.exit(1);
}

console.log(
  `${name}: yes — ${result.shapes} shapes, viewBox ${result.viewBox}, ` +
  `${result.aspect.toFixed(2)}:1, ${result.svg.length} bytes, found by ${result.found}`,
);
if (out) {
  writeFileSync(out, result.svg);
  console.log(`  written to ${out}`);
}

if (!write) {
  console.log("  dry run — nothing stored. Pass --write to store it.");
  process.exit(0);
}

/**
 * Name the database before touching it.
 *
 * This runs as a plain script, so nothing has loaded the env files yet --
 * Prisma reads them itself when the client is constructed, which is after
 * this line. Read with the app's own precedence (.env.local over .env) so
 * the host printed is the host written to, and refuse rather than print a
 * shrug: a line that says "(unparseable DATABASE_URL)" and then writes
 * anyway is worse than no line at all.
 */
const { config } = await import("dotenv");
for (const file of [".env.local", ".env"]) config({ path: file, quiet: true });
const url = process.env.DATABASE_URL ?? "";
let where: string;
try {
  const u = new URL(url);
  where = `${u.host}${u.pathname}`;
} catch {
  console.error(
    url
      ? "  DATABASE_URL is set but is not a URL — nothing written"
      : "  no DATABASE_URL in the environment or in .env.local/.env — nothing written",
  );
  process.exit(1);
}
console.log(`  storing on ${where}`);

const { PrismaClient } = await import("@prisma/client");
const prisma = new PrismaClient();
try {
  const brand = await prisma.brand.findUnique({ where: { name }, select: { id: true } });
  if (!brand) {
    console.error(`  no Brand row named ${JSON.stringify(name)} — nothing written`);
    process.exit(1);
  }
  await prisma.brand.update({
    where: { id: brand.id },
    data: { logoSvg: result.svg, logoAspect: result.aspect, logoFetchedAt: new Date() },
  });
  console.log(`  stored on Brand ${brand.id}`);
} finally {
  await prisma.$disconnect();
}
