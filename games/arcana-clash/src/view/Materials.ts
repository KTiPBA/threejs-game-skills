import * as THREE from 'three';

/** Shared wind clock for every cloth material. */
export const wind = { value: 0 };

const NOISE = /* glsl */ `
  float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
  float vnoise(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
  float fbm(vec3 p){ return vnoise(p)*.55+vnoise(p*2.1)*.28+vnoise(p*4.3)*.17; }
`;
export const NOISE_GLSL = NOISE;

/** Cloth sway grows with distance below `anchorY`; amount 0 disables it. */
export function clothMaterial(color: string, opts: { sheen?: string; sway?: number; anchorY?: number; roughness?: number; map?: THREE.Texture } = {}): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color, roughness: opts.roughness ?? 0.82, metalness: 0, sheen: 0.35, sheenRoughness: 0.5,
    sheenColor: new THREE.Color(opts.sheen ?? color).lerp(new THREE.Color('#ffffff'), 0.25), side: THREE.DoubleSide, map: opts.map ?? null,
  });
  const sway = opts.sway ?? 0;
  const anchor = opts.anchorY ?? 1.6;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
    shader.uniforms.uSway = { value: sway };
    shader.uniforms.uAnchor = { value: anchor };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind; uniform float uSway; uniform float uAnchor;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float hang = max(0.0, uAnchor - position.y);
        transformed.x += sin(uWind * 1.7 + position.y * 2.2 + position.z * 1.5) * hang * hang * uSway;
        transformed.z += (sin(uWind * 2.3 + position.x * 3.0 + position.y * 1.4) * .7 + .5) * hang * hang * uSway;`);
  };
  mat.customProgramCacheKey = () => 'cloth';
  return mat;
}

export const brass = new THREE.MeshStandardMaterial({ color: '#c8933f', metalness: 1, roughness: 0.32, envMapIntensity: 1.3 });
export const darkBrass = new THREE.MeshStandardMaterial({ color: '#7d5826', metalness: 1, roughness: 0.48, envMapIntensity: 1.1 });
export const ivory = new THREE.MeshPhysicalMaterial({ color: '#efe4cc', roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.25 });
export const ink = new THREE.MeshStandardMaterial({ color: '#0a0d10', roughness: 0.9 });
export const skin = new THREE.MeshStandardMaterial({ color: '#c98d63', roughness: 0.6 });

export function emissive(color: string, intensity = 2.4): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: '#14100c', emissive: color, emissiveIntensity: intensity, roughness: 0.4 });
}

export interface EnergyMaterial extends THREE.ShaderMaterial {
  uniforms: { uTime: { value: number }; uAlpha: { value: number }; uDeep: { value: THREE.Color }; uMid: { value: THREE.Color }; uHot: { value: THREE.Color }; uWobble: { value: number }; uScale: { value: number }; uRise: { value: number } };
}

/** Turbulent body shader for flames, orbs and magical cores: dark rim, coloured body, HDR heart. */
export function energyMaterial(c: { deep: string; mid: string; hot: string }, opts: { wobble?: number; scale?: number; additive?: boolean; rise?: number } = {}): EnergyMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 }, uAlpha: { value: 1 }, uDeep: { value: new THREE.Color(c.deep) }, uMid: { value: new THREE.Color(c.mid) }, uHot: { value: new THREE.Color(c.hot) },
      uWobble: { value: opts.wobble ?? 0.25 }, uScale: { value: opts.scale ?? 2 }, uRise: { value: opts.rise ?? 1.5 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uWobble, uScale, uRise; varying vec3 vN; varying vec3 vV; varying float vNoise;
      ${NOISE}
      void main(){
        vNoise = fbm(position * uScale - vec3(0., uTime * uRise, uTime * .4));
        vec3 p = position + normal * (vNoise - .45) * uWobble;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        vN = normalize(normalMatrix * normal + vec3(1e-5)); vV = normalize(-mv.xyz + vec3(1e-5));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uDeep, uMid, uHot; uniform float uAlpha; varying vec3 vN; varying vec3 vV; varying float vNoise;
      void main(){
        float f = clamp(dot(normalize(vN), normalize(vV)), 0., 1.);
        float e = clamp(f * .75 + (vNoise - .4) * 1.3, 0., 1.);
        vec3 col = mix(uDeep, uMid * 1.1, smoothstep(.08, .5, e));
        col = mix(col, uHot * 1.45, smoothstep(.55, .95, e));
        float a = smoothstep(.02, .32, f + (vNoise - .5) * .5) * uAlpha;
        if (a < .01) discard;
        gl_FragColor = vec4(col, a);
      }`,
  }) as unknown as EnergyMaterial;
}
