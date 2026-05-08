import {
  Assets,
  Container,
  Graphics,
  Point,
  Rectangle,
  Sprite,
  Texture,
} from "pixi.js";
import { gsap } from "gsap";

import type { RouteName } from "../ui/types";
import type { Renderer } from "pixi.js";

interface ClientPoint {
  x: number;
  y: number;
}

interface CastOptions {
  impactPoint: ClientPoint;
  onImpact: () => void;
  reducedMotion: boolean;
}

interface MagicParticle {
  age: number;
  life: number;
  node: Graphics;
  vx: number;
  vy: number;
}

const assetPath = (path: string) => `${import.meta.env.BASE_URL}${path}`;
const HERO_BACKGROUND = assetPath("assets/hero-background.png");
const DOCS_BACKGROUND = assetPath("assets/second-back.png");
const MAGE_BODY = assetPath("assets/mage-body.png");
const MAGE_ARM_STAFF = assetPath("assets/mage-arm-staff.png");
const MAGE_ATTACK_TIME_SCALE = 2;
const MAGE_SOURCE_WIDTH = 532;
const MAGE_SOURCE_HEIGHT = 688;
const ARM_CROP_X = 4;
const ARM_CROP_Y = 94;
const SHOULDER_IMAGE = { x: 153, y: 408 };
const STAFF_TIP_IMAGE = { x: 50, y: 123 };

export class PixelWorld {
  readonly container = new Container();

  private readonly docsScene = new Container();
  private readonly heroScene = new Container();
  private readonly heroShade = new Graphics();
  private readonly docsOverlay = new Graphics();
  private readonly magicLayer = new Container();
  private readonly flashLayer = new Graphics();
  private readonly mageLayer = new Container();
  private readonly bodyContainer = new Container();
  private readonly armContainer = new Container();
  private readonly staffContainer = new Container();
  private readonly mageGlow = new Graphics();
  private readonly staffMotion = new Graphics();
  private readonly castState = { charge: 0, jitter: 0 };
  private readonly particles: MagicParticle[] = [];

  private backgroundTexture: Texture | null = null;
  private docsBackgroundTexture: Texture | null = null;
  private mageTexture: Texture | null = null;
  private heroBackground: Sprite | null = null;
  private docsBackground: Sprite | null = null;
  private bodySprite: Sprite | null = null;
  private armStaffSprite: Sprite | null = null;
  private mageHome = { x: 0, y: 0, scale: 1 };
  private sceneRect = new DOMRect(0, 0, 1, 1);
  private route: RouteName = "hero";
  private isCasting = false;
  private time = 0;
  private lastChargeSpark = 0;

  constructor() {
    this.container.zIndex = 0;
    this.container.sortableChildren = true;
    this.docsScene.zIndex = 0;
    this.heroScene.zIndex = 1;
    this.magicLayer.zIndex = 3;
    this.flashLayer.zIndex = 4;
    this.flashLayer.blendMode = "add";
    this.mageGlow.blendMode = "add";
    this.staffMotion.blendMode = "add";
    this.staffMotion.alpha = 0;
    this.mageLayer.zIndex = 3;
    this.mageLayer.sortableChildren = true;
    this.bodyContainer.zIndex = 0;
    this.armContainer.zIndex = 1;
    this.mageGlow.zIndex = 2;

    this.heroScene.addChild(this.heroShade, this.mageLayer);
    this.container.addChild(
      this.docsScene,
      this.heroScene,
      this.magicLayer,
      this.flashLayer,
    );
  }

