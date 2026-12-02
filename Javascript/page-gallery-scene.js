(() => {
  const slotAngle = 15;
  const radians = Math.PI / 180;

  function wrap(index, count) {
    return ((index % count) + count) % count;
  }

  function create({
    previews,
    startIndex,
    endIndex,
    width,
    height,
    cardWidth = Math.min(width * (.13 + .115 * Math.min(1, Math.max(0, (720 - width) / 330))), height * .31, 236),
    rotationStart = 480,
    rotationEnd = 1130,
    duration = 1650,
  }) {
    const count = previews.length;
    const forward = wrap(endIndex - startIndex, count);
    const travel = forward > count / 2 ? forward - count : forward;
    const cardHeight = cardWidth * 1.5;
    const radius = cardWidth * 4.15;
    const perspective = cardWidth * 4.55;
    const cornerRadius = Math.min(12, cardWidth * .075);

    // Include the first card past each screen edge so it can enter during the turn.
    let neighbours = 1;
    while (neighbours < 5) {
      const angle = neighbours * slotAngle * radians;
      const x = radius * Math.sin(angle) - cardWidth / 2 * Math.cos(angle);
      const z = radius * (1 - Math.cos(angle)) - cardWidth / 2 * Math.sin(angle);
      if (x * perspective / (perspective - z) > width / 2) break;
      neighbours++;
    }

    const element = document.createElement("div");
    element.className = "marvin-gallery-scene";
    element.setAttribute("aria-hidden", "true");
    element.style.setProperty("--gallery-card-width", `${cardWidth}px`);
    element.style.setProperty("--gallery-corner-radius", `${cornerRadius}px`);
    element.style.setProperty("--gallery-radius", `${radius}px`);
    element.style.setProperty("--gallery-perspective", `${perspective}px`);

    const rotor = document.createElement("div");
    rotor.className = "marvin-gallery-rotor";
    element.append(rotor);

    for (let slot = Math.min(0, travel) - neighbours; slot <= Math.max(0, travel) + neighbours; slot++) {
      const card = document.createElement("div");
      const image = new Image();
      image.src = previews[wrap(startIndex + slot, count)];
      image.alt = "";
      image.draggable = false;
      card.className = "marvin-gallery-card";
      card.style.setProperty("--gallery-card-angle", `${-slot * slotAngle}deg`);
      card.append(image);
      rotor.append(card);
    }

    let animation;

    function play(startTime = document.timeline.currentTime) {
      // Every bearing uses the same angle. Precompose the projection onto each
      // card so it remains 3D when a browser flattens the wall into a snapshot.
      const aligned = `${travel * slotAngle}deg`;
      animation = rotor.animate([
        { "--gallery-turn": "0deg", offset: 0 },
        { "--gallery-turn": "0deg", offset: rotationStart / duration, easing: "cubic-bezier(.66, .04, .32, 1)" },
        { "--gallery-turn": aligned, offset: rotationEnd / duration },
        { "--gallery-turn": aligned, offset: 1 },
      ], { duration, fill: "both" });
      if (startTime !== null) animation.startTime = startTime;
      return animation;
    }

    function cancel() {
      animation?.cancel();
      element.remove();
    }

    return { element, cardWidth, cardHeight, cornerRadius, play, cancel };
  }

  window.MarvinGalleryScene = { create };
})();
