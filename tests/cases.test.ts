import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fixAll } from "@/lib/detector/analyze";
import { idsIn, readCases } from "./helpers";

/** About 150 small pieces of code with what should be found and the exact code after Fix all. */
for (const file of ["async", "promises", "react", "security"]) {
  describe(`${file} cases`, () => {
    for (const { title, before, finds, after } of readCases(file)) {
      it(title, () => {
        assert.deepEqual(idsIn(before), finds);
        const fixed = fixAll(before);
        assert.equal(fixed.code.trimEnd(), after);
        assert.deepEqual(idsIn(fixed.code), [], "nothing is left after Fix all");
      });
    }
  });
}
