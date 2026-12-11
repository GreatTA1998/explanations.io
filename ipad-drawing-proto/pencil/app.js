(() => {
  const canvas = document.getElementById("ink");
  const ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });
  const readout = document.getElementById("readout");
  const panel = document.getElementById("panel");

  const opts = {
    touchAction: document.getElementById("optTouchAction"),
    scribble: document.getElementById("optScribble"),
    pencilOnly: document.getElementById("optPencilOnly"),
    coalesced: document.getElementById("optCoalesced"),
    predicted: document.getElementById("optPredicted"),
    dpr: document.getElementById("optDpr"),
    pressure: document.getElementById("optPressure"),
    smooth: document.getElementById("optSmooth"),
    freehand: document.getElementById("optFreehand"),
  };

  const hasCoalesced = typeof PointerEvent !== "undefined" &&
    typeof PointerEvent.prototype.getCoalescedEvents === "function";
  const hasPredicted = typeof PointerEvent !== "undefined" &&
    typeof PointerEvent.prototype.getPredictedEvents === "function";
  document.getElementById("coalAvail").textContent = hasCoalesced ? "ok" : "n/a";
  document.getElementById("predAvail").textContent = hasPredicted ? "ok" : "n/a";

  /** @type {{points: {x:number,y:number,p:number}[], color:string}[]} */
  let strokes = [];
  /** @type {{x:number,y:number,p:number}[] | null} */
  let live = null;
  /** @type {{x:number,y:number,p:number}[]} */
  let predicted = [];
  let drawing = false;
  let activePointerId = null;
  let lastType = "—";
  let lastPressure = "—";
  let eventsThisFrame = 0;
  let eventsDisplay = 0;
  let frameScheduled = false;

  function cssSize() {
    return { w: canvas.clientWidth || window.innerWidth, h: canvas.clientHeight || window.innerHeight };
  }

  function resize() {
    const { w, h } = cssSize();
    const dpr = opts.dpr.checked ? Math.max(1, window.devicePixelRatio || 1) : 1;
    canvas.width = Math.max(1, Math.ceil(w * dpr));
    canvas.height = Math.max(1, Math.ceil(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    redraw();
  }

  function applyTouchAction() {
    const v = opts.touchAction.checked ? "none" : "auto";
    document.documentElement.style.touchAction = v;
    document.body.style.touchAction = v;
    canvas.style.touchAction = v;
  }

  function pointFromEvent(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      p: typeof e.pressure === "number" && e.pressure > 0 ? e.pressure : 0.5,
    };
  }

  function widthFor(p) {
    if (!opts.pressure.checked) return 2.4;
    return 1.1 + p * 5.5;
  }

  function drawPolyline(points, color, alpha = 1) {
    if (!points || points.length < 1) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (opts.freehand.checked && points.length >= 2) {
      const outline = freehandOutline(points);
      if (outline.length >= 3) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(outline[0].x, outline[0].y);
        for (let i = 1; i < outline.length; i++) ctx.lineTo(outline[i].x, outline[i].y);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        return;
      }
    }

    if (opts.smooth.checked && points.length >= 3) {
      ctx.lineWidth = widthFor(points[0].p);
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length - 1; i++) {
        const midX = (points[i].x + points[i + 1].x) / 2;
        const midY = (points[i].y + points[i + 1].y) / 2;
        ctx.lineWidth = widthFor(points[i].p);
        ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
      }
      const last = points[points.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Variable-width segments (pressure) or fixed polyline
    if (opts.pressure.checked) {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        ctx.beginPath();
        ctx.lineWidth = widthFor((a.p + b.p) / 2);
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    } else {
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Minimal perfect-freehand-style outline (streamlined + pressure radius). */
  function freehandOutline(pts) {
    const streamline = 0.45;
    const sized = [];
    let px = pts[0].x;
    let py = pts[0].y;
    for (let i = 0; i < pts.length; i++) {
      const t = pts[i];
      px += (t.x - px) * (1 - streamline);
      py += (t.y - py) * (1 - streamline);
      const r = opts.pressure.checked ? 0.6 + t.p * 3.2 : 1.6;
      sized.push({ x: px, y: py, r });
    }
    if (sized.length < 2) return [];
    const left = [];
    const right = [];
    for (let i = 0; i < sized.length; i++) {
      const a = sized[Math.max(0, i - 1)];
      const b = sized[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      left.push({ x: b.x + nx * b.r, y: b.y + ny * b.r });
      right.push({ x: b.x - nx * b.r, y: b.y - ny * b.r });
    }
    return left.concat(right.reverse());
  }

  function redraw() {
    const { w, h } = cssSize();
    ctx.fillStyle = "#151c26";
    ctx.fillRect(0, 0, w, h);
    // subtle grid
    ctx.strokeStyle = "rgba(255,255,255,0.04)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 0; y < h; y += 40) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    for (const s of strokes) drawPolyline(s.points, s.color, 1);
    if (live) drawPolyline(live, "#7ec8ff", 1);
    if (predicted.length && opts.predicted.checked) {
      drawPolyline([...(live || []).slice(-1), ...predicted], "rgba(126,200,255,0.35)", 1);
    }
  }

  function scheduleFrame() {
    if (frameScheduled) return;
    frameScheduled = true;
    requestAnimationFrame(() => {
      frameScheduled = false;
      eventsDisplay = eventsThisFrame;
      eventsThisFrame = 0;
      redraw();
      updateReadout();
    });
  }

  function updateReadout() {
    readout.textContent =
      `pointerType: ${lastType}\n` +
      `pressure: ${lastPressure}\n` +
      `events/frame: ${eventsDisplay}\n` +
      `active: ${drawing ? "stroke" : "idle"} · strokes: ${strokes.length}`;
  }

  function allowDraw(e) {
    if (e.pointerType === "mouse") return true;
    if (opts.pencilOnly.checked) return e.pointerType === "pen";
    return e.pointerType === "pen" || e.pointerType === "touch";
  }

  function onPointerDown(e) {
    lastType = e.pointerType;
    lastPressure = (e.pressure ?? 0).toFixed(3);
    if (!allowDraw(e)) return;
    // Ignore extra fingers while a stroke is active
    if (drawing) return;
    drawing = true;
    activePointerId = e.pointerId;
    live = [pointFromEvent(e)];
    predicted = [];
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    eventsThisFrame += 1;
    scheduleFrame();
    e.preventDefault();
  }

  function collectMovePoints(e) {
    const pts = [];
    if (opts.coalesced.checked && hasCoalesced) {
      try {
        const coal = e.getCoalescedEvents();
        if (coal && coal.length) {
          for (const c of coal) pts.push(pointFromEvent(c));
          return pts;
        }
      } catch (_) {}
    }
    pts.push(pointFromEvent(e));
    return pts;
  }

  function onPointerMove(e) {
    lastType = e.pointerType;
    lastPressure = (e.pressure ?? 0).toFixed(3);
    if (!drawing || e.pointerId !== activePointerId) return;
    const pts = collectMovePoints(e);
    eventsThisFrame += pts.length;
    for (const p of pts) live.push(p);

    predicted = [];
    if (opts.predicted.checked && hasPredicted) {
      try {
        const pred = e.getPredictedEvents();
        for (const p of pred) predicted.push(pointFromEvent(p));
      } catch (_) {}
    }
    scheduleFrame();
    e.preventDefault();
  }

  function endStroke(e) {
    if (!drawing || (e && e.pointerId !== activePointerId)) return;
    if (live && live.length) {
      strokes.push({ points: live, color: "#e8f1ff" });
    }
    live = null;
    predicted = [];
    drawing = false;
    activePointerId = null;
    scheduleFrame();
  }

  function onPointerUp(e) {
    endStroke(e);
    e.preventDefault();
  }

  function onPointerCancel(e) {
    // Drop incomplete stroke on cancel (e.g. interrupted by system gesture)
    if (drawing && e.pointerId === activePointerId) {
      live = null;
      predicted = [];
      drawing = false;
      activePointerId = null;
      scheduleFrame();
    }
  }

  // Scribble-safe: nonpassive touchmove + preventDefault while stylus stroke (or always on canvas when enabled)
  function onTouchMove(e) {
    if (!opts.scribble.checked) return;
    if (drawing || opts.pencilOnly.checked) {
      e.preventDefault();
    }
  }

  // Block pinch-zoom / page scroll
  function blockGesture(e) {
    e.preventDefault();
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("touchmove", onTouchMove, { passive: false });
  canvas.addEventListener("gesturestart", blockGesture, { passive: false });
  canvas.addEventListener("gesturechange", blockGesture, { passive: false });
  document.addEventListener("touchmove", (e) => {
    if (e.touches.length > 1) e.preventDefault();
  }, { passive: false });
  document.addEventListener("gesturestart", blockGesture, { passive: false });

  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", () => setTimeout(resize, 100));

  for (const el of Object.values(opts)) {
    el.addEventListener("change", () => {
      if (el === opts.touchAction) applyTouchAction();
      if (el === opts.dpr) resize();
      else scheduleFrame();
    });
  }

  function clear() {
    strokes = [];
    live = null;
    predicted = [];
    scheduleFrame();
  }
  function undo() {
    strokes.pop();
    scheduleFrame();
  }

  document.getElementById("btnClear").addEventListener("click", clear);
  document.getElementById("btnClearTop").addEventListener("click", clear);
  document.getElementById("btnUndo").addEventListener("click", undo);
  document.getElementById("btnCollapse").addEventListener("click", () => {
    const collapsed = panel.classList.toggle("collapsed");
    document.getElementById("btnCollapse").textContent = collapsed ? "Show" : "Hide";
    document.getElementById("btnCollapse").setAttribute("aria-expanded", String(!collapsed));
  });

  applyTouchAction();
  resize();
  updateReadout();
})();
