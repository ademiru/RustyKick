import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, type Rect } from "../src/multi/arrange.ts";

const apart = (a: Rect, b: Rect) =>
  a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01;

test("pictures stay inside, 16:9 and apart in every layout and size", () => {
  for (const layout of ["grid", "focus"] as const)
    for (const [W, H] of [[1600, 900], [700, 900], [2300, 600], [500, 400]])
      for (let n = 1; n <= 6; n++)
        for (let main = 0; main < n; main++) {
          const rects = arrange(n, W, H, 8, layout, main);
          assert.equal(rects.length, n);
          rects.forEach((r, i) => {
            assert.ok(r.w > 0 && Math.abs(r.w / r.h - 16 / 9) < 0.001);
            assert.ok(r.x >= -0.01 && r.y >= -0.01 && r.x + r.w <= W + 0.01 && r.y + r.h <= H + 0.01, `${layout} ${n} ${W}x${H}`);
            for (let j = 0; j < i; j++) assert.ok(apart(r, rects[j]));
            if (layout === "focus") assert.ok(r.w <= rects[main].w + 0.01);
          });
        }
});

test("four fill a wide box two by two, and nothing is placed without room", () => {
  assert.deepEqual(arrange(4, 1608, 908, 8, "grid").map((r) => Math.round(r.w)), [800, 800, 800, 800]);
  assert.deepEqual(arrange(3, 0, 500, 8, "grid"), []);
});
