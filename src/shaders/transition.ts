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

vec2 pixelUv(vec2 uv) {
  vec2 grid = max(uResolution / max(uPixelSize, 1.0), vec2(1.0));
  return (floor(uv * grid) + 0.5) / grid;
}

vec4 sampleSplit(sampler2D sourceTexture, vec2 uv, vec2 shift) {
  vec2 safeUv = clamp(uv, vec2(0.001), vec2(0.999));
  float r = texture(sourceTexture, clamp(safeUv + shift, vec2(0.001), vec2(0.999))).r;
  float g = texture(sourceTexture, safeUv).g;
  float b = texture(sourceTexture, clamp(safeUv - shift, vec2(0.001), vec2(0.999))).b;
  float a = texture(sourceTexture, safeUv).a;
  return vec4(r, g, b, a);
}

void main() {
  vec2 uv = vUV;
  vec2 pUv = pixelUv(uv);
  vec2 pixel = uv * uResolution;
  vec2 centerPixel = uPointer * uResolution;
  vec2 delta = pixel - centerPixel;
  float dist = length(delta);
  vec2 dir = normalize(delta + vec2(0.0001));
  float progress = smoothstep(0.0, 1.0, uProgress);
  vec2 cell = floor(pixel / max(uPixelSize, 1.0));
  vec2 coarseCell = floor(pixel / max(uPixelSize * 2.0, 1.0));
  float n = hash12(cell);
  float n2 = hash12(cell * 0.73 + 19.31);
  float n3 = hash12(coarseCell + 71.7);
  float edgeWidth = max(uPixelSize * 4.0, clamp(length(uResolution) * 0.055, 46.0, 140.0));
  float maxRadius = max(
    max(length(centerPixel), length(vec2(uResolution.x - centerPixel.x, centerPixel.y))),
    max(length(vec2(centerPixel.x, uResolution.y - centerPixel.y)), length(uResolution - centerPixel))
  );
  float radius = progress * (maxRadius + edgeWidth * 4.0) - edgeWidth * 0.28;
  float timeSlice = floor(uTime * 8.0);
  float temporal = hash12(cell + vec2(timeSlice, timeSlice * 1.37));
  float ripple = sin((dist - radius) * 0.105 - uTime * 7.5);
  float noisePx = (n - 0.5) * uNoiseAmount * edgeWidth * 1.35;
  noisePx += (n2 - 0.5) * uNoiseAmount * uPixelSize * 5.0;
  float noisyRadius = radius + noisePx + ripple * edgeWidth * 0.06 * (1.0 - progress * 0.35);
  float signedEdge = dist - noisyRadius;
  float edgeProximity = 1.0 - smoothstep(0.0, edgeWidth * 2.9, abs(signedEdge));
  float passDepth = clamp((noisyRadius - dist) / (edgeWidth * 2.75), 0.0, 1.0);
  float dissolveDelay = n3 * 0.42 + n2 * 0.18;
  float temporalFlicker = (temporal - 0.5) * edgeProximity * 0.28;
  float insideDecay = smoothstep(dissolveDelay, 1.0, passDepth + temporalFlicker);
  float borderDecay = 1.0 - smoothstep(
    -edgeWidth * 1.15,
    edgeWidth * 1.35,
    signedEdge + (n - 0.5) * edgeWidth * 0.45
  );
  float pixelHoles = step(0.88, n2 + edgeProximity * 0.18 + temporal * 0.1)
    * edgeProximity
    * smoothstep(0.02, 0.75, progress)
    * 0.38;
  float reveal = clamp(
    max(insideDecay, borderDecay * 0.72) + pixelHoles,
    0.0,
    1.0
  );

  float ring = 1.0 - smoothstep(0.0, edgeWidth * 1.45, abs(signedEdge));
  float shock = sin((dist - radius) * 0.18 - uTime * 9.0) * ring;
  vec2 distortion = (dir / uResolution) * (shock * edgeWidth * 0.2 + ring * edgeWidth * 0.1);
  vec2 fromUv = pUv + distortion * (1.0 - reveal * 0.62);
  vec2 toUv = pUv - distortion * 0.45;
  vec2 chroma = dir * uAberration * (ring * 1.55 + edgeProximity * 0.35);

  vec4 fromColor = sampleSplit(uFromTexture, fromUv, chroma);
  vec4 toColor = sampleSplit(uToTexture, toUv, -chroma);
  vec4 color = mix(fromColor, toColor, reveal);

  float squareSpark = step(0.86, n2 + temporal * 0.08) * ring;
  vec3 glow = vec3(0.20, 0.86, 1.0) * ring * (0.28 + 0.1 * shock);
  glow += vec3(0.54, 0.96, 1.0) * edgeProximity * 0.1;
  glow += vec3(1.0, 0.16, 0.64) * squareSpark * 0.14;

  float scan = 0.94 + 0.06 * sin((uv.y * uResolution.y + uTime * 32.0) * 3.14159);
  color.rgb = color.rgb * scan + glow;
  color.a = clamp(max(color.a, ring * 0.22), 0.0, 1.0);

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

fn pixelUv(uv: vec2<f32>) -> vec2<f32> {
  let grid = max(transitionUniforms.uResolution / max(transitionUniforms.uPixelSize, 1.0), vec2<f32>(1.0));
  return (floor(uv * grid) + vec2<f32>(0.5)) / grid;
}

@fragment
fn mainFrag(@location(0) uvInput: vec2<f32>) -> @location(0) vec4<f32> {
  let uv = uvInput;
  let pUv = pixelUv(uv);
  let pixel = uv * transitionUniforms.uResolution;
  let centerPixel = transitionUniforms.uPointer * transitionUniforms.uResolution;
  let delta = pixel - centerPixel;
  let dist = length(delta);
  let dir = normalize(delta + vec2<f32>(0.0001));
  let progress = smoothstep(0.0, 1.0, transitionUniforms.uProgress);
  let cell = floor(pixel / max(transitionUniforms.uPixelSize, 1.0));
  let coarseCell = floor(pixel / max(transitionUniforms.uPixelSize * 2.0, 1.0));
  let n = hash12(cell);
  let n2 = hash12(cell * 0.73 + vec2<f32>(19.31));
  let n3 = hash12(coarseCell + vec2<f32>(71.7));
  let edgeWidth = max(
    transitionUniforms.uPixelSize * 4.0,
    clamp(length(transitionUniforms.uResolution) * 0.055, 46.0, 140.0)
  );
  let maxRadius = max(
    max(length(centerPixel), length(vec2<f32>(transitionUniforms.uResolution.x - centerPixel.x, centerPixel.y))),
    max(length(vec2<f32>(centerPixel.x, transitionUniforms.uResolution.y - centerPixel.y)), length(transitionUniforms.uResolution - centerPixel))
  );
  let radius = progress * (maxRadius + edgeWidth * 4.0) - edgeWidth * 0.28;
  let timeSlice = floor(transitionUniforms.uTime * 8.0);
  let temporal = hash12(cell + vec2<f32>(timeSlice, timeSlice * 1.37));
  let ripple = sin((dist - radius) * 0.105 - transitionUniforms.uTime * 7.5);
  var noisePx = (n - 0.5) * transitionUniforms.uNoiseAmount * edgeWidth * 1.35;
  noisePx = noisePx + (n2 - 0.5) * transitionUniforms.uNoiseAmount * transitionUniforms.uPixelSize * 5.0;
  let noisyRadius = radius + noisePx + ripple * edgeWidth * 0.06 * (1.0 - progress * 0.35);
  let signedEdge = dist - noisyRadius;
  let edgeProximity = 1.0 - smoothstep(0.0, edgeWidth * 2.9, abs(signedEdge));
  let passDepth = clamp((noisyRadius - dist) / (edgeWidth * 2.75), 0.0, 1.0);
  let dissolveDelay = n3 * 0.42 + n2 * 0.18;
  let temporalFlicker = (temporal - 0.5) * edgeProximity * 0.28;
  let insideDecay = smoothstep(dissolveDelay, 1.0, passDepth + temporalFlicker);
  let borderDecay = 1.0 - smoothstep(
    -edgeWidth * 1.15,
    edgeWidth * 1.35,
    signedEdge + (n - 0.5) * edgeWidth * 0.45
  );
  let pixelHoles = step(0.88, n2 + edgeProximity * 0.18 + temporal * 0.1)
    * edgeProximity
    * smoothstep(0.02, 0.75, progress)
    * 0.38;
  let reveal = clamp(max(insideDecay, borderDecay * 0.72) + pixelHoles, 0.0, 1.0);
  let ring = 1.0 - smoothstep(0.0, edgeWidth * 1.45, abs(signedEdge));
  let shock = sin((dist - radius) * 0.18 - transitionUniforms.uTime * 9.0) * ring;
  let distortion = (dir / transitionUniforms.uResolution) * (shock * edgeWidth * 0.2 + ring * edgeWidth * 0.1);
  let fromUv = clamp(pUv + distortion * (1.0 - reveal * 0.62), vec2<f32>(0.001), vec2<f32>(0.999));
  let toUv = clamp(pUv - distortion * 0.45, vec2<f32>(0.001), vec2<f32>(0.999));
  let chroma = dir * transitionUniforms.uAberration * (ring * 1.55 + edgeProximity * 0.35);

  var fromColor = textureSample(uFromTexture, uFromSampler, fromUv);
  fromColor.r = textureSample(uFromTexture, uFromSampler, clamp(fromUv + chroma, vec2<f32>(0.001), vec2<f32>(0.999))).r;
  fromColor.b = textureSample(uFromTexture, uFromSampler, clamp(fromUv - chroma, vec2<f32>(0.001), vec2<f32>(0.999))).b;

  var toColor = textureSample(uToTexture, uToSampler, toUv);
  toColor.r = textureSample(uToTexture, uToSampler, clamp(toUv - chroma, vec2<f32>(0.001), vec2<f32>(0.999))).r;
  toColor.b = textureSample(uToTexture, uToSampler, clamp(toUv + chroma, vec2<f32>(0.001), vec2<f32>(0.999))).b;

  var color = mix(fromColor, toColor, vec4<f32>(reveal));
  let squareSpark = step(0.86, n2 + temporal * 0.08) * ring;
  var glow = vec3<f32>(0.20, 0.86, 1.0) * ring * (0.28 + 0.1 * shock);
  glow = glow + vec3<f32>(0.54, 0.96, 1.0) * edgeProximity * 0.1;
  glow = glow + vec3<f32>(1.0, 0.16, 0.64) * squareSpark * 0.14;
  let scan = 0.94 + 0.06 * sin((uv.y * transitionUniforms.uResolution.y + transitionUniforms.uTime * 32.0) * 3.14159);

  color = vec4<f32>(color.rgb * scan + glow, clamp(max(color.a, ring * 0.22), 0.0, 1.0));
  return color;
}
`;
