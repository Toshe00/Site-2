import "./styles.css";

import { PixiStage } from "./pixi/PixiStage";
import { createInterface } from "./ui/interface";
import type { RouteName } from "./ui/types";

async function bootstrap() {
  const appRoot = document.querySelector<HTMLElement>("#app");
  const uiRoot = document.querySelector<HTMLElement>("#ui-root");

  if (!appRoot || !uiRoot) {
    throw new Error("Missing app roots.");
  }

  const pixiStage = new PixiStage(appRoot);
  await pixiStage.init();

  const shell = createInterface(uiRoot);
  pixiStage.setRoute(shell.route);
  pixiStage.setSceneRect(shell.getShellRect());

  window.addEventListener("resize", () => {
    pixiStage.setSceneRect(shell.getShellRect());
  });

  let isTransitioning = false;

  const changeRoute = async (
    targetRoute: RouteName,
    impactPoint?: { x: number; y: number },
  ) => {
    if (isTransitioning || targetRoute === shell.route) {
      return;
    }

    isTransitioning = true;
    shell.setBusy(true);

    const fromRoute = shell.route;
    const direction = targetRoute === "docs" ? 1 : -1;
    const shellRect = shell.getShellRect();

    try {
      const [fromCanvas, toCanvas] = await Promise.all([
        shell.captureRoute(fromRoute),
        shell.captureRoute(targetRoute),
      ]);

      const shouldCastSpell =
        fromRoute === "hero" && targetRoute === "docs" && impactPoint;

      if (shouldCastSpell) {
        await pixiStage.playSpellReveal({
          fromCanvas,
          toCanvas,
          rect: shellRect,
          direction,
          impactPoint,
          onImpact: () => shell.setTransitioning(true),
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches,
        });
      } else {
        shell.setTransitioning(true);

        await pixiStage.playPageTransition({
          fromCanvas,
          toCanvas,
          rect: shellRect,
          direction,
          impactPoint,
          reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches,
        });
      }

      shell.setRoute(targetRoute);
      pixiStage.setRoute(targetRoute);
    } finally {
      shell.setTransitioning(false);
      shell.setBusy(false);
      isTransitioning = false;
    }
  };

  shell.onNavigate((targetRoute: RouteName, point) => {
    void changeRoute(targetRoute, point);
  });

  shell.onHeroAttack((point) => {
    void changeRoute("docs", point);
  });
}

bootstrap().catch((error) => {
  console.error(error);
  document.body.classList.add("boot-error");
  document.body.insertAdjacentHTML(
    "beforeend",
    `<pre class="fatal-error">${String(error instanceof Error ? error.message : error)}</pre>`,
  );
});
