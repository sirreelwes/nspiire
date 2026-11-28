import { test } from "node:test";
import assert from "node:assert/strict";
import { byProminence, type Ranked } from "./prominence.ts";

const call = (
  id: string,
  payMaxCents: number | null,
  spots: number | null = null,
  day = 1,
): Ranked & { id: string } => ({
  id,
  payMaxCents,
  payMinCents: null,
  spots,
  createdAt: new Date(`2026-11-${String(day).padStart(2, "0")}T00:00:00Z`),
});

test("the call that pays most is on top, unpaid ones last", () => {
  const order = [call("none", null), call("low", 20_000), call("high", 150_000)]
    .sort(byProminence)
    .map((c) => c.id);
  assert.deepEqual(order, ["high", "low", "none"]);
});

test("ties go to more spots, then newest", () => {
  const order = [
    call("old", 50_000, 2, 1),
    call("new", 50_000, 2, 9),
    call("roomy", 50_000, 10, 1),
  ]
    .sort(byProminence)
    .map((c) => c.id);
  assert.deepEqual(order, ["roomy", "new", "old"]);
});
