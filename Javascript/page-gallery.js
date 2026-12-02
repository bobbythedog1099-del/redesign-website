(() => {
  if (!("onpageswap" in window) || !("onpagereveal" in window) || !window.MarvinGalleryScene ||
      !window.CSS?.registerProperty || !CSS.supports("opacity", "calc(cos(0deg))")) return;

  const duration = 1650;
  const rotationStart = 480;
  const rotationEnd = 1130;
  const intentLifetime = 5000;
  const historyKey = "marvin:gallery-navigation";
  const root = document.documentElement;
  const site = new URL("../", document.currentScript.src);
  if (!/^https?:$/.test(site.protocol)) return;

  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const routes = [
    ["index.html", "index"],
    ["HTML/home.html", "home"],
    ["HTML/productpage-xlstrip.html", "productpage-xlstrip"],
    ["HTML/productpage-minitote.html", "productpage-minitote"],
    ["HTML/productpage-4r.html", "productpage-4r"],
    ["HTML/book-session.html", "book-session"],
    ["HTML/book-event.html", "book-event"],
  ];
  const indexByPath = new Map(routes.map(([path], index) => [new URL(path, site).pathname, index]));
  indexByPath.set(site.pathname, 0);
  const previews = routes.map(([, name]) => new URL(`assets/page-previews/${name}.webp`, site).href);
  let warmed;
  let pending;
  let active;

  function routeIndex(url) {
    return url.protocol === site.protocol && url.origin === site.origin ? indexByPath.get(url.pathname) : undefined;
  }

  function navigationIntent(href) {
    const url = new URL(href, location.href);
    const from = routeIndex(location);
    const to = routeIndex(url);
    if (from !== undefined && to !== undefined && from !== to) return { from, to, href: url.href };
  }

  function linkDestination(event) {
    const link = event.target.closest?.("a[href]");
    if (!(link instanceof HTMLAnchorElement) || (link.target && link.target.toLowerCase() !== "_self") ||
        link.hasAttribute("download") || link.closest(".hold-cue, .home-booking-photo, dialog, [role='dialog']")) return;

    return navigationIntent(link.href);
  }

  function warmPreviews() {
    if (warmed || motion.matches || document.hidden) return;
    warmed = previews.map(source => {
      const image = new Image();
      image.fetchPriority = "low";
      image.src = source;
      image.decode().catch(() => {});
      return image;
    });
  }

  function warmOnIntent(event) {
    if (!warmed && linkDestination(event)) warmPreviews();
  }

  function isPrimaryClick(event) {
    return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
  }

  document.addEventListener("pointerdown", warmOnIntent, { passive: true });
  document.addEventListener("pointerover", warmOnIntent, { passive: true });
  document.addEventListener("focusin", warmOnIntent);
  window.addEventListener("load", () => {
    if (navigator.connection?.saveData) return;
    if (window.requestIdleCallback) window.requestIdleCallback(warmPreviews);
    else window.setTimeout(warmPreviews, 250);
  }, { once: true });

  window.addEventListener("click", event => {
    if (isPrimaryClick(event) && (active || (pending && performance.now() - pending.started < intentLifetime)) &&
        linkDestination(event)) event.preventDefault();
  }, { capture: true });

  window.addEventListener("click", event => {
    if (event.defaultPrevented || !isPrimaryClick(event) || motion.matches) return;
    const destination = linkDestination(event);
    if (!destination) return;
    warmPreviews();
    // Let the browser follow the link and capture the current viewport at its current scroll position.
    pending = { ...destination, started: performance.now() };
  });

  window.addEventListener("pageswap", event => {
    const intent = pending;
    pending = undefined;
    if (!event.viewTransition) return;
    const activated = event.activation;
    if (!intent || motion.matches || active || performance.now() - intent.started > intentLifetime ||
        (activated && (activated.navigationType === "traverse" || activated.entry?.url !== intent.href))) {
      event.viewTransition.skipTransition();
      return;
    }
    try {
      sessionStorage.setItem(historyKey, JSON.stringify({ from: intent.from, to: intent.to, href: intent.href, expires: Date.now() + intentLifetime }));
    } catch {
      event.viewTransition.skipTransition();
    }
  });

  function takeIntent() {
    try {
      const value = sessionStorage.getItem(historyKey);
      sessionStorage.removeItem(historyKey);
      return JSON.parse(value);
    } catch {
      return null;
    }
  }

  function prepareViewport() {
    function inViewport(element) {
      const box = element.getBoundingClientRect();
      return box.width && box.height && box.top < innerHeight && box.bottom > 0 && box.left < innerWidth && box.right > 0;
    }

    const hero = document.querySelector(".home-event-hero");
    const heroInView = hero && inViewport(hero);
    const visible = Array.from(document.images).filter(image => {
      return !image.closest(".marvin-gallery-scene") && ((heroInView && hero.contains(image)) || inViewport(image));
    });
    return Promise.allSettled([document.fonts?.ready, ...visible.map(image => image.decode())]);
  }

  function playGallery(transition, intent, pageReady) {
    const width = innerWidth;
    const height = innerHeight;
    const scene = window.MarvinGalleryScene.create({
      previews, startIndex: intent.from, endIndex: intent.to, width, height, duration, rotationStart, rotationEnd,
    });
    const cropWidth = Math.min(width, height * 2 / 3);
    const scale = scene.cardWidth / cropWidth;
    const cropHeight = scene.cardHeight / scale;
    const crop = `inset(${Math.max(0, (height - cropHeight) / 2)}px ${(width - cropWidth) / 2}px round ${scene.cornerRadius / scale}px)`;
    const timers = [];

    function cleanUp() {
      if (active !== cancel) return;
      for (const timer of timers) clearTimeout(timer);
      scene.cancel();
      root.removeAttribute("data-marvin-gallery");
      root.removeAttribute("data-marvin-gallery-ready");
      root.style.removeProperty("--marvin-gallery-duration");
      root.style.removeProperty("--marvin-gallery-scale");
      root.style.removeProperty("--marvin-gallery-crop");
      active = undefined;
    }

    function cancel() {
      if (active !== cancel) return;
      transition.skipTransition();
      cleanUp();
    }

    active = cancel;
    scene.element.inert = true;
    scene.element.style.viewTransitionName = "marvin-gallery";
    root.setAttribute("data-marvin-gallery", "");
    root.style.setProperty("--marvin-gallery-duration", `${duration}ms`);
    root.style.setProperty("--marvin-gallery-scale", scale);
    root.style.setProperty("--marvin-gallery-crop", crop);
    document.body.append(scene.element);

    const decoded = Promise.all(Array.from(scene.element.querySelectorAll("img"), image => image.decode()));
    // Capture the named wall synchronously, then show it only once its portraits have decoded.
    decoded.then(() => {
      if (active === cancel) root.setAttribute("data-marvin-gallery-ready", "");
    }, cancel);

    transition.ready.then(() => {
      if (active !== cancel) return;
      const animations = document.getAnimations();
      const outgoing = animations.find(animation => animation.animationName === "marvin-gallery-out");
      if (!outgoing || !animations.some(animation => animation.animationName === "marvin-gallery-wall")) {
        cancel();
        return;
      }

      scene.play(outgoing.startTime ?? document.timeline.currentTime);
      timers.push(setTimeout(() => {
        if (!root.hasAttribute("data-marvin-gallery-ready")) cancel();
      }, 350));

      let viewportReady = false;
      Promise.resolve(pageReady).then(prepareViewport).then(() => { viewportReady = true; }, cancel);
      timers.push(setTimeout(() => {
        if (!viewportReady) cancel();
      }, rotationEnd));
    }, cleanUp);

    transition.finished.then(cleanUp, cleanUp);
  }

  window.addEventListener("pagereveal", event => {
    const intent = takeIntent();
    const transition = event.viewTransition;
    if (!transition) return;

    if (!intent || motion.matches || intent.href !== location.href || intent.expires < Date.now() ||
        !previews[intent.from] || intent.to !== routeIndex(location) || !document.body) {
      transition.skipTransition();
      return;
    }

    playGallery(transition, intent);
  });

  function navigate(href) {
    const intent = !motion.matches && navigationIntent(href);
    if (intent) {
      warmPreviews();
      pending = { ...intent, started: performance.now() };
    }
    location.assign(href);
  }

  function replacePage(href, mount) {
    const intent = !motion.matches && !document.hidden && navigationIntent(href);
    if (!intent || !document.startViewTransition) {
      mount();
      return;
    }

    warmPreviews();
    // Capture the finished hold pose before replacing the intro with the homepage.
    let transition;
    try {
      transition = document.startViewTransition(() => {
        const pageReady = mount();
        if (pageReady && !motion.matches) playGallery(transition, intent, pageReady);
        else transition.skipTransition();
      });
    } catch {
      mount();
      return;
    }

    // A skipped snapshot still runs mount. Recover here only if the mount itself fails.
    transition.ready.catch(() => {});
    transition.updateCallbackDone.catch(() => {
      if (location.href === intent.href) location.reload();
      else navigate(intent.href);
    });
  }

  window.marvinPageGallery = { prepare: warmPreviews, navigate, replacePage };

  window.addEventListener("pagehide", () => {
    warmed = undefined;
    active?.();
  });
  window.addEventListener("pageshow", () => { pending = undefined; });
  motion.addEventListener?.("change", event => { if (event.matches) active?.(); });
})();
