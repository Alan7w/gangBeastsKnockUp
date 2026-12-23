// Light that makes vinyl look like vinyl: soft reflections of a simple painted
// studio, and haze that thickens with depth so high places feel high.

import * as THREE from '../vendor/three.module.js';

// Fog that also depends on height. Everything above y = -1.5 is clear of it.
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth;\n varying float vFogY;\n#endif';
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
 vFogDepth = - mvPosition.z;
 vec4 fogSpot = vec4( transformed, 1.0 );
 #ifdef USE_INSTANCING
  fogSpot = instanceMatrix * fogSpot;
 #endif
 vFogY = ( modelMatrix * fogSpot ).y;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor;
 varying float vFogDepth;
 varying float vFogY;
 #ifdef FOG_EXP2
  uniform float fogDensity;
 #else
  uniform float fogNear;
  uniform float fogFar;
 #endif
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
 #ifdef FOG_EXP2
  float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
 #else
  float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
 #endif
 float fogDeep = 1.0 - smoothstep( -15.0, -1.5, vFogY );
 fogFactor = 1.0 - ( 1.0 - fogFactor ) * ( 1.0 - 0.66 * fogDeep );
 gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;

// A tiny scene of glowing panels, blurred into a reflection map.
export function studio(renderer, { top, side, floor, sun, at }) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(side);
  const panel = (color, glow, w, h, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(glow), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  const [x, y, z] = at;
  const l = 9 / Math.hypot(x, y, z);
  panel(top, 1.1, 30, 30, 0, 12, 0.01);
  panel(floor, 0.75, 30, 30, 0, -7, 0.01);
  panel(sun, 11, 4.6, 3.6, x * l, y * l, z * l);
  panel('#ffffff', 2.6, 7, 1.7, -x * l * 0.9, 4.5, z * l * 0.7);
  const g = new THREE.PMREMGenerator(renderer);
  const t = g.fromScene(s, 0.035).texture;
  g.dispose();
  s.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
  });
  return t;
}
