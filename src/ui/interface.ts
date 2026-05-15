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

const assetPath = (path: string) => `${import.meta.env.BASE_URL}${path}`;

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
  root.innerHTML = renderLayout();

  const shell = root.querySelector<HTMLElement>("#hero");
  const topMenu = root.querySelector<HTMLElement>("#top-menu");
  const worldSection = root.querySelector<HTMLElement>("#world");

  if (!shell || !topMenu || !worldSection) {
    throw new Error("Site shell was not rendered.");
  }

  let route: RouteName = "hero";
  let navigateHandler: NavigateHandler | null = null;
  let activeSectionId = "hero";
  let activeSectionFrame = 0;

  const updateSelectedState = () => {
    root.querySelectorAll<HTMLElement>("[data-target-route]").forEach((item) => {
      const target = item.dataset.targetRoute as RouteName | undefined;
      const isSelected = target === route;
      if (isSelected) {
        item.setAttribute("aria-current", "page");
      } else {
        item.removeAttribute("aria-current");
      }
      item.classList.toggle("is-selected", isSelected);
    });

    topMenu
      .querySelectorAll<HTMLElement>("[data-scroll-target]")
      .forEach((item) => {
        const isSelected = item.dataset.scrollTarget === activeSectionId;
        if (isSelected) {
          item.setAttribute("aria-current", "page");
        } else {
          item.removeAttribute("aria-current");
        }
        item.classList.toggle("is-selected", isSelected);
      });
  };

  const setActiveSection = (sectionId: string) => {
    if (activeSectionId === sectionId) {
      return;
    }

    activeSectionId = sectionId;
    updateSelectedState();
  };

  const updateActiveSectionFromScroll = () => {
    activeSectionFrame = 0;
    const anchorY = window.innerHeight * 0.46;
    const sections = [
      "hero",
      "world",
      "adventure",
      "crafting",
      "token",
      "community",
      "footer",
    ];
    const activeSection = sections.find((sectionId) => {
      const section = document.getElementById(sectionId);

      if (!section) {
        return false;
      }

      const rect = section.getBoundingClientRect();
      return rect.top <= anchorY && rect.bottom > anchorY;
    });

    if (activeSection) {
      setActiveSection(activeSection);
    }
  };

  const scheduleActiveSectionUpdate = () => {
    if (activeSectionFrame) {
      return;
    }

    activeSectionFrame = window.requestAnimationFrame(updateActiveSectionFromScroll);
  };

  const setRoute = (nextRoute: RouteName) => {
    route = nextRoute;
    shell.dataset.route = nextRoute;
    document.documentElement.dataset.route = nextRoute;
    document.body.classList.remove("scroll-locked");
    updateSelectedState();
  };

  const handleNavClick = (event: Event) => {
    if (event.defaultPrevented) {
      return;
    }

    /* nav buttons that smooth-scroll to a section (WORLD / ADVENTURE) */
    const scrollTarget = (event.target as HTMLElement).closest<HTMLElement>(
      "[data-scroll-target]",
    );
    if (scrollTarget) {
      const targetId = scrollTarget.dataset.scrollTarget;
      const targetEl = targetId ? document.getElementById(targetId) : null;
      if (targetEl) {
        event.preventDefault();
        setActiveSection(targetEl.id);
        document.body.classList.remove("scroll-locked");
        targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }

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

    const mouseEvent = event as MouseEvent;
    const clientX = Number(mouseEvent.clientX);
    const clientY = Number(mouseEvent.clientY);
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) {
      console.error("interface click: invalid clientX/clientY", {
        clientX: mouseEvent.clientX,
        clientY: mouseEvent.clientY,
      });
    }
    const point = target.classList.contains("primary-cta")
      ? { x: window.innerWidth / 2, y: window.innerHeight / 2 }
      : {
          x: Number.isFinite(clientX) ? clientX : window.innerWidth / 2,
          y: Number.isFinite(clientY) ? clientY : window.innerHeight / 2,
        };

    void navigateHandler?.(nextRoute, point);
  };

  shell.addEventListener("click", handleNavClick);
  topMenu.addEventListener("click", handleNavClick);
  root
    .querySelectorAll<HTMLElement>("[data-target-route], [data-scroll-target]")
    .forEach((control) => {
      control.addEventListener("click", handleNavClick);
    });
  window.addEventListener("scroll", scheduleActiveSectionUpdate, {
    passive: true,
  });
  window.addEventListener("resize", scheduleActiveSectionUpdate, {
    passive: true,
  });

  setRoute(route);
  updateActiveSectionFromScroll();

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
            clonedDocument.querySelector<HTMLElement>("#hero");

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
      }).then(
        (canvas) => {
          if (!(canvas instanceof HTMLCanvasElement)) {
            console.error(
              "captureRoute: html2canvas returned non-canvas value",
              { captureRoute, value: canvas, type: typeof canvas },
            );
            throw new Error(
              `captureRoute(${captureRoute}): html2canvas did not return a canvas`,
            );
          }
          return canvas;
        },
        (error) => {
          console.error("captureRoute: html2canvas failed", {
            captureRoute,
            error,
          });
          throw error;
        },
      );
    },
    getShellRect() {
      return shell.getBoundingClientRect();
    },
    onHeroAttack(handler: AttackHandler) {
      void handler;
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

function renderLayout() {
  return `
    ${renderTopMenu()}
    ${renderHeroSection()}
    ${renderWorldSection()}
    ${renderAdventureSection()}
    ${renderCraftingSection()}
    ${renderTokenSection()}
    ${renderCommunitySection()}
    ${renderFooterSection()}
  `;
}

function renderTopMenu() {
  return `
    <header class="top-menu" id="top-menu" aria-label="Primary navigation">
      <nav class="nav-links">
        <button type="button" data-scroll-target="hero">HOME</button>
        <button type="button" data-scroll-target="world">WORLD</button>
        <button type="button" data-scroll-target="adventure">ADVENTURE</button>
        <button type="button" data-scroll-target="crafting">CRAFTING</button>
        <button type="button" data-scroll-target="token">TOKEN</button>
        <button type="button" data-scroll-target="community">COMMUNITY</button>
        <button type="button" data-scroll-target="footer">SOCIAL</button>
      </nav>
    </header>
  `;
}

function renderHeroSection() {
  return `
    <section id="hero" class="section hero-section site-shell" data-route="hero">
      ${renderSectionImages("assets/Hero.png")}
      <div class="artifact-card section-content">
        <main class="page-stack">
          <div class="page page-hero" aria-label="Sunfall Valley landing page">
            <div class="hero-copy">
              <h1 class="pixel-logo">SUNFALL</h1>
              <p class="hero-title">VALLEY</p>
              <div class="hero-actions">
                <button class="primary-cta" type="button" data-scroll-target="world">
                  ENTER VALLEY
                </button>
                <button class="ghost-cta" type="button" data-scroll-target="adventure">
                  EXPLORE LORE
                </button>
              </div>
            </div>
            <div class="scroll-hint" aria-hidden="true">
              <span class="scroll-hint-label">SCROLL TO DISCOVER</span>
              <span class="scroll-hint-arrow">&darr;</span>
            </div>
          </div>
          
        </main>
      </div>
    </section>
  `;
}

function renderWorldSection() {
  const features = [
    { label: "EXPLORE & DISCOVER", icon: "compass" },
    { label: "FARM & GATHER", icon: "wheat" },
    { label: "TRADE & ECONOMY", icon: "chest" },
    { label: "SEASONAL EVENTS", icon: "snow" },
    { label: "MULTIPLAYER WORLD", icon: "swords" },
    { label: "OWN YOUR JOURNEY", icon: "crystal" },
  ];

  return `
    <section id="world" class="section world-section" aria-label="The World">
      ${renderSectionImages("assets/World.png")}
      <div class="world-particles" aria-hidden="true">
        ${Array.from({ length: 24 })
          .map(
            (_, i) =>
              `<span class="particle" style="--particle-i:${i}"></span>`,
          )
          .join("")}
      </div>
      <div class="world-content section-content">
        <h2 class="world-title">THE WORLD</h2>
        <p class="world-subtitle">A LIVING LAND FULL OF POSSIBILITIES</p>
        <p class="world-description">
          Explore a vast and vibrant world.<br />
          Farm, craft, trade, discover secrets<br />
          and build your legacy.
        </p>
        <ul class="world-features">${renderFeatures(features, "world")}</ul>
      </div>
    </section>
  `;
}

function renderAdventureSection() {
  const features = [
    { label: "QUESTS & EXPLORATION", icon: "scroll" },
    { label: "DUNGEONS & BOSSES", icon: "skull" },
    { label: "HIDDEN SECRETS", icon: "eye" },
    { label: "DANGEROUS CREATURES", icon: "claw" },
    { label: "RARE LOOT", icon: "gem" },
    { label: "CO-OP HUNTS", icon: "shield" },
  ];

  return `
    <section id="adventure" class="section adventure-section" aria-label="Adventure">
      ${renderSectionImages("assets/Adventure.png")}
      <div class="adventure-particles" aria-hidden="true">
        ${Array.from({ length: 28 })
          .map(
            (_, i) =>
              `<span class="particle" style="--particle-i:${i}"></span>`,
          )
          .join("")}
      </div>
      <div class="adventure-content section-content">
        <h2 class="adventure-title">ADVENTURE</h2>
        <p class="adventure-subtitle">SECRETS, DANGERS AND DISCOVERY</p>
        <p class="adventure-description">
          Brave dark forests and forgotten ruins.<br />
          Hunt dangerous creatures, uncover hidden<br />
          places and claim rare loot.
        </p>
        <ul class="adventure-features">${renderFeatures(features, "adventure")}</ul>
      </div>
    </section>
  `;
}

function renderCraftingSection() {
  const features = [
    { label: "GATHER MATERIALS", icon: "pickaxe" },
    { label: "FORGE WEAPONS", icon: "hammer" },
    { label: "SMITH ARMOR", icon: "shield" },
    { label: "BREW POTIONS", icon: "potion" },
    { label: "MASTER RECIPES", icon: "scroll" },
    { label: "RARE BLUEPRINTS", icon: "gem" },
  ];

  return `
    <section id="crafting" class="section crafting-section" aria-label="Crafting">
      ${renderSectionImages("assets/Crafting.png")}
      <div class="crafting-particles" aria-hidden="true">
        ${Array.from({ length: 26 })
          .map((_, i) => `<span class="particle" style="--particle-i:${i}"></span>`)
          .join("")}
      </div>
      <div class="crafting-content section-content">
        <h2 class="crafting-title">CRAFTING</h2>
        <p class="crafting-subtitle">FORGE YOUR TOOLS, MASTER YOUR CRAFT</p>
        <p class="crafting-description">
          Gather rare materials, smelt and forge<br />
          weapons, brew potions and unlock<br />
          master recipes.
        </p>
        <ul class="crafting-features">${renderFeatures(features, "crafting")}</ul>
      </div>
    </section>
  `;
}

function renderTokenSection() {
  const features = [
    { label: "PLAYER OWNERSHIP", icon: "crystal" },
    { label: "MARKET REWARDS", icon: "chest" },
    { label: "SEASON PASSES", icon: "star" },
    { label: "RARE DROPS", icon: "gem" },
    { label: "GUILD TREASURY", icon: "flag" },
    { label: "REALM UTILITY", icon: "trophy" },
  ];

  return `
    <section id="token" class="section token-section" aria-label="Token">
      ${renderSectionImages("assets/Token.png")}
      <div class="token-particles" aria-hidden="true">
        ${Array.from({ length: 26 })
          .map((_, i) => `<span class="particle" style="--particle-i:${i}"></span>`)
          .join("")}
      </div>
      <div class="token-content section-content">
        <h2 class="token-title">TOKEN</h2>
        <p class="token-subtitle">POWER THE REALM, SHAPE THE ECONOMY</p>
        <p class="token-description">
          Earn rewards, trade rare goods,<br />
          unlock seasonal perks and fuel<br />
          your guild's next adventure.
        </p>
        <ul class="token-features">${renderFeatures(features, "token")}</ul>
      </div>
    </section>
  `;
}

function renderCommunitySection() {
  const features = [
    { label: "GUILDS & ALLIANCES", icon: "flag" },
    { label: "PLAYER TRADING", icon: "chest" },
    { label: "VILLAGE BUILDING", icon: "house" },
    { label: "GROUP EVENTS", icon: "star" },
    { label: "LEADERBOARDS", icon: "trophy" },
    { label: "SEASONAL FESTIVALS", icon: "lantern" },
  ];

  return `
    <section id="community" class="section community-section" aria-label="Community">
      ${renderSectionImages("assets/Community.png")}
      <div class="community-particles" aria-hidden="true">
        ${Array.from({ length: 26 })
          .map((_, i) => `<span class="particle" style="--particle-i:${i}"></span>`)
          .join("")}
      </div>
      <div class="community-content section-content">
        <h2 class="community-title">COMMUNITY</h2>
        <p class="community-subtitle">PLAY TOGETHER, BUILD TOGETHER</p>
        <p class="community-description">
          Form guilds, trade with players,<br />
          host festivals and shape the realm<br />
          side by side.
        </p>
        <ul class="community-features">${renderFeatures(features, "community")}</ul>
      </div>
    </section>
  `;
}

function renderFooterSection() {
  return `
    <section id="footer" class="section footer-section" aria-label="Footer">
      ${renderSectionImages("assets/Footer.png")}
      <div class="footer-content section-content">
        <div class="footer-brand">
          <h2 class="footer-logo">SUNFALL</h2>
          <p class="footer-tagline">VALLEY · A PIXEL-ART RPG</p>
        </div>
        <nav class="footer-links" aria-label="Footer navigation">
          ${renderFooterLink("About", "seal")}
          ${renderFooterLink("Press kit", "scroll")}
          ${renderFooterLink("Discord", "crest")}
          ${renderFooterLink("X / Twitter", "lantern")}
          ${renderFooterLink("Privacy", "document")}
        </nav>
        <p class="footer-copyright">© 2026 Sunfall Valley. All rights reserved.</p>
      </div>
    </section>
  `;
}

function renderFooterLink(label: string, icon: string) {
  return `
          <a href="#" class="footer-link">
            <span class="footer-link-icon" data-icon="${icon}" aria-hidden="true">${renderFooterIcon(icon)}</span>
            <span class="footer-link-label">${label}</span>
          </a>`;
}

function renderSectionImages(path: string) {
  const src = assetPath(path);

  return `
      <img class="section-bg" src="${src}" alt="" aria-hidden="true" />
  `;
}

function renderFeatures(features: { label: string; icon: string }[], prefix: string) {
  return features
    .map((feature) => {
      const icon =
        prefix === "world"
          ? renderWorldIcon(feature.icon)
          : prefix === "adventure"
            ? renderAdventureIcon(feature.icon)
            : prefix === "crafting"
              ? renderCraftingIcon(feature.icon)
              : prefix === "token"
                ? renderTokenIcon(feature.icon)
                : prefix === "community"
                  ? renderCommunityIcon(feature.icon)
                : renderIcon(feature.icon);

      return `
        <li class="${prefix}-feature">
          <span class="${prefix}-feature-icon" data-icon="${feature.icon}" aria-hidden="true">${icon}</span>
          <span class="${prefix}-feature-label">${feature.label}</span>
        </li>`;
    })
    .join("");
}

function renderWorldIcon(name: string) {
  switch (name) {
    case "compass":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="10" y="0" width="4" height="2" fill="#ffd76a"/><rect x="7" y="2" width="10" height="2" fill="#9a5a1f"/><rect x="5" y="4" width="3" height="2" fill="#ffd76a"/><rect x="16" y="4" width="3" height="2" fill="#ffd76a"/><rect x="3" y="6" width="3" height="3" fill="#9a5a1f"/><rect x="18" y="6" width="3" height="3" fill="#9a5a1f"/><rect x="2" y="9" width="2" height="6" fill="#ffd76a"/><rect x="20" y="9" width="2" height="6" fill="#ffd76a"/><rect x="3" y="15" width="3" height="3" fill="#9a5a1f"/><rect x="18" y="15" width="3" height="3" fill="#9a5a1f"/><rect x="5" y="18" width="3" height="2" fill="#ffd76a"/><rect x="16" y="18" width="3" height="2" fill="#ffd76a"/><rect x="7" y="20" width="10" height="2" fill="#9a5a1f"/><rect x="10" y="22" width="4" height="2" fill="#ffd76a"/><rect x="7" y="7" width="10" height="10" fill="#1b346e"/><rect x="9" y="9" width="6" height="6" fill="#3fa9ff"/><rect x="11" y="5" width="2" height="14" fill="#fff0a6"/><rect x="5" y="11" width="14" height="2" fill="#fff0a6"/><rect x="12" y="8" width="2" height="4" fill="#ffe05d"/><rect x="10" y="12" width="2" height="4" fill="#ffb13d"/></svg>`;
    case "wheat":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="11" y="2" width="2" height="19" fill="#f5b83d"/><rect x="7" y="4" width="4" height="3" fill="#ffd76a"/><rect x="13" y="4" width="4" height="3" fill="#d88722"/><rect x="6" y="7" width="4" height="3" fill="#ffc64f"/><rect x="14" y="7" width="4" height="3" fill="#e9a12d"/><rect x="5" y="10" width="4" height="3" fill="#ffd76a"/><rect x="15" y="10" width="4" height="3" fill="#d88722"/><rect x="6" y="13" width="4" height="3" fill="#ffc64f"/><rect x="14" y="13" width="4" height="3" fill="#e9a12d"/><rect x="8" y="16" width="3" height="3" fill="#ffd76a"/><rect x="13" y="16" width="3" height="3" fill="#d88722"/><rect x="10" y="21" width="5" height="2" fill="#8a4a18"/></svg>`;
    case "chest":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="4" y="6" width="16" height="3" fill="#6b3518"/><rect x="3" y="9" width="18" height="10" fill="#b66a20"/><rect x="5" y="11" width="14" height="6" fill="#e79a32"/><rect x="3" y="8" width="18" height="2" fill="#ffd76a"/><rect x="5" y="5" width="14" height="2" fill="#d88722"/><rect x="7" y="3" width="10" height="2" fill="#f0b13c"/><rect x="3" y="17" width="18" height="2" fill="#5a2b15"/><rect x="10" y="10" width="4" height="5" fill="#5a2b15"/><rect x="11" y="10" width="2" height="2" fill="#ffe07a"/><rect x="5" y="12" width="3" height="2" fill="#ffd76a"/><rect x="16" y="12" width="3" height="2" fill="#8a4518"/><rect x="2" y="10" width="2" height="8" fill="#4b2412"/><rect x="20" y="10" width="2" height="8" fill="#4b2412"/></svg>`;
    case "snow":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="11" y="2" width="2" height="20" fill="#e6d7ff"/><rect x="2" y="11" width="20" height="2" fill="#e6d7ff"/><rect x="6" y="5" width="3" height="3" fill="#b88cff"/><rect x="15" y="5" width="3" height="3" fill="#b88cff"/><rect x="6" y="16" width="3" height="3" fill="#b88cff"/><rect x="15" y="16" width="3" height="3" fill="#b88cff"/><rect x="8" y="8" width="2" height="2" fill="#ffffff"/><rect x="14" y="8" width="2" height="2" fill="#ffffff"/><rect x="8" y="14" width="2" height="2" fill="#ffffff"/><rect x="14" y="14" width="2" height="2" fill="#ffffff"/><rect x="10" y="10" width="4" height="4" fill="#f4eeff"/><rect x="4" y="10" width="2" height="4" fill="#8a61d8"/><rect x="18" y="10" width="2" height="4" fill="#8a61d8"/></svg>`;
    case "swords":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="4" y="3" width="3" height="3" fill="#f2f0e8"/><rect x="6" y="5" width="3" height="3" fill="#d6d7dc"/><rect x="8" y="7" width="3" height="3" fill="#bfc4cc"/><rect x="10" y="9" width="3" height="3" fill="#f2f0e8"/><rect x="12" y="11" width="3" height="3" fill="#bfc4cc"/><rect x="14" y="13" width="3" height="3" fill="#f2f0e8"/><rect x="16" y="15" width="3" height="3" fill="#d6d7dc"/><rect x="18" y="17" width="3" height="3" fill="#8d5a2b"/><rect x="17" y="3" width="3" height="3" fill="#f2f0e8"/><rect x="15" y="5" width="3" height="3" fill="#d6d7dc"/><rect x="13" y="7" width="3" height="3" fill="#bfc4cc"/><rect x="11" y="9" width="3" height="3" fill="#f2f0e8"/><rect x="9" y="11" width="3" height="3" fill="#bfc4cc"/><rect x="7" y="13" width="3" height="3" fill="#f2f0e8"/><rect x="5" y="15" width="3" height="3" fill="#d6d7dc"/><rect x="3" y="17" width="3" height="3" fill="#8d5a2b"/><rect x="4" y="18" width="5" height="2" fill="#ffd76a"/><rect x="15" y="18" width="5" height="2" fill="#ffd76a"/></svg>`;
    case "crystal":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="10" y="2" width="4" height="2" fill="#f3d8ff"/><rect x="8" y="4" width="8" height="2" fill="#bd74ff"/><rect x="6" y="6" width="4" height="4" fill="#8f36e8"/><rect x="14" y="6" width="4" height="4" fill="#5d20b8"/><rect x="5" y="10" width="3" height="5" fill="#c05bff"/><rect x="16" y="10" width="3" height="5" fill="#6c29d9"/><rect x="7" y="15" width="10" height="3" fill="#9138f0"/><rect x="9" y="18" width="6" height="2" fill="#6c29d9"/><rect x="11" y="20" width="2" height="2" fill="#3b147c"/><rect x="11" y="6" width="2" height="11" fill="#f7d9ff"/><rect x="8" y="9" width="3" height="3" fill="#df93ff"/><rect x="13" y="7" width="2" height="5" fill="#a84cff"/></svg>`;
    default:
      return renderIcon(name);
  }
}

function renderAdventureIcon(name: string) {
  switch (name) {
    case "scroll":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="10" y="1" width="4" height="2" fill="#ffd76a"/><rect x="7" y="3" width="10" height="2" fill="#9a5a1f"/><rect x="4" y="6" width="3" height="3" fill="#ffd76a"/><rect x="17" y="6" width="3" height="3" fill="#ffd76a"/><rect x="2" y="9" width="3" height="6" fill="#9a5a1f"/><rect x="19" y="9" width="3" height="6" fill="#9a5a1f"/><rect x="4" y="15" width="3" height="3" fill="#ffd76a"/><rect x="17" y="15" width="3" height="3" fill="#ffd76a"/><rect x="7" y="19" width="10" height="2" fill="#9a5a1f"/><rect x="10" y="21" width="4" height="2" fill="#ffd76a"/><rect x="8" y="7" width="8" height="8" fill="#1d3370"/><rect x="10" y="9" width="4" height="4" fill="#4db5ff"/><rect x="11" y="5" width="2" height="13" fill="#fff0a6"/><rect x="5" y="11" width="13" height="2" fill="#fff0a6"/><rect x="12" y="8" width="2" height="4" fill="#ffe05d"/><rect x="10" y="12" width="2" height="4" fill="#ff9f35"/></svg>`;
    case "skull":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="4" y="3" width="3" height="3" fill="#f2f0e8"/><rect x="6" y="5" width="3" height="3" fill="#c9ccd4"/><rect x="8" y="7" width="3" height="3" fill="#f2f0e8"/><rect x="10" y="9" width="3" height="3" fill="#b6bcc8"/><rect x="12" y="11" width="3" height="3" fill="#f2f0e8"/><rect x="14" y="13" width="3" height="3" fill="#c9ccd4"/><rect x="16" y="15" width="3" height="3" fill="#8a5227"/><rect x="17" y="3" width="3" height="3" fill="#f2f0e8"/><rect x="15" y="5" width="3" height="3" fill="#c9ccd4"/><rect x="13" y="7" width="3" height="3" fill="#f2f0e8"/><rect x="11" y="9" width="3" height="3" fill="#b6bcc8"/><rect x="9" y="11" width="3" height="3" fill="#f2f0e8"/><rect x="7" y="13" width="3" height="3" fill="#c9ccd4"/><rect x="5" y="15" width="3" height="3" fill="#8a5227"/><rect x="4" y="18" width="5" height="2" fill="#ffd76a"/><rect x="15" y="18" width="5" height="2" fill="#ffd76a"/></svg>`;
    case "eye":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="8" y="2" width="8" height="2" fill="#d78cff"/><rect x="6" y="4" width="3" height="5" fill="#8a45d8"/><rect x="15" y="4" width="3" height="5" fill="#8a45d8"/><rect x="8" y="8" width="8" height="2" fill="#d78cff"/><rect x="5" y="10" width="14" height="10" fill="#6b27b5"/><rect x="4" y="12" width="2" height="7" fill="#3a145f"/><rect x="18" y="12" width="2" height="7" fill="#3a145f"/><rect x="7" y="12" width="10" height="6" fill="#b460ff"/><rect x="11" y="13" width="2" height="3" fill="#ffdc70"/><rect x="10" y="15" width="4" height="2" fill="#ffdc70"/><rect x="7" y="20" width="10" height="2" fill="#3a145f"/></svg>`;
    case "claw":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="8" y="4" width="8" height="2" fill="#ff5f6e"/><rect x="6" y="6" width="12" height="8" fill="#b51d35"/><rect x="4" y="8" width="3" height="5" fill="#711129"/><rect x="17" y="8" width="3" height="5" fill="#711129"/><rect x="7" y="14" width="10" height="4" fill="#8f172d"/><rect x="8" y="10" width="3" height="3" fill="#ffd76a"/><rect x="13" y="10" width="3" height="3" fill="#ffd76a"/><rect x="9" y="11" width="1" height="1" fill="#1b0710"/><rect x="14" y="11" width="1" height="1" fill="#1b0710"/><rect x="11" y="13" width="2" height="2" fill="#1b0710"/><rect x="7" y="18" width="3" height="2" fill="#ffe1c2"/><rect x="14" y="18" width="3" height="2" fill="#ffe1c2"/><rect x="5" y="5" width="3" height="2" fill="#ff9bb0"/><rect x="16" y="5" width="3" height="2" fill="#ff9bb0"/></svg>`;
    case "gem":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="4" y="7" width="16" height="3" fill="#6b3518"/><rect x="3" y="10" width="18" height="9" fill="#b66a20"/><rect x="5" y="12" width="14" height="5" fill="#e79a32"/><rect x="3" y="9" width="18" height="2" fill="#ffd76a"/><rect x="6" y="5" width="12" height="2" fill="#d88722"/><rect x="8" y="3" width="8" height="2" fill="#f0b13c"/><rect x="3" y="17" width="18" height="2" fill="#5a2b15"/><rect x="10" y="11" width="4" height="5" fill="#5a2b15"/><rect x="11" y="11" width="2" height="2" fill="#ffe07a"/><rect x="5" y="13" width="3" height="2" fill="#ffd76a"/><rect x="16" y="13" width="3" height="2" fill="#8a4518"/></svg>`;
    case "shield":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="4" y="8" width="6" height="4" fill="#ffd0a0"/><rect x="3" y="11" width="8" height="5" fill="#c98248"/><rect x="6" y="16" width="5" height="3" fill="#7a3b22"/><rect x="14" y="8" width="6" height="4" fill="#ffd0a0"/><rect x="13" y="11" width="8" height="5" fill="#c98248"/><rect x="13" y="16" width="5" height="3" fill="#7a3b22"/><rect x="9" y="10" width="6" height="3" fill="#f0b46c"/><rect x="8" y="13" width="8" height="3" fill="#ffd0a0"/><rect x="10" y="16" width="4" height="2" fill="#8a5227"/><rect x="5" y="6" width="4" height="2" fill="#ffe1c2"/><rect x="15" y="6" width="4" height="2" fill="#ffe1c2"/></svg>`;
    default:
      return renderIcon(name);
  }
}

function renderCraftingIcon(name: string) {
  switch (name) {
    case "pickaxe":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="4" y="5" width="9" height="3" fill="#cfd4d9"/><rect x="3" y="7" width="5" height="3" fill="#848b92"/><rect x="12" y="7" width="4" height="3" fill="#f1f1e8"/><rect x="10" y="9" width="3" height="3" fill="#8b5429"/><rect x="9" y="12" width="3" height="3" fill="#b8783c"/><rect x="8" y="15" width="3" height="5" fill="#6b3518"/><rect x="7" y="20" width="5" height="2" fill="#4d2412"/><rect x="16" y="4" width="3" height="2" fill="#d1d5db"/><rect x="15" y="6" width="5" height="2" fill="#848b92"/></svg>`;
    case "hammer":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="4" y="4" width="10" height="4" fill="#bfc4cc"/><rect x="3" y="5" width="3" height="5" fill="#7b818a"/><rect x="13" y="5" width="4" height="3" fill="#f1f1e8"/><rect x="10" y="8" width="3" height="3" fill="#8b5429"/><rect x="11" y="10" width="3" height="3" fill="#b8783c"/><rect x="12" y="13" width="3" height="6" fill="#6b3518"/><rect x="13" y="19" width="4" height="2" fill="#4d2412"/><rect x="5" y="16" width="12" height="2" fill="#5a6068"/><rect x="8" y="14" width="6" height="2" fill="#9ca3ad"/><rect x="10" y="12" width="2" height="2" fill="#f4d06f"/></svg>`;
    case "shield":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="6" y="3" width="12" height="2" fill="#ffd76a"/><rect x="5" y="5" width="14" height="4" fill="#b66a20"/><rect x="4" y="9" width="16" height="6" fill="#d88722"/><rect x="5" y="15" width="14" height="2" fill="#7a3b22"/><rect x="7" y="17" width="10" height="2" fill="#4d2412"/><rect x="9" y="19" width="6" height="2" fill="#2b130a"/><rect x="11" y="7" width="2" height="10" fill="#ffe6a0"/><rect x="7" y="10" width="10" height="2" fill="#ffe6a0"/><rect x="6" y="6" width="3" height="2" fill="#ffc95c"/><rect x="15" y="6" width="3" height="2" fill="#8a4518"/></svg>`;
    case "potion":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="9" y="2" width="6" height="2" fill="#d6d7dc"/><rect x="10" y="4" width="4" height="4" fill="#bfc4cc"/><rect x="8" y="8" width="8" height="2" fill="#f1f1e8"/><rect x="6" y="10" width="12" height="9" fill="#8f5422"/><rect x="7" y="12" width="10" height="6" fill="#ff8f28"/><rect x="8" y="11" width="8" height="2" fill="#ffd76a"/><rect x="5" y="13" width="2" height="5" fill="#5a2b15"/><rect x="17" y="13" width="2" height="5" fill="#5a2b15"/><rect x="9" y="14" width="3" height="3" fill="#fff2bb"/><rect x="12" y="15" width="3" height="2" fill="#ffcf5f"/><rect x="8" y="19" width="8" height="2" fill="#4d2412"/></svg>`;
    case "scroll":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="5" y="4" width="14" height="2" fill="#8b5429"/><rect x="4" y="6" width="16" height="14" fill="#c4773d"/><rect x="6" y="7" width="12" height="11" fill="#ffd891"/><rect x="7" y="8" width="10" height="2" fill="#e2a65d"/><rect x="7" y="11" width="7" height="1" fill="#8b5429"/><rect x="7" y="14" width="8" height="1" fill="#8b5429"/><rect x="5" y="18" width="4" height="3" fill="#6b3518"/><rect x="15" y="18" width="4" height="3" fill="#6b3518"/><rect x="3" y="8" width="2" height="8" fill="#5a2b15"/><rect x="19" y="8" width="2" height="8" fill="#5a2b15"/><rect x="16" y="5" width="2" height="2" fill="#ffd76a"/></svg>`;
    case "gem":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="9" y="2" width="6" height="2" fill="#ffe6a0"/><rect x="7" y="4" width="10" height="3" fill="#d88722"/><rect x="5" y="7" width="14" height="6" fill="#7a3b22"/><rect x="6" y="9" width="12" height="3" fill="#f0b13c"/><rect x="8" y="13" width="8" height="4" fill="#b66a20"/><rect x="10" y="17" width="4" height="3" fill="#5a2b15"/><rect x="11" y="6" width="2" height="12" fill="#ffd76a"/><rect x="7" y="10" width="10" height="2" fill="#ffe6a0"/><rect x="9" y="20" width="6" height="2" fill="#2b130a"/><rect x="4" y="11" width="2" height="2" fill="#ffd76a"/><rect x="18" y="11" width="2" height="2" fill="#ffd76a"/></svg>`;
    default:
      return renderIcon(name);
  }
}

function renderTokenIcon(name: string) {
  switch (name) {
    case "crystal":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="10" y="1" width="4" height="2" fill="#f4dcff"/><rect x="8" y="3" width="8" height="3" fill="#bd72ff"/><rect x="6" y="6" width="4" height="5" fill="#8e35e8"/><rect x="14" y="6" width="4" height="5" fill="#5d20b8"/><rect x="7" y="11" width="10" height="4" fill="#a84cff"/><rect x="9" y="15" width="6" height="3" fill="#6c29d9"/><rect x="11" y="18" width="2" height="2" fill="#3b147c"/><rect x="11" y="6" width="2" height="10" fill="#f7d9ff"/><rect x="14" y="14" width="6" height="2" fill="#ffd76a"/><rect x="18" y="12" width="2" height="2" fill="#ffd76a"/><rect x="19" y="16" width="2" height="2" fill="#9a5a1f"/></svg>`;
    case "chest":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="4" y="7" width="16" height="3" fill="#6b3518"/><rect x="3" y="10" width="18" height="9" fill="#b66a20"/><rect x="5" y="12" width="14" height="5" fill="#e79a32"/><rect x="3" y="9" width="18" height="2" fill="#ffd76a"/><rect x="7" y="5" width="10" height="2" fill="#d88722"/><rect x="3" y="17" width="18" height="2" fill="#5a2b15"/><rect x="10" y="11" width="4" height="5" fill="#5a2b15"/><rect x="11" y="11" width="2" height="2" fill="#ffe07a"/><rect x="16" y="3" width="4" height="4" fill="#ffdf69"/><rect x="17" y="4" width="2" height="2" fill="#b66a20"/><rect x="2" y="5" width="4" height="4" fill="#ffdf69"/><rect x="3" y="6" width="2" height="2" fill="#b66a20"/></svg>`;
    case "star":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="8" y="3" width="8" height="2" fill="#ffd76a"/><rect x="6" y="5" width="12" height="4" fill="#9a5a1f"/><rect x="5" y="9" width="14" height="10" fill="#d88722"/><rect x="7" y="11" width="10" height="6" fill="#ffdf69"/><rect x="10" y="12" width="4" height="4" fill="#5a2b15"/><rect x="11" y="10" width="2" height="3" fill="#fff0a6"/><rect x="7" y="7" width="2" height="3" fill="#ffd76a"/><rect x="15" y="7" width="2" height="3" fill="#ffd76a"/><rect x="9" y="19" width="6" height="2" fill="#6b3518"/><rect x="11" y="1" width="2" height="2" fill="#fff0a6"/></svg>`;
    case "gem":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="10" y="1" width="4" height="2" fill="#fff2a8"/><rect x="7" y="3" width="10" height="2" fill="#a96522"/><rect x="5" y="5" width="3" height="3" fill="#ffd76a"/><rect x="16" y="5" width="3" height="3" fill="#ffd76a"/><rect x="3" y="8" width="3" height="8" fill="#a96522"/><rect x="18" y="8" width="3" height="8" fill="#a96522"/><rect x="5" y="16" width="3" height="3" fill="#ffd76a"/><rect x="16" y="16" width="3" height="3" fill="#ffd76a"/><rect x="7" y="19" width="10" height="2" fill="#a96522"/><rect x="10" y="21" width="4" height="2" fill="#fff2a8"/><rect x="8" y="8" width="8" height="8" fill="#4f2388"/><rect x="10" y="10" width="4" height="4" fill="#b65cff"/><rect x="11" y="6" width="2" height="12" fill="#ffe06f"/><rect x="6" y="11" width="12" height="2" fill="#ffe06f"/></svg>`;
    case "flag":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="6" y="7" width="12" height="10" fill="#7a3b22"/><rect x="5" y="10" width="14" height="7" fill="#b66a20"/><rect x="7" y="11" width="10" height="5" fill="#e79a32"/><rect x="8" y="5" width="8" height="3" fill="#ffd76a"/><rect x="10" y="3" width="4" height="2" fill="#ffe8a8"/><rect x="6" y="17" width="12" height="2" fill="#4d2412"/><rect x="9" y="9" width="2" height="2" fill="#ffd76a"/><rect x="13" y="9" width="2" height="2" fill="#ffd76a"/><rect x="3" y="12" width="3" height="2" fill="#ffe8a8"/><rect x="18" y="12" width="3" height="2" fill="#ffe8a8"/><rect x="10" y="19" width="4" height="2" fill="#2b130a"/></svg>`;
    case "trophy":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="6" y="6" width="12" height="3" fill="#ffd76a"/><rect x="5" y="9" width="14" height="6" fill="#d88722"/><rect x="7" y="15" width="10" height="2" fill="#a96522"/><rect x="9" y="17" width="6" height="2" fill="#6b3518"/><rect x="7" y="4" width="2" height="3" fill="#fff0a6"/><rect x="11" y="3" width="2" height="4" fill="#fff0a6"/><rect x="15" y="4" width="2" height="3" fill="#fff0a6"/><rect x="4" y="10" width="2" height="4" fill="#7a3b22"/><rect x="18" y="10" width="2" height="4" fill="#7a3b22"/><rect x="10" y="9" width="4" height="4" fill="#ffe06f"/><rect x="11" y="19" width="2" height="3" fill="#ffd76a"/><rect x="8" y="21" width="8" height="2" fill="#6b3518"/></svg>`;
    default:
      return renderIcon(name);
  }
}

function renderCommunityIcon(name: string) {
  switch (name) {
    case "flag":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="5" y="3" width="14" height="2" fill="#ffd76a"/><rect x="4" y="5" width="16" height="4" fill="#6e2a39"/><rect x="5" y="9" width="14" height="6" fill="#b33a3e"/><rect x="7" y="15" width="10" height="3" fill="#7c2435"/><rect x="9" y="18" width="6" height="2" fill="#3d1528"/><rect x="11" y="20" width="2" height="2" fill="#1a0b17"/><rect x="7" y="6" width="10" height="2" fill="#e19a32"/><rect x="8" y="9" width="8" height="1" fill="#ffdf69"/><rect x="11" y="7" width="2" height="8" fill="#ffd76a"/><rect x="8" y="11" width="8" height="2" fill="#ffd76a"/><rect x="10" y="10" width="4" height="4" fill="#6f45d8"/><rect x="11" y="11" width="2" height="2" fill="#b996ff"/></svg>`;
    case "chest":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="7" y="6" width="10" height="3" fill="#8a4a22"/><rect x="5" y="9" width="14" height="9" fill="#b66a20"/><rect x="7" y="11" width="10" height="5" fill="#e79a32"/><rect x="5" y="8" width="14" height="2" fill="#ffd76a"/><rect x="4" y="12" width="2" height="5" fill="#5a2b15"/><rect x="18" y="12" width="2" height="5" fill="#5a2b15"/><rect x="10" y="10" width="4" height="5" fill="#5a2b15"/><rect x="11" y="10" width="2" height="2" fill="#ffe07a"/><rect x="3" y="5" width="4" height="4" fill="#ffdf69"/><rect x="4" y="6" width="2" height="2" fill="#9a5a1f"/><rect x="17" y="4" width="4" height="4" fill="#ffdf69"/><rect x="18" y="5" width="2" height="2" fill="#9a5a1f"/><rect x="8" y="18" width="8" height="2" fill="#4d2412"/></svg>`;
    case "house":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="11" y="3" width="2" height="2" fill="#ffd76a"/><rect x="8" y="5" width="8" height="2" fill="#d88722"/><rect x="6" y="7" width="12" height="3" fill="#b33a3e"/><rect x="4" y="10" width="16" height="2" fill="#ffd76a"/><rect x="6" y="12" width="12" height="8" fill="#8a4a22"/><rect x="8" y="14" width="3" height="3" fill="#ffd891"/><rect x="13" y="14" width="3" height="6" fill="#4d2412"/><rect x="14" y="15" width="1" height="1" fill="#ffd76a"/><rect x="5" y="20" width="14" height="2" fill="#3d1a12"/><rect x="3" y="11" width="3" height="2" fill="#6e2a39"/><rect x="18" y="11" width="3" height="2" fill="#6e2a39"/></svg>`;
    case "star":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="4" y="6" width="2" height="13" fill="#8a4a22"/><rect x="6" y="7" width="10" height="7" fill="#b33a3e"/><rect x="16" y="8" width="3" height="4" fill="#7c2435"/><rect x="7" y="8" width="8" height="1" fill="#ffd76a"/><rect x="7" y="12" width="8" height="1" fill="#ffd76a"/><rect x="10" y="4" width="2" height="4" fill="#ffdf69"/><rect x="8" y="8" width="6" height="2" fill="#ffdf69"/><rect x="3" y="19" width="5" height="2" fill="#4d2412"/><rect x="17" y="15" width="2" height="2" fill="#ffdf69"/><rect x="19" y="17" width="2" height="2" fill="#b996ff"/><rect x="16" y="19" width="2" height="2" fill="#ffdf69"/></svg>`;
    case "trophy":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="7" y="4" width="4" height="4" fill="#8c63ff"/><rect x="13" y="4" width="4" height="4" fill="#57cfff"/><rect x="6" y="8" width="6" height="4" fill="#5f37c8"/><rect x="12" y="8" width="6" height="4" fill="#2b8fc8"/><rect x="9" y="12" width="6" height="3" fill="#ffd76a"/><rect x="5" y="15" width="4" height="2" fill="#b996ff"/><rect x="15" y="15" width="4" height="2" fill="#8ee9ff"/><rect x="8" y="17" width="8" height="2" fill="#e19a32"/><rect x="10" y="19" width="4" height="2" fill="#8a4a22"/><rect x="11" y="6" width="2" height="7" fill="#fff0a6"/><rect x="7" y="13" width="10" height="1" fill="#fff0a6"/></svg>`;
    case "lantern":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="9" y="2" width="6" height="2" fill="#ffd76a"/><rect x="8" y="4" width="8" height="2" fill="#8a4a22"/><rect x="6" y="7" width="12" height="10" fill="#6e2a39"/><rect x="8" y="8" width="8" height="8" fill="#ffb13d"/><rect x="10" y="9" width="4" height="6" fill="#fff0a6"/><rect x="5" y="10" width="2" height="5" fill="#3d1528"/><rect x="17" y="10" width="2" height="5" fill="#3d1528"/><rect x="7" y="17" width="10" height="2" fill="#8a4a22"/><rect x="9" y="19" width="6" height="2" fill="#4d2412"/><rect x="4" y="6" width="4" height="2" fill="#ffd76a"/><rect x="16" y="6" width="4" height="2" fill="#ffd76a"/><rect x="11" y="21" width="2" height="2" fill="#ffd76a"/></svg>`;
    default:
      return renderIcon(name);
  }
}

function renderFooterIcon(name: string) {
  switch (name) {
    case "crest":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="5" y="3" width="14" height="2" fill="#ffd76a"/><rect x="4" y="5" width="16" height="4" fill="#6e2a39"/><rect x="5" y="9" width="14" height="6" fill="#b33a3e"/><rect x="7" y="15" width="10" height="3" fill="#7c2435"/><rect x="9" y="18" width="6" height="2" fill="#3d1528"/><rect x="11" y="20" width="2" height="2" fill="#1a0b17"/><rect x="7" y="6" width="10" height="2" fill="#e19a32"/><rect x="11" y="7" width="2" height="8" fill="#ffd76a"/><rect x="8" y="11" width="8" height="2" fill="#ffd76a"/><rect x="10" y="10" width="4" height="4" fill="#6f45d8"/><rect x="11" y="11" width="2" height="2" fill="#b996ff"/></svg>`;
    case "scroll":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="5" y="4" width="14" height="2" fill="#8b5429"/><rect x="4" y="6" width="16" height="13" fill="#c4773d"/><rect x="6" y="7" width="12" height="10" fill="#ffd891"/><rect x="7" y="9" width="10" height="1" fill="#8b5429"/><rect x="7" y="12" width="8" height="1" fill="#8b5429"/><rect x="7" y="15" width="7" height="1" fill="#8b5429"/><rect x="3" y="8" width="2" height="8" fill="#5a2b15"/><rect x="19" y="8" width="2" height="8" fill="#5a2b15"/><rect x="5" y="18" width="4" height="3" fill="#6b3518"/><rect x="15" y="18" width="4" height="3" fill="#6b3518"/><rect x="16" y="5" width="2" height="2" fill="#ffd76a"/></svg>`;
    case "seal":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="10" y="1" width="4" height="2" fill="#fff0a6"/><rect x="7" y="3" width="10" height="2" fill="#a96522"/><rect x="5" y="5" width="3" height="3" fill="#ffd76a"/><rect x="16" y="5" width="3" height="3" fill="#ffd76a"/><rect x="3" y="8" width="3" height="8" fill="#a96522"/><rect x="18" y="8" width="3" height="8" fill="#a96522"/><rect x="5" y="16" width="3" height="3" fill="#ffd76a"/><rect x="16" y="16" width="3" height="3" fill="#ffd76a"/><rect x="7" y="19" width="10" height="2" fill="#a96522"/><rect x="10" y="21" width="4" height="2" fill="#fff0a6"/><rect x="8" y="8" width="8" height="8" fill="#4f2388"/><rect x="10" y="10" width="4" height="4" fill="#b65cff"/><rect x="11" y="6" width="2" height="12" fill="#ffe06f"/><rect x="6" y="11" width="12" height="2" fill="#ffe06f"/></svg>`;
    case "lantern":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="9" y="2" width="6" height="2" fill="#ffd76a"/><rect x="8" y="4" width="8" height="2" fill="#8a4a22"/><rect x="6" y="7" width="12" height="10" fill="#6e2a39"/><rect x="8" y="8" width="8" height="8" fill="#ffb13d"/><rect x="10" y="9" width="4" height="6" fill="#fff0a6"/><rect x="5" y="10" width="2" height="5" fill="#3d1528"/><rect x="17" y="10" width="2" height="5" fill="#3d1528"/><rect x="7" y="17" width="10" height="2" fill="#8a4a22"/><rect x="9" y="19" width="6" height="2" fill="#4d2412"/><rect x="4" y="6" width="4" height="2" fill="#ffd76a"/><rect x="16" y="6" width="4" height="2" fill="#ffd76a"/><rect x="11" y="21" width="2" height="2" fill="#ffd76a"/></svg>`;
    case "document":
      return `<svg viewBox="0 0 24 24" width="24" height="24" shape-rendering="crispEdges"><rect x="6" y="3" width="10" height="2" fill="#ffd891"/><rect x="5" y="5" width="14" height="15" fill="#c4773d"/><rect x="7" y="6" width="10" height="12" fill="#ffd891"/><rect x="14" y="6" width="3" height="3" fill="#fff0a6"/><rect x="8" y="10" width="8" height="1" fill="#8b5429"/><rect x="8" y="13" width="6" height="1" fill="#8b5429"/><rect x="8" y="16" width="7" height="1" fill="#8b5429"/><rect x="4" y="8" width="2" height="10" fill="#5a2b15"/><rect x="18" y="8" width="2" height="10" fill="#5a2b15"/><rect x="8" y="20" width="8" height="2" fill="#6b3518"/></svg>`;
    default:
      return "";
  }
}

function renderIcon(name: string) {
  switch (name) {
    case "compass":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="6" y="1" width="4" height="1"/><rect x="4" y="2" width="8" height="1"/><rect x="3" y="3" width="2" height="1"/><rect x="11" y="3" width="2" height="1"/><rect x="2" y="4" width="2" height="2"/><rect x="12" y="4" width="2" height="2"/><rect x="1" y="6" width="1" height="4"/><rect x="14" y="6" width="1" height="4"/><rect x="2" y="10" width="2" height="2"/><rect x="12" y="10" width="2" height="2"/><rect x="3" y="12" width="2" height="1"/><rect x="11" y="12" width="2" height="1"/><rect x="4" y="13" width="8" height="1"/><rect x="6" y="14" width="4" height="1"/><rect x="7" y="4" width="2" height="2"/><rect x="7" y="10" width="2" height="2"/><rect x="5" y="7" width="2" height="2"/><rect x="9" y="7" width="2" height="2"/></svg>`;
    case "wheat":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="7" y="2" width="2" height="12"/><rect x="5" y="3" width="2" height="2"/><rect x="9" y="3" width="2" height="2"/><rect x="4" y="5" width="2" height="2"/><rect x="10" y="5" width="2" height="2"/><rect x="3" y="7" width="2" height="2"/><rect x="11" y="7" width="2" height="2"/><rect x="4" y="9" width="2" height="2"/><rect x="10" y="9" width="2" height="2"/><rect x="5" y="11" width="2" height="2"/><rect x="9" y="11" width="2" height="2"/></svg>`;
    case "chest":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="2" y="4" width="12" height="2"/><rect x="2" y="6" width="2" height="8"/><rect x="12" y="6" width="2" height="8"/><rect x="4" y="6" width="8" height="8"/><rect x="7" y="8" width="2" height="3"/><rect x="6" y="9" width="4" height="1"/><rect x="2" y="3" width="12" height="1"/></svg>`;
    case "snow":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="7" y="1" width="2" height="14"/><rect x="1" y="7" width="14" height="2"/><rect x="3" y="3" width="2" height="2"/><rect x="11" y="3" width="2" height="2"/><rect x="3" y="11" width="2" height="2"/><rect x="11" y="11" width="2" height="2"/></svg>`;
    case "swords":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="2" y="2" width="2" height="2"/><rect x="3" y="3" width="2" height="2"/><rect x="4" y="4" width="2" height="2"/><rect x="5" y="5" width="2" height="2"/><rect x="6" y="6" width="2" height="2"/><rect x="7" y="7" width="2" height="2"/><rect x="8" y="8" width="2" height="2"/><rect x="9" y="9" width="2" height="2"/><rect x="10" y="10" width="2" height="2"/><rect x="11" y="11" width="2" height="2"/><rect x="12" y="12" width="2" height="2"/><rect x="12" y="2" width="2" height="2"/><rect x="11" y="3" width="2" height="2"/><rect x="10" y="4" width="2" height="2"/><rect x="9" y="5" width="2" height="2"/><rect x="6" y="8" width="2" height="2"/><rect x="5" y="9" width="2" height="2"/><rect x="4" y="10" width="2" height="2"/><rect x="3" y="11" width="2" height="2"/><rect x="2" y="12" width="2" height="2"/></svg>`;
    case "crystal":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="7" y="1" width="2" height="2"/><rect x="5" y="3" width="6" height="1"/><rect x="4" y="4" width="2" height="2"/><rect x="10" y="4" width="2" height="2"/><rect x="3" y="6" width="2" height="3"/><rect x="11" y="6" width="2" height="3"/><rect x="4" y="9" width="2" height="2"/><rect x="10" y="9" width="2" height="2"/><rect x="5" y="11" width="6" height="1"/><rect x="6" y="12" width="4" height="1"/><rect x="7" y="13" width="2" height="1"/></svg>`;
    case "scroll":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="2" y="2" width="12" height="1"/><rect x="2" y="3" width="1" height="11"/><rect x="13" y="3" width="1" height="11"/><rect x="2" y="13" width="12" height="1"/><rect x="4" y="5" width="8" height="1"/><rect x="4" y="7" width="8" height="1"/><rect x="4" y="9" width="6" height="1"/><rect x="4" y="11" width="5" height="1"/><rect x="1" y="2" width="1" height="3"/><rect x="14" y="2" width="1" height="3"/><rect x="1" y="11" width="1" height="3"/><rect x="14" y="11" width="1" height="3"/></svg>`;
    case "skull":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="4" y="2" width="8" height="1"/><rect x="3" y="3" width="10" height="1"/><rect x="2" y="4" width="12" height="6"/><rect x="4" y="6" width="2" height="2" fill="#0a0314"/><rect x="10" y="6" width="2" height="2" fill="#0a0314"/><rect x="7" y="8" width="2" height="2" fill="#0a0314"/><rect x="3" y="10" width="2" height="2"/><rect x="6" y="10" width="1" height="2"/><rect x="8" y="10" width="1" height="2"/><rect x="11" y="10" width="2" height="2"/><rect x="4" y="12" width="1" height="1"/><rect x="11" y="12" width="1" height="1"/></svg>`;
    case "eye":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="4" y="4" width="8" height="1"/><rect x="3" y="5" width="10" height="1"/><rect x="2" y="6" width="12" height="4"/><rect x="3" y="10" width="10" height="1"/><rect x="4" y="11" width="8" height="1"/><rect x="6" y="6" width="4" height="4" fill="#0a0314"/><rect x="7" y="7" width="2" height="2"/></svg>`;
    case "claw":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="2" y="1" width="2" height="2"/><rect x="3" y="3" width="2" height="2"/><rect x="4" y="5" width="2" height="2"/><rect x="5" y="7" width="2" height="2"/><rect x="6" y="9" width="2" height="2"/><rect x="7" y="11" width="2" height="2"/><rect x="8" y="13" width="2" height="2"/><rect x="7" y="1" width="2" height="2"/><rect x="7" y="3" width="2" height="2"/><rect x="7" y="5" width="2" height="2"/><rect x="7" y="7" width="2" height="2"/><rect x="7" y="9" width="2" height="2"/><rect x="12" y="1" width="2" height="2"/><rect x="11" y="3" width="2" height="2"/><rect x="10" y="5" width="2" height="2"/><rect x="9" y="7" width="2" height="2"/><rect x="8" y="9" width="2" height="2"/></svg>`;
    case "gem":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="5" y="3" width="6" height="1"/><rect x="3" y="4" width="2" height="2"/><rect x="5" y="4" width="6" height="2"/><rect x="11" y="4" width="2" height="2"/><rect x="2" y="6" width="12" height="1"/><rect x="3" y="7" width="2" height="1"/><rect x="5" y="7" width="6" height="1"/><rect x="11" y="7" width="2" height="1"/><rect x="4" y="8" width="8" height="1"/><rect x="5" y="9" width="6" height="1"/><rect x="6" y="10" width="4" height="1"/><rect x="7" y="11" width="2" height="1"/><rect x="7" y="12" width="2" height="1"/></svg>`;
    case "shield":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="4" y="2" width="8" height="1"/><rect x="3" y="3" width="10" height="1"/><rect x="2" y="4" width="12" height="6"/><rect x="3" y="10" width="10" height="1"/><rect x="4" y="11" width="8" height="1"/><rect x="5" y="12" width="6" height="1"/><rect x="6" y="13" width="4" height="1"/><rect x="7" y="14" width="2" height="1"/><rect x="7" y="5" width="2" height="5" fill="#0a0314"/><rect x="5" y="7" width="6" height="1" fill="#0a0314"/></svg>`;
    case "pickaxe":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="3" y="3" width="8" height="2"/><rect x="2" y="4" width="2" height="2"/><rect x="10" y="4" width="3" height="2"/><rect x="8" y="5" width="2" height="2"/><rect x="7" y="7" width="2" height="2"/><rect x="6" y="9" width="2" height="2"/><rect x="5" y="11" width="2" height="3"/></svg>`;
    case "hammer":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="3" y="3" width="7" height="3"/><rect x="10" y="4" width="2" height="2"/><rect x="7" y="6" width="2" height="2"/><rect x="8" y="8" width="2" height="2"/><rect x="9" y="10" width="2" height="2"/><rect x="10" y="12" width="2" height="2"/></svg>`;
    case "potion":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="6" y="2" width="4" height="1"/><rect x="7" y="3" width="2" height="3"/><rect x="5" y="6" width="6" height="1"/><rect x="4" y="7" width="8" height="5"/><rect x="5" y="12" width="6" height="1"/><rect x="6" y="8" width="4" height="3" fill="#0a0314"/></svg>`;
    case "flag":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="4" y="2" width="2" height="12"/><rect x="6" y="3" width="7" height="5"/><rect x="11" y="8" width="2" height="2"/><rect x="3" y="14" width="5" height="1"/></svg>`;
    case "house":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="7" y="2" width="2" height="1"/><rect x="5" y="3" width="6" height="1"/><rect x="4" y="4" width="8" height="2"/><rect x="3" y="6" width="10" height="1"/><rect x="4" y="7" width="8" height="7"/><rect x="7" y="10" width="2" height="4" fill="#0a0314"/><rect x="5" y="8" width="2" height="2" fill="#0a0314"/></svg>`;
    case "star":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="7" y="2" width="2" height="3"/><rect x="5" y="5" width="6" height="2"/><rect x="2" y="7" width="12" height="2"/><rect x="4" y="9" width="8" height="2"/><rect x="5" y="11" width="2" height="2"/><rect x="9" y="11" width="2" height="2"/><rect x="4" y="13" width="2" height="1"/><rect x="10" y="13" width="2" height="1"/></svg>`;
    case "trophy":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="4" y="2" width="8" height="2"/><rect x="3" y="4" width="10" height="5"/><rect x="2" y="4" width="1" height="3"/><rect x="13" y="4" width="1" height="3"/><rect x="6" y="9" width="4" height="2"/><rect x="7" y="11" width="2" height="2"/><rect x="5" y="13" width="6" height="1"/></svg>`;
    case "lantern":
      return `<svg viewBox="0 0 16 16" width="20" height="20" shape-rendering="crispEdges"><rect x="6" y="2" width="4" height="1"/><rect x="5" y="3" width="6" height="1"/><rect x="4" y="5" width="8" height="7"/><rect x="5" y="4" width="6" height="1"/><rect x="5" y="12" width="6" height="1"/><rect x="7" y="6" width="2" height="5" fill="#0a0314"/><rect x="6" y="13" width="4" height="1"/></svg>`;
    default:
      return "";
  }
}
