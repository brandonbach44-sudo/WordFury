// GLSL for the globe (MAP_GAME_PLAN.md 4.3). ShaderMaterial adds three's
// precision, matrices and color-space helpers in front of these.

export const globeVertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// Unlit Earth with a subtle edge darkening, plus the country highlight read
// from the id map (NEAREST, no mipmaps, no color conversion).
export const globeFragment = /* glsl */ `
uniform sampler2D uEarth;
uniform sampler2D uIds;
uniform float uHighlightId;
uniform float uHighlightStrength;
uniform vec3 uHighlightColor;
uniform vec2 uIdsSize; // id map size in texels (4096 x 2048)
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormalW;

float isHighlight(vec2 uv) {
  float id = floor(texture2D(uIds, uv).r * 255.0 + 0.5);
  return abs(id - uHighlightId) < 0.5 ? 1.0 : 0.0;
}

// How much of this fragment is inside the highlighted country, 0 to 1.
// The id map is sampled NEAREST (blending ids would invent wrong ones), so
// a plain lookup gives stair-step edges at full zoom. Instead score the 4
// texels around the fragment 1 or 0 and blend those by the fragment's
// position between their centers (a manual bilinear; plan 6.5 item 4).
// On its own that only blurs each step across one texel (about 10 screen
// pixels at full zoom), so the blend is then treated as a contour and cut
// at 0.5, antialiased over one screen pixel with fwidth: a diagonal
// staircase becomes a clean diagonal edge.
float highlightCoverage(vec2 uv) {
  vec2 p = uv * uIdsSize - 0.5;
  vec2 f = fract(p);
  vec2 t = 1.0 / uIdsSize;
  vec2 c = (floor(p) + 0.5) * t; // center of the lower-left texel
  float a = isHighlight(c);
  float b = isHighlight(c + vec2(t.x, 0.0));
  float d = isHighlight(c + vec2(0.0, t.y));
  float e = isHighlight(c + t);
  float v = mix(mix(a, b, f.x), mix(d, e, f.x), f.y);
  float w = max(fwidth(v), 1e-4);
  return clamp((v - 0.5) / w + 0.5, 0.0, 1.0);
}

void main() {
  vec3 col = texture2D(uEarth, vUv).rgb;
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorld);
  float edge = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);
  col *= mix(1.0, 0.78, edge);
  if (uHighlightStrength > 0.0) {
    float cover = highlightCoverage(vUv);
    if (cover > 0.0) {
      // Mix in display (gamma) space so a strength of 0.35 looks like 35%:
      // in linear space the dark land is near zero and the tint swamps it.
      vec3 g = pow(max(col, 0.0), vec3(1.0 / 2.2));
      vec3 h = pow(max(uHighlightColor, 0.0), vec3(1.0 / 2.2));
      col = pow(mix(g, h, uHighlightStrength * cover), vec3(2.2));
    }
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

// Atmosphere: a BackSide shell at radius 1.025, additive. s = -dot(N, V) runs
// from 0 at the shell's outer silhouette to sqrt(1 - 1/1.025^2) (about 0.22)
// where the ray grazes the globe, whatever the camera distance, so the glow
// is strongest at the globe's edge and fades out into space.
export const atmosphereVertex = globeVertex;

export const atmosphereFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
uniform float uRimMax;
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorld);
  float s = clamp(-dot(N, V) / uRimMax, 0.0, 1.0);
  float glow = pow(s, 1.6) * uIntensity;
  // Additive (SRC_ALPHA, ONE): adds uColor * glow. The GL view is
  // transparent, so alpha must carry the glow too or the ring would cover
  // the space image behind it.
  gl_FragColor = vec4(uColor, glow);
  #include <colorspace_fragment>
}
`;
