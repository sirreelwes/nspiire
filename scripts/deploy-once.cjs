/* eslint-disable @typescript-eslint/no-require-imports -- plain CommonJS, run with node directly */
/**
 * One-off production data, applied by the production build (`vercel-build`).
 *
 * Here because production's database is only reachable from Vercel's build,
 * not from where these changes were made. Each step is create-if-missing and
 * leaves anything already there alone, so a second deploy changes nothing.
 * Remove a step once it has run.
 *
 *   1. Peppermayo's wordmark on its Brand row, so its call posters show the
 *      mark instead of the name in type. The SVG in seed-data/ was rebuilt by
 *      lib/brands/logo.ts from the geometry on peppermayo.com (one <path>,
 *      currentColor), and looked at before it was committed.
 *   2. A demo call for Pink Palm Puff, "Holiday Christmas", published to the
 *      public feed. A demo, not a deal: Nspiire has no agreement with Pink Palm
 *      Puff. The account has an unreachable .invalid address and no password,
 *      so nobody can sign in as it and nothing is ever emailed to it.
 *   3. Pink Palm Puff's colour on its Brand row, so its posters wear their
 *      pink rather than a generated wash. Taken from their own site
 *      (--color-header-link #ee8284, their most-used colour). The automatic
 *      clamp in lib/brands/palette.ts turned it brick red — the same red as
 *      Peppermayo — so this is their hue set by hand: a bright pink, deepened
 *      only as far as white type needs (3.4:1 at the light end, the same as
 *      the first hand-picked pink it replaces, #d0697f, which read dusty).
 *   4. Pink Palm Puff's logo (the palm over PINK PALM PUFF). Their site only
 *      serves it as a PNG (cdn/shop/files/IMG_3723.png), which the logo
 *      importer cannot use, so it was traced to an outline with potrace from
 *      the image's alpha — one <path>, currentColor, nothing else in the
 *      document — and looked at before it was committed.
 *
 * Never fails the build: a demo must not block a deploy. Problems are logged.
 */
const fs = require("node:fs");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");

const PPP = {
  brand: {
    name: "Pink Palm Puff",
    website: "https://pinkpalmpuff.com",
    category: "Women's apparel",
  },
  account: {
    email: "demo+pinkpalmpuff@nspiire.invalid",
    companyName: "Pink Palm Puff",
    contactName: "Pink Palm Puff (demo)",
    website: "https://pinkpalmpuff.com",
  },
  call: {
    title: "Holiday Christmas",
    vibe: "pink tinsel, twinkle lights, cozy",
    looking:
      "Your Pink Palm Puff gear, styled into the holidays. Show the pieces living with your decor — a sweatshirt by the stockings, a set under the tree lights, a puff on the mantel next to the garland. Bright, pink, cozy, and very you.",
    format: "Dedicated video",
    deliverables:
      "One 20–40s video showing your Pink Palm Puff pieces styled with your holiday decor, with the pieces named on screen or in the caption. Posted between 15 and 24 December.",
    postingWindow: "15 – 24 Dec",
    payMinCents: 25_000,
    payMaxCents: 80_000,
    spots: 10,
    closesInDays: 14,
  },
};

/**
 * Starts from the brand ACCOUNTS, because that is what a poster reads
 * (call.brandAccount.brand.logoSvg): an account that was never linked to a
 * Brand row shows no mark however many Brand rows have one. So every
 * Peppermayo account is linked to a Peppermayo Brand (matched without regard
 * to case, created if there is none), and that Brand gets the mark if it has
 * none. A mark someone already stored is left alone.
 */
async function peppermayoWordmark(prisma) {
  const accounts = await prisma.brandAccount.findMany({
    where: { companyName: { equals: "Peppermayo", mode: "insensitive" } },
    select: { id: true, brandId: true },
  });
  let brand =
    (accounts.find((a) => a.brandId) &&
      (await prisma.brand.findUnique({
        where: { id: accounts.find((a) => a.brandId).brandId },
        select: { id: true, logoSvg: true },
      }))) ||
    (await prisma.brand.findFirst({
      where: { name: { equals: "Peppermayo", mode: "insensitive" } },
      select: { id: true, logoSvg: true },
    }));
  if (!brand) {
    brand = await prisma.brand.create({
      data: { name: "Peppermayo", website: "https://www.peppermayo.com", category: "Women's fashion" },
      select: { id: true, logoSvg: true },
    });
    console.log("[deploy-once] created Peppermayo brand row");
  }

  const unlinked = accounts.filter((a) => a.brandId !== brand.id).map((a) => a.id);
  if (unlinked.length > 0) {
    await prisma.brandAccount.updateMany({
      where: { id: { in: unlinked }, brandId: null },
      data: { brandId: brand.id },
    });
  }
  console.log(
    `[deploy-once] Peppermayo: ${accounts.length} account(s), ${unlinked.length} not on brand ${brand.id}`,
  );

  if (brand.logoSvg) return console.log("[deploy-once] Peppermayo logo already stored");
  const svg = fs.readFileSync(path.join(__dirname, "seed-data", "peppermayo-wordmark.svg"), "utf8");
  await prisma.brand.update({
    where: { id: brand.id },
    // viewBox 0 0 170 24
    data: { logoSvg: svg, logoAspect: 170 / 24, logoFetchedAt: new Date() },
  });
  console.log("[deploy-once] stored Peppermayo wordmark");
}

