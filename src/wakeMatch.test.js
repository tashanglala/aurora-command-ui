import assert from "node:assert/strict";
import { test } from "node:test";
import { matchWakePhrase, WAKE_WORDS } from "./wakeMatch.js";

test("exposes the displayed wake words", () => assert.deepEqual(WAKE_WORDS, ["Aurora", "I’m", "here", "wake", "up"]));
test("matches common recognizer variants", () => {
  const result = matchWakePhrase("Aurora I am hear wakeup");
  assert.equal(result.matched, 5);
  assert.deepEqual(result.wordHits, [true, true, true, true, true]);
});
test("keeps a misheard name visible as a miss", () => {
  const result = matchWakePhrase("Laura I'm here wake up");
  assert.deepEqual(result.targetHits, [false, true, true, true, true]);
  assert.equal(result.wordHits[0], false);
});