  async init() {
    const [backgroundTexture, docsBackgroundTexture, mageTexture, armStaffTexture] =
      await Promise.all([
        Assets.load<Texture>(HERO_BACKGROUND),
        Assets.load<Texture>(DOCS_BACKGROUND),
        Assets.load<Texture>(MAGE_BODY),
        Assets.load<Texture>(MAGE_ARM_STAFF),
      ]);

    this.backgroundTexture = backgroundTexture;
    this.docsBackgroundTexture = docsBackgroundTexture;
    this.mageTexture = mageTexture;
    backgroundTexture.source.scaleMode = "nearest";
    docsBackgroundTexture.source.scaleMode = "nearest";
    mageTexture.source.scaleMode = "nearest";
    armStaffTexture.source.scaleMode = "nearest";

    this.docsBackground = new Sprite(docsBackgroundTexture);
    this.docsBackground.alpha = 1;
    this.docsScene.addChild(this.docsBackground, this.docsOverlay);

    this.heroBackground = new Sprite(backgroundTexture);
    this.heroScene.addChildAt(this.heroBackground, 0);

    this.bodySprite = new Sprite(mageTexture);
    this.bodySprite.anchor.set(0.5, 1);
    this.bodySprite.roundPixels = true;

    this.armStaffSprite = new Sprite(armStaffTexture);
    this.armStaffSprite.roundPixels = true;

    this.bodyContainer.addChild(this.bodySprite);
    this.staffContainer.addChild(this.armStaffSprite, this.staffMotion);
    this.armContainer.addChild(this.staffContainer);
    this.mageLayer.addChild(
      this.bodyContainer,
      this.armContainer,
      this.mageGlow,
    );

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
    this.magicLayer.visible = route === "hero";
  }

  setRevealMode(isRevealing: boolean) {
    this.heroScene.visible = !isRevealing && this.route === "hero";
    this.docsScene.visible = !isRevealing && this.route === "docs";
  }

  update(deltaMS: number) {
    this.time += deltaMS / 1000;
    this.drawMageGlow();
    this.spawnChargingParticles();
    this.updateParticles(deltaMS / 1000);
  }

  async castSpell(options: CastOptions) {
    if (this.isCasting || !this.bodySprite || !this.armStaffSprite) {
      return;
    }

    this.isCasting = true;

    const currentTip = this.getStaffTipGlobal();
    const impact = this.clampToScene(options.impactPoint);
    const reduced = options.reducedMotion;
    const travelDuration = reduced ? 0.28 : gsap.utils.clamp(
      0.42,
      0.72,
      distance(currentTip, impact) / 1450,
    );

    await this.playMageWindup(impact, reduced);
    const start = this.getStaffTipGlobal();
    this.playReleaseFlash(start, reduced);
    await this.launchProjectile(start, impact, travelDuration);

    options.onImpact();
    this.playImpactFlash(impact, reduced);

    await wait(reduced ? 0.42 : 1.25);
    this.isCasting = false;
  }

  createRevealTextures(renderer: Renderer) {
    this.heroScene.visible = true;
    this.docsScene.visible = false;
    const frame = new Rectangle(
      this.sceneRect.left,
      this.sceneRect.top,
      this.sceneRect.width,
      this.sceneRect.height,
    );
    const fromTexture = renderer.generateTexture({
      target: this.heroScene,
      frame,
      resolution: 1,
      clearColor: [0, 0, 0, 0],
      textureSourceOptions: { scaleMode: "nearest" },
    });

    this.heroScene.visible = false;
    this.docsScene.visible = true;
    const toTexture = renderer.generateTexture({
      target: this.docsScene,
      frame,
      resolution: 1,
      clearColor: [0, 0, 0, 0],
      textureSourceOptions: { scaleMode: "nearest" },
    });

    this.setRoute(this.route);

    fromTexture.source.scaleMode = "nearest";
    toTexture.source.scaleMode = "nearest";

    return { fromTexture, toTexture };
  }

  private layout() {
    if (!this.backgroundTexture || !this.docsBackgroundTexture || !this.mageTexture) {
      return;
    }

    const rect = this.sceneRect;
    this.layoutCoverSprite(this.heroBackground, rect, this.backgroundTexture);
    this.layoutCoverSprite(this.docsBackground, rect, this.docsBackgroundTexture);
    this.drawHeroShade();
    this.drawDocsScene();

    const mageHeight = Math.round(
      rect.height * (rect.width < 560 ? 0.28 : 0.38),
    );
    const scale = mageHeight / this.mageTexture.height;
    const mageX = rect.left + rect.width * (rect.width < 700 ? 0.73 : 0.7);
    const mageY = rect.top + rect.height * (rect.width < 700 ? 0.72 : 0.86);

    this.mageHome = { x: mageX, y: mageY, scale };
    this.mageLayer.position.set(mageX, mageY);
    this.mageLayer.scale.set(scale);
    this.mageLayer.rotation = 0;
    this.layoutMageParts();
    this.drawMageGlow();
  }

