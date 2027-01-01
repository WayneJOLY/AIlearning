export function startSphere(canvas) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const compact = matchMedia("(width < 768px)");
  let points = [];
  let edges = [];
  let width = 0;
  let height = 0;
  let onscreen = false;
  let frame = 0;
  let previous = 0;
  let angle = 0.45;
  let tilt = 0.18;
  let touchX = null;
  let pointerAngle = 0;

  function render() {
    const cos = Math.cos(angle + pointerAngle);
    const sin = Math.sin(angle + pointerAngle);
    const pitch = Math.cos(tilt);
    const roll = Math.sin(tilt);
    const radius = Math.min(width, height) * 0.39;
    const projected = points.map(([x, y, z]) => {
      const horizontal = x * cos + z * sin;
      const depth = z * cos - x * sin;
      return [
        width / 2 + horizontal * radius,
        height / 2 + (y * pitch - depth * roll) * radius,
        (y * roll + depth * pitch + 1) / 2,
      ];
    });
    context.clearRect(0, 0, width, height);
    context.lineWidth = 1;
    for (const [from, to] of edges) {
      const [x, y, depth] = projected[from];
      const [endX, endY, endDepth] = projected[to];
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(endX, endY);
      context.strokeStyle = `rgba(59, 130, 246, ${0.14 + (depth + endDepth) * 0.24})`;
      context.stroke();
    }
    for (const [x, y, depth] of projected.sort((a, b) => a[2] - b[2])) {
      context.beginPath();
      context.arc(x, y, 1 + depth * 2.2, 0, Math.PI * 2);
      context.fillStyle = `rgba(0, 212, 255, ${0.34 + depth * 0.66})`;
      context.fill();
    }
  }

  function animate(now) {
    angle += previous ? Math.min(now - previous, 50) * 0.00035 : 0;
    previous = now;
    render();
    frame = requestAnimationFrame(animate);
  }

  function syncMotion() {
    const running = onscreen && !document.hidden && !motion.matches;
    if (running && !frame) frame = requestAnimationFrame(animate);
    if (!running && frame) {
      cancelAnimationFrame(frame);
      frame = previous = 0;
      touchX = null;
    }
  }

  function resize() {
    const count = compact.matches ? 62 : 112;
    points = Array.from({ length: count }, (_, n) => {
      const y = 1 - (2 * n + 1) / count;
      const ring = Math.sqrt(1 - y * y);
      const longitude = n * Math.PI * (3 - Math.sqrt(5));
      return [Math.cos(longitude) * ring, y, Math.sin(longitude) * ring];
    });
    edges = [];
    for (const [i, a] of points.entries()) {
      for (let j = i + 1; j < points.length; j++) {
        const b = points[j];
        if (
          a.reduce(
            (distance, value, axis) => distance + (value - b[axis]) ** 2,
            0,
          ) < (compact.matches ? 0.36 : 0.21)
        )
          edges.push([i, j]);
      }
    }
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    const pixelRatio = Math.min(window.devicePixelRatio, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    render();
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (!frame || event.pointerType !== "touch" || !event.isPrimary) return;
    touchX = event.clientX;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!frame || !event.isPrimary) return;
    if (event.pointerType === "touch") {
      if (touchX === null) return;
      angle += (event.clientX - touchX) * 0.012;
      touchX = event.clientX;
      return;
    }
    const bounds = canvas.getBoundingClientRect();
    pointerAngle = ((event.clientX - bounds.left) / width - 0.5) * 1.2;
    tilt = (event.clientY - bounds.top) / height - 0.5;
  });
  function endTouch(event) {
    if (event.isPrimary && event.pointerType === "touch") touchX = null;
  }
  canvas.addEventListener("pointerup", endTouch);
  canvas.addEventListener("pointercancel", endTouch);
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => {
    onscreen = entry.isIntersecting;
    syncMotion();
  }).observe(canvas);
  document.addEventListener("visibilitychange", syncMotion);
  motion.addEventListener("change", syncMotion);
}
