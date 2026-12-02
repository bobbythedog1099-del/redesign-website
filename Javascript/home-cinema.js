(() => {
  const hero = document.querySelector(".home-event-hero");
  const scene = hero.querySelector(".home-hero-scene");
  const anchor = hero.querySelector(".home-tablet-anchor");
  const floating = hero.querySelector(".home-tablet-float");
  const trigger = hero.querySelector(".home-tablet-trigger");
  const preview = trigger.querySelector(".home-tablet-preview");
  const selection = hero.querySelector(".home-event-selection");
  const steps = [...selection.querySelectorAll("[data-step]")];
  const captionTitle = selection.querySelector("h2");
  const captionDescription = selection.querySelector("p");
  const count = selection.querySelector(".home-event-count");
  const cinema = document.querySelector(".home-cinema");
  const backdrop = cinema.querySelector(".home-cinema-backdrop");
  const target = cinema.querySelector(".home-cinema-target");
  const plane = cinema.querySelector(".home-cinema-plane");
  const video = cinema.querySelector("video");
  const close = cinema.querySelector(".home-cinema-close");
  const status = cinema.querySelector(".home-cinema-status");
  const page = [...document.body.querySelectorAll(":scope > header, :scope > main, :scope > marvin-footer")];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const events = [
    {
      title: "Billy’s Wedding",
      caption: "Wedding Photobooth",
      source: "../assets/viewfindervideo/wedding-billy.mp4",
      poster: "../assets/universal/events-in-motion-billy.webp"
    },
    {
      title: "IKEA StreetScape",
      caption: "Event Highlight",
      source: "../assets/viewfindervideo/ikea.mp4",
      poster: "../assets/universal/events-in-motion-ikea.webp"
    }
  ];
  // The four corners of the original tablet, relative to its bounding box.
  const tabletCorners = [[69 / 707, 79 / 530], [1, 0], [680 / 707, 519 / 530], [0, 1]];
  const rectangleCorners = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const transitionDuration = 900;
  let activeIndex = 0;
  let scrollPosition;
  let idleArt;
  let viewport;
  let initialCorners;
  let progress = 0;
  let frame;
  let playbackAttempt = 0;

  function showVideo(index) {
    if (index < 0 || index >= events.length) return;
    activeIndex = index;

    const event = events[index];
    preview.src = event.poster;
    video.src = event.source;
    video.setAttribute("aria-label", event.title);
    trigger.setAttribute("aria-label", `Play ${event.title}`);
    cinema.setAttribute("aria-label", `${event.title} video`);
    captionTitle.textContent = event.title;
    captionDescription.textContent = event.caption;
    count.textContent = `${String(index + 1).padStart(2, "0")} / ${String(events.length).padStart(2, "0")}`;

    for (const step of steps) {
      const next = index + Number(step.dataset.step);
      step.setAttribute("aria-disabled", String(next < 0 || next >= events.length));
    }
  }

  function cornersInRect(corners, rect) {
    return corners.map(([x, y]) => [rect.left + x * rect.width, rect.top + y * rect.height]);
  }

  function project(width, height, points) {
    // A projective transform maps the rectangular player to all four corners,
    // including the trapezoid in the poster and every pose along the transition.
    const [[ax, ay], [bx, by], [cx, cy], [dx, dy]] = points;
    const ux = bx - cx;
    const uy = by - cy;
    const vx = dx - cx;
    const vy = dy - cy;
    const wx = ax - bx + cx - dx;
    const wy = ay - by + cy - dy;
    const determinant = ux * vy - vx * uy;
    const g = (wx * vy - vx * wy) / determinant;
    const h = (ux * wy - wx * uy) / determinant;

    return `matrix3d(${[
      (bx - ax + g * bx) / width, (by - ay + g * by) / width, 0, g / width,
      (dx - ax + h * dx) / height, (dy - ay + h * dy) / height, 0, h / height,
      0, 0, 1, 0, ax, ay, 0, 1
    ].join(",")})`;
  }

  function alignTablet() {
    const { width, height } = anchor.getBoundingClientRect();
    if (!width || !height) return;
    const rect = { left: 0, top: 0, width, height };
    trigger.style.transform = project(width, height, cornersInRect(tabletCorners, rect));
  }

  function lockPage() {
    const root = document.documentElement;
    scrollPosition = { x: window.scrollX, y: window.scrollY };
    const gap = window.innerWidth - root.clientWidth;
    document.body.style.setProperty("--home-lock-top", `${-scrollPosition.y}px`);
    document.body.style.setProperty("--home-lock-width", `calc(100% - ${gap}px)`);
    root.classList.add("home-cinema-locked");
  }

  function unlockPage() {
    document.documentElement.classList.remove("home-cinema-locked");
    document.body.style.removeProperty("--home-lock-top");
    document.body.style.removeProperty("--home-lock-width");
    window.scrollTo({ left: scrollPosition.x, top: scrollPosition.y, behavior: "instant" });
    scrollPosition = undefined;
  }

  function smooth(value) {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  }

  function draw(value) {
    progress = value;
    const expanded = cornersInRect(rectangleCorners, viewport);
    const points = initialCorners.map(([x, y], index) => [
      x + (expanded[index][0] - x) * value - viewport.left,
      y + (expanded[index][1] - y) * value - viewport.top
    ]);

    plane.style.transform = value === 1 ? "" : project(viewport.width, viewport.height, points);
    const sceneFade = smooth(value / .76);
    backdrop.style.opacity = sceneFade;
    selection.style.opacity = 1 - sceneFade;
    idleArt.style.opacity = 1 - smooth((value - .2) / .7);
    const reveal = smooth((value - .12) / .73);
    video.style.opacity = reveal;
    video.style.transform = value === 1 ? "" :
      `translate(${4.7 * (1 - reveal)}%, ${6.55 * (1 - reveal)}%) scale(${.9095 + .0905 * reveal}, ${.8625 + .1375 * reveal})`;
    close.style.opacity = smooth((value - .38) / .44);
  }

  function animateTo(destination, complete) {
    cancelAnimationFrame(frame);
    const from = progress;
    const duration = transitionDuration * Math.abs(destination - from);
    const started = performance.now();

    function tick(now) {
      const time = duration ? Math.min(1, (now - started) / duration) : 1;
      if (reducedMotion.matches || time >= 1) {
        draw(destination);
        complete();
        return;
      }
      draw(from + (destination - from) * smooth(time));
      frame = requestAnimationFrame(tick);
    }
    tick(started);
  }

  function openCinema() {
    if (!cinema.hidden) return;

    floating.style.animationPlayState = "paused";
    const idleRect = floating.getBoundingClientRect();
    const shadow = getComputedStyle(floating).filter;
    initialCorners = cornersInRect(tabletCorners, idleRect);
    idleArt = trigger.querySelector(".home-tablet-art").cloneNode(true);
    idleArt.style.filter = shadow;
    plane.prepend(idleArt);

    lockPage();
    cinema.hidden = false;
    cinema.dataset.state = "opening";
    viewport = target.getBoundingClientRect();
    draw(0);
    floating.style.visibility = "hidden";
    close.focus({ preventScroll: true });
    for (const section of page) section.inert = true;

    status.textContent = "";
    const attempt = ++playbackAttempt;
    // Stay inside the input event so browsers that require activation can play sound.
    video.play().catch(() => {
      if (attempt === playbackAttempt) {
        status.textContent = video.error ? "This video couldn’t be loaded." : "Press play to start the video.";
      }
    });

    animateTo(1, () => {
      video.controls = true;
      cinema.dataset.state = "playing";
    });
  }

  function closeCinema() {
    if (cinema.hidden || cinema.dataset.state === "closing") return;
    if (document.fullscreenElement || video.webkitDisplayingFullscreen) return;

    playbackAttempt++;
    video.pause();
    video.controls = false;
    cinema.dataset.state = "closing";
    status.textContent = "";
    viewport = target.getBoundingClientRect();
    initialCorners = cornersInRect(tabletCorners, floating.getBoundingClientRect());

    animateTo(0, () => {
      cinema.hidden = true;
      delete cinema.dataset.state;
      idleArt.remove();
      idleArt = undefined;
      selection.style.opacity = "";
      floating.style.visibility = "";
      floating.style.animationPlayState = "";
      for (const section of page) section.inert = false;
      unlockPage();
      trigger.focus({ preventScroll: true });
    });
  }

  trigger.addEventListener("click", openCinema);
  close.addEventListener("click", closeCinema);
  video.addEventListener("playing", () => { status.textContent = ""; });
  video.addEventListener("error", () => {
    if (!cinema.hidden && cinema.dataset.state !== "closing") status.textContent = "This video couldn’t be loaded.";
  });

  for (const step of steps) {
    step.addEventListener("click", () => {
      showVideo(activeIndex + Number(step.dataset.step));
    });
  }

  cinema.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !document.fullscreenElement && !video.webkitDisplayingFullscreen) {
      event.preventDefault();
      closeCinema();
    } else if (event.key === "Tab" && cinema.dataset.state !== "playing") {
      event.preventDefault();
      close.focus({ preventScroll: true });
    }
  });

  const sizeObserver = new ResizeObserver(() => {
    alignTablet();
    if (cinema.hidden || cinema.dataset.state === "playing") return;
    viewport = target.getBoundingClientRect();
    initialCorners = cornersInRect(tabletCorners, floating.getBoundingClientRect());
    draw(progress);
  });
  sizeObserver.observe(anchor);
  sizeObserver.observe(target);

  showVideo(0);
  const frameArt = trigger.querySelector(".home-tablet-frame");
  Promise.all([scene.decode(), frameArt.decode(), preview.decode()]).then(() => {
    scene.removeAttribute("data-pending");
    anchor.hidden = false;
    selection.inert = false;
    video.preload = "metadata";
    alignTablet();
  }).catch(() => {
    scene.src = scene.dataset.fallback;
    scene.removeAttribute("data-pending");
  });
})();