  private layoutMageParts() {
    if (!this.bodySprite || !this.armStaffSprite) {
      return;
    }

    const shoulder = this.getShoulderLocal();

    this.bodySprite.position.set(0, 0);
    this.armStaffSprite.position.set(
      ARM_CROP_X - SHOULDER_IMAGE.x,
      ARM_CROP_Y - SHOULDER_IMAGE.y,
    );

    if (!this.isCasting) {
      this.resetMagePose();
    } else {
      this.armContainer.position.set(shoulder.x, shoulder.y);
    }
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

  private drawHeroShade() {
    const rect = this.sceneRect;
    const g = this.heroShade;

    g.clear();
    g.rect(rect.left, rect.top, rect.width, rect.height).fill({
      color: 0x050713,
      alpha: 0.3,
    });
    g.rect(rect.left, rect.top, rect.width * 0.58, rect.height).fill({
      color: 0x030511,
      alpha: 0.42,
    });
  }

  private drawDocsScene() {
    this.docsOverlay.clear();
  }

  private drawMageGlow() {
    if (!this.mageTexture) {
      return;
    }

    const g = this.mageGlow;
    const pulse = 0.5 + Math.sin(this.time * 5.2) * 0.5;
    const charge = this.castState.charge;
    const jitterSeed = Math.floor(this.time * 60);
    const jitterX = (pseudoRandom(jitterSeed + 3) - 0.5) * this.castState.jitter * 5;
    const jitterY = (pseudoRandom(jitterSeed + 7) - 0.5) * this.castState.jitter * 5;
    const tip = this.getStaffTipLocal();
    const x = tip.x + jitterX;
    const y = tip.y + jitterY;

    g.clear();
    g.circle(x, y, 34 + pulse * 8 + charge * 24).fill({
      color: 0x2bdfff,
      alpha: 0.15 + pulse * 0.08 + charge * 0.12,
    });
    g.circle(x, y, 13 + pulse * 4 + charge * 7).fill({
      color: 0xc5fbff,
      alpha: 0.4 + charge * 0.28,
    });

    if (charge > 0.04) {
      g.circle(x, y, 42 + charge * 26 + pulse * 8).stroke({
        color: 0x62efff,
        width: 2 + charge * 2,
        alpha: charge * 0.32,
      });
      g.circle(x, y, 23 + charge * 14).stroke({
        color: 0xffffff,
        width: 1,
        alpha: charge * 0.28,
      });
    }
  }

  private playMageWindup(impact: ClientPoint, reducedMotion: boolean) {
    const tip = this.getStaffTipGlobal();
    const toRight = impact.x > tip.x;
    const shoulder = this.getShoulderLocal();
    const baseX = this.mageHome.x;
    const baseY = this.mageHome.y;
    const baseScale = this.mageHome.scale;
    const windupRotation = toRight ? -0.35 : 0.28;
    const strikeRotation = toRight ? 0.54 : -0.46;
    const bodyBack = toRight ? -0.055 : 0.055;
    const bodyForward = toRight ? 0.095 : -0.095;
    const recoilX = toRight ? -12 : 12;
    const lungeX = toRight ? 11 : -11;
    const attackTimeScale = reducedMotion ? 1 : MAGE_ATTACK_TIME_SCALE;
    const prepDuration = (reducedMotion ? 0.1 : 0.22) * attackTimeScale;
    const swingDuration = (reducedMotion ? 0.08 : 0.14) * attackTimeScale;
    const staffMotionFadeDuration =
      (reducedMotion ? 0.08 : 0.18) * attackTimeScale;
    const recoilDuration = (reducedMotion ? 0.08 : 0.13) * attackTimeScale;
    const limbReturnDuration = (reducedMotion ? 0.12 : 0.24) * attackTimeScale;
    const bodyReturnDuration = (reducedMotion ? 0.12 : 0.22) * attackTimeScale;
    const settleDuration = (reducedMotion ? 0.12 : 0.24) * attackTimeScale;
    const chargeFadeDuration = (reducedMotion ? 0.1 : 0.2) * attackTimeScale;
    const releaseAt = prepDuration + swingDuration * 0.76;

    gsap.killTweensOf([
      this.mageLayer,
      this.mageLayer.scale,
      this.bodyContainer,
      this.bodyContainer.scale,
      this.armContainer,
      this.staffContainer,
      this.castState,
      this.staffMotion,
    ]);
    this.resetMagePose(baseX, baseY, baseScale);

    return new Promise<void>((resolve) => {
      let released = false;
      const release = () => {
        if (released) {
          return;
        }

        released = true;
        this.drawStaffMotion(toRight);
        this.spawnChargeBurst(reducedMotion ? 8 : 18);
        this.playCastShake(reducedMotion);
        resolve();
      };

      gsap
        .timeline({
          defaults: { ease: "power2.out" },
          onComplete: () => {
            this.castState.charge = 0;
            this.castState.jitter = 0;
            this.staffMotion.clear();
            this.staffMotion.alpha = 0;
            this.resetMagePose(baseX, baseY, baseScale);
          },
        })
        .to(this.mageLayer, {
          x: baseX + recoilX,
          y: baseY + 2,
          rotation: bodyBack * 0.32,
          duration: prepDuration,
          ease: "power2.out",
        }, 0)
        .to(this.mageLayer, {
          x: baseX + lungeX,
          y: baseY - 4,
          rotation: bodyForward * 0.28,
          duration: swingDuration,
          ease: "expo.out",
        }, prepDuration)
        .to(
          this.mageLayer.scale,
          {
            x: baseScale * 0.97,
            y: baseScale * 1.035,
            duration: prepDuration,
            ease: "power2.out",
          },
          0,
        )
        .to(this.mageLayer.scale, {
          x: baseScale * 1.045,
          y: baseScale * 0.965,
          duration: swingDuration,
          ease: "expo.out",
        }, prepDuration)
        .to(this.bodyContainer, {
          rotation: bodyBack,
          duration: prepDuration,
        }, 0)
        .to(this.bodyContainer, {
          rotation: bodyForward,
          duration: swingDuration,
          ease: "expo.out",
        }, prepDuration)
        .to(this.bodyContainer.scale, {
          x: 0.985,
          y: 1.035,
          duration: prepDuration,
        }, 0)
        .to(this.bodyContainer.scale, {
          x: 1.035,
          y: 0.98,
          duration: swingDuration,
          ease: "expo.out",
        }, prepDuration)
        .to(this.armContainer, {
          x: shoulder.x + (toRight ? -8 : 8),
          y: shoulder.y + 5,
          rotation: windupRotation,
          duration: prepDuration,
          ease: "power2.out",
        }, 0)
        .to(this.staffContainer, {
          rotation: windupRotation * 1.25,
          duration: prepDuration,
          ease: "power2.out",
        }, 0)
        .to(this.armContainer, {
          x: shoulder.x + (toRight ? 13 : -13),
          y: shoulder.y - 7,
          rotation: strikeRotation * 0.82,
          duration: swingDuration,
          ease: "expo.out",
        }, prepDuration)
        .to(this.staffContainer, {
          rotation: strikeRotation,
          duration: swingDuration,
          ease: "expo.out",
        }, prepDuration)
        .to(this.castState, {
          charge: 1,
          jitter: 1,
          duration: prepDuration * 0.92,
          ease: "sine.out",
        }, 0)
        .add(() => this.spawnChargeBurst(reducedMotion ? 4 : 8), prepDuration * 0.52)
        .to(this.castState, {
          charge: 1.48,
          jitter: 0.35,
          duration: swingDuration,
          ease: "expo.out",
        }, prepDuration)
        .add(release, releaseAt)
        .to(this.staffMotion, {
          alpha: 0,
          duration: staffMotionFadeDuration,
          ease: "power2.out",
        }, releaseAt + 0.02)
        .to(this.mageLayer, {
          x: baseX - lungeX * 0.46,
          y: baseY + 3,
          rotation: -bodyForward * 0.18,
          duration: recoilDuration,
          ease: "power2.out",
        }, prepDuration + swingDuration)
        .to(this.mageLayer.scale, {
          x: baseScale * 0.99,
          y: baseScale * 1.012,
          duration: recoilDuration,
          ease: "power2.out",
        }, prepDuration + swingDuration)
        .to(this.armContainer, {
          x: shoulder.x,
          y: shoulder.y,
          rotation: 0,
          duration: limbReturnDuration,
          ease: "back.out(2.4)",
        }, prepDuration + swingDuration + 0.03)
        .to(this.staffContainer, {
          rotation: 0,
          duration: limbReturnDuration,
          ease: "back.out(2.4)",
        }, prepDuration + swingDuration + 0.03)
        .to(this.bodyContainer, {
          rotation: 0,
          duration: bodyReturnDuration,
          ease: "back.out(2)",
        }, prepDuration + swingDuration + 0.05)
        .to(this.bodyContainer.scale, {
          x: 1,
          y: 1,
          duration: bodyReturnDuration,
          ease: "back.out(1.8)",
        }, prepDuration + swingDuration + 0.05)
        .to(this.mageLayer, {
          x: baseX,
          y: baseY,
          rotation: 0,
          duration: settleDuration,
          ease: "back.out(2)",
        }, prepDuration + swingDuration + 0.08)
        .to(this.mageLayer.scale, {
          x: baseScale,
          y: baseScale,
          duration: settleDuration,
          ease: "back.out(1.8)",
        }, prepDuration + swingDuration + 0.08)
        .to(this.castState, {
          charge: 0,
          jitter: 0,
          duration: chargeFadeDuration,
          ease: "power2.out",
        }, releaseAt + 0.04);
    });
  }

  private resetMagePose(
    x = this.mageHome.x,
    y = this.mageHome.y,
    scale = this.mageHome.scale,
  ) {
    const shoulder = this.getShoulderLocal();

    this.mageLayer.position.set(x, y);
    this.mageLayer.scale.set(scale);
    this.mageLayer.rotation = 0;
    this.bodyContainer.position.set(0, 0);
    this.bodyContainer.scale.set(1);
    this.bodyContainer.rotation = 0;
    this.armContainer.position.set(shoulder.x, shoulder.y);
    this.armContainer.scale.set(1);
    this.armContainer.rotation = 0;
    this.staffContainer.position.set(0, 0);
    this.staffContainer.scale.set(1);
    this.staffContainer.rotation = 0;
  }

  private launchProjectile(
    start: ClientPoint,
    end: ClientPoint,
    duration: number,
  ) {
    const orb = new Graphics();
    const trail = new Graphics();
    const state = { x: start.x, y: start.y, pulse: 0 };
    const points: ClientPoint[] = [];

    orb.blendMode = "add";
    trail.blendMode = "add";
    this.magicLayer.addChild(trail, orb);

    return new Promise<void>((resolve) => {
      gsap.to(state, {
        x: end.x,
        y: end.y,
        pulse: Math.PI * 8,
        duration,
        ease: "power2.in",
        onUpdate: () => {
          points.push({ x: state.x, y: state.y });
          points.splice(0, Math.max(0, points.length - 18));
          this.drawProjectile(orb, trail, points, state);

          if (points.length % 2 === 0) {
            this.spawnSpark(state.x, state.y, 0.36);
          }
        },
        onComplete: () => {
          orb.destroy();
          trail.destroy();
          resolve();
        },
      });
    });
  }

  private drawProjectile(
    orb: Graphics,
    trail: Graphics,
    points: ClientPoint[],
    state: { x: number; y: number; pulse: number },
  ) {
    const radius = 8 + Math.sin(state.pulse) * 2;

    trail.clear();
    for (let i = 1; i < points.length; i += 1) {
      const previous = points[i - 1];
      const current = points[i];
      const alpha = i / points.length;
      trail.moveTo(previous.x, previous.y)
        .lineTo(current.x, current.y)
        .stroke({
          color: i % 2 ? 0x7df5ff : 0x1aa8ff,
          width: 2 + alpha * 7,
          alpha: alpha * 0.24,
        });
    }

    orb.clear();
    orb.circle(state.x, state.y, radius * 3).fill({
      color: 0x19caff,
      alpha: 0.18,
    });
    orb.circle(state.x, state.y, radius).fill({
      color: 0xbbfbff,
      alpha: 0.95,
    });
    orb.rect(state.x - 3, state.y - radius - 8, 6, 6).fill(0xffffff);
    orb.rect(state.x + radius + 4, state.y + 2, 5, 5).fill(0x3ee6ff);
  }

  private playImpactFlash(point: ClientPoint, reducedMotion: boolean) {
    const flash = this.flashLayer;
    const maxRadius = Math.max(this.sceneRect.width, this.sceneRect.height) * 0.22;

    this.spawnImpactParticles(point);

    gsap.fromTo(
      { radius: 8, alpha: 1 },
      { radius: 8, alpha: 1 },
      {
        radius: maxRadius,
        alpha: 0,
        duration: reducedMotion ? 0.42 : 1.05,
        ease: "power2.out",
        onUpdate() {
          const target = this.targets()[0] as { radius: number; alpha: number };
          flash.clear();
          flash.circle(point.x, point.y, target.radius).stroke({
            color: 0x89f7ff,
            width: 5,
            alpha: target.alpha * 0.42,
          });
          flash.circle(point.x, point.y, target.radius * 0.22).fill({
            color: 0xdefdff,
            alpha: target.alpha * 0.22,
          });
        },
        onComplete: () => flash.clear(),
      },
    );
  }

  private playReleaseFlash(point: ClientPoint, reducedMotion: boolean) {
    const flash = this.flashLayer;

    this.spawnChargeBurst(reducedMotion ? 6 : 12);

    gsap.fromTo(
      { radius: 4, alpha: 1 },
      { radius: 4, alpha: 1 },
      {
        radius: reducedMotion ? 38 : 76,
        alpha: 0,
        duration: reducedMotion ? 0.16 : 0.26,
        ease: "expo.out",
        onUpdate() {
          const target = this.targets()[0] as { radius: number; alpha: number };
          flash.clear();
          flash.circle(point.x, point.y, target.radius).stroke({
            color: 0x8af8ff,
            width: 5,
            alpha: target.alpha * 0.58,
          });
          flash.circle(point.x, point.y, target.radius * 0.2).fill({
            color: 0xecffff,
            alpha: target.alpha * 0.5,
          });
        },
        onComplete: () => flash.clear(),
      },
    );
  }

  private playCastShake(reducedMotion: boolean) {
    if (reducedMotion) {
      return;
    }

    const baseX = this.container.x;
    const baseY = this.container.y;

    gsap.timeline()
      .to(this.container, {
        x: baseX + 3,
        y: baseY - 2,
        duration: 0.035,
        ease: "power2.out",
      })
      .to(this.container, {
        x: baseX - 2,
        y: baseY + 1,
        duration: 0.04,
        ease: "power2.out",
      })
      .to(this.container, {
        x: baseX,
        y: baseY,
        duration: 0.07,
        ease: "power2.out",
      });
  }

  private drawStaffMotion(toRight: boolean) {
    const g = this.staffMotion;
    const tip = this.getStaffTipStaffLocal();
    const direction = toRight ? 1 : -1;

    g.clear();
    g.alpha = 1;

    for (let i = 0; i < 5; i += 1) {
      const drift = i * 11;
      g.moveTo(tip.x - direction * (58 + drift), tip.y + 8 + drift * 0.22)
        .lineTo(tip.x + direction * (20 + drift * 0.4), tip.y + 46 + drift)
        .stroke({
          color: i % 2 ? 0x55dfff : 0xffffff,
          width: 2 + i,
          alpha: 0.18 + i * 0.045,
        });
    }

    g.moveTo(tip.x - direction * 24, tip.y - 8)
      .lineTo(tip.x + direction * 78, tip.y + 58)
      .stroke({ color: 0x19caff, width: 10, alpha: 0.14 });
  }

  private spawnChargingParticles() {
    if (this.castState.charge <= 0.08 || this.time - this.lastChargeSpark < 0.045) {
      return;
    }

    this.lastChargeSpark = this.time;
    const count = this.castState.charge > 0.9 ? 2 : 1;

    for (let i = 0; i < count; i += 1) {
      const seed = this.time * 1000 + i * 17 + this.particles.length;
      const tip = this.getStaffTipGlobal();
      const angle = pseudoRandom(seed) * Math.PI * 2;
      const radius = 10 + pseudoRandom(seed + 3) * 34 * this.castState.charge;
      const x = tip.x + Math.cos(angle) * radius;
      const y = tip.y + Math.sin(angle) * radius;

      this.spawnSpark(x, y, 0.24 + this.castState.charge * 0.22);
    }
  }

  private spawnChargeBurst(count: number) {
    const tip = this.getStaffTipGlobal();

    for (let i = 0; i < count; i += 1) {
      const angle = pseudoRandom(this.time * 80 + i * 9.7) * Math.PI * 2;
      const radius = 6 + pseudoRandom(i * 13.2) * 28;
      this.spawnSpark(
        tip.x + Math.cos(angle) * radius,
        tip.y + Math.sin(angle) * radius,
        0.26 + pseudoRandom(i * 5.3) * 0.22,
      );
    }
  }

  private spawnSpark(x: number, y: number, life = 0.5) {
    const node = new Graphics();
    const size = 3 + Math.floor(pseudoRandom(this.particles.length + x) * 5);
    node.rect(-size / 2, -size / 2, size, size).fill(
      pseudoRandom(y) > 0.45 ? 0x7df5ff : 0xffffff,
    );
    node.x = x;
    node.y = y;
    node.blendMode = "add";
    this.magicLayer.addChild(node);

    this.particles.push({
      age: 0,
      life,
      node,
      vx: -60 + pseudoRandom(x * 3.1) * 120,
      vy: -80 + pseudoRandom(y * 4.7) * 80,
    });
  }

  private spawnImpactParticles(point: ClientPoint) {
    for (let i = 0; i < 30; i += 1) {
      const angle = pseudoRandom(i * 12.1) * Math.PI * 2;
      const speed = 70 + pseudoRandom(i * 3.7) * 230;
      const node = new Graphics();
      const size = 2 + (i % 4) * 2;

      node.rect(-size / 2, -size / 2, size, size).fill(
        i % 3 === 0 ? 0xff2f8e : 0x70ecff,
      );
      node.x = point.x;
      node.y = point.y;
      node.rotation = angle;
      node.blendMode = i % 4 === 0 ? "add" : "normal";
      this.magicLayer.addChild(node);

      this.particles.push({
        age: 0,
        life: 0.9 + pseudoRandom(i) * 0.95,
        node,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
      });
    }
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const particle = this.particles[i];
      particle.age += dt;
      particle.vy += 260 * dt;
      particle.node.x += particle.vx * dt;
      particle.node.y += particle.vy * dt;
      particle.node.rotation += dt * 4;

      const progress = particle.age / particle.life;
      particle.node.alpha = Math.max(0, 1 - progress * progress);

      if (progress >= 1) {
        particle.node.destroy();
        this.particles.splice(i, 1);
      }
    }
  }

