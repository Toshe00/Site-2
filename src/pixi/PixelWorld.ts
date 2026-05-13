import { Assets, Container, Sprite, Texture } from "pixi.js";

import type { RouteName } from "../ui/types";

const assetPath = (path: string) => `${import.meta.env.BASE_URL}${path}`;
const HERO_BACKGROUND = assetPath("assets/hero-background-v2.png");
const DOCS_BACKGROUND = assetPath("assets/second-back.png");

export class PixelWorld {
  readonly container = new Container();

  private readonly docsScene = new Container();
  private readonly heroScene = new Container();

  private backgroundTexture: Texture | null = null;
  private docsBackgroundTexture: Texture | null = null;
  private heroBackground: Sprite | null = null;
  private docsBackground: Sprite | null = null;
  private sceneRect = new DOMRect(0, 0, 1, 1);
  private route: RouteName = "hero";

  constructor() {
    this.container.zIndex = 0;
    this.container.sortableChildren = true;
    this.docsScene.zIndex = 0;
    this.heroScene.zIndex = 1;
    this.container.addChild(this.docsScene, this.heroScene);
  }

  async init() {
    const [backgroundTexture, docsBackgroundTexture] = await Promise.all([
      Assets.load<Texture>(HERO_BACKGROUND),
      Assets.load<Texture>(DOCS_BACKGROUND),
    ]);

    this.backgroundTexture = backgroundTexture;
    this.docsBackgroundTexture = docsBackgroundTexture;
    backgroundTexture.source.scaleMode = "nearest";
    docsBackgroundTexture.source.scaleMode = "nearest";

    this.docsBackground = new Sprite(docsBackgroundTexture);
    this.docsScene.addChild(this.docsBackground);

    this.heroBackground = new Sprite(backgroundTexture);
    this.heroScene.addChild(this.heroBackground);

    this.layout();
    this.setRoute(this.route);
  }

  resize(_width: number, _height: number) {
    this.layout();
  }

  setSceneRect(rect: DOMRect) {
    this.sceneRect = rect;
    this.layout();
  }

  setRoute(route: RouteName) {
    this.route = route;
    this.heroScene.visible = route === "hero";
    this.docsScene.visible = route === "docs";
  }

  update(_deltaMS: number) {
    // Static scene — no per-frame work needed.
  }

  private layout() {
    if (!this.backgroundTexture || !this.docsBackgroundTexture) {
      return;
    }

    const rect = this.sceneRect;
    this.layoutCoverSprite(this.heroBackground, rect, this.backgroundTexture);
    this.layoutCoverSprite(this.docsBackground, rect, this.docsBackgroundTexture);
  }

  private layoutCoverSprite(
    sprite: Sprite | null,
    rect: DOMRect,
    texture: Texture,
  ) {
    if (!sprite) {
      return;
    }

    const scale = Math.max(
      rect.width / texture.width,
      rect.height / texture.height,
    );
    const width = texture.width * scale;
    const height = texture.height * scale;

    sprite.position.set(
      rect.left + (rect.width - width) / 2,
      rect.top + (rect.height - height) / 2,
    );
    sprite.setSize(width, height);
    sprite.roundPixels = true;
  }
}
