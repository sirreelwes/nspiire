import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  ARCHIVED_SNAPSHOTS,
  DOCUMENTS,
  publishedDocuments,
  UNPUBLISHED,
} from "./documents.ts";

/**
 * The drift guard.
 *
 * A version plus a hash is only a record of what somebody agreed to if the
 * three things agree: the hash in DOCUMENTS, the snapshot file, and the file
 * name the version implies. Any one of them moving alone is a silent lie about
 * what a person accepted, which is the one kind of bug this table exists to
 * prevent. So it is checked rather than trusted.
 */

const DIR = join(import.meta.dirname, "text");

test("every published document's hash matches its snapshot", () => {
  for (const id of publishedDocuments()) {
    const doc = DOCUMENTS[id];
    const text = readFileSync(join(DIR, doc.snapshot), "utf8");
    const hash = createHash("sha256").update(text).digest("hex");
    assert.equal(
      hash,
      doc.textHash,
      `${id}: ${doc.snapshot} hashes to ${hash}, DOCUMENTS says ${doc.textHash}. ` +
        `Re-snapshot the page, or correct the hash — but do not do one without the other.`,
    );
  }
});

test("a snapshot's name carries the version it is the text of", () => {
  for (const id of publishedDocuments()) {
    const doc = DOCUMENTS[id];
    assert.ok(
      doc.snapshot.includes(doc.version),
      `${id}: snapshot ${doc.snapshot} does not name version ${doc.version}`,
    );
  }
});

test("every snapshot in text/ is either current or deliberately archived", () => {
  const referenced = new Set([
    ...publishedDocuments().map((id) => DOCUMENTS[id].snapshot),
    ...ARCHIVED_SNAPSHOTS,
  ]);
  for (const file of readdirSync(DIR)) {
    if (!file.endsWith(".txt")) continue;
    assert.ok(
      referenced.has(file),
      `${file} is in text/ but nothing points at it. If it is a superseded ` +
        `version, add it to ARCHIVED_SNAPSHOTS; a file nobody claims is a file ` +
        `somebody will delete.`,
    );
  }
});

test("an archived snapshot still exists, and is not also current", () => {
  const current = new Set(publishedDocuments().map((id) => DOCUMENTS[id].snapshot));
  for (const file of ARCHIVED_SNAPSHOTS) {
    const text = readFileSync(join(DIR, file), "utf8");
    assert.ok(text.length > 0, `${file} is archived but empty`);
    assert.ok(
      !current.has(file),
      `${file} is listed as archived and is also a current snapshot`,
    );
  }
});

test("a snapshot is not empty, and reads like the document it claims to be", () => {
  for (const id of publishedDocuments()) {
    const text = readFileSync(join(DIR, DOCUMENTS[id].snapshot), "utf8");
    assert.ok(text.length > 300, `${id}: snapshot is ${text.length} bytes`);
    assert.match(text, /^## /m, `${id}: snapshot has no section headings`);
  }
});

test("the payment-agency snapshot actually contains the appointment", () => {
  // The clause the money-transmitter analysis rests on. If this snapshot ever
  // stops containing the appointment, the record is of the wrong thing.
  const text = readFileSync(join(DIR, DOCUMENTS.PAYMENT_AGENCY.snapshot), "utf8");
  assert.match(text, /appoint Nspiire/);
  assert.match(text, /has paid us has paid you/);
});

test("unpublished documents have a stated reason and no text", () => {
  for (const [id, reason] of Object.entries(UNPUBLISHED)) {
    assert.ok(reason.length > 0, `${id} has no reason`);
    assert.ok(
      !(id in DOCUMENTS),
      `${id} is listed as unpublished but has a record in DOCUMENTS`,
    );
  }
});
