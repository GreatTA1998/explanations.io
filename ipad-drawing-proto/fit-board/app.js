(() => {
  const LOGICAL = {
    "4:3": { w: 1200, h: 900 },
    "16:10": { w: 1280, h: 800 },
    fill: null, // derived from slot aspect at fixed width 1200
  };

  const slot = document.getElementById("slot");
  const board = document.getElementById("board");
  const canvas = document.getElementById("c");
  const ctx = canvas.getContext("2d", { alpha: false });
  const body = document.getElementById("body");
  const drawer = document.getElementById("drawer");
  const readout = document.getElementById("readout");
  const topMeta = document.getElementById("topMeta");
  const boardLabel = document.getElementById("boardLabel");
  const controls = document.getElementById("controls");
  const optDrawer = document.getElementById("optDrawer");
  const optBars = document.getElementById("optBars");

  let aspectMode = "4:3";
  let drawerW = 280;
  let logical = { w: 1200, h: 900 };
  /** CSS pixel size of the board element (contain-fitted). */
  let cssBoard = { w: 0, h: 0 };
  /** @type {{points:{x:number,y:number}[]}[]} logical points in [0, logical.w] × [0, logical.h] */
  let strokes = [];
  /** @type {{x:number,y:number}[] | null} */
  let live = null;
  let drawing = false;
  let activePointerId = null;

  function setDrawerWidth(px) {
    drawerW = Math.max(120, Math.min(420, Math.round(px)));
    document.documentElement.style.setProperty("--drawer-w", `${drawerW}px`);
  }
  setDrawerWidth(drawerW);

  function currentLogical(slotW, slotH) {
    if (aspectMode === "fill") {
      // Fixed logical width 1200; height matches slot aspect (taller board option C-ish)
      const h = slotW > 0 ? Math.round(1200 * (slotH / slotW)) : 900;
      return { w: 1200, h: Math.max(600, h) };
    }
    return { ...LOGICAL[aspectMode] };
  }

  /** CSS contain: max size inside slot preserving logical aspect. */
  function containSize(slotW, slotH, lw, lh) {
    if (slotW <= 0 || slotH <= 0) return { w: 0, h: 0, x: 0, y: 0 };
    const scale = Math.min(slotW / lw, slotH / lh);
    const w = lw * scale;
    const h = lh * scale;
    return {
      w,
      h,
      x: (slotW - w) / 2,
      y: (slotH - h) / 2,
    };
  }

  function layout() {
    const rect = slot.getBoundingClientRect();
    const slotW = rect.width;
    const slotH = rect.height;
    logical = currentLogical(slotW, slotH);
    const fit = containSize(slotW, slotH, logical.w, logical.h);
    cssBoard = { w: fit.w, h: fit.h };

    board.style.width = `${fit.w}px`;
    board.style.height = `${fit.h}px`;
    // Center via absolute + margins from contain inset
    board.style.position = "absolute";
    board.style.left = `${fit.x}px`;
    board.style.top = `${fit.y}px`;

    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.ceil(fit.w * dpr));
    canvas.height = Math.max(1, Math.ceil(fit.h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    boardLabel.textContent = `${logical.w} × ${logical.h} logical`;
    topMeta.textContent = `slot ${Math.round(slotW)}×${Math.round(slotH)} · board ${Math.round(fit.w)}×${Math.round(fit.h)}`;
    updateReadout(slotW, slotH, fit);
    redraw();
  }

  function updateReadout(slotW, slotH, fit) {
    const bars = optBars.checked;
    const letterW = Math.max(0, slotW - fit.w);
    const letterH = Math.max(0, slotH - fit.h);
    readout.textContent =
      `aspect: ${aspectMode} · logical ${logical.w}×${logical.h}\n` +
      `contain scale: ${(fit.w / logical.w || 0).toFixed(3)}\n` +
      `letterbox Δ: ${Math.round(letterW)}×${Math.round(letterH)} ${bars ? "(visible)" : "(hidden)"}\n` +
      `strokes: ${strokes.length} (logical pts)`;
  }

  function cssToLogical(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * logical.w;
    const y = ((clientY - r.top) / r.height) * logical.h;
    return {
      x: Math.min(logical.w, Math.max(0, x)),
      y: Math.min(logical.h, Math.max(0, y)),
    };
  }

  function logicalToCss(p) {
    return {
      x: (p.x / logical.w) * cssBoard.w,
      y: (p.y / logical.h) * cssBoard.h,
    };
  }

  function drawStroke(points, color) {
    if (!points || points.length < 1) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, (2.5 / logical.w) * cssBoard.w);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    const p0 = logicalToCss(points[0]);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < points.length; i++) {
      const p = logicalToCss(points[i]);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  }

  function redraw() {
    ctx.fillStyle = "#1c2836";
    ctx.fillRect(0, 0, cssBoard.w, cssBoard.h);

    // Logical grid every 100 units
    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    for (let lx = 0; lx <= logical.w; lx += 100) {
      const x = (lx / logical.w) * cssBoard.w;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, cssBoard.h); ctx.stroke();
    }
    for (let ly = 0; ly <= logical.h; ly += 100) {
      const y = (ly / logical.h) * cssBoard.h;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cssBoard.w, y); ctx.stroke();
    }

    // Aspect guide corners
    ctx.strokeStyle = "rgba(74,163,240,0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, Math.max(0, cssBoard.w - 2), Math.max(0, cssBoard.h - 2));

    for (const s of strokes) drawStroke(s.points, "#e8f1ff");
    if (live) drawStroke(live, "#7ec8ff");
  }

  function onPointerDown(e) {
    if (e.pointerType === "touch" && e.isPrimary === false) return;
    drawing = true;
    activePointerId = e.pointerId;
    live = [cssToLogical(e.clientX, e.clientY)];
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    redraw();
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!drawing || e.pointerId !== activePointerId) return;
    live.push(cssToLogical(e.clientX, e.clientY));
    redraw();
    e.preventDefault();
  }

  function onPointerUp(e) {
    if (!drawing || e.pointerId !== activePointerId) return;
    if (live && live.length) strokes.push({ points: live });
    live = null;
    drawing = false;
    activePointerId = null;
    redraw();
    layout(); // refresh readout stroke count
    e.preventDefault();
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("touchmove", (e) => e.preventDefault(), { passive: false });

  document.addEventListener("touchmove", (e) => {
    if (e.touches.length > 1) e.preventDefault();
  }, { passive: false });
  document.addEventListener("gesturestart", (e) => e.preventDefault(), { passive: false });

  const ro = new ResizeObserver(() => layout());
  ro.observe(slot);

  optDrawer.addEventListener("change", () => {
    body.classList.toggle("drawer-off", !optDrawer.checked);
    // layout via ResizeObserver when slot width changes
    requestAnimationFrame(layout);
  });

  optBars.addEventListener("change", () => {
    slot.classList.toggle("show-bars", optBars.checked);
    slot.classList.toggle("hide-bars", !optBars.checked);
    layout();
  });

  document.querySelectorAll("[data-aspect]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-aspect]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      aspectMode = btn.getAttribute("data-aspect");
      // Keep strokes in normalized form relative to previous logical size
      // so changing aspect remaps them into the new logical space (demo of migration risk).
      // Prefer: store unit fractions — convert now.
      const prev = logical;
      strokes = strokes.map((s) => ({
        points: s.points.map((p) => ({
          x: (p.x / prev.w) * (aspectMode === "fill"
            ? 1200
            : LOGICAL[aspectMode].w),
          y: (p.y / prev.h) * (aspectMode === "fill"
            ? Math.max(600, Math.round(1200 * (slot.getBoundingClientRect().height / Math.max(1, slot.getBoundingClientRect().width))))
            : LOGICAL[aspectMode].h),
        })),
      }));
      layout();
    });
  });

  document.getElementById("btnClear").addEventListener("click", () => {
    strokes = [];
    live = null;
    layout();
  });
  document.getElementById("btnUndo").addEventListener("click", () => {
    strokes.pop();
    layout();
  });
  document.getElementById("btnCollapse").addEventListener("click", () => {
    const c = controls.classList.toggle("collapsed");
    document.getElementById("btnCollapse").textContent = c ? "Show" : "Hide";
  });

  // Drawer resize
  const handle = document.getElementById("drawerResize");
  let resizing = false;
  handle.addEventListener("pointerdown", (e) => {
    if (!optDrawer.checked) return;
    resizing = true;
    handle.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  handle.addEventListener("pointermove", (e) => {
    if (!resizing) return;
    const appLeft = body.getBoundingClientRect().left;
    setDrawerWidth(e.clientX - appLeft);
    // Slot resize → RO
  });
  handle.addEventListener("pointerup", () => { resizing = false; });
  handle.addEventListener("pointercancel", () => { resizing = false; });

  layout();
})();
