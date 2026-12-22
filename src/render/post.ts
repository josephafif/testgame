import * as THREE from 'three';
import { grade } from './env';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Bloom, exposure and a gentle film curve. */
export class Post {
  private main: THREE.WebGLRenderTarget; private mips: THREE.WebGLRenderTarget[] = [];
  private quad: THREE.Mesh; private scene = new THREE.Scene(); private cam = new THREE.Camera();
  private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; readonly comp: THREE.ShaderMaterial;
  constructor(private ren: THREE.WebGLRenderer, samples: number, private levels: number) {
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat };
    this.main = new THREE.WebGLRenderTarget(4, 4, { ...o, samples });
    for (let i = 0; i < levels; i++) this.mips.push(new THREE.WebGLRenderTarget(4, 4, { ...o, depthBuffer: false }));
    const mk = (fs: string, u: Record<string, unknown>, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false, uniforms: Object.fromEntries(Object.entries({ tex: null, px: new THREE.Vector2(), ...u }).map(([k, v]) => [k, { value: v }])), ...extra });
    this.down = mk(`uniform sampler2D tex; uniform vec2 px; uniform float first; varying vec2 vUv;
      vec3 s(vec2 o){ vec3 c = min(texture2D(tex, vUv + o * px).rgb, vec3(24.0)); if (first > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.9, 2.2, l); c /= 1.0 + l * 0.12; } return c; }
      void main(){ vec3 c = s(vec2(0.0)) * 0.25 + (s(vec2(1.0,1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,-1.0))) * 0.125 + (s(vec2(2.0,0.0)) + s(vec2(-2.0,0.0)) + s(vec2(0.0,2.0)) + s(vec2(0.0,-2.0))) * 0.0625; gl_FragColor = vec4(c, 1.0); }`, { first: 0 });
    this.up = mk(`uniform sampler2D tex; uniform vec2 px; uniform float k; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tex, vUv).rgb * 4.0; for (int i = 0; i < 4; i++) { vec2 o = i == 0 ? vec2(1.0,0.0) : i == 1 ? vec2(-1.0,0.0) : i == 2 ? vec2(0.0,1.0) : vec2(0.0,-1.0); c += texture2D(tex, vUv + o * px).rgb * 2.0; }
        c += texture2D(tex, vUv + px).rgb + texture2D(tex, vUv - px).rgb + texture2D(tex, vUv + vec2(px.x, -px.y)).rgb + texture2D(tex, vUv + vec2(-px.x, px.y)).rgb; gl_FragColor = vec4(c / 16.0 * k, 1.0); }`, { k: 1 }, { blending: THREE.AdditiveBlending, transparent: true });
    this.comp = mk(`uniform sampler2D tex, bloom; uniform float exposure, uBlur, uCold, uFade, uTime, uAspect; uniform vec3 uFadeC; varying vec2 vUv;
      void main(){
        vec2 q = vUv - 0.5; vec3 c;
        if (uBlur > 0.01) { c = vec3(0.0); vec2 v = vUv - vec2(0.5, 0.46); float r = smoothstep(0.12, 0.75, length(v)); float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); for (int i = 0; i < 8; i++) c += texture2D(tex, vUv - v * r * uBlur * 0.065 * ((float(i) + j) / 8.0)).rgb; c /= 8.0; }
        else c = texture2D(tex, vUv).rgb;
        c += texture2D(bloom, vUv).rgb * 0.55;
        c *= exposure;
        // Filmic shoulder on brightness, so snow keeps its colour near white.
        float l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4), m = 1.0 - exp(-l * 1.12);
        vec3 a = c * (m / l), b = 1.0 - exp(-c * 1.12); c = mix(a, b, 0.62);
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.28);
        float g = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(g), c, 1.12 - uCold * 0.45);
        float vig = dot(q * vec2(min(uAspect, 1.6) * 0.72, 1.0), q * vec2(min(uAspect, 1.6) * 0.72, 1.0)); c *= 1.0 - vig * (0.42 + uCold * 1.5);
        c = mix(c, uFadeC, uFade);
        c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        c += (fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
        gl_FragColor = vec4(c, 1.0);
      }`, { bloom: null, exposure: 1, uBlur: 0, uCold: 0, uFade: 0, uFadeC: new THREE.Color(1, 1, 1), uTime: 0, uAspect: 1.6 });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.comp); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  resize(w: number, h: number) {
    this.main.setSize(w, h); let a = w, b = h;
    for (const m of this.mips) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); m.setSize(a, b); }
    this.comp.uniforms.uAspect.value = w / h;
  }
  private pass(m: THREE.ShaderMaterial, src: THREE.WebGLRenderTarget, dst: THREE.WebGLRenderTarget | null) {
    m.uniforms.tex.value = src.texture; m.uniforms.px.value.set(1 / src.width, 1 / src.height); this.quad.material = m; this.ren.setRenderTarget(dst); this.ren.render(this.scene, this.cam);
  }
  render(scene: THREE.Scene, cam: THREE.Camera) {
    const r = this.ren; r.setRenderTarget(this.main); r.render(scene, cam);
    const sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; const ac = r.autoClear; r.autoClear = false;
    for (let i = 0; i < this.levels; i++) { this.down.uniforms.first.value = i ? 0 : 1; this.pass(this.down, i ? this.mips[i - 1] : this.main, this.mips[i]); }
    for (let i = this.levels - 1; i > 0; i--) { this.up.uniforms.k.value = 0.85; this.pass(this.up, this.mips[i], this.mips[i - 1]); }
    this.comp.uniforms.bloom.value = this.mips[0].texture; this.comp.uniforms.exposure.value = grade.exposure;
    this.pass(this.comp, this.main, null); r.shadowMap.autoUpdate = sh; r.autoClear = ac;
  }
}
