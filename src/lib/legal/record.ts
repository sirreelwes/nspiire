import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { DOCUMENTS, type PublishedDocument } from "./documents";

/**
 * Writing down that somebody agreed to something.
 *
 * Server-only, and deliberately not pure the way ./documents.ts is: it reaches
 * for request headers and the database, which is why the registry it reads
 * stays in a module of its own that a test can run straight through.
 *
 * One row per document, always — see the comment on LegalAcceptance in
 * prisma/schema.prisma for why that separation is structural rather than a
 * convention. A single tick may produce two rows where the thing ticked
 * genuinely covered two documents (the terms and the privacy policy are both
 * "the rules", and the box names both); what it must never do is produce one
 * row standing in for a consent that was never separately asked for.
 */

/** Exactly one of the two, by construction. */
export type Signer = { creatorId: string } | { brandAccountId: string };

/** The address and client, for a record meant to be shown to somebody. */
async function provenance(): Promise<{ ip: string | null; userAgent: string | null }> {
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0].trim() ||
    h.get("x-real-ip")?.trim() ||
    null;
  return { ip: ip || null, userAgent: h.get("user-agent")?.slice(0, 500) ?? null };
}

/**
 * Record acceptance of one or more documents.
 *
 * `gate` says where in the product they were asked — "creator:set-password",
 * "brand:apply", "creator:payout-setup". A version and a hash say what was
 * agreed; the gate says at which moment they were asked for it, which is the
 * question a regulator asks about consent.
 *
 * Never throws on a duplicate: accepting the same version twice is a fact
 * about a person clicking twice, not an error, and two rows is a truer record
 * than one row and a swallowed write.
 */
export async function recordAcceptance(opts: {
  documents: PublishedDocument[];
  signer: Signer;
  gate: string;
}): Promise<void> {
  if (opts.documents.length === 0) return;
  const { ip, userAgent } = await provenance();
  await prisma.legalAcceptance.createMany({
    data: opts.documents.map((id) => ({
      document: id,
      version: DOCUMENTS[id].version,
      textHash: DOCUMENTS[id].textHash,
      gate: opts.gate,
      ip,
      userAgent,
      ...opts.signer,
    })),
  });
}

/**
 * Has this person accepted the CURRENT version of a document?
 *
 * Scoped to the current version on purpose. An acceptance of last year's terms
 * is a real historical fact and stays on the table, but it is not consent to
 * what the document says today, and a gate that treated it as such would be
 * the version field doing no work at all.
 */
export async function hasAccepted(
  signer: Signer,
  document: PublishedDocument,
): Promise<boolean> {
  const found = await prisma.legalAcceptance.findFirst({
    where: { ...signer, document, version: DOCUMENTS[document].version },
    select: { id: true },
  });
  return found !== null;
}

/**
 * Which of the given documents this person has NOT accepted at its current
 * version. What a gate asks before deciding whether to stop somebody.
 */
export async function outstanding(
  signer: Signer,
  documents: PublishedDocument[],
): Promise<PublishedDocument[]> {
  const rows = await prisma.legalAcceptance.findMany({
    where: { ...signer, document: { in: documents } },
    select: { document: true, version: true },
  });
  const current = new Set(
    rows
      .filter((r) => r.version === DOCUMENTS[r.document as PublishedDocument]?.version)
      .map((r) => r.document),
  );
  return documents.filter((d) => !current.has(d));
}
