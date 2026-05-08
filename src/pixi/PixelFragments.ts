import { Container, Graphics } from "pixi.js";
import { gsap } from "gsap";

interface Fragment {
  age: number;
  life: number;
  node: Graphics;
  rotationSpeed: number;
  vx: number;
  vy: number;
}

const colors = [0xff2f8e, 0xffffff, 0x28e0f0, 0x142044, 0xf7c8ff];

export class PixelFragments {
  readonly container = new Container();

  private readonly shockwave = new Graphics();
  private readonly fragments: Fragment[] = [];
  private emitterTween: gsap.core.Tween | null = null;

  constructor() {
    this.container.zIndex = 20;
    this.container.sortableChildren = true;
    this.shockwave.zIndex = 30;
    this.shockwave.blendMode = "add";
    this.container.addChild(this.shockwave);
  }

  burst(rect: DOMRect, direction: number) {
    const centerX = rect.left + rect.width * (direction > 0 ? 0.48 : 0.55);
    const centerY = rect.top + rect.height * 0.5;
    this.burstAt({ x: centerX, y: centerY }, rect, direction);
  }

  burstAt(point: { x: number; y: number }, rect: DOMRect, direction: number) {
    const maxRadius = this.getMaxRadius(point, rect);

    this.playShockwave(point, rect);

    this.emitterTween?.kill();

    const emitter = { emitted: 0, progress: 0 };
    const total = 124;
    const emitUntil = (targetCount: number) => {
      while (emitter.emitted < targetCount) {
        this.spawnFragment(
          emitter.emitted,
          point,
          rect,
          direction,
          emitter.progress,
          maxRadius,
        );
        emitter.emitted += 1;
      }
    };

    this.emitterTween = gsap.to(emitter, {
      progress: 1,
      duration: 1.8,
      ease: "none",
      onUpdate: () => emitUntil(Math.floor(total * emitter.progress)),
      onComplete: () => {
        emitUntil(total);
        this.emitterTween = null;
      },
    });
  }

  private spawnFragment(
    index: number,
    point: { x: number; y: number },
    rect: DOMRect,
    direction: number,
    progress: number,
    maxRadius: number,
  ) {
    const seed = index * 17.91 + progress * 43.7;
    const angle = pseudoRandom(seed * 9.7) * Math.PI * 2;
    const radius = maxRadius * (0.035 + progress * 0.94);
    const jitter = (pseudoRandom(seed * 4.3) - 0.5) * Math.min(54, maxRadius * 0.08);
    const size = 2 + Math.floor(pseudoRandom(seed * 11.1) * 7);
    const node = new Graphics();
    const color = colors[index % colors.length];
    const x = point.x + Math.cos(angle) * (radius + jitter);
    const y = point.y + Math.sin(angle) * (radius + jitter);

    if (
      x < rect.left - 40
      || x > rect.right + 40
      || y < rect.top - 40
      || y > rect.bottom + 40
    ) {
      return;
    }

    node.rect(-size / 2, -size / 2, size, size).fill(color);
    if (index % 4 === 0) {
      node.rect(-size / 2, -size / 2, size, Math.max(1, size * 0.22)).fill({
        color: 0xffffff,
        alpha: 0.65,
      });
    }

    node.x = x;
    node.y = y;
    node.alpha = 0.78;
    node.blendMode = index % 5 === 0 ? "add" : "normal";
    node.rotation = pseudoRandom(seed) * Math.PI;

    const outward = 58 + pseudoRandom(seed * 2.2) * 170;
    const biasX = direction > 0 ? -8 : 8;

    this.fragments.push({
      age: 0,
      life: 1.05 + pseudoRandom(seed * 1.8) * 1.25,
      node,
      rotationSpeed: -2.5 + pseudoRandom(seed * 7.1) * 5,
      vx: Math.cos(angle) * outward + biasX,
      vy: Math.sin(angle) * outward - 32 - pseudoRandom(seed * 5.5) * 76,
    });

    this.container.addChild(node);
  }

  private playShockwave(point: { x: number; y: number }, rect: DOMRect) {
    const maxRadius = this.getMaxRadius(point, rect);
    const wave = { radius: 6, alpha: 1, teeth: 0 };

    gsap.killTweensOf(wave);
    gsap.fromTo(
      wave,
      { radius: 6, alpha: 1, teeth: 0 },
      {
        radius: maxRadius * 1.03,
        alpha: 0,
        teeth: 1,
        duration: 2.2,
        ease: "power1.out",
        onUpdate: () => {
          this.drawShockwave(point, wave.radius, wave.alpha, wave.teeth);
        },
        onComplete: () => this.shockwave.clear(),
      },
    );
  }

  private drawShockwave(
    point: { x: number; y: number },
    radius: number,
    alpha: number,
    teeth: number,
  ) {
    const g = this.shockwave;
    const segments = 96;
    const points: number[] = [];

    g.clear();

    for (let i = 0; i < segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      const block = Math.floor(i / 2);
      const jitter = (pseudoRandom(block * 13.7 + radius * 0.021) - 0.5)
        * 26
        * teeth;

      points.push(
        point.x + Math.cos(angle) * (radius + jitter),
        point.y + Math.sin(angle) * (radius + jitter),
      );
    }

    g.poly(points, true).stroke({
      color: 0x7df5ff,
      width: 3,
      alpha: alpha * 0.38,
    });
    g.poly(points, true).stroke({
      color: 0xffffff,
      width: 1,
      alpha: alpha * 0.58,
    });
    g.circle(point.x, point.y, radius * 0.18).fill({
      color: 0x19caff,
      alpha: alpha * 0.06,
    });
  }

  update(deltaMS: number) {
    const dt = deltaMS / 1000;

    for (let i = this.fragments.length - 1; i >= 0; i -= 1) {
      const fragment = this.fragments[i];

      fragment.age += dt;
      fragment.vy += 220 * dt;
      fragment.node.x += fragment.vx * dt;
      fragment.node.y += fragment.vy * dt;
      fragment.node.rotation += fragment.rotationSpeed * dt;

      const progress = fragment.age / fragment.life;
      fragment.node.alpha = Math.max(0, 0.85 * (1 - progress * progress));
      fragment.node.scale.set(Math.max(0.35, 1 - progress * 0.42));

      if (progress >= 1) {
        fragment.node.destroy();
        this.fragments.splice(i, 1);
      }
    }
  }

  private getMaxRadius(point: { x: number; y: number }, rect: DOMRect) {
    return Math.max(
      Math.hypot(point.x - rect.left, point.y - rect.top),
      Math.hypot(point.x - rect.right, point.y - rect.top),
      Math.hypot(point.x - rect.left, point.y - rect.bottom),
      Math.hypot(point.x - rect.right, point.y - rect.bottom),
    );
  }
}

function pseudoRandom(seed: number) {
  const x = Math.sin(seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
}
