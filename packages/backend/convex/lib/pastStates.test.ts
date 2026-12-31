/** Run with: bun packages/backend/convex/lib/pastStates.test.ts */
import assert from "node:assert/strict";
import { pastStates, stateCalled, statesByTeam } from "./pastStates";

// "Dev" became "Build" at 10, another state took "Dev" after that, and "Build" was "Make" from 20 to 30.
const build = {
  _creationTime: 2, name: "Build", formerNames: [{ name: "Dev", until: 10 }, { name: "Build", until: 20 }, { name: "Make", until: 30 }],
};
const dev = { _creationTime: 12, name: "Dev" };
const states = [dev, build];
assert.equal(stateCalled(states, "Dev", 5), build);
assert.equal(stateCalled(states, "Dev", 15), dev);
assert.equal(stateCalled(states, "Dev"), dev);
assert.equal(stateCalled(states, "Make", 25), build);
assert.equal(stateCalled(states, "Make"), undefined, "nothing is called that now");
assert.equal(stateCalled(states, undefined), undefined);

// A name counts from when the state got it: before that it was a state that is gone.
assert.equal(stateCalled([build], "Dev", 1), undefined, "the state was made later");
assert.equal(stateCalled([build], "Build", 5), undefined, "it was called Dev then");
assert.equal(stateCalled([build], "Make", 15), undefined);
assert.equal(stateCalled([dev], "Dev", 1), dev, "never renamed, and older issues than states exist");

// Teams by id, and by a name only one of them has.
const byTeam = statesByTeam([{ _id: "1", name: "Dev", states: ["a"] }, { _id: "2", name: "Ops", states: ["b"] }, { _id: "3", name: "Ops", states: ["c"] }]);
assert.deepEqual([...byTeam], [["1", ["a"]], ["Dev", ["a"]], ["2", ["b"]], ["3", ["c"]]]);

const status = (at: number, oldValue: string, newValue: string) => ({ _creationTime: at, type: "updated", field: "status", oldValue, newValue });
const design = { name: "Design" };
const past = (activities: Parameters<typeof pastStates>[0]["activities"], now = "Dev") =>
  pastStates({ issue: { _creationTime: 1, status: now }, states, statesByTeam: new Map([["Design", [design]]]), activities }).map((s) => [s.state?.name, s.from, s.to]);

assert.deepEqual(past([]), [["Dev", 1, Infinity]]);
assert.deepEqual(past([status(5, "Dev", "Gone"), { _creationTime: 7, type: "commented" }, status(15, "Gone", "Dev")]), [
  ["Dev", 15, Infinity], [undefined, 5, 15], ["Build", 1, 5],
]);
const move = (oldValue: string) => ({ _creationTime: 20, type: "moved", oldValue, newValue: "Dev" });
assert.deepEqual(past([move("Design · Design")]), [["Dev", 20, Infinity], ["Design", 1, 20]]);
assert.deepEqual(past([status(5, "Inbox", "Design"), move("Design")]), [["Dev", 20, Infinity], ["Design", 5, 20], [undefined, 1, 5]], "a move that didn't log the status");
const qa = { name: "QA" };
assert.deepEqual(
  pastStates({
    issue: { _creationTime: 1, status: "Dev" }, states, statesByTeam: new Map([["t2", [qa]], ["Design", [design]]]),
    activities: [{ ...move("Design · QA"), fromTeamId: "t2" }],
  })[1]?.state,
  qa, "the Team's id goes before its name",
);
console.log("pastStates: passed");
