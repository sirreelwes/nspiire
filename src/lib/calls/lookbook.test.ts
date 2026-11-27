import test from "node:test";
import assert from "node:assert/strict";

import {
  MAX_LOOKBOOK_URL,
  lookbookHost,
  normalizeLookbookUrl,
} from "./lookbook.ts";

/*
 * This string ends up inside an href a creator clicks. The scheme tests are
 * the reason this file exists; the rest is making sure a brand who types the
 * address the way people actually type it is not told they are wrong.
 */

test("normalizeLookbookUrl: a complete https address is kept", () => {
  assert.equal(
    normalizeLookbookUrl("https://peppermayo.com/collections/winter"),
    "https://peppermayo.com/collections/winter",
  );
});

test("normalizeLookbookUrl: a missing scheme is a typing habit, not an address", () => {
  assert.equal(
    normalizeLookbookUrl("peppermayo.com/collections/winter"),
    "https://peppermayo.com/collections/winter",
  );
  assert.equal(
    normalizeLookbookUrl("  www.peppermayo.com/winter  "),
    "https://www.peppermayo.com/winter",
  );
  assert.equal(
    normalizeLookbookUrl("//peppermayo.com/winter"),
    "https://peppermayo.com/winter",
  );
});

test("normalizeLookbookUrl: plain http is allowed through unchanged", () => {
  // Not upgraded to https: a redirect is the site's business, and silently
  // changing the scheme can land on a different page than the brand checked.
  assert.equal(
    normalizeLookbookUrl("http://peppermayo.com/winter"),
    "http://peppermayo.com/winter",
  );
});

test("normalizeLookbookUrl: a script scheme never reaches an href", () => {
  for (const hostile of [
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "  javascript:alert(document.cookie)  ",
    "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
  ]) {
    assert.equal(normalizeLookbookUrl(hostile), null, hostile);
  }
});

test("normalizeLookbookUrl: a script scheme WITH a believable host is still refused", () => {
  // These are the ones that matter. The payloads above all end up with an
  // empty hostname, so a hostname check alone appears to stop them and the
  // scheme check looks redundant — it is not. Give the scheme an authority
  // and a newline-commented payload and only the protocol test is left
  // standing between this string and an href.
  for (const hostile of [
    "javascript://peppermayo.com/%0aalert(1)",
    "javascript://comment%0aalert(document.cookie)",
    "data://peppermayo.com/,<script>alert(1)</script>",
  ]) {
    assert.equal(normalizeLookbookUrl(hostile), null, hostile);
  }
});

test("normalizeLookbookUrl: credentials are refused, not carried", () => {
  // "https://peppermayo.com@evil.example" reads as Peppermayo and goes
  // somewhere else. There is no honest version of this in a lookbook link.
  assert.equal(normalizeLookbookUrl("https://peppermayo.com@evil.example"), null);
  assert.equal(normalizeLookbookUrl("https://user:pw@peppermayo.com/winter"), null);
});

test("normalizeLookbookUrl: a hostname with no dot is a typo, not a lookbook", () => {
  assert.equal(normalizeLookbookUrl("https://winter"), null);
  assert.equal(normalizeLookbookUrl("https://localhost:3000/winter"), null);
});

test("normalizeLookbookUrl: blank and junk are null, never a throw", () => {
  for (const empty of ["", "   ", null, undefined]) {
    assert.equal(normalizeLookbookUrl(empty), null, JSON.stringify(empty));
  }
  assert.equal(normalizeLookbookUrl("https://"), null);
  assert.equal(normalizeLookbookUrl("not a url at all"), null);
});

test("normalizeLookbookUrl: absurd length is refused rather than truncated", () => {
  // Cutting a URL short produces a DIFFERENT address that still looks valid,
  // which is worse than having none.
  const long = `https://peppermayo.com/${"a".repeat(MAX_LOOKBOOK_URL)}`;
  assert.equal(normalizeLookbookUrl(long), null);
});

test("normalizeLookbookUrl: query and fragment survive", () => {
  assert.equal(
    normalizeLookbookUrl("peppermayo.com/winter?utm_source=nspiire#edit"),
    "https://peppermayo.com/winter?utm_source=nspiire#edit",
  );
});

test("lookbookHost: what a creator is shown before they tap", () => {
  assert.equal(lookbookHost("https://www.peppermayo.com/winter?a=1"), "peppermayo.com");
  assert.equal(lookbookHost("https://drive.google.com/drive/folders/abc"), "drive.google.com");
  assert.equal(lookbookHost("nonsense"), null);
});
