export const vertexGL = `#version 300 es
in vec2 aPosition;
in vec2 aUV;

out vec2 vUV;

void main() {
  vUV = aUV;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export const fragmentGL = `#version 300 es
precision highp float;

in vec2 vUV;
out vec4 finalColor;

uniform sampler2D uFromTexture;
uniform sampler2D uToTexture;

layout(std140) uniform transitionUniforms {
  float uProgress;
  float uTime;
  float uNoiseAmount;
  float uPixelSize;
  float uDirection;
  float uAberration;
  vec2 uResolution;
  vec2 uPointer;
};

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 pixel = vUV * uResolution;
  vec2 centerPixel = uPointer * uResolution;

  float ps = max(uPixelSize, 1.0);
  vec2 cell = floor(pixel / ps);
  vec2 cellCenter = (cell + 0.5) * ps;
  vec2 cellUv = cellCenter / uResolution;

  float cellDist = length(cellCenter - centerPixel);
  float n = hash12(cell);
  float n2 = hash12(cell * 1.71 + vec2(19.31));

  float maxRadius = max(
    max(length(centerPixel), length(vec2(uResolution.x - centerPixel.x, centerPixel.y))),
    max(length(vec2(centerPixel.x, uResolution.y - centerPixel.y)), length(uResolution - centerPixel))
  );

  float radius = uProgress * (maxRadius + ps * 6.0);
  float jitter = (n - 0.5) * ps * 10.0;
  float phase = (radius - cellDist - jitter) / (ps * 1.5);

  vec4 fromColor = texture(uFromTexture, cellUv);
  vec4 toColor = texture(uToTexture, cellUv);

  vec4 color = fromColor;
  if (phase >= 1.0) {
    color = toColor;
  } else if (phase >= 0.0) {
    if (n2 > 0.55) {
      color = toColor;
    } else {
      color = fromColor;
    }
  }

  finalColor = color;
}
`;

export const transitionWGSL = `
struct TransitionUniforms {
  uProgress: f32,
  uTime: f32,
  uNoiseAmount: f32,
  uPixelSize: f32,
  uDirection: f32,
  uAberration: f32,
  uResolution: vec2<f32>,
  uPointer: vec2<f32>,
};

@group(0) @binding(0) var uFromTexture: texture_2d<f32>;
@group(0) @binding(1) var uFromSampler: sampler;
@group(0) @binding(2) var uToTexture: texture_2d<f32>;
@group(0) @binding(3) var uToSampler: sampler;
@group(1) @binding(0) var<uniform> transitionUniforms: TransitionUniforms;

struct VSOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn mainVert(
  @location(0) aPosition: vec2<f32>,
  @location(1) aUV: vec2<f32>,
) -> VSOutput {
  var output: VSOutput;
  output.position = vec4<f32>(aPosition, 0.0, 1.0);
  output.uv = aUV;
  return output;
}

fn hash12(p: vec2<f32>) -> f32 {
  var p3 = fract(vec3<f32>(p.x, p.y, p.x) * 0.1031);
  p3 = p3 + dot(p3, p3.yzx + vec3<f32>(33.33));
  return fract((p3.x + p3.y) * p3.z);
}

@fragment
fn mainFrag(@location(0) uvInput: vec2<f32>) -> @location(0) vec4<f32> {
  let pixel = uvInput * transitionUniforms.uResolution;
  let centerPixel = transitionUniforms.uPointer * transitionUniforms.uResolution;

  let ps = max(transitionUniforms.uPixelSize, 1.0);
  let cell = floor(pixel / ps);
  let cellCenter = (cell + vec2<f32>(0.5)) * ps;
  let cellUv = cellCenter / transitionUniforms.uResolution;

  let cellDist = length(cellCenter - centerPixel);
  let n = hash12(cell);
  let n2 = hash12(cell * 1.71 + vec2<f32>(19.31));

  let maxRadius = max(
    max(length(centerPixel), length(vec2<f32>(transitionUniforms.uResolution.x - centerPixel.x, centerPixel.y))),
    max(length(vec2<f32>(centerPixel.x, transitionUniforms.uResolution.y - centerPixel.y)), length(transitionUniforms.uResolution - centerPixel))
  );

  let radius = transitionUniforms.uProgress * (maxRadius + ps * 6.0);
  let jitter = (n - 0.5) * ps * 10.0;
  let phase = (radius - cellDist - jitter) / (ps * 1.5);

  let fromColor = textureSample(uFromTexture, uFromSampler, cellUv);
  let toColor = textureSample(uToTexture, uToSampler, cellUv);

  var color: vec4<f32> = fromColor;
  if (phase >= 1.0) {
    color = toColor;
  } else if (phase >= 0.0) {
    if (n2 > 0.55) {
      color = toColor;
    } else {
      color = fromColor;
    }
  }

  return color;
}
`;
