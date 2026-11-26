/* eslint-disable @typescript-eslint/no-require-imports -- plain CommonJS, run with node directly */
// Delete bot sign-ups from BrandAccount, by email, one list at a time.
//
// Every row in the production table is a bot: pronounceable fake company names
// on free mail, and one company name that is a tracking URL. The defences in
// src/lib/signup/gate.ts stop the next ones; this clears out the ones already
// there, so the interest list reads as demand again instead of noise.
//
// A script and not a button in the console, deliberately. Deleting an account
// takes its calls, its applications, its interests and its briefs with it, and
// none of that comes back. A delete control sitting next to "Open the roster"
// on /brands is one mis-click from doing that to a real member, and the
// operator console has no undo. Running this is a decision somebody makes at a
// terminal, with the list in front of them.
//
// It will not take "all". Emails must be named explicitly, every time, so
// there is no invocation of this that empties the table.
//
// From the repo root:
//   node scripts/purge-brand-accounts.cjs --list
//       every account, what it would take with it, and what looks off
//   node scripts/purge-brand-accounts.cjs a@b.com c@d.com
//       the plan for those two, writing nothing
//   node scripts/purge-brand-accounts.cjs a@b.com c@d.com --write
//       actually delete them
//
// Dry by default — the opposite of scripts/backfill-brand-summaries.cjs, and
// for the obvious reason: writing a summary twice is harmless, and this is not
// idempotent in any sense that helps you.
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
for (const f of [".env", ".env.local"]) {
  const file = path.join(root, f);
  if (!fs.existsSync(file)) continue;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
}

const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const args = process.argv.slice(2);
const list = args.includes("--list");
const write = args.includes("--write");
const emails = args
  .filter((a) => !a.startsWith("--"))
  .map((a) => a.trim().toLowerCase())
  .filter(Boolean);

const FREE_MAIL = new Set([
  "gmail.com",
  "googlemail.com",
  "yahoo.com",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "aol.com",
  "icloud.com",
  "proton.me",
  "protonmail.com",
  "mail.com",
  "gmx.com",
  "yandex.com",
]);

/**
 * What looks off about a row — printed, never acted on.
 *
 * Nothing here is proof. A small brand really does use a Gmail address and
 * really does leave the website blank, which is exactly why this scores and
 * does not decide: the judgement stays with whoever reads the list. The point
 * is to put the seven obvious ones next to each other so they can be named in
 * one command.
 */
function signals(a) {
  const out = [];
  const domain = (a.email.split("@")[1] || "").toLowerCase();
  if (FREE_MAIL.has(domain)) out.push("free mail");
  if (/https?:\/\/|www\./i.test(a.companyName)) out.push("URL in company name");
  if (/#|utm_|\?[a-z]+=/i.test(a.companyName)) out.push("tracking in company name");
  if (!a.website) out.push("no website");
  if (!a.lookingFor && !a.budgetRange && !a.timing && a.briefs.length === 0) {
    out.push("said nothing about what they want");
  }
  if (!a.lastLoginAt) out.push("never signed back in");
  // "Xxxxxxx LLC" and nothing else: the shape all seven of the production bot
  // rows share. One word, a suffix, no second word a real company name has.
  if (/^[A-Za-z]{4,}\s+(LLC|L\.L\.C\.?|Inc\.?|Ltd\.?|Corp\.?)$/i.test(a.companyName.trim())) {
    out.push("one-word name plus a suffix");
  }
  return out;
}

function describe(a) {
  const marks = signals(a);
  console.log(
    `${a.email}\n` +
      `  ${a.companyName} · ${a.contactName} · ${a.kind} · ${a.membership}` +
      ` · applied ${a.appliedAt.toISOString().slice(0, 10)}\n` +
      `  takes with it: ${a._count.calls} call(s), ${a._count.interests} interest(s), ` +
      `${a._count.briefs} brief(s)\n` +
      `  ${marks.length ? `signals: ${marks.join(", ")}` : "nothing obviously off"}`,
  );
}

const COUNTS = {
  _count: { select: { calls: true, interests: true, briefs: true } },
  briefs: { select: { id: true } },
};

async function main() {
  if (list) {
    const all = await prisma.brandAccount.findMany({
      include: COUNTS,
      orderBy: { appliedAt: "asc" },
    });
    console.log(`${all.length} brand account(s).\n`);
    for (const a of all) {
      describe(a);
      console.log("");
    }
    console.log(
      "Name the ones to remove:\n  node scripts/purge-brand-accounts.cjs <email> <email> --write",
    );
    return;
  }

  if (emails.length === 0) {
    console.error(
      "Name at least one email. There is no --all: a command that empties the\n" +
        "table is a command that will one day be run by accident.\n\n" +
        "  node scripts/purge-brand-accounts.cjs --list",
    );
    process.exitCode = 1;
    return;
  }

  const accounts = await prisma.brandAccount.findMany({
    where: { email: { in: emails } },
    include: COUNTS,
  });

  const missing = emails.filter((e) => !accounts.some((a) => a.email === e));
  for (const e of missing) console.log(`not found, skipping: ${e}`);

  if (accounts.length === 0) {
    console.log("Nothing to do.");
    return;
  }

  // An ACTIVE member is not what this was written for. Refuse the whole run
  // rather than delete the rest and mention it afterwards — a half-done purge
  // read from a terminal is how the wrong row goes.
  const active = accounts.filter((a) => a.membership === "ACTIVE");
  if (active.length > 0) {
    console.error(
      `\nRefusing: ${active.map((a) => a.email).join(", ")} ${active.length === 1 ? "is an" : "are"} ACTIVE member${active.length === 1 ? "" : "s"}.\n` +
        "Cancel the membership on /brands first if that is really the intent.",
    );
    process.exitCode = 1;
    return;
  }

  console.log(`\n${write ? "Deleting" : "Would delete"} ${accounts.length} account(s):\n`);
  for (const a of accounts) {
    describe(a);
    console.log("");
  }

  if (!write) {
    console.log("Nothing written. Add --write to do it.");
    return;
  }

  const ids = accounts.map((a) => a.id);

  // Order matters and the schema will not do it for us: Call.brandAccountId is
  // ON DELETE RESTRICT, and Prisma treats a required relation as Restrict by
  // default, so a hand raised on a call blocks the call, which blocks the
  // account. Children first, in one transaction, so a failure halfway through
  // leaves the account whole rather than stripped of its history.
  const calls = await prisma.call.findMany({
    where: { brandAccountId: { in: ids } },
    select: { id: true },
  });
  const callIds = calls.map((c) => c.id);

  const result = await prisma.$transaction(async (tx) => {
    const applications = callIds.length
      ? await tx.callApplication.deleteMany({ where: { callId: { in: callIds } } })
      : { count: 0 };
    const removedCalls = await tx.call.deleteMany({
      where: { brandAccountId: { in: ids } },
    });
    // Interests before briefs: BrandInterest.briefId points at a SoundBrief.
    const interests = await tx.brandInterest.deleteMany({
      where: { brandAccountId: { in: ids } },
    });
    const briefs = await tx.soundBrief.deleteMany({
      where: { brandAccountId: { in: ids } },
    });
    const removed = await tx.brandAccount.deleteMany({ where: { id: { in: ids } } });
    return { applications, removedCalls, interests, briefs, removed };
  });

  console.log(
    `Deleted ${result.removed.count} account(s), ${result.removedCalls.count} call(s), ` +
      `${result.applications.count} application(s), ${result.interests.count} interest(s), ` +
      `${result.briefs.count} brief(s).`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
