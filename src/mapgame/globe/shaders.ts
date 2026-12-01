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
// The id map is sampled NEAREST (blending ids would invent wrong ones), and
// one texel of the 4096 x 2048 map is 8 to 10 screen pixels at full zoom,
// so a plain lookup shows stair-steps along coasts and borders. Instead the
// 16 texels around the fragment (4 x 4) are each scored 1 or 0 and weighted
// by the cubic B-spline weights of the fragment's position between texel
// centers (plan 7.0 item 2). B-spline weights round off corners, so the 0.5
// contour of the result is a smooth curve rather than a staircase.
// The coastlines in the id map are made of runs 2 to 4 texels long, which
// a filter this narrow only rounds a little, so the edge is also feathered:
// the cut ramps over HIGHLIGHT_FEATHER of the coverage value, about 1.5
// texels at full zoom, or over one screen pixel (fwidth) when that is wider
// (zoomed out). A soft edge reads better than a jagged one.
const float HIGHLIGHT_FEATHER = 0.6;

vec4 bsplineWeights(float t) {
  float t2 = t * t;
  float t3 = t2 * t;
  return vec4(
    (1.0 - 3.0 * t + 3.0 * t2 - t3) / 6.0,
    (4.0 - 6.0 * t2 + 3.0 * t3) / 6.0,
    (1.0 + 3.0 * t + 3.0 * t2 - 3.0 * t3) / 6.0,
    t3 / 6.0
  );
}

float highlightCoverage(vec2 uv) {
  vec2 p = uv * uIdsSize - 0.5;
  vec2 f = fract(p);
  vec2 t = 1.0 / uIdsSize;
  vec2 c = (floor(p) + 0.5) * t; // center of the texel at or below-left of the fragment
  vec4 wx = bsplineWeights(f.x);
  vec4 wy = bsplineWeights(f.y);
  float v = 0.0;
  for (int j = 0; j < 4; j++) {
    float rowW = j == 0 ? wy.x : j == 1 ? wy.y : j == 2 ? wy.z : wy.w;
    float dy = float(j - 1) * t.y;
    float row =
      wx.x * isHighlight(c + vec2(-t.x, dy)) +
      wx.y * isHighlight(c + vec2(0.0, dy)) +
      wx.z * isHighlight(c + vec2(t.x, dy)) +
      wx.w * isHighlight(c + vec2(2.0 * t.x, dy));
    v += rowW * row;
  }
  float w = max(fwidth(v), HIGHLIGHT_FEATHER);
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
