import {
  Mesh,
  MeshGeometry,
  Shader,
  Texture,
  UniformGroup,
} from "pixi.js";
import { gsap } from "gsap";

import { fragmentGL, transitionWGSL, vertexGL } from "../shaders/transition";

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

type TransitionUniforms = {
  uProgress: number;
  uTime: number;
  uNoiseAmount: number;
  uPixelSize: number;
  uDirection: number;
  uAberration: number;
  uResolution: Float32Array;
  uPointer: Float32Array;
};

interface ClientPoint {
  x: number;
  y: number;
}

export class TransitionPass {
  readonly mesh: Mesh<MeshGeometry, Shader>;

  private readonly uniforms = new UniformGroup(
    {
      uProgress: { value: 0, type: "f32" },
      uTime: { value: 0, type: "f32" },
      uNoiseAmount: { value: 0, type: "f32" },
      uPixelSize: { value: 36, type: "f32" },
      uDirection: { value: 1, type: "f32" },
      uAberration: { value: 0, type: "f32" },
      uResolution: { value: new Float32Array([2, 2]), type: "vec2<f32>" },
      uPointer: { value: new Float32Array([0.5, 0.5]), type: "vec2<f32>" },
    },
    { ubo: true },
  );

  private readonly geometry = new MeshGeometry({
    positions: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]),
    uvs: new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });

  private readonly shader: Shader;
  private fromTexture: Texture = Texture.WHITE;
  private toTexture: Texture = Texture.WHITE;
  private timeline: gsap.core.Timeline | null = null;

  constructor() {
    this.shader = Shader.from({
      gl: {
        vertex: vertexGL,
        fragment: fragmentGL,
      },
      gpu: {
        vertex: {
          entryPoint: "mainVert",
          source: transitionWGSL,
        },
        fragment: {
          entryPoint: "mainFrag",
          source: transitionWGSL,
        },
      },
      resources: {
        transitionUniforms: this.uniforms,
        uFromTexture: this.fromTexture.source,
        uFromSampler: this.fromTexture.source.style,
        uToTexture: this.toTexture.source,
        uToSampler: this.toTexture.source.style,
      },
    });

    this.mesh = new Mesh({
      geometry: this.geometry,
      shader: this.shader,
    });
    this.mesh.visible = false;
    this.mesh.zIndex = 10;
  }

  prepare(
    fromCanvas: HTMLCanvasElement,
    toCanvas: HTMLCanvasElement,
    rect: DOMRect,
    direction: number,
    impactPoint?: ClientPoint,
  ) {
    const fromTexture = Texture.from(fromCanvas, true);
    const toTexture = Texture.from(toCanvas, true);
    fromTexture.source.scaleMode = "nearest";
    toTexture.source.scaleMode = "nearest";

    this.prepareTextures(fromTexture, toTexture, rect, direction, impactPoint);
  }

  prepareTextures(
    fromTexture: Texture,
    toTexture: Texture,
    rect: DOMRect,
    direction: number,
    impactPoint?: ClientPoint,
  ) {
    this.timeline?.kill();
    this.replaceTextures(fromTexture, toTexture);
    this.setRect(rect);

    const uniforms = this.uniforms.uniforms as TransitionUniforms;
    const rectWidth = Number(rect.width) || 1;
    const rectHeight = Number(rect.height) || 1;
    const texWidth = Number(fromTexture.width) || 1;
    const texHeight = Number(fromTexture.height) || 1;
    const dir = Number.isFinite(direction) ? Number(direction) : 1;

    const rawPointerX = impactPoint
      ? (Number(impactPoint.x) - Number(rect.left)) / rectWidth
      : dir > 0
        ? 0.52
        : 0.42;
    const rawPointerY = impactPoint
      ? (Number(impactPoint.y) - Number(rect.top)) / rectHeight
      : 0.48;

    uniforms.uProgress = 0;
    uniforms.uNoiseAmount = 0;
    uniforms.uPixelSize = 36;
    uniforms.uDirection = dir;
    uniforms.uAberration = 0;
    uniforms.uResolution[0] = texWidth;
    uniforms.uResolution[1] = texHeight;
    uniforms.uPointer[0] = clamp(Number.isFinite(rawPointerX) ? rawPointerX : 0.5, 0.02, 0.98);
    uniforms.uPointer[1] = clamp(Number.isFinite(rawPointerY) ? rawPointerY : 0.5, 0.02, 0.98);
    this.uniforms.update();

    this.mesh.visible = true;
    this.mesh.alpha = 1;
  }

  play(reducedMotion: boolean) {
    const uniforms = this.uniforms.uniforms as TransitionUniforms;
    const duration = reducedMotion ? 1.2 : 2.2;

    return new Promise<void>((resolve) => {
      try {
        this.timeline = gsap.timeline({
          onUpdate: () => {
            try {
              this.uniforms.update();
            } catch (error) {
              console.error("Transition uniform update error:", error);
            }
          },
          onComplete: () => {
            uniforms.uProgress = 1;
            try {
              this.uniforms.update();
            } catch (error) {
              console.error("Transition final update error:", error);
            }
            resolve();
          },
        });

        this.timeline.to(
          uniforms,
          {
            uProgress: 1,
            duration,
            ease: "power1.inOut",
          },
          0,
        );
      } catch (error) {
        console.error("Transition play error:", error);
        resolve();
      }
    });
  }

  hide() {
    this.mesh.visible = false;
  }

  update(deltaMS: number) {
    const uniforms = this.uniforms.uniforms as TransitionUniforms;
    uniforms.uTime += deltaMS / 1000;

    if (this.mesh.visible) {
      this.uniforms.update();
    }
  }

  private replaceTextures(fromTexture: Texture, toTexture: Texture) {
    const previousFrom = this.fromTexture;
    const previousTo = this.toTexture;

    this.fromTexture = fromTexture;
    this.toTexture = toTexture;

    this.shader.resources.uFromTexture = this.fromTexture.source;
    this.shader.resources.uFromSampler = this.fromTexture.source.style;
    this.shader.resources.uToTexture = this.toTexture.source;
    this.shader.resources.uToSampler = this.toTexture.source.style;

    previousFrom !== Texture.WHITE && previousFrom.destroy(true);
    previousTo !== Texture.WHITE && previousTo.destroy(true);
  }

  private setRect(rect: DOMRect) {
    const x0 = (rect.left / window.innerWidth) * 2 - 1;
    const x1 = (rect.right / window.innerWidth) * 2 - 1;
    const y0 = 1 - (rect.top / window.innerHeight) * 2;
    const y1 = 1 - (rect.bottom / window.innerHeight) * 2;

    this.geometry.positions = new Float32Array([x0, y1, x1, y1, x1, y0, x0, y0]);
  }

}