async function pinkPalmPuff(prisma) {
  const brand = await prisma.brand.upsert({
    where: { name: PPP.brand.name },
    update: {},
    create: PPP.brand,
    select: { id: true },
  });
  const account = await prisma.brandAccount.upsert({
    where: { email: PPP.account.email },
    update: {},
    create: {
      ...PPP.account,
      brandId: brand.id,
      kind: "BRAND",
      membership: "ACTIVE",
      appliedAt: new Date(),
      decidedAt: new Date(),
      decidedBy: "operator",
    },
    select: { id: true },
  });
  const existing = await prisma.call.findFirst({
    where: { brandAccountId: account.id, title: PPP.call.title },
    select: { id: true },
  });
  if (existing) return console.log(`[deploy-once] Pink Palm Puff call already exists (${existing.id})`);
  const { closesInDays, ...fields } = PPP.call;
  const call = await prisma.call.create({
    data: {
      ...fields,
      brandAccountId: account.id,
      status: "OPEN",
      visibility: "PUBLIC",
      closesAt: new Date(Date.now() + closesInDays * 86_400_000),
    },
    select: { id: true },
  });
  console.log(`[deploy-once] created Pink Palm Puff call ${call.id}`);
}

async function pinkPalmPuffColour(prisma) {
  const brand = await prisma.brand.findUnique({
    where: { name: "Pink Palm Puff" },
    select: { id: true, themeFrom: true },
  });
  if (!brand) return console.log("[deploy-once] no Pink Palm Puff brand row — skipped colour");
  // Overwrites only nothing, or the earlier hand-picked pink this replaces —
  // never a colour somebody else has since stored.
  if (brand.themeFrom && brand.themeFrom !== "#d0697f") {
    return console.log("[deploy-once] Pink Palm Puff colour already stored");
  }
  await prisma.brand.update({
    where: { id: brand.id },
    data: {
      themeFrom: "#e8578c",
      themeTo: "#8f1f50",
      themeWash: "#fbe4ee",
      themeSource: "--color-header-link #ee8284 (deepened by hand for white type)",
      themeFetchedAt: new Date(),
    },
  });
  console.log("[deploy-once] stored Pink Palm Puff colour");
}

async function pinkPalmPuffLogo(prisma) {
  const brand = await prisma.brand.findUnique({
    where: { name: "Pink Palm Puff" },
    select: { id: true, logoSvg: true },
  });
  if (!brand) return console.log("[deploy-once] no Pink Palm Puff brand row — skipped logo");
  if (brand.logoSvg) return console.log("[deploy-once] Pink Palm Puff logo already stored");
  const svg = fs.readFileSync(path.join(__dirname, "seed-data", "pinkpalmpuff-wordmark.svg"), "utf8");
  await prisma.brand.update({
    where: { id: brand.id },
    // viewBox 0 0 2400 700
    data: { logoSvg: svg, logoAspect: 2400 / 700, logoFetchedAt: new Date() },
  });
  console.log("[deploy-once] stored Pink Palm Puff logo");
}

async function main() {
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
    return console.log(`[deploy-once] ${process.env.VERCEL_ENV} build — skipped`);
  }
  if (!process.env.DATABASE_URL) return console.log("[deploy-once] no DATABASE_URL — skipped");
  const prisma = new PrismaClient();
  try {
    const [{ ok }] = await prisma.$queryRawUnsafe(
      `SELECT to_regclass('public."Call"') IS NOT NULL AS ok`,
    );
    if (!ok) return console.log('[deploy-once] no "Call" table — not the Nspiire database; skipped');
    for (const step of [peppermayoWordmark, pinkPalmPuff, pinkPalmPuffColour, pinkPalmPuffLogo]) {
      try {
        await step(prisma);
      } catch (err) {
        console.error(`[deploy-once] ${step.name} failed:`, err);
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => console.error("[deploy-once]", err));
