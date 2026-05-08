import { Application, Container } from "pixi.js";
import { gsap } from "gsap";

import { PixelFragments } from "./PixelFragments";
import { PixelWorld } from "./PixelWorld";
import { TransitionPass } from "./TransitionPass";
import type { RouteName } from "../ui/types";

interface TransitionOptions {
  fromCanvas: HTMLCanvasElement;
  toCanvas: HTMLCanvasElement;
  rect: DOMRect;
  direction: number;
  impactPoint?: ClientPoint;
  onImpact?: () => void;
  reducedMotion: boolean;
}

type RendererPreference = "webgl" | "webgpu";

interface ClientPoint {
  x: number;
  y: number;
}

export class PixiStage {
  private readonly app = new Application();
  private readonly rootLayer = new Container();
  private readonly world = new PixelWorld();
  private readonly fragments = new PixelFragments();
  private readonly transitionPass = new TransitionPass();
  private readonly sceneTransitionPass = new TransitionPass();
  private rendererPreference: RendererPreference = "webgl";

  constructor(private readonly mount: HTMLElement) {}

  async init() {
    const preferences = this.getRendererPreferences();
    let lastError: unknown;

    for (const preference of preferences) {
      try {
        await this.app.init({
          resizeTo: window,
          backgroundAlpha: 0,
          antialias: false,
          autoDensity: true,
          resolution: Math.min(window.devicePixelRatio || 1, 2),
          preference,
          powerPreference: "high-performance",
        });

        this.rendererPreference = preference;
        break;
      } catch (error) {
        lastError = error;
      }
    }

    if (!this.app.canvas) {
      throw lastError instanceof Error
        ? lastError
        : new Error("PixiJS renderer could not initialize.");
    }

    this.app.canvas.className = "pixi-canvas";
    this.mount.prepend(this.app.canvas);
    document.documentElement.dataset.renderer = this.rendererPreference;

    this.app.stage.sortableChildren = true;
    this.rootLayer.sortableChildren = true;
    this.app.stage.addChild(this.rootLayer);

    await this.world.init();

    this.rootLayer.addChild(this.world.container);
    this.rootLayer.addChild(this.sceneTransitionPass.mesh);
    this.rootLayer.addChild(this.fragments.container);
    this.rootLayer.addChild(this.transitionPass.mesh);
    this.sceneTransitionPass.mesh.zIndex = 2;

    this.world.resize(this.app.screen.width, this.app.screen.height);

    this.app.ticker.add((ticker) => {
      const deltaMS = ticker.deltaMS;
      this.world.update(deltaMS);
      this.fragments.update(deltaMS);
      this.transitionPass.update(deltaMS);
      this.sceneTransitionPass.update(deltaMS);
    });

    window.addEventListener("resize", () => {
      this.world.resize(this.app.screen.width, this.app.screen.height);
    });
  }

  async playPageTransition(options: TransitionOptions) {
    this.transitionPass.prepare(
      options.fromCanvas,
      options.toCanvas,
      options.rect,
      options.direction,
      options.impactPoint,
    );

    this.fragments.burst(options.rect, options.direction);

    await this.transitionPass.play(options.reducedMotion);
    this.transitionPass.hide();
  }

  async playSpellReveal(options: TransitionOptions & { impactPoint: ClientPoint }) {
    let revealPromise: Promise<unknown> = Promise.resolve();

    await this.world.castSpell({
      impactPoint: options.impactPoint,
      reducedMotion: options.reducedMotion,
      onImpact: () => {
        options.onImpact?.();
        this.shake(options.reducedMotion);

        const { fromTexture, toTexture } = this.world.createRevealTextures(
          this.app.renderer,
        );
        this.world.setRevealMode(true);

        this.sceneTransitionPass.prepareTextures(
          fromTexture,
          toTexture,
          options.rect,
          options.direction,
          options.impactPoint,
        );
        this.transitionPass.prepare(
          options.fromCanvas,
          options.toCanvas,
          options.rect,
          options.direction,
          options.impactPoint,
        );
        this.fragments.burstAt(options.impactPoint, options.rect, options.direction);

        revealPromise = Promise.all([
          this.sceneTransitionPass.play(options.reducedMotion),
          this.transitionPass.play(options.reducedMotion),
        ]);
      },
    });

    await revealPromise;
    this.sceneTransitionPass.hide();
    this.transitionPass.hide();
    this.world.setRevealMode(false);
  }

  setRoute(route: RouteName) {
    this.world.setRoute(route);
    gsap.to(this.rootLayer, {
      duration: 0.6,
      alpha: route === "docs" ? 0.95 : 1,
      ease: "power2.out",
      overwrite: "auto",
    });
  }

  setSceneRect(rect: DOMRect) {
    this.world.setSceneRect(rect);
  }

  private shake(reducedMotion: boolean) {
    if (reducedMotion) {
      return;
    }

    gsap
      .timeline()
      .to(this.rootLayer, { x: -4, y: 2, duration: 0.05, ease: "none" })
      .to(this.rootLayer, { x: 4, y: -3, duration: 0.06, ease: "none" })
      .to(this.rootLayer, { x: -2, y: 1, duration: 0.06, ease: "none" })
      .to(this.rootLayer, { x: 0, y: 0, duration: 0.1, ease: "power2.out" });
  }

  private getRendererPreferences(): RendererPreference[] {
    const queryPreference = new URLSearchParams(window.location.search).get(
      "renderer",
    );

    if (queryPreference === "webgpu") {
      return ["webgpu", "webgl"];
    }

    return ["webgl", "webgpu"];
  }
}
