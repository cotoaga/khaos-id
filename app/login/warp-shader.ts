// Portal tunnel from Kurt's warp-worm.html, with the angle seam blended away
// and a closing flash added (COT-385). Taken over verbatim from the ticket.
export const WARP_SHADER = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uMotion;
uniform float uFlash;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i),                 hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float t = uTime;

  /* worm undulation: the tunnel's spine bends */
  vec2 wob = uMotion * 0.11 * vec2(
    sin(t * 0.70) + 0.5 * sin(t * 1.30 + 1.7),
    cos(t * 0.60) + 0.5 * cos(t * 1.10 + 0.4)
  );
  uv -= wob;

  float r   = length(uv);
  float ang = atan(uv.y, uv.x);

  /* classic polar tunnel: depth from inverse radius, forward drift */
  float z  = 0.35 / (r + 0.05) + t * 2.2;
  float tw = ang + z * 0.35 + t * 0.25;

  float bands   = sin(tw * 6.0 - z * 1.5);
  float seam    = smoothstep(2.3, 3.14159265, ang);
  float tw2     = tw - 6.2831853;
  float turb    = mix(fbm(vec2(tw * 2.5, z * 0.8)), fbm(vec2(tw2 * 2.5, z * 0.8)), seam);
  float streaks = smoothstep(0.25, 0.95, mix(fbm(vec2(tw * 8.0, z * 2.0)), fbm(vec2(tw2 * 8.0, z * 2.0)), seam) + 0.35 * bands);

  /* canonical portal palette: deep void -> violet -> magenta -> white core */
  vec3 deep    = vec3(0.03, 0.02, 0.10);
  vec3 violet  = vec3(0.32, 0.10, 0.62);
  vec3 magenta = vec3(0.93, 0.24, 0.86);
  vec3 core    = vec3(1.00, 0.93, 1.00);

  vec3 col = mix(deep, violet, clamp(turb * 1.5, 0.0, 1.0));
  col = mix(col, magenta, streaks * 0.85);
  col += magenta * 0.12 * (0.5 + 0.5 * bands);
  col += core * exp(-r * 3.4) * (0.85 + 0.15 * sin(t * 3.0));

  col *= 1.0 - 0.55 * smoothstep(0.55, 1.25, r);      /* vignette */
  col += (hash(gl_FragCoord.xy + t) - 0.5) * 0.045;   /* 2002 grain */

  col = mix(col, core, uFlash * exp(-r * (3.0 - 2.6 * uFlash)));
  gl_FragColor = vec4(col, 1.0);
}
`;
