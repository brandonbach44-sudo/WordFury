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
      col = mix(col, uHighlightColor, uHighlightStrength);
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
  gl_FragColor = vec4(uColor * glow, 1.0);
  #include <colorspace_fragment>
}
`;

// Full-screen background: assets/mapgame/space-bg.png, cropped like
// resizeMode "cover" over the whole screen. The GL view covers only part of
// the screen (the header sits above it), so uRect places this view inside the
// screen and the image lines up with the RN copy drawn behind the header.
export const backgroundVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const backgroundFragment = /* glsl */ `
uniform sampler2D uImage;
uniform float uHasImage;
uniform vec3 uFallback;
uniform vec4 uRect;      // view x, y, width, height in screen points
uniform vec2 uScreen;    // screen width, height in points
uniform vec2 uImageSize; // image width, height in pixels
varying vec2 vUv;
void main() {
  vec3 col = uFallback;
  if (uHasImage > 0.5) {
    vec2 p = vec2(uRect.x + vUv.x * uRect.z, uRect.y + (1.0 - vUv.y) * uRect.w);
    float scale = max(uScreen.x / uImageSize.x, uScreen.y / uImageSize.y);
    vec2 disp = uImageSize * scale;
    vec2 iuv = (p - (uScreen - disp) * 0.5) / disp;
    col = texture2D(uImage, vec2(iuv.x, 1.0 - iuv.y)).rgb;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

// Copies the reduced-resolution render target to the screen.
export const blitFragment = /* glsl */ `
uniform sampler2D uTex;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(uTex, vUv);
  #include <colorspace_fragment>
}
`;
