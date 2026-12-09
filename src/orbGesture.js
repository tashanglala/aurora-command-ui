const FORM_AFTER_MS = 80;
const ARM_AFTER_MS = 900;
const LOST_AFTER_MS = 240;
const PINCH_THRESHOLD = 0.24;
const OPEN_THRESHOLD = 0.42;
const SHAPE_AFTER_MS = 140;
const FLAT_ON = 0.6;
const FLAT_OFF = 0.42;
const NOVA_CHARGE_MS = 600;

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
    form: "sphere",
    candidate: "sphere",
    candidateSince: null,
    fistSince: null,
    novaId: 0,
  };
}

function clearTracking(gesture) {
  gesture.mode = "field";
  gesture.present = false;
  gesture.lastSeen = null;
  gesture.openSince = null;
  gesture.form = "sphere";
  gesture.candidate = "sphere";
  gesture.candidateSince = null;
  gesture.fistSince = null;
}

const clamp = (value) => Math.min(1, Math.max(0, value));
const number = (value, fallback = 0) => (Number.isFinite(value) ? value : fallback);

function readShape(gesture, frame) {
  if (frame.fist) return "fist";
  if (frame.point) return "point";
  if (frame.peace) return "ring";
  const flatLimit = gesture.form === "flat" ? FLAT_OFF : FLAT_ON;
  if (frame.open && gesture.flat >= flatLimit) return "flat";
  return "sphere";
}

function updateShape(gesture, frame, now) {
  const shape = readShape(gesture, frame);
  if (shape !== gesture.candidate) {
    gesture.candidate = shape;
    gesture.candidateSince = now;
  }
  if (shape === gesture.form || gesture.candidateSince === null || now - gesture.candidateSince < SHAPE_AFTER_MS) return;
  if (gesture.form === "fist" && gesture.fistSince !== null && now - gesture.fistSince >= NOVA_CHARGE_MS) gesture.novaId += 1;
  gesture.form = shape;
  gesture.fistSince = shape === "fist" ? now : null;
}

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
  gesture.flat = clamp(number(frame.flat));
  gesture.roll = Math.max(-Math.PI, Math.min(Math.PI, number(frame.roll)));
  gesture.size = Math.max(0, number(frame.size));
  gesture.spread = clamp(number(frame.spread));
  gesture.tipX = clamp(number(frame.tipX, gesture.x));
  gesture.tipY = clamp(number(frame.tipY, gesture.y));

  if (frame.open && gesture.pinch >= OPEN_THRESHOLD) {
    gesture.openSince ??= now;
    const heldFor = now - gesture.openSince;
    if (heldFor >= FORM_AFTER_MS) gesture.mode = "orb";
    if (heldFor >= ARM_AFTER_MS) gesture.armed = true;
  } else {
    gesture.openSince = null;
    if (gesture.mode === "orb" && !frame.fist && gesture.pinch <= PINCH_THRESHOLD) {
      gesture.mode = "pinched";
      gesture.burstId += 1;
    }
  }
  if (gesture.mode === "orb") updateShape(gesture, frame, now);
  return gesture;
}
