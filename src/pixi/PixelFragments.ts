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

interface ClientPoint {
  x: number;
  y: number;
}

type ColorSampler = (x: number, y: number) => number;

export class PixelFragments {
  readonly container = new Container();

  private readonly fragments: Fragment[] = [];
  private emitterTween: gsap.core.Tween | null = null;

  constructor() {
    this.container.zIndex = 20;
    this.container.sortableChildren = true;
  }

  burst(
    rect: DOMRect,
    direction: number,
    fromCanvas?: HTMLCanvasElement,
    impactPoint?: ClientPoint,
  ) {
    if (!isValidRect(rect)) {
      console.error("PixelFragments.burst: invalid rect", rect);
      return;
    }
    const fallbackPoint = {
      x: Number(rect.left) + Number(rect.width) * (Number(direction) > 0 ? 0.48 : 0.55),
      y: Number(rect.top) + Number(rect.height) * 0.5,
    };
    const point = isValidPoint(impactPoint) ? impactPoint! : fallbackPoint;
    if (impactPoint && !isValidPoint(impactPoint)) {
      console.error("PixelFragments.burst: invalid impactPoint, using fallback", impactPoint);
    }
    this.burstAt(point, rect, direction, fromCanvas);
  }

  burstAt(
    point: ClientPoint,
    rect: DOMRect,
    direction: number,
    fromCanvas?: HTMLCanvasElement,
  ) {
    if (!isValidPoint(point) || !isValidRect(rect)) {
      console.error("PixelFragments.burstAt: invalid args", { point, rect, direction });
      return;
    }
    const maxRadius = this.getMaxRadius(point, rect);
    const sampler = fromCanvas ? createColorSampler(fromCanvas, rect) : null;

    this.emitterTween?.kill();

    const emitter = { emitted: 0, progress: 0 };
    const total = 220;
    const emitUntil = (targetCount: number) => {
      while (emitter.emitted < targetCount) {
        this.spawnFragment(
          emitter.emitted,
          point,
          rect,
          direction,
          emitter.progress,
          maxRadius,
          sampler,
        );
        emitter.emitted += 1;
      }
    };

    this.emitterTween = gsap.to(emitter, {
      progress: 1,
      duration: 1.6,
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
    point: ClientPoint,
    rect: DOMRect,
    direction: number,
    progress: number,
    maxRadius: number,
    sampler: ColorSampler | null,
  ) {
    const seed = index * 17.91 + progress * 43.7;
    const angle = pseudoRandom(seed * 9.7) * Math.PI * 2;
    const radius = maxRadius * (0.04 + progress * 0.92);
    const jitter = (pseudoRandom(seed * 4.3) - 0.5) * Math.min(60, maxRadius * 0.09);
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

    const sizeRoll = pseudoRandom(seed * 7.7);
    let size: number;
    if (sizeRoll < 0.22) {
      size = 6 + Math.floor(pseudoRandom(seed * 1.3) * 5);
    } else if (sizeRoll < 0.82) {
      size = 12 + Math.floor(pseudoRandom(seed * 1.5) * 10);
    } else {
      size = 24 + Math.floor(pseudoRandom(seed * 1.7) * 14);
    }

    const sampled = sampler ? sampler(x, y) : fallbackColor(index);
    if (typeof sampled !== "number" || !Number.isFinite(sampled)) {
      console.error("PixelFragments: sampler returned non-number value", {
        sampled,
        type: typeof sampled,
        x,
        y,
      });
    }
    const safeColor = (typeof sampled === "number" && Number.isFinite(sampled))
      ? (sampled & 0xffffff)
      : fallbackColor(index);
    const node = new Graphics();
    try {
      node.rect(-size / 2, -size / 2, size, size).fill(safeColor);
    } catch (error) {
      console.error("Fragment draw error:", error, {
        size,
        safeColor,
        safeColorType: typeof safeColor,
        sampled,
        sampledType: typeof sampled,
      });
      node.destroy();
      return;
    }

    node.x = x;
    node.y = y;
    node.alpha = 1;
    node.rotation = pseudoRandom(seed) * Math.PI * 0.25;

    const outward = 70 + pseudoRandom(seed * 2.2) * 190;
    const biasX = direction > 0 ? -10 : 10;

    this.fragments.push({
      age: 0,
      life: 0.95 + pseudoRandom(seed * 1.8) * 1.05,
      node,
      rotationSpeed: -1.4 + pseudoRandom(seed * 7.1) * 2.8,
      vx: Math.cos(angle) * outward + biasX,
      vy: Math.sin(angle) * outward - 28 - pseudoRandom(seed * 5.5) * 64,
    });

    this.container.addChild(node);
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
      const fadeStart = 0.7;
      fragment.node.alpha = progress < fadeStart
        ? 1
        : Math.max(0, 1 - (progress - fadeStart) / (1 - fadeStart));

      if (progress >= 1) {
        fragment.node.destroy();
        this.fragments.splice(i, 1);
      }
    }
  }

  private getMaxRadius(point: ClientPoint, rect: DOMRect) {
    return Math.max(
      Math.hypot(point.x - rect.left, point.y - rect.top),
      Math.hypot(point.x - rect.right, point.y - rect.top),
      Math.hypot(point.x - rect.left, point.y - rect.bottom),
      Math.hypot(point.x - rect.right, point.y - rect.bottom),
    );
  }
}

function createColorSampler(
  canvas: HTMLCanvasElement,
  rect: DOMRect,
): ColorSampler | null {
  if (!canvas || rect.width <= 0 || rect.height <= 0) {
    return null;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return null;
  }

  let data: Uint8ClampedArray;
  try {
    data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  } catch (error) {
    console.error("Color sampler getImageData failed:", error);
    return null;
  }

  const width = canvas.width;
  const height = canvas.height;
  const scaleX = width / rect.width;
  const scaleY = height / rect.height;

  return (x: number, y: number): number => {
    const cx = Math.floor((Number(x) - Number(rect.left)) * scaleX);
    const cy = Math.floor((Number(y) - Number(rect.top)) * scaleY);
    if (cx < 0 || cy < 0 || cx >= width || cy >= height) {
      return 0xffffff;
    }
    const ci = (cy * width + cx) * 4;
    const r = data[ci] ?? 0;
    const g = data[ci + 1] ?? 0;
    const b = data[ci + 2] ?? 0;
    return ((r & 0xff) << 16) | ((g & 0xff) << 8) | (b & 0xff);
  };
}

function fallbackColor(index: number) {
  const palette = [0xff2f8e, 0xffffff, 0x28e0f0, 0x142044, 0xf7c8ff];
  return palette[index % palette.length];
}

function isValidPoint(point: ClientPoint | undefined | null): point is ClientPoint {
  return (
    !!point
    && typeof point === "object"
    && Number.isFinite((point as ClientPoint).x)
    && Number.isFinite((point as ClientPoint).y)
  );
}

function isValidRect(rect: DOMRect | undefined | null): rect is DOMRect {
  return (
    !!rect
    && typeof rect === "object"
    && Number.isFinite(rect.left)
    && Number.isFinite(rect.top)
    && Number.isFinite(rect.width)
    && Number.isFinite(rect.height)
  );
}

function pseudoRandom(seed: number) {
  const x = Math.sin(seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
}
