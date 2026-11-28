import { prisma } from "@/lib/prisma";

/**
 * The calls anyone may see — OPEN, in date, and left PUBLIC by the brand.
 *
 * One definition for the public feed and the public detail page, so a call a
 * brand limited to qualified creators cannot leak out of one of them because
 * the other's `where` was written slightly differently.
 */
export function publicCallWhere(now: Date = new Date()) {
  return {
    status: "OPEN" as const,
    visibility: "PUBLIC" as const,
    OR: [{ closesAt: null }, { closesAt: { gt: now } }],
  };
}

export const publicCallInclude = {
  brandAccount: { select: { companyName: true, brand: { select: { logoSvg: true, themeFrom: true, themeTo: true, themeWash: true, themeInk: true } } } },
  brief: { select: { artistName: true, trackUrl: true } },
  _count: { select: { applications: { where: { status: "CHOSEN" as const } } } },
};

export function findPublicCalls() {
  return prisma.call.findMany({
    where: publicCallWhere(),
    include: publicCallInclude,
  });
}

export function findPublicCall(id: string) {
  return prisma.call.findFirst({
    where: { id, ...publicCallWhere() },
    include: publicCallInclude,
  });
}
