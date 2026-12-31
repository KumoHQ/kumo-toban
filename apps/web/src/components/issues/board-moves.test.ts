/** Run with: bun apps/web/src/components/issues/board-moves.test.ts */
import assert from "node:assert/strict";
import { withMoves } from "@/components/issues/board-moves";
import type { IssueRowData } from "@/components/issues/issue-rows";
import { crewOf } from "@/lib/crew";

const states = [
  { name: "Todo", type: "unstarted", role: "productLead" },
  { name: "In QA", type: "started", role: "qa" },
] as const;
const people = new Map(["lead", "old", "new"].map((_id) => [_id, { _id, name: _id }]));
const card = (_id: string, status: string, qaId: string) =>
  ({ _id, status, statusType: "unstarted", statusRole: "productLead", updatedAt: 1, crew: crewOf({ productLeadId: "lead", qaId }, people) }) as unknown as IssueRowData;
const moves = new Map([["a", { status: "In QA", at: 5 }]]);
const shown = (saved: IssueRowData[], from: Parameters<typeof withMoves>[2] = [...states]) =>
  withMoves(saved, moves, from).map((i) => [i._id, i.status, i.crew.holder, i.crew.slots.find((s) => s.role === "qa")?.person?._id, i.updatedAt]);

// The move stays on top of what is saved, and leaves the other cards alone.
assert.deepEqual(shown([card("a", "Todo", "old"), card("b", "Todo", "old")])[0], ["a", "In QA", "qa", "old", 5]);
assert.equal(shown([card("a", "Todo", "old"), card("b", "Todo", "old")])[1]?.[1], "Todo");
// What else changed on the card in the meantime shows.
assert.equal(shown([card("a", "Todo", "new")])[0]?.[3], "new");
// Once it is saved, the saved card shows; so it does when the status it went to is gone.
assert.equal(shown([card("a", "In QA", "old")])[0]?.[4], 1);
assert.equal(shown([card("a", "Todo", "old")], [states[0]])[0]?.[1], "Todo");

console.log("board-moves: passed");
