/**
 * Take a brand's own colour off their own website.
 *
 *   node scripts/brand-palette.ts "Peppermayo" https://www.peppermayo.com
 *       fetch and show the shortlist, touching nothing
 *   node scripts/brand-palette.ts --write "Peppermayo" https://…
 *       and store the winner on the Brand row of that name
 *   node scripts/brand-palette.ts --write --pick color-base-accent "Aje" https://…
 *       store a different one off the shortlist, by the name it was found under
 *
 * Dry by default, and it prints the shortlist rather than only its answer,
 * because the heuristic is beatable: a Shopify storefront carries a dozen
 * apps' worth of CSS variables, and the most saturated colour on the page is
 * as likely to be Swiper's default blue as anything the brand chose. The
 * check worth having is a person looking at the swatches first.
 *
 * --write names the database host before touching it, for the same reason as
 * scripts/brand-logo.ts: DATABASE_URL in this repo points at production.
 */
import { fetchPalette, findStylesheets, isPalette, rankPalettes } from "../src/lib/brands/palette.ts";

const argv = process.argv.slice(2);
const take = (flag: string): string | null => {
  const i = argv.indexOf(flag);
  if (i === -1) return null;
  const v = argv[i + 1] ?? "";
  argv.splice(i, 2);
  return v;
};
const pick = take("--pick");
const write = argv.includes("--write");
if (write) argv.splice(argv.indexOf("--write"), 1);

const [name, website] = argv;
if (!name || !website) {
  console.error('usage: node scripts/brand-palette.ts [--write] [--pick <name>] "<Company>" <https://site>');
  process.exit(2);
}

/** A 24-bit colour block, so the shortlist is readable in a terminal. */
function swatch(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `\x1b[48;2;${r};${g};${b}m    \x1b[0m`;
}

/* The shortlist always comes from the same fetch as the answer, so what is
   printed is what would be stored. */
const page = await fetch(website, {
  headers: { accept: "text/html", "user-agent": "nspiire-palette-fetch/1.0" },
  signal: AbortSignal.timeout(20_000),
}).then((r) => (r.ok ? r.text() : null)).catch(() => null);

if (page === null) {
  console.error(`${name}: could not read ${website}`);
  process.exit(1);
}

const sheets: string[] = [];
for (const url of findStylesheets(page, website)) {
  const css = await fetch(url, {
    headers: { accept: "text/css", "user-agent": "nspiire-palette-fetch/1.0" },
    signal: AbortSignal.timeout(20_000),
  })
    .then((r) => (r.ok ? r.text() : null))
    .catch(() => null);
  if (css) sheets.push(css);
}

const shortlist = rankPalettes(page, sheets);
if (shortlist.length > 0) {
  console.log(`${name}: shortlist, best first —`);
  for (const p of shortlist) {
    console.log(
      `  ${swatch(p.from)}${swatch(p.to)}  ${p.from} → ${p.to}` +
        `   from ${p.source} (--${p.found}, x${p.seen})`,
    );
  }
} else {
  console.log(`${name}: nothing on the shortlist.`);
}

const chosen = pick
  ? shortlist.find((p) => p.found === pick || p.found === pick.replace(/^--/, ""))
  : await fetchPalette(website, { timeoutMs: 20_000 }).then((r) => (isPalette(r) ? r : null));

if (!chosen) {
  console.log(
    pick
      ? `  --pick ${pick} is not on the shortlist — nothing written`
      : "  no colour good enough to use; this brand keeps the generated wash",
  );
  process.exit(pick ? 1 : 0);
}

console.log(`  chosen: ${swatch(chosen.from)}${swatch(chosen.to)} ${chosen.from} → ${chosen.to}  (--${chosen.found})`);

if (!write) {
  console.log("  dry run — nothing stored. Pass --write to store it.");
  process.exit(0);
}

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
    data: {
      themeFrom: chosen.from,
      themeTo: chosen.to,
      themeWash: chosen.wash,
      themeInk: chosen.ink,
      themeSource: `--${chosen.found} ${chosen.source}`,
      themeFetchedAt: new Date(),
    },
  });
  console.log(`  stored on Brand ${brand.id}`);
} finally {
  await prisma.$disconnect();
}
