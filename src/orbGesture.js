const FORM_AFTER_MS = 80;
const ARM_AFTER_MS = 900;
const LOST_AFTER_MS = 240;
const PINCH_THRESHOLD = 0.24;
const OPEN_THRESHOLD = 0.42;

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
  };
}

function clearTracking(gesture) {
  gesture.mode = "field";
  gesture.present = false;
  gesture.lastSeen = null;
  gesture.openSince = null;
}

const clamp = (value) => Math.min(1, Math.max(0, value));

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

  if (frame.open && gesture.pinch >= OPEN_THRESHOLD) {
    gesture.openSince ??= now;
    const heldFor = now - gesture.openSince;
    if (heldFor >= FORM_AFTER_MS) gesture.mode = "orb";
    if (heldFor >= ARM_AFTER_MS) gesture.armed = true;
  } else {
    gesture.openSince = null;
    if (gesture.mode === "orb" && gesture.pinch <= PINCH_THRESHOLD) {
      gesture.mode = "pinched";
      gesture.burstId += 1;
    }
  }
  return gesture;
}
