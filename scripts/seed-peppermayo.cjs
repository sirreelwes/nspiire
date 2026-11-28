/* eslint-disable @typescript-eslint/no-require-imports -- plain CommonJS, run with node directly */
// Peppermayo: the brand account, the Brand row it claims, and its first call.
//
// A script and not a button, for the same reason as purge-brand-accounts.cjs
// and a sharper one: DATABASE_URL in .env and .env.local points at the live
// Neon database, so there is no such thing as running this "locally to see".
// Whoever runs it is writing to production, and that should be a decision made
// at a terminal rather than a side effect of opening a page.
//
// The password is never written here and never passed on the command line,
// where it would sit in shell history. With --write the script asks for it at
// the terminal with the echo off, and nothing in this repo learns it:
//
//   From the repo root —
//     node scripts/seed-peppermayo.cjs
//         what it would write, touching nothing
//     node scripts/seed-peppermayo.cjs --write
//         actually create it, asking for the password twice
//
// The asking needs a real terminal. Some embedded panes -- Claude Code's own
// terminal pane among them -- do not forward keystrokes to a process that has
// put the tty in raw mode, so the prompt sits there taking nothing. From one
// of those, copy the password and hand it over in one line instead, which
// leaves the password out of shell history and off the disk:
//
//     PEPPERMAYO_PASSWORD="$(pbpaste)" node scripts/seed-peppermayo.cjs --write
//
// PEPPERMAYO_PASSWORD in the environment still works and skips the asking,
// which is what a non-interactive run needs. It stopped being the only way
// because exporting it and running the script are two shells' worth of state:
// land them in different processes — a chat box, a second tab, a tab that was
// still busy — and the script reports the variable missing when you only just
// typed it, which reads as the script being broken rather than the shell.
//
// Dry by default. Idempotent on a second run: the account is matched by email
// and the call by its title, so running it twice updates rather than
// duplicates, and a password already set is left alone unless --reset-password
// is passed. That matters because the brand may have changed it themselves,
// and a seed script quietly resetting a customer's password is a bad day.
const fs = require("fs");
const path = require("path");
const { randomBytes, scryptSync } = require("node:crypto");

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
const WRITE = args.includes("--write");
const RESET_PASSWORD = args.includes("--reset-password");

/* ----------------------------------------------------------------- the data */

const EMAIL = "collabs@peppermayo.com";

// Peppermayo as they describe themselves. The summary line is the brand's own
// positioning sentence off their homepage, not a line this repo invented about
// a company it does not speak for.
const BRAND = {
  name: "Peppermayo",
  website: "https://www.peppermayo.com",
  category: "Women's fashion",
  summary:
    "Sydney women's fashion label — beachside sundown to high street downtown, sold into Australia, the US and beyond.",
};

const ACCOUNT = {
  email: EMAIL,
  companyName: "Peppermayo",
  contactName: "Peppermayo Collabs",
  website: BRAND.website,
  lookingFor:
    "Girls who dress up — summer-night, occasion, going-out. Australia and the US. We run a lot of creators at once and we want a mix: a couple of names, a middle, and a lot of people on the way up.",
  budgetRange: "$12,000 a campaign",
  timing: "New Year's Eve, posting 29 Dec – 2 Jan",
};

// The campaign.
//
// Built out of what Peppermayo is already doing rather than out of a general
// idea about fashion: "Midnight Rituals" is one of their own named edits, New
// Year's Eve Outfits is a live collection in their navigation this week, and
// "Seen In PM" with its "Steal Her Style" button is the slot their creator
// photography already runs in. #peppermayopartner is the tag their paid
// creators already disclose with, so the call asks for the thing that is
// already working instead of inventing a format they would have to build for.
//
// Southern-hemisphere timing is the whole point: it is late November, their
// summer is starting, and New Year's Eve is the biggest dress night of their
// year. A call written now closes in time to cast it before the posting window.
const CALL = {
  // The name of the campaign, not a line about it. A brand says "the NYE
  // edit" to its own team, and that is what belongs at poster size; the
  // writing goes in `looking`, where a creator reads it.
  title: "New Year's Eve Edit",
  vibe: "balmy, backlit, nearly midnight",
  looking:
    "Girls who get ready with the mirror light on and the music up. Australia and the US, summer-dressed. We want the hour before — the zip, the earrings, the last look in the hallway — not the party. Happy on camera without a script, and genuinely dressed up on New Year's Eve anyway. We are casting wide on purpose: if you are small and your videos are going further than your following, put your hand up.",
  format: "Dedicated video",
  deliverables:
    "One 30–45s getting-ready video, ending at the door. One photo set we can run in Seen In PM with a Steal Her Style link. The dress in frame and named. #peppermayopartner on the post, posted between 29 Dec and 2 Jan.",
  postingWindow: "29 Dec – 2 Jan",
  // Per post, in cents. Wide on purpose: the top of the band is what decides
  // who the call reaches, so $2,000 is what gets it in front of an
  // established creator, and the bottom is what the campaign actually expects
  // to pay most of the twelve.
  payMinCents: 40_000,
  payMaxCents: 200_000,
  // The whole campaign. Roughly two established at the top of the band, four
  // in the middle, six rising — which is the mix the console will measure it
  // against, with room left over.
  budgetCents: 1_200_000,
  spots: 12,
  // Two weeks, so casting closes well before the posting window opens.
  closesInDays: 14,
};

/* ------------------------------------------------------------------ asking */

