import assert from "node:assert/strict";
import test from "node:test";
import { createOrbGesture, updateOrbGesture } from "./orbGesture.js";

const open = { present: true, open: true, pinch: 0.68, x: 0.4, y: 0.6, px: 0.5, py: 0.4 };
const pinch = { ...open, open: false, pinch: 0.17 };
const missing = { present: false };

test("a held palm gathers particles before arming the wake phrase", () => {
  const gesture = createOrbGesture();
  assert.equal(updateOrbGesture(gesture, missing, 0).mode, "field");
  assert.equal(updateOrbGesture(gesture, pinch, 10).burstId, 0);
  assert.equal(updateOrbGesture(gesture, open, 20).mode, "field");
  assert.equal(updateOrbGesture(gesture, open, 99).mode, "field");
  assert.equal(updateOrbGesture(gesture, open, 100).mode, "orb");
  for (let now = 200; now < 920; now += 100) {
    assert.equal(updateOrbGesture(gesture, open, now).armed, false);
  }
  assert.equal(updateOrbGesture(gesture, open, 920).armed, true);
});

test("each pinch fires once and partial releases leave particles scattered", () => {
  const gesture = createOrbGesture();
  updateOrbGesture(gesture, open, 0);
  updateOrbGesture(gesture, open, 100);
  assert.equal(updateOrbGesture(gesture, pinch, 130).mode, "pinched");
  assert.equal(updateOrbGesture(gesture, pinch, 180).burstId, 1);
  updateOrbGesture(gesture, { ...open, pinch: 0.36 }, 230);
  assert.equal(updateOrbGesture(gesture, { ...open, pinch: 0.37 }, 320).mode, "pinched");
  assert.equal(updateOrbGesture(gesture, open, 400).mode, "pinched");
  assert.equal(updateOrbGesture(gesture, open, 480).mode, "orb");
  assert.equal(updateOrbGesture(gesture, pinch, 520).burstId, 2);
});

test("brief tracking losses keep the orb and longer losses release it", () => {
  const gesture = createOrbGesture();
  for (let now = 0; now <= 900; now += 100) updateOrbGesture(gesture, open, now);
  assert.equal(updateOrbGesture(gesture, missing, 1139).mode, "orb");
  assert.equal(updateOrbGesture(gesture, missing, 1140).mode, "field");
  assert.equal(gesture.present, false);
  assert.equal(gesture.armed, true);
  assert.equal(gesture.burstId, 0);
  assert.equal(updateOrbGesture(gesture, open, 1200).mode, "field");
  assert.equal(updateOrbGesture(gesture, open, 1280).mode, "orb");
});

test("a gap between frames cannot satisfy the hold and coordinates stay on screen", () => {
  const gesture = createOrbGesture();
  updateOrbGesture(gesture, open, 0);
  updateOrbGesture(gesture, { ...open, x: -0.2, y: 1.08 }, 1500);
  assert.equal(gesture.x, 0);
  assert.equal(gesture.y, 1);
  assert.equal(gesture.armed, false);
  assert.equal(gesture.mode, "field");
});

test("stable hand poses expose richer orb shapes", () => {
  const gesture = createOrbGesture();
  for (let now = 0; now <= 1000; now += 100) updateOrbGesture(gesture, open, now);
  const flat = { ...open, flat: 0.8 };
  updateOrbGesture(gesture, flat, 1100);
  assert.equal(updateOrbGesture(gesture, flat, 1300).form, "flat");
  const fist = { ...open, open: false, pinch: 0.1, fist: true };
  updateOrbGesture(gesture, fist, 1400);
  assert.equal(updateOrbGesture(gesture, fist, 1600).form, "fist");
});
