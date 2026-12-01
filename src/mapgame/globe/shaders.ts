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
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vec3 col = texture2D(uEarth, vUv).rgb;
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorld);
  float edge = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.0);
  col *= mix(1.0, 0.78, edge);
  if (uHighlightStrength > 0.0) {
    float id = floor(texture2D(uIds, vUv).r * 255.0 + 0.5);
    if (abs(id - uHighlightId) < 0.5) {
      // Mix in display (gamma) space so a strength of 0.35 looks like 35%:
      // in linear space the dark land is near zero and the tint swamps it.
      vec3 g = pow(max(col, 0.0), vec3(1.0 / 2.2));
      vec3 h = pow(max(uHighlightColor, 0.0), vec3(1.0 / 2.2));
      col = pow(mix(g, h, uHighlightStrength), vec3(2.2));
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
