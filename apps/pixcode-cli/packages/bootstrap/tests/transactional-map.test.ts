// TransactionalMap: Large side table shared in atomic event transactions (docs/v4-refactor/02-projection.md "Atomic Event Transaction").
// After the rollback, the content and iteration sequence must be returned to the beginning of the transaction; the writes within the transaction are retained after the commit, and the result is the same as doing the same operation on the copy.
import { describe, expect, it, vi } from "vitest";
import { TransactionalMap } from "../src/pixcode-protocol-v4/product-projection.js";

type Op = readonly ["set", string, number] | readonly ["delete", string] | readonly ["clear"];

function apply(map: Map<string, number>, ops: readonly Op[]): void {
  for (const op of ops) {
    if (op[0] === "set") map.set(op[1], op[2]);
    else if (op[0] === "delete") map.delete(op[1]);
    else map.clear();
  }
}

const START: ReadonlyArray<readonly [string, number]> = [
  ["a", 1],
  ["b", 2],
  ["c", 3],
];

// Each group covers a combination of writes that affects the order or content.
const CASES: ReadonlyArray<readonly [string, readonly Op[]]> = [
  [
    "add only",
    [
      ["set", "d", 4],
      ["set", "e", 5],
    ],
  ],
  [
    "overwrite an existing key",
    [
      ["set", "b", 20],
      ["set", "b", 21],
    ],
  ],
  ["delete an existing key", [["delete", "a"]]],
  [
    "delete then re-add an existing key (position moves to the end)",
    [
      ["delete", "a"],
      ["set", "a", 10],
    ],
  ],
  [
    "overwrite then delete an existing key",
    [
      ["set", "b", 20],
      ["delete", "b"],
      ["set", "d", 4],
    ],
  ],
  [
    "add then delete the new key",
    [
      ["set", "d", 4],
      ["delete", "d"],
      ["set", "d", 5],
    ],
  ],
  [
    "add then delete an existing key",
    [
      ["set", "d", 4],
      ["set", "c", 30],
      ["delete", "a"],
      ["set", "e", 5],
    ],
  ],
  [
    "delete a missing key",
    [
      ["delete", "zz"],
      ["set", "d", 4],
    ],
  ],
  ["clear then rebuild", [["set", "b", 20], ["clear"], ["set", "c", 3], ["set", "a", 1]]],
];

describe("TransactionalMap", () => {
  it.each(CASES)("%s: rollback restores content and order; commit matches the result on the copy", (_label, ops) => {
    const rolledBack = new TransactionalMap<string, number>(START);
    rolledBack.beginTransaction();
    apply(rolledBack, ops);
    rolledBack.rollbackTransaction();
    expect([...rolledBack]).toEqual(START);

    const committed = new TransactionalMap<string, number>(START);
    committed.beginTransaction();
    apply(committed, ops);
    committed.commitTransaction();
    const copy = new Map<string, number>(START);
    apply(copy, ops);
    expect([...committed]).toEqual([...copy]);
  });

  it("Writes outside the transaction are not recorded; rollback only undoes this transaction", () => {
    const map = new TransactionalMap<string, number>(START);
    map.set("d", 4);
    map.beginTransaction();
    map.set("e", 5);
    map.rollbackTransaction();
    expect([...map]).toEqual([...START, ["d", 4]]);

    map.beginTransaction();
    map.delete("a");
    map.commitTransaction();
    map.beginTransaction();
    map.set("f", 6);
    map.rollbackTransaction();
    expect([...map]).toEqual([
      ["b", 2],
      ["c", 3],
      ["d", 4],
    ]);
  });

  it("When an error occurs during rollback, the transaction has been closed and can be reopened.", () => {
    // Roll back one table at the end of the atomic event; after a table rollback throws an error, it cannot leave any transactions behind, otherwise every subsequent event will fail.
    const map = new TransactionalMap<string, number>(START);
    map.beginTransaction();
    map.set("b", 20);
    map.set("d", 4);
    const restoreSet = vi.spyOn(Map.prototype, "set").mockImplementationOnce(() => {
      throw new RangeError("injected restore failure");
    });
    let thrown: unknown;
    try {
      map.rollbackTransaction();
    } catch (error) {
      thrown = error;
    } finally {
      restoreSet.mockRestore();
    }
    expect(thrown).toBeInstanceOf(RangeError);
    expect(() => map.beginTransaction()).not.toThrow();
    map.rollbackTransaction();
  });

  it("Transactions cannot be opened nestedly", () => {
    const map = new TransactionalMap<string, number>();
    map.beginTransaction();
    expect(() => map.beginTransaction()).toThrow();
  });
});
