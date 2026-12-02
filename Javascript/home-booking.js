(() => {
  const section = document.querySelector(".home-booking");
  if (!section) return;

  const printer = section.querySelector(".home-booking-printer");
  const output = printer.querySelector(".home-printer-prints");
  const photos = [...printer.querySelectorAll(".home-booking-photo")];
  const finalFeed = printer.querySelector(".home-printer-feed:last-child");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const audio = window.marvinBookingAudio;
  const audioGestures = new AbortController();
  let observer;
  let printTimer;
  let printStarted;
  let recording;
  let sound;
  let soundStarted = false;
  let flight;

  function prepareSound() {
    if (audio?.supported) recording ??= audio.loadRecording().catch(() => null);
    return recording;
  }

  async function playPrintSound() {
    if (!audio?.supported || soundStarted || section.dataset.printState !== "printing") return;

    try {
      const context = audio.getContext();
      if (context.state !== "running") return;
      const buffer = await prepareSound();
      if (!buffer || soundStarted || section.dataset.printState !== "printing") return;

      const output = context.createGain();
      output.gain.value = 3;
      output.connect(context.destination);
      sound = context.createBufferSource();
      sound.buffer = buffer;
      sound.connect(output);
      sound.addEventListener("ended", () => output.disconnect(), { once: true });
      sound.start(0, (performance.now() - printStarted) / 1000);
      soundStarted = true;
    } catch {
      // Playback permission and recording availability do not affect the printer.
    }
  }

  function unlockSound(event) {
    if (!event.isTrusted) return;
    try {
      const context = audio.getContext();
      prepareSound();
      context.resume().then(playPrintSound).catch(() => {});
    } catch {
      // Browsers can decline to start Web Audio.
    }
  }

  function ready() {
    section.dataset.printState = "ready";
    observer?.disconnect();
    window.clearTimeout(printTimer);
    audioGestures.abort();
    sound?.stop();
    sound = undefined;
  }

  async function print() {
    if (section.dataset.printState !== "waiting") return;
    observer.disconnect();
    // Reveal the paper only after the photographs can be painted.
    await Promise.allSettled(photos.map(photo => photo.querySelector("img").decode?.()));
    if (section.dataset.printState !== "waiting") return;
    section.dataset.printState = "printing";
    printStarted = performance.now();
    playPrintSound();
    // A canceled or unavailable CSS animation must still leave usable links.
    printTimer = window.setTimeout(ready, 4100);
  }

  finalFeed.addEventListener("animationend", event => {
    if (event.target === finalFeed && event.animationName === "home-booking-feed") ready();
  });

  section.addEventListener("focusin", event => {
    if (section.dataset.printState !== "waiting") return;
    ready();
    event.target.scrollIntoView({ block: "nearest" });
  });

  if ("IntersectionObserver" in window && !motion.matches) {
    section.dataset.printState = "waiting";
    observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= .5 ||
          (entry.rootBounds && entry.intersectionRect.height >= entry.rootBounds.height * .49)) {
        print();
      }
    }, { threshold: [.25, .5] });
    observer.observe(printer);

    if (audio?.supported) {
      for (const event of ["click", "keydown"]) {
        window.addEventListener(event, unlockSound, { capture: true, signal: audioGestures.signal });
      }
    }
  } else {
    ready();
  }

  motion.addEventListener?.("change", event => {
    if (event.matches) {
      ready();
      if (flight) flight.navigate();
    }
  });

  function localTransform(style) {
    const [x, y] = style.transformOrigin.split(" ").map(parseFloat);
    const transform = new DOMMatrixReadOnly(style.transform === "none" ? undefined : style.transform);
    return new DOMMatrixReadOnly().translate(x, y).multiply(transform).translate(-x, -y);
  }

  function clearFlight() {
    if (!flight) return;
    window.clearTimeout(flight.timer);
    flight.overlay?.remove();
    flight.elevation.style.animationPlayState = "";
    flight.photo.style.opacity = "";
    flight = undefined;
  }

  async function collect(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.altKey || event.shiftKey || motion.matches ||
        section.dataset.printState !== "ready" || !Element.prototype.animate || !window.DOMMatrixReadOnly) return;
    event.preventDefault();
    if (flight) return;

    const photo = event.currentTarget;
    const elevation = photo.parentElement;
    const navigate = () => {
      if (flight !== selection || selection.navigating) return;
      selection.navigating = true;
      try {
        window.location.assign(photo.href);
      } catch {
        clearFlight();
      }
    };
    const selection = { photo, elevation, navigate };
    flight = selection;
    elevation.style.animationPlayState = "paused";

    try {
      const paper = photo.cloneNode(true);
      paper.removeAttribute("href");
      // The original PNG is loaded on the print. Decode the clone before showing it.
      await paper.querySelector("img").decode?.();
      if (flight === selection && !selection.navigating) startCollection(selection, paper);
    } catch {
      if (flight !== selection) return;
      clearFlight();
      window.location.assign(photo.href);
    }
  }

  function startCollection(selection, paper) {
    const { photo, elevation, navigate } = selection;
    // Capture the actual elevated position before swapping the paper into the viewport.
    const bounds = photo.getBoundingClientRect();
    const style = getComputedStyle(photo);
    const width = parseFloat(style.width);
    const height = parseFloat(style.height);
    if (!width || !height) {
      navigate();
      return;
    }

    const pose = localTransform(getComputedStyle(output))
      .multiply(localTransform(getComputedStyle(elevation)))
      .multiply(localTransform(style));
    const corners = [[0, 0], [width, 0], [width, height], [0, height]].map(([x, y]) => {
      const point = pose.transformPoint({ x, y });
      return [point.x / point.w, point.y / point.w];
    });
    // Match the projected corners before moving the paper into the viewport overlay.
    const left = bounds.left - Math.min(...corners.map(([x]) => x));
    const top = bounds.top - Math.min(...corners.map(([, y]) => y));
    const viewportWidth = document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight;
    const enlarged = Math.min(viewportWidth * .8 / width, viewportHeight * .76 / height, 2.75);
    const dx = (viewportWidth - width * enlarged) / 2 - left;
    const dy = (viewportHeight - height * enlarged) / 2 - top;
    const lift = new DOMMatrixReadOnly().translate(dx * .10, Math.min(-24, dy * .15)).multiply(pose);
    const collected = new DOMMatrixReadOnly().translate(dx, dy).scale(enlarged);
    const duration = 900;
    // Keep the old trajectory in card coordinates, with one inverse scale for the larger layout.
    const transform = matrix => `matrix3d(${matrix.toFloat64Array().join(",")}) scale(${1 / enlarged})`;

    const overlay = document.createElement("div");
    overlay.className = "home-booking-flight";
    overlay.setAttribute("aria-hidden", "true");
    const backdrop = document.createElement("div");
    backdrop.className = "home-booking-flight-backdrop";
    Object.assign(paper.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width * enlarged}px`,
      height: `${height * enlarged}px`
    });
    paper.style.setProperty("--flight-scale", enlarged);
    paper.style.setProperty("--flight-font-size", `${parseFloat(style.fontSize) * enlarged}px`);
    overlay.append(backdrop, paper);
    selection.overlay = overlay;
    document.body.append(overlay);

    const movement = paper.animate([
      { transform: transform(pose), offset: 0 },
      { transform: transform(lift), offset: .24 },
      { transform: transform(collected), offset: 1 }
    ], { duration, easing: "cubic-bezier(.25, .6, .22, 1)", fill: "both" });
    backdrop.animate([{ opacity: 0 }, { opacity: 0, offset: .1 }, { opacity: 1 }], {
      duration, easing: "ease-in-out", fill: "both"
    });

    photo.style.opacity = "0";
    selection.timer = window.setTimeout(navigate, duration + 80);
    movement.addEventListener("finish", navigate, { once: true });
  }

  for (const photo of photos) photo.addEventListener("click", collect);
  window.addEventListener("pagehide", () => {
    if (section.dataset.printState === "printing") ready();
  });
  window.addEventListener("pageshow", event => {
    if (event.persisted) clearFlight();
  });
})();