// Read a line from the terminal without echoing it.
//
// Raw mode rather than readline because readline echoes what it reads and the
// documented ways to stop it reach into its internals. This handles the three
// keys that matter — Enter, backspace, Ctrl-C — and deliberately ignores the
// rest: arrow keys and the like land in the string as escape characters, which
// is wrong, but a password with an arrow key in it was already a typo, and the
// confirmation catches it.
function askSecret(label) {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) {
      reject(new Error("There is no terminal here to ask on."));
      return;
    }
    stdout.write(label);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let typed = "";
    const finish = (err, value) => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      if (err) reject(err);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") return finish(null, typed);
        if (ch === "\u0003") return finish(new Error("Cancelled."));
        if (ch === "\u007f" || ch === "\b") typed = typed.slice(0, -1);
        else typed += ch;
      }
    };
    stdin.on("data", onData);
  });
}

/* -------------------------------------------------------------------- hash */

// Same construction as hashPassword() in src/lib/auth/creator.ts — scrypt,
// 16-byte salt, 64-byte key, `scrypt$<salt-hex>$<hash-hex>`. Duplicated rather
// than imported because that module imports next/headers and cannot load in a
// plain node process; if either constant there ever changes, this breaks
// loudly at sign-in rather than silently.
function hashPassword(plain) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${scryptSync(plain, salt, 64).toString("hex")}`;
}

/* -------------------------------------------------------------------- main */

async function main() {
  const existing = await prisma.brandAccount.findUnique({
    where: { email: EMAIL },
    select: { id: true, passwordHash: true, membership: true },
  });

  const needsPassword = !existing?.passwordHash || RESET_PASSWORD;
  let password = process.env.PEPPERMAYO_PASSWORD || "";

  // Asked twice, because a typo here is not discovered until somebody at
  // Peppermayo cannot sign in, and the only way back is another run with
  // --reset-password.
  if (WRITE && needsPassword && !password) {
    try {
      password = await askSecret(`Password for ${EMAIL} (not shown): `);
      const again = await askSecret("And again: ");
      if (password !== again) {
        console.error("Those two didn't match. Nothing written.");
        process.exitCode = 1;
        return;
      }
    } catch (err) {
      console.error(
        `${err.message} Pass it in the environment instead:\n` +
          "  PEPPERMAYO_PASSWORD=... node scripts/seed-peppermayo.cjs --write",
      );
      process.exitCode = 1;
      return;
    }
  }

  if (WRITE && needsPassword && password.length < 12) {
    console.error("That is under 12 characters. Nothing written.");
    process.exitCode = 1;
    return;
  }

  console.log(WRITE ? "Writing to the live database." : "Dry run — writing nothing.\n");
  console.log(`Brand account   ${EMAIL}  (${existing ? "exists" : "new"})`);
  console.log(`Membership      ACTIVE${existing ? ` (was ${existing.membership})` : ""}`);
  console.log(
    `Password        ${
      needsPassword
        ? WRITE
          ? "set — not shown, not stored anywhere but the hash"
          : "the script will ask for it, twice"
        : "left as it is (pass --reset-password to change it)"
    }`,
  );
  console.log(`Brand row       ${BRAND.name} — claimed by the account`);
  console.log(`Call            ${CALL.title}`);
  console.log(
    `                $${CALL.payMinCents / 100}–${CALL.payMaxCents / 100} a post · ${CALL.spots} spots · $${CALL.budgetCents / 100} budget · OPEN`,
  );

  if (!WRITE) {
    console.log("\nRe-run with --write to create it.");
    return;
  }

  // The Brand row is the researched company; the BrandAccount is the login.
  // They are separate on purpose — see the comment on BrandAccount in
  // schema.prisma — and an operator matching them is what `brandId` means, so
  // this script does that match explicitly rather than leaving it dangling.
  const brand = await prisma.brand.upsert({
    where: { name: BRAND.name },
    update: {
      website: BRAND.website,
      category: BRAND.category,
      summary: BRAND.summary,
    },
    create: BRAND,
    select: { id: true },
  });

  const account = await prisma.brandAccount.upsert({
    where: { email: EMAIL },
    update: {
      ...ACCOUNT,
      brandId: brand.id,
      membership: "ACTIVE",
      decidedAt: new Date(),
      decidedBy: "operator",
      ...(needsPassword ? { passwordHash: hashPassword(password) } : {}),
    },
    create: {
      ...ACCOUNT,
      brandId: brand.id,
      kind: "BRAND",
      membership: "ACTIVE",
      appliedAt: new Date(),
      decidedAt: new Date(),
      decidedBy: "operator",
      passwordHash: hashPassword(password),
    },
    select: { id: true },
  });

  // Matched on title within this account, so a second run edits the same call
  // instead of posting a thirteen-spot duplicate into every creator's feed.
  const { closesInDays, ...callFields } = CALL;
  const found = await prisma.call.findFirst({
    where: { brandAccountId: account.id, title: CALL.title },
    select: { id: true },
  });

  const call = found
    ? await prisma.call.update({
        where: { id: found.id },
        // closesAt is deliberately not rewritten: creators were told when it
        // ends, and a re-run must not quietly restart that clock.
        data: callFields,
        select: { id: true, status: true },
      })
    : await prisma.call.create({
        data: {
          ...callFields,
          brandAccountId: account.id,
          status: "OPEN",
          closesAt: new Date(Date.now() + closesInDays * 86_400_000),
        },
        select: { id: true, status: true },
      });

  console.log(`\nDone.`);
  console.log(`  Sign in at  /brand/login  as  ${EMAIL}`);
  console.log(`  The call    /brand/calls/${call.id}  (${call.status})`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
