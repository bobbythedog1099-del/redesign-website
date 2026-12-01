window.marvinBookingAudio = (() => {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  const recordingUrl = new URL("dnpsound3-data.js", document.currentScript.src);
  let context;
  let recording;

  function loadBookingRecording() {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = recordingUrl;
      script.addEventListener("load", () => {
        const encoded = window.marvinDnpSound;
        delete window.marvinDnpSound;
        script.remove();
        resolve(encoded);
      }, { once: true });
      script.addEventListener("error", () => {
        script.remove();
        reject(new Error("Could not load the booking recording."));
      }, { once: true });
      document.head.append(script);
    }).then(encoded => Uint8Array.from(atob(encoded), character => character.charCodeAt(0)).buffer);
  }

  function getContext() {
    return context ??= new AudioContext();
  }

  function loadRecording() {
    recording ??= loadBookingRecording().then(bytes => getContext().decodeAudioData(bytes));
    return recording;
  }

  function mountBooth() {
    const bookingPrints = document.querySelector(".booking-prints");
    let pressedPrint;

    bookingPrints.addEventListener("pointerdown", event => {
      if (event.pointerType !== "touch" || !event.isPrimary) return;
      const print = event.target.closest(".booking-print");
      if (!print) return;
      print.classList.add("is-touch-pressed");
      pressedPrint = { print, pointerId: event.pointerId };
    });

    function releasePrint(event) {
      if (pressedPrint?.pointerId !== event.pointerId) return;
      pressedPrint.print.classList.remove("is-touch-pressed");
      pressedPrint = undefined;
    }

    window.addEventListener("pointerup", releasePrint);
    window.addEventListener("pointercancel", releasePrint);

    if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const midpoint = bookingPrints.querySelector(".booking-midpoint");
    const gestures = new AbortController();
    const midpointObserver = new IntersectionObserver(([entry], observer) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      gestures.abort();
      bookingPrints.classList.remove("is-awaiting-print");
      bookingPrints.classList.add("is-printing");
    });
    bookingPrints.classList.add("is-awaiting-print");
    midpointObserver.observe(midpoint);

    if (!AudioContext) return;

    const playing = new Map();
    let decodedRecording;
    let printerOutput;

    async function prepareSound() {
      if (printerOutput) return;

      try {
        const audioContext = getContext();
        printerOutput = audioContext.createGain();
        printerOutput.gain.value = 3;
        printerOutput.connect(audioContext.destination);
        decodedRecording = await loadRecording();
      } catch {
        // The strips can print silently if the recording cannot be prepared.
      }
    }

    function unlockSound(event) {
      if (!event.isTrusted) return;
      prepareSound();
      if (context?.state === "suspended" || context?.state === "interrupted") {
        context.resume().catch(() => {});
      }
    }

    ["click", "keydown"].forEach(type => {
      window.addEventListener(type, unlockSound, { capture: true, signal: gestures.signal });
    });

    bookingPrints.addEventListener("animationstart", (event) => {
      if (event.animationName !== "feed-print" || !decodedRecording || context.state !== "running") return;

      const source = context.createBufferSource();
      source.buffer = decodedRecording;
      source.connect(printerOutput);
      source.start();
      playing.set(event.target, source);
    });

    ["animationend", "animationcancel"].forEach(type => {
      bookingPrints.addEventListener(type, (event) => {
        if (event.animationName !== "feed-print") return;
        playing.get(event.target)?.stop();
        playing.delete(event.target);
      });
    });

    const audioObserver = new IntersectionObserver(([entry], observer) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      prepareSound();
    }, { rootMargin: "650px 0px" });

    audioObserver.observe(bookingPrints);
  }

  return {
    supported: Boolean(AudioContext),
    getContext,
    loadRecording,
    mountBooth,
  };
})();

if (document.currentScript?.hasAttribute("data-booking-booth")) {
  window.marvinBookingAudio.mountBooth();
}
