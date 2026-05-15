import "./styles.css";

import { createInterface } from "./ui/interface";

async function bootstrap() {
  const uiRoot = document.querySelector<HTMLElement>("#ui-root");

  if (!uiRoot) {
    throw new Error("Missing app roots.");
  }

  const shell = createInterface(uiRoot);
  shell.setRoute(shell.route);

  setupScrollProgress();
}

/**
 * Drives CSS custom properties from scroll:
 *   --scroll-y           absolute scroll offset in px (number, unitless)
 *   --world-progress     0..1 ramp tied to the hero → world transition zone
 *   --adventure-progress 0..1 ramp tied to the world → adventure transition zone
 *
 * Reading these in CSS lets all parallax/opacity tweaks happen on the
 * compositor without per-frame JS layout.
 */
function setupScrollProgress() {
  const docEl = document.documentElement;
  const adventureSection = document.getElementById("adventure");
  let frame = 0;

  const update = () => {
    frame = 0;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const vh = window.innerHeight || 1;
    /* hero → world: 0..1 over the first ~0.85 of a viewport */
    const worldProgress = clamp(scrollY / (vh * 0.85), 0, 1);

    /* world → adventure: ramps as the adventure section enters the viewport */
    let adventureProgress = 0;
    if (adventureSection) {
      const rect = adventureSection.getBoundingClientRect();
      /* progress = 0 when adv-top is at viewport bottom,
         progress = 1 when adv-top is 15% from viewport top */
      adventureProgress = clamp(
        (vh - rect.top) / (vh * 0.85),
        0,
        1,
      );
    }

    docEl.style.setProperty("--scroll-y", String(scrollY));
    docEl.style.setProperty("--world-progress", worldProgress.toFixed(4));
    docEl.style.setProperty(
      "--adventure-progress",
      adventureProgress.toFixed(4),
    );
  };

  const onScroll = () => {
    if (frame) {
      return;
    }
    frame = window.requestAnimationFrame(update);
  };

  update();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
}

function clamp(value: number, min: number, max: number) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

bootstrap().catch((error) => {
  console.error(error);
  document.body.classList.add("boot-error");
  document.body.insertAdjacentHTML(
    "beforeend",
    `<pre class="fatal-error">${String(error instanceof Error ? error.message : error)}</pre>`,
  );
});