  private getStaffTipLocal() {
    return this.mageLayer.toLocal(this.getStaffTipGlobal());
  }

  private getStaffTipGlobal() {
    if (this.armStaffSprite) {
      return this.staffContainer.toGlobal(this.getStaffTipStaffLocal());
    }

    return this.mageLayer.toGlobal(
      this.imagePointToMageLocal(STAFF_TIP_IMAGE.x, STAFF_TIP_IMAGE.y),
    );
  }

  private getShoulderLocal() {
    return this.imagePointToMageLocal(SHOULDER_IMAGE.x, SHOULDER_IMAGE.y);
  }

  private getStaffTipStaffLocal() {
    return new Point(
      STAFF_TIP_IMAGE.x - SHOULDER_IMAGE.x,
      STAFF_TIP_IMAGE.y - SHOULDER_IMAGE.y,
    );
  }

  private imagePointToMageLocal(x: number, y: number) {
    return new Point(x - MAGE_SOURCE_WIDTH / 2, y - MAGE_SOURCE_HEIGHT);
  }

  private clampToScene(point: ClientPoint) {
    const pad = 18;
    return {
      x: gsap.utils.clamp(
        this.sceneRect.left + pad,
        this.sceneRect.right - pad,
        point.x,
      ),
      y: gsap.utils.clamp(
        this.sceneRect.top + pad,
        this.sceneRect.bottom - pad,
        point.y,
      ),
    };
  }
}

function wait(seconds: number) {
  return new Promise<void>((resolve) => {
    gsap.delayedCall(seconds, resolve);
  });
}

function distance(a: ClientPoint, b: ClientPoint) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pseudoRandom(seed: number) {
  const x = Math.sin(seed * 91.371) * 10000;
  return x - Math.floor(x);
}
