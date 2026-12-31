/**
 * Standalone assertions for computeSortOrder.
 *
 * Run with: bun apps/web/src/components/issues/compute-sort-order.test.ts
 *
 * No test framework is installed in this workspace. This file uses node's
 * built-in `assert` so we can still exercise the pure helper in CI or
 * locally without adding a dependency.
 */
import assert from "node:assert/strict";
import { computeSortOrder, needsRenumber } from "./compute-sort-order";

type Row = { sortOrder: number };

// Dropped at the top of the list (no prev neighbor).
{
  const sorted: Row[] = [{ sortOrder: 1024 }, { sortOrder: 2048 }];
  const result = computeSortOrder(sorted, 0);
  assert.equal(result, 0, "top drop goes below the first neighbor");
}

// Dropped at the bottom of the list (no next neighbor).
{
  const sorted: Row[] = [{ sortOrder: 1024 }, { sortOrder: 2048 }];
  const result = computeSortOrder(sorted, 2);
  assert.equal(result, 3072, "bottom drop goes above the last neighbor");
}

// Dropped between two neighbors.
{
  const sorted: Row[] = [
    { sortOrder: 1024 },
    { sortOrder: 2048 },
    { sortOrder: 3072 },
  ];
  const result = computeSortOrder(sorted, 1);
  assert.equal(result, (1024 + 2048) / 2, "midpoint between 1024 and 2048");
}

// Empty list (defensive — shouldn't happen during a drag).
{
  const result = computeSortOrder([], 0);
  assert.equal(result, 1024, "empty list defaults to 1024");
}

// Single-item list (defensive — there's nowhere to drop).
{
  const sorted: Row[] = [{ sortOrder: 1024 }];
  const bottom = computeSortOrder(sorted, 1);
  assert.equal(bottom, 2048, "single item: drop after = max + 1024");
  const top = computeSortOrder(sorted, 0);
  assert.equal(top, 0, "single item: drop before = min - 1024");
}

// Precision detection.
{
  const sorted: Row[] = [
    { sortOrder: 1024 },
    { sortOrder: 1024 + 0.00005 },
  ];
  assert.equal(
    needsRenumber(sorted, 1),
    true,
    "gap < 0.0001 signals renumber",
  );

  const wide: Row[] = [{ sortOrder: 0 }, { sortOrder: 2048 }];
  assert.equal(
    needsRenumber(wide, 1),
    false,
    "comfortable gap does not signal renumber",
  );
}

console.log("compute-sort-order: all assertions passed");
