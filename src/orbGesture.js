const FORM_AFTER_MS = 80;
const ARM_AFTER_MS = 900;
const LOST_AFTER_MS = 240;
const SHAPE_AFTER_MS = 140;
const PINCH_THRESHOLD = 0.24;
const OPEN_THRESHOLD = 0.42;

// Which hand pose makes which orb shape. Poses not listed keep the current shape.
export const SHAPE_FOR_POSE = { open: "sphere", flat: "disc", fist: "core", point: "ring" };
export const SHAPES = ["sphere", "disc", "core", "ring"];

export function createOrbGesture() {
  return {
    mode: "field",
    present: false,
    armed: false,
    burstId: 0,
    x: 0.5,
    y: 0.5,
    px: 0.5,
    py: 0.5,
    pinch: 1,
    lastSeen: null,
    openSince: null,
    // Shape + continuous hand values. The canvas smooths these, so they stay raw here.
    shape: "sphere",
    shapeWant: "sphere",
    shapeSince: null,
    spread: 0.6,
    roll: 0,
    yaw: 0,
    pitch: 0,
    size: 0.18,
  };
}

function clearTracking(gesture) {
  gesture.mode = "field";
  gesture.present = false;
  gesture.lastSeen = null;
  gesture.openSince = null;
  gesture.shape = "sphere";
  gesture.shapeWant = "sphere";
  gesture.shapeSince = null;
}

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const finite = (value, fallback) => (Number.isFinite(value) ? value : fallback);

// The canvas reads this ref directly. React only needs the mode and arming changes.
export function updateOrbGesture(gesture, frame, now) {
  if (gesture.lastSeen !== null && now - gesture.lastSeen >= LOST_AFTER_MS) {
    clearTracking(gesture);
  }
  if (!frame.present) return gesture;

  gesture.present = true;
  gesture.lastSeen = now;
  gesture.x = clamp(frame.x);
  gesture.y = clamp(frame.y);
  gesture.px = clamp(frame.px);
  gesture.py = clamp(frame.py);
  gesture.pinch = clamp(frame.pinch);
  gesture.spread = clamp(finite(frame.spread, gesture.spread));
  gesture.roll = clamp(finite(frame.roll, 0), -1.4, 1.4);
  gesture.yaw = clamp(finite(frame.yaw, 0), -1.1, 1.1);
  gesture.pitch = clamp(finite(frame.pitch, 0), -1.1, 1.1);
  gesture.size = clamp(finite(frame.size, gesture.size), 0.04, 0.6);

  const flat = frame.pose === "flat";
  if (frame.open && (gesture.pinch >= OPEN_THRESHOLD || flat)) {
    gesture.openSince ??= now;
    const heldFor = now - gesture.openSince;
    if (heldFor >= FORM_AFTER_MS) gesture.mode = "orb";
    if (heldFor >= ARM_AFTER_MS) gesture.armed = true;
  } else {
    gesture.openSince = null;
    // A fist also brings thumb and index together, so it must not count as a pinch.
    if (gesture.mode === "orb" && gesture.pinch <= PINCH_THRESHOLD && frame.pose !== "fist") {
      gesture.mode = "pinched";
      gesture.burstId += 1;
    }
  }

  // A shape only changes once the new pose has been held steadily for a moment.
  const wanted = SHAPE_FOR_POSE[frame.pose];
  if (wanted) {
    if (wanted !== gesture.shapeWant) {
      gesture.shapeWant = wanted;
      gesture.shapeSince = now;
    }
    if (gesture.shapeWant !== gesture.shape && now - gesture.shapeSince >= SHAPE_AFTER_MS) {
      gesture.shape = gesture.shapeWant;
    }
  }
  return gesture;
}
