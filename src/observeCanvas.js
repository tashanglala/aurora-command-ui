export function observeCanvas(canvas, ctx, draw, { maxDpr = 2, maxFps = 60 } = {}) {
  const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const interval = 1000 / maxFps;
  let width = 0;
  let height = 0;
  let ratio = 0;
  let visible = !window.IntersectionObserver;
  let dirty = true;
  let pendingFrame = null;
  let lastDraw = null;
  let nextDraw = null;
  let time = 0;

  function schedule() {
    if (pendingFrame === null && visible && !document.hidden && width && height && (dirty || !motion?.matches)) {
      pendingFrame = requestAnimationFrame(frame);
    }
  }

  function frame(now) {
    pendingFrame = null;
    if (!visible || document.hidden || !width || !height) return;
    const elapsed = lastDraw === null ? interval : now - lastDraw;
    if (dirty || nextDraw === null || now >= nextDraw - 1) {
      const still = Boolean(motion?.matches);
      const dt = still ? 0 : Math.min(elapsed / 1000, 0.05);
      time += dt;
      lastDraw = now;
      nextDraw = dirty || nextDraw === null || now - nextDraw >= interval ? now + interval : nextDraw + interval;
      dirty = false;
      draw({ width, height, ratio, time, dt, now, still });
    }
    schedule();
  }

  function invalidate() {
    dirty = true;
    schedule();
  }

  function resize() {
    const nextWidth = canvas.clientWidth;
    const nextHeight = canvas.clientHeight;
    const nextRatio = Math.min(maxDpr, window.devicePixelRatio || 1);
    if (width === nextWidth && height === nextHeight && ratio === nextRatio) return;

    width = nextWidth;
    height = nextHeight;
    ratio = nextRatio;
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    invalidate();
  }

  function pause() {
    if (pendingFrame !== null) cancelAnimationFrame(pendingFrame);
    pendingFrame = null;
    lastDraw = null;
    nextDraw = null;
  }

  function updateVisibility() {
    if (visible && !document.hidden) schedule();
    else pause();
  }

  function updateMotion() {
    pause();
    invalidate();
  }

  const sizeObserver = new ResizeObserver(resize);
  sizeObserver.observe(canvas);
  const viewportObserver = window.IntersectionObserver ? new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateVisibility();
  }) : null;
  viewportObserver?.observe(canvas);
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", updateVisibility);
  motion?.addEventListener("change", updateMotion);
  resize();

  return {
    invalidate,
    dispose() {
      pause();
      sizeObserver.disconnect();
      viewportObserver?.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", updateVisibility);
      motion?.removeEventListener("change", updateMotion);
    },
  };
}
