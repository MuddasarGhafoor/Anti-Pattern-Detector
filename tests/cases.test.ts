import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { idsIn, readCases } from "./helpers";

/** About 150 small pieces of code with what should be found, including code that looks like an anti-pattern but isn't. */
for (const file of ["async", "promises", "react", "security"]) {
  describe(`${file} cases`, () => {
    for (const { title, code, finds } of readCases(file)) {
      it(title, () => assert.deepEqual(idsIn(code), finds));
    }
  });
}
