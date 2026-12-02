(() => {
  const section = document.querySelector(".digicam");
  if (!section) return;

  const preview = section.querySelector(".digicam-preview");
  const previewImage = preview.querySelector("img");
  section.addEventListener("click", event => {
    const photo = event.target.closest(".digicam-photo")?.querySelector("img");
    if (!photo) return;

    previewImage.src = photo.dataset.fullSrc;
    previewImage.alt = photo.alt;
    preview.showModal();
  });

  if (!("IntersectionObserver" in window) || !("ResizeObserver" in window)) return;

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const mouseHover = window.matchMedia("(hover: hover)");
  const toggle = section.querySelector(".digicam-toggle");
  const rows = [...section.querySelectorAll(".digicam-row")].map(row => {
    const track = row.querySelector(".digicam-track");
    const first = track.firstElementChild;
    const repeats = document.createDocumentFragment();

    for (const photo of track.children) {
      const copy = photo.cloneNode(true);
      copy.tabIndex = -1;
      copy.setAttribute("aria-hidden", "true");
      repeats.append(copy);
    }

    const firstRepeat = repeats.firstElementChild;
    track.append(repeats);

    const state = {
      row,
      direction: row.classList.contains("digicam-row--reverse") ? -1 : 1,
      span: 0,
      position: row.scrollLeft,
      lastAutoScroll: row.scrollLeft,
      resumeAt: 0,
      pointerId: null,
    };

    new ResizeObserver(() => {
      state.span = firstRepeat.offsetLeft - first.offsetLeft;
      state.position = row.scrollLeft;
    }).observe(track);

    row.addEventListener("scroll", () => {
      if (Math.abs(row.scrollLeft - state.lastAutoScroll) < 1) return;
      state.position = row.scrollLeft;
      state.resumeAt = performance.now() + 1500;
    }, { passive: true });

    row.addEventListener("pointerdown", event => {
      if (event.isPrimary) state.pointerId = event.pointerId;
    });

    return state;
  });

  let visible = false;
  let userPaused = false;
  let frame;
  let previousTime;

  function releasePointer(event) {
    for (const state of rows) {
      if (state.pointerId !== event.pointerId) continue;
      state.pointerId = null;
      state.resumeAt = performance.now() + 1500;
    }
  }

  function advance(time) {
    const elapsed = previousTime === undefined ? 0 : Math.min(time - previousTime, 50);
    previousTime = time;
    for (const state of rows) {
      const { row, span } = state;
      if (!span || preview.open || state.pointerId !== null || time < state.resumeAt ||
          row.querySelector(":focus-visible") || (mouseHover.matches && row.matches(":hover"))) {
        state.position = row.scrollLeft;
        continue;
      }

      const next = state.position + state.direction * elapsed * .032;
      state.position = ((next % span) + span) % span;
      row.scrollLeft = state.position;
      state.lastAutoScroll = row.scrollLeft;
    }
    frame = requestAnimationFrame(advance);
  }

  function updateAnimation() {
    toggle.hidden = motion.matches;
    toggle.textContent = userPaused ? "Putar galeri" : "Jeda galeri";
    if (visible && !document.hidden && !motion.matches && !userPaused) {
      frame ??= requestAnimationFrame(advance);
      return;
    }

    cancelAnimationFrame(frame);
    frame = undefined;
    previousTime = undefined;
    for (const state of rows) state.position = state.row.scrollLeft;
  }

  toggle.addEventListener("click", () => {
    userPaused = !userPaused;
    updateAnimation();
  });
  motion.addEventListener?.("change", updateAnimation);
  document.addEventListener("visibilitychange", updateAnimation);
  window.addEventListener("pointerup", releasePointer);
  window.addEventListener("pointercancel", releasePointer);

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateAnimation();
  }).observe(section);

  updateAnimation();
})();
