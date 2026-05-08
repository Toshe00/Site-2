import html2canvas from "html2canvas";

import type { RouteName } from "./types";

interface ClientPoint {
  x: number;
  y: number;
}

type NavigateHandler = (
  route: RouteName,
  point?: ClientPoint,
) => void | Promise<void>;
type AttackHandler = (point: ClientPoint) => void | Promise<void>;

export interface SiteInterface {
  readonly route: RouteName;
  captureRoute(route: RouteName): Promise<HTMLCanvasElement>;
  getShellRect(): DOMRect;
  onHeroAttack(handler: AttackHandler): void;
  onNavigate(handler: NavigateHandler): void;
  setBusy(isBusy: boolean): void;
  setRoute(route: RouteName): void;
  setTransitioning(isTransitioning: boolean): void;
}

export function createInterface(root: HTMLElement): SiteInterface {
  root.innerHTML = renderShell();

  const shell = root.querySelector<HTMLElement>("#site-shell");

  if (!shell) {
    throw new Error("Site shell was not rendered.");
  }

  let route: RouteName = "hero";
  let navigateHandler: NavigateHandler | null = null;
  let attackHandler: AttackHandler | null = null;

  const updateSelectedState = () => {
    shell.querySelectorAll<HTMLElement>("[data-target-route]").forEach((item) => {
      const target = item.dataset.targetRoute as RouteName | undefined;
      const isSelected = target === route;
      item.toggleAttribute("aria-current", isSelected);
      item.classList.toggle("is-selected", isSelected);
    });
  };

  const setRoute = (nextRoute: RouteName) => {
    route = nextRoute;
    shell.dataset.route = nextRoute;
    updateSelectedState();
  };

  shell.addEventListener("click", (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-target-route]",
    );

    if (!target || target.getAttribute("aria-disabled") === "true") {
      return;
    }

    const nextRoute = target.dataset.targetRoute as RouteName | undefined;

    if (!nextRoute) {
      return;
    }

    event.preventDefault();
    void navigateHandler?.(nextRoute, { x: event.clientX, y: event.clientY });
  });

  shell.addEventListener("pointerdown", (event) => {
    if (
      route !== "hero"
      || event.button !== 0
      || shell.classList.contains("is-busy")
      || (event.target as HTMLElement).closest("button, a")
    ) {
      return;
    }

    void attackHandler?.({ x: event.clientX, y: event.clientY });
  });

  setRoute(route);

  return {
    get route() {
      return route;
    },
    captureRoute(captureRoute: RouteName) {
      const scale = Math.min(window.devicePixelRatio || 1, 2);

      return html2canvas(shell, {
        backgroundColor: null,
        logging: false,
        scale,
        useCORS: true,
        onclone(clonedDocument) {
          const clonedShell =
            clonedDocument.querySelector<HTMLElement>("#site-shell");

          if (!clonedShell) {
            return;
          }

          clonedShell.dataset.route = captureRoute;
          clonedShell.dataset.snapshot = "true";
          clonedShell.classList.remove("is-transitioning", "is-busy");
          clonedShell
            .querySelectorAll<HTMLElement>("[data-target-route]")
            .forEach((item) => {
              item.classList.toggle(
                "is-selected",
                item.dataset.targetRoute === captureRoute,
              );
            });
        },
      });
    },
    getShellRect() {
      return shell.getBoundingClientRect();
    },
    onHeroAttack(handler: AttackHandler) {
      attackHandler = handler;
    },
    onNavigate(handler: NavigateHandler) {
      navigateHandler = handler;
    },
    setBusy(isBusy: boolean) {
      shell.classList.toggle("is-busy", isBusy);
      shell.querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
        button.disabled = isBusy;
        button.setAttribute("aria-disabled", String(isBusy));
      });
    },
    setRoute,
    setTransitioning(isTransitioning: boolean) {
      shell.classList.toggle("is-transitioning", isTransitioning);
    },
  };
}

function renderShell() {
  return `
    <section class="site-shell" id="site-shell" data-route="hero">
      <div class="artifact-card">
        <header class="top-menu" aria-label="Primary navigation">
          <nav class="nav-links">
            <button type="button">FEATURES</button>
            <button type="button">EXAMPLES</button>
            <button type="button" data-target-route="docs">DOCS</button>
            <button type="button">PLAYGROUND</button>
            <button type="button">COMMUNITY</button>
          </nav>
          <a class="github-button" href="https://github.com/pixijs/pixijs" target="_blank" rel="noreferrer">
            GITHUB
          </a>
        </header>

        <main class="page-stack">
          <section class="page page-hero" aria-label="Sunfall Valley landing page">
            <div class="hero-copy">
              <h1 class="pixel-logo">SUNFALL</h1>
              <p class="hero-title">VALLEY</p>
              <div class="hero-actions">
                <button class="primary-cta" type="button" data-target-route="docs">
                  GET STARTED
                </button>
                <button class="ghost-cta" type="button" data-target-route="docs">
                  VIEW EXAMPLES
                </button>
              </div>
            </div>
            <div class="hero-orbit" aria-hidden="true">
              <span></span><span></span><span></span>
            </div>
          </section>

          <section class="page page-docs" aria-label="Magical background reveal">
            <button class="play-now-button" type="button">PLAY NOW</button>
          </section>
        </main>
      </div>
    </section>
  `;
}
