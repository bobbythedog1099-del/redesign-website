(() => {
  const display = document.querySelector(".xl-display");
  const picture = display.querySelector("img");
  const toggle = display.querySelector("button");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const frameUrls = Array.from({ length: 8 }, (_, index) => new URL(`${index + 1}.jpg`, picture.src));
  let visible = !("IntersectionObserver" in window);
  let playing = !motion.matches;
  let frames = [];
  let frameRequest;
  let frame = 0;
  let timer;

  function updatePlayback() {
    window.clearInterval(timer);
    toggle.textContent = playing ? "Pause animation" : "Play animation";
    if (!visible || !playing || document.hidden) return;

    if (!frames.length) {
      frameRequest ??= Promise.all(frameUrls.map(async (url) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        return image;
      })).then((loadedFrames) => {
        frames = loadedFrames;
        updatePlayback();
      }).catch(() => {
        playing = false;
        toggle.hidden = true;
      });
      return;
    }

    timer = window.setInterval(() => {
      frame = (frame + 1) % frames.length;
      picture.src = frames[frame].src;
    }, 700);
  }

  toggle.hidden = false;
  toggle.addEventListener("click", () => {
    playing = !playing;
    updatePlayback();
  });
  motion.addEventListener?.("change", () => {
    playing = !motion.matches;
    updatePlayback();
  });
  document.addEventListener("visibilitychange", updatePlayback);

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      updatePlayback();
    });
    observer.observe(display);
  }

  updatePlayback();
})();
