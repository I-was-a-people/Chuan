/* ====================================================================
   共享 uniform / 实时平面反射 / 湖面倒影贴图
   文件：js/30-reflection.js    载入顺序：05 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 5 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ======================= 共享 uniform 与几何工具 ======================= */
var U = {
  uTime: { value: 0 },
  uWind: { value: new T.Vector2(WIND.x, WIND.y) },
  uH0: { value: GRASS_H0 },
  uCam: { value: new T.Vector2(0, 0) },
  uWindAmp: { value: 1.0 },             // 风力滑块：只改倒伏幅度，不改颜色
  uCam3: { value: new T.Vector3() },    // 相机世界坐标：水面菲涅尔视角反射用
  uReflTex: { value: null },            // 实时平面反射纹理
  uReflMat: { value: new T.Matrix4() }, // 世界坐标 -> 反射纹理的投影矩阵
  uReflValid: { value: 0 },
  uReflGain: { value: REFL_GAIN },
  /* 场景交互：人物踩草、涉水 */
  uHeroPos:   { value: new T.Vector2(0, 0) },
  uHeroDir:   { value: new T.Vector2(0, -1) },
  uHeroPress: { value: 0 },
  uTrail:     { value: [new T.Vector2(0, 0), new T.Vector2(0, 0), new T.Vector2(0, 0)] },
  uTrailStr:  { value: new T.Vector3(0, 0, 0) },
  uWake:      { value: new T.Vector3(0, 0, 0) },   // x / z / 强度
  uWakeT:     { value: 0 }
};

/* ============ 实时平面反射：湖面真的映出周围山脉 / 森林 / 天空 ============ */
/* 算法取自 Three r128 官方 Reflector：镜像相机 + 斜近裁剪面。
   这里的水面永远是水平面，所以可以特化：所有湖共享一张反射图，
   采样用世界坐标投影（不含物体矩阵），多湖、多水位都能正确对齐。 */
var REFL = {
  rt: null, cam: new T.PerspectiveCamera(),
  mat: new T.Matrix4(), plane: new T.Plane(),
  normal: new T.Vector3(0, 1, 0), planePos: new T.Vector3(),
  camPos: new T.Vector3(), rot: new T.Matrix4(),
  look: new T.Vector3(), view: new T.Vector3(), target: new T.Vector3(),
  up: new T.Vector3(), clip: new T.Vector4(), q: new T.Vector4(),
  hidden: [], ready: false
};
function reflSize() {
  return [Math.max(256, Math.round(window.innerWidth * pixelRatio * 0.5)),
          Math.max(160, Math.round(window.innerHeight * pixelRatio * 0.5))];
}
function initReflection() {
  var s = reflSize();
  REFL.rt = new T.WebGLRenderTarget(s[0], s[1], {
    minFilter: T.LinearFilter, magFilter: T.LinearFilter,
    format: T.RGBAFormat, depthBuffer: true, stencilBuffer: false
  });
  REFL.rt.texture.generateMipmaps = false;
  REFL.rt.texture.encoding = T.LinearEncoding;   // 渲染到 RT 时输出线性色，采样后可直接当反照率用
  U.uReflTex.value = REFL.rt.texture;
}
initReflection();

/* 人物走过草丛：沿前进方向压倒，身后留 3 段会慢慢弹回的倒伏轨迹。
   用常量下标访问数组，兼容 WebGL1 的 GLSL ES 1.00。 */
var GLSL_PRESS = [
  'uniform vec2 uHeroPos;',
  'uniform vec2 uHeroDir;',
  'uniform float uHeroPress;',
  'uniform vec2 uTrail[3];',
  'uniform vec3 uTrailStr;',
  'float gPressAt(vec2 p){',
  '  float k = (1.0 - smoothstep(1.4, 7.5, length(p - uHeroPos))) * uHeroPress;',
  '  float t0 = (1.0 - smoothstep(1.2, 6.0, length(p - uTrail[0]))) * uTrailStr.x;',
  '  float t1 = (1.0 - smoothstep(1.2, 6.0, length(p - uTrail[1]))) * uTrailStr.y;',
  '  float t2 = (1.0 - smoothstep(1.2, 6.0, length(p - uTrail[2]))) * uTrailStr.z;',
  '  return clamp(max(max(k, t0*0.82), max(t1, t2)*0.82), 0.0, 1.0);',
  '}',
  'vec2 gPushDir(vec2 p){',
  '  vec2 d = normalize(uHeroDir + vec2(0.0001));',
  '  float lat = dot(p - uHeroPos, vec2(-d.y, d.x));',
  '  return normalize(d + vec2(-d.y, d.x) * clamp(lat*0.09, -0.55, 0.55));',
  '}'
].join('\n');

var GLSL_COMMON = [
  'uniform float uTime;',
  'uniform vec2 uWind;',
  'uniform float uH0;',
  'attribute float aPart;',
  'attribute float aFacet;',
  'attribute float aPhase;',
  'attribute float aWave;',
  'attribute float aSeed;',
  'attribute float aStiff;',
  'uniform float uWindAmp;',
  'float gPhase(float t,float ph){ return fract((t+ph)/3.6); }',
  'float gBreak(float p){ return smoothstep(0.26,0.38,p)*(1.0-smoothstep(0.60,0.82,p)); }',
  'float gCrack(float p){ return smoothstep(0.38,0.48,p)*(1.0-smoothstep(0.60,0.73,p)); }',
  'float gShard(float p){ return smoothstep(0.32,0.45,p)*(1.0-smoothstep(0.58,0.82,p)); }',
  'vec3 gRot(vec3 v,vec3 k,float a){ float c=cos(a),s=sin(a); return v*c+cross(k,v)*s+k*dot(k,v)*(1.0-c); }',
  'vec2 gWorld(){ return vec2(instanceMatrix[3][0],instanceMatrix[3][2]); }',
  'float gWave(vec2 p,vec2 w,float t){ return 0.5+0.5*sin(dot(p,w)*0.075 - t*1.25); }',
  'float gWind(vec2 p,vec2 w,float t){',
  '  float s=dot(p,w);',
  '  float a=0.5+0.5*sin(s*0.052 - t*1.10);',
  '  float b=0.5+0.5*sin(s*0.128 - t*2.25 + 1.4);',
  '  float c=0.5+0.5*sin(s*0.018 - t*0.46);',
  '  return clamp(a*0.50 + b*0.20 + c*0.34, 0.0, 1.0);',
  '}',
  'float gFade(vec2 p,vec2 c){ return 1.0-smoothstep(120.0,290.0,length(p-c)); }',
  GLSL_PRESS
].join('\n');

function toNon(g) { return g.index ? g.toNonIndexed() : g; }
function combine(parts) {
  var list = [], total = 0, i, k;
  for (i = 0; i < parts.length; i++) { var g = toNon(parts[i].geo); list.push(g); total += g.attributes.position.count; }
  var pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
  var nm = new T.Matrix3(), v = new T.Vector3(), n = new T.Vector3(), off = 0;
  for (i = 0; i < list.length; i++) {
    var g2 = list[i], p = g2.attributes.position, nn = g2.attributes.normal, m = parts[i].matrix;
    nm.getNormalMatrix(m);
    for (k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k).applyMatrix4(m);
      pos[(off + k) * 3] = v.x; pos[(off + k) * 3 + 1] = v.y; pos[(off + k) * 3 + 2] = v.z;
      if (nn) n.fromBufferAttribute(nn, k).applyMatrix3(nm).normalize(); else n.set(0, 1, 0);
      nor[(off + k) * 3] = n.x; nor[(off + k) * 3 + 1] = n.y; nor[(off + k) * 3 + 2] = n.z;
    }
    off += p.count;
    if (list[i] !== parts[i].geo) list[i].dispose();
  }
  var out = new T.BufferGeometry();
  out.setAttribute('position', new T.BufferAttribute(pos, 3));
  out.setAttribute('normal', new T.BufferAttribute(nor, 3));
  out.computeBoundingSphere();
  return out;
}
function mat4(x, y, z, sx, sy, sz, ry) {
  var m = new T.Matrix4();
  m.compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(0, ry || 0, 0)), new T.Vector3(sx, sy, sz));
  return m;
}
/* 棱面块：只有平面三角，没有任何曲面 */
function facetedBlob(seed, strength) {
  var g = new T.IcosahedronGeometry(1, 0);
  var p = g.attributes.position, r = mulberry32(Math.floor(seed * 1000) + 3);
  var jx = (r() - 0.5) * 0.5, jy = (r() - 0.5) * 0.5, jz = (r() - 0.5) * 0.5;
  for (var i = 0; i < p.count; i++) {
    var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    var n = 1 + (hash2(Math.floor((x + 2) * 7 + seed), Math.floor((z + 2) * 7 + seed)) - 0.5) * strength;
    p.setXYZ(i, (x + jx) * n, (y + jy) * n, (z + jz) * n);
  }
  g.computeVertexNormals();
  return toNon(g);
}

/* ============ 湖面倒影贴图：程序化像素生成，不依赖任何外部图片 ============ */
/* uv.y 大的一侧 = 远岸 / 水天交界；山峰倒影朝下，近岸是天空与云的倒影 */
function makeLakeTexture(seed) {
  var W = 256, H = 256, buf = new Uint8Array(W * H * 4);
  var lr = mulberry32(Math.floor(seed * 7919) + 29), pk = [];
  for (var i = 0; i < 9; i++) pk.push({ u: lr(), h: 0.10 + lr() * 0.30, w: 0.045 + lr() * 0.13 });
  function ridge(u) {
    var v = 0.055;
    for (var j = 0; j < pk.length; j++) {
      var d = Math.abs(u - pk[j].u); d = Math.min(d, 1 - d);
      if (d < pk[j].w) v += pk[j].h * Math.pow(1 - d / pk[j].w, 1.25);
    }
    return v;
  }
  for (var y = 0; y < H; y++) {
    var v = y / (H - 1);
    for (var x = 0; x < W; x++) {
      var u = x / (W - 1);
      var R = 38 + (1 - v) * 14, G = 50 + (1 - v) * 16, B = 58 + (1 - v) * 18;
      // 真实水面把倒影切成横向短条：两层不同频率的水平波，越远越碎
      var stripe = 0.55 * Math.sin(v * 296 + Math.sin(u * 21) * 3.2)
                 + 0.45 * Math.sin(v * 113 + u * 8.5);
      var breakAmt = 0.055 + 0.10 * v;
      if (v < 0.40) {
        var cloud = Math.exp(-Math.pow((u - 0.28) * 3.1, 2)) * 0.8
                  + Math.exp(-Math.pow((u - 0.72) * 3.6, 2)) * 0.6;
        var sk = (0.34 + cloud * 0.55) * (0.50 + v * 0.9) * (1 + stripe * breakAmt * 1.6);
        R = lerp(R, 205, sk); G = lerp(G, 200, sk); B = lerp(B, 190, sk);
      }
      var mtnTop = 1 - ridge(u);
      if (v > mtnTop) {
        var shade = 0.58 + 0.42 * Math.sin(u * 41 + v * 9) * Math.sin(u * 17 - v * 5);
        var rock = (10 + 16 * shade) * (1 - stripe * breakAmt * 1.2);
        R = lerp(R, rock, 0.90); G = lerp(G, rock + 5, 0.90); B = lerp(B, rock + 10, 0.90);
      }
      if (v > 0.40 && v < 0.485 + 0.012 * Math.sin(u * 60)) {
        R *= 0.68; G *= 0.70; B *= 0.70;
      }
      var fogBand = Math.exp(-Math.pow((v - 0.455) * 26, 2));
      R = lerp(R, 205, fogBand * 0.62); G = lerp(G, 202, fogBand * 0.62); B = lerp(B, 194, fogBand * 0.62);
      // 越靠近水天交界，倒影越被水纹揉开、对比越低
      var blur = smooth(0.50, 1.0, v) * 0.30;
      R = lerp(R, 92, blur); G = lerp(G, 100, blur); B = lerp(B, 106, blur);
      var fine = Math.sin(v * 520 + u * 3) * 1.5 + stripe * 2.4;
      var k = (y * W + x) * 4;
      buf[k] = clamp(R + fine, 0, 255);
      buf[k + 1] = clamp(G + fine, 0, 255);
      buf[k + 2] = clamp(B + fine, 0, 255);
      buf[k + 3] = 255;
    }
  }
  var tex = new T.DataTexture(buf, W, H, T.RGBAFormat);
  tex.encoding = T.sRGBEncoding;
  tex.minFilter = T.LinearFilter; tex.magFilter = T.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
var WATER_MATS = [];
for (var lti = 0; lti < 4; lti++) {
  var wmat = new T.MeshBasicMaterial({
    map: makeLakeTexture(lti * 2.37 + 0.8), color: 0xd0d4d4,
    side: T.DoubleSide, fog: true
  });
  /* 倒影不是死贴图：片元里用多层细波扰动 uv，山影与云影随水纹轻微流动。
     水面圆盘本身完全水平、不弯曲，符合「水不要弯曲」的要求。 */
  wmat.onBeforeCompile = function (sh) {
    sh.uniforms.uTime = U.uTime;
    sh.uniforms.uCam3 = U.uCam3;
    sh.uniforms.uReflTex = U.uReflTex;
    sh.uniforms.uReflMat = U.uReflMat;
    sh.uniforms.uReflValid = U.uReflValid;
    sh.uniforms.uReflGain = U.uReflGain;
    sh.uniforms.uWake = U.uWake;
    sh.uniforms.uWakeT = U.uWakeT;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform mat4 uReflMat;\nvarying vec4 vReflCoord;')
      .replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvReflCoord = uReflMat * vec4(vWPos, 1.0);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', [
        '#include <common>',
        'uniform float uTime;',
        'uniform vec3 uCam3;',
        'uniform sampler2D uReflTex;',
        'uniform float uReflValid;',
        'uniform float uReflGain;',
        'varying vec4 vReflCoord;',
        'varying vec3 vWPos;',
        'uniform vec3 uWake;',
        'uniform float uWakeT;',
        'float wHash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }',
        'float wNoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);',
        '  return mix(mix(wHash(i),wHash(i+vec2(1.0,0.0)),u.x), mix(wHash(i+vec2(0.0,1.0)),wHash(i+vec2(1.0,1.0)),u.x),u.y); }'
      ].join('\n'))
      .replace('#include <map_fragment>', [
        '#ifdef USE_MAP',
        '  vec2 wuv = vUv;',
        '  float wt = uTime;',
        // 人物脚下的扩散波：以世界坐标算距离，跟镜头/贴图朝向无关
        '  float wDist = length(vWPos.xz - uWake.xy);',
        '  float wakeWave = (sin(wDist*1.10 - uWakeT*7.0)*exp(-wDist*0.070)',
        '                 + sin(wDist*2.30 - uWakeT*11.0 + 1.2)*exp(-wDist*0.115)*0.55) * uWake.z;',
        // 四层不同尺度 / 方向 / 速度的毛细波：倒影被竖向拉长断裂，不是平移一张死图
        // 湍流噪声打破正弦周期；calm 让水面出现局部平静区，不是整片齐抖
        '  float turb = wNoise(wuv*9.0 + vec2(wt*0.09, -wt*0.06));',
        '  float calm = 0.42 + 0.58*wNoise(wuv*2.6 + vec2(11.3, 4.7));',
        '  float amp = 0.45 + 0.95*calm;',
        '  float wa = sin(wuv.y*218.0 + wt*1.55 + sin(wuv.x*30.0)*2.1 + turb*3.4);',
        '  float wb = sin(wuv.y*94.0  - wt*0.98 + wuv.x*16.0 + turb*2.2);',
        '  float wc = sin(wuv.x*142.0 + wt*0.66 + sin(wuv.y*47.0)*1.4);',
        '  float wd = sin((wuv.x*0.72 + wuv.y*1.30)*61.0 - wt*0.39 + turb*1.6);',
        '  wuv.x += (wa*0.0022 + wb*0.0013 + wc*0.0009 + wd*0.0007)*amp;',
        '  wuv.y += (wa*0.0034 - wb*0.0018 + wd*0.0012)*amp;',
        '  wuv.x += wakeWave*0.0042;',
        '  wuv.y += wakeWave*0.0060;',
        '  vec2 blur = vec2(wa*0.0026, wb*0.0042)*(0.30 + 0.70*calm);',
        '  vec4 t0 = texture2D( map, wuv );',
        '  vec4 t1 = texture2D( map, wuv + blur );',
        '  vec4 t2 = texture2D( map, wuv - blur*0.65 );',
        '  vec4 texelColor = t0*0.50 + t1*0.30 + t2*0.20;',
        '  texelColor = mapTexelToLinear( texelColor );',
        '  diffuseColor *= texelColor;',
        // 波峰提亮：看得见一圈圈从人物脚下推出的真实水纹
        '  float wakeCrest = pow(max(0.0, sin(wDist*1.10 - uWakeT*7.0)), 14.0)',
        '                   * exp(-wDist*0.055) * uWake.z;',
        '  diffuseColor.rgb += vec3(0.052,0.064,0.072) * wakeCrest;',
        // 菲涅尔：平视几乎全是天空反射，俯视能看进深水 —— 真实水最标志性的变化
        '  vec3 vdir = normalize( uCam3 - vWPos );',
        '  float fres = pow( 1.0 - clamp(abs(vdir.y), 0.0, 1.0), 3.0 );',
        '  diffuseColor.rgb *= mix( 0.70, 1.06, fres );',
        '  diffuseColor.rgb += vec3(0.020, 0.026, 0.031) * fres;',
        // 岸边浅水：倒影减弱、水色转浅灰，湖岸不再是一刀切的硬边
        '  float rr = length( vUv - vec2(0.5) ) * 2.0;',
        '  float bank = smoothstep( 0.74, 1.0, rr );',
        '  diffuseColor.rgb = mix( diffuseColor.rgb, vec3(0.105,0.118,0.112), bank*0.42 );',
        // 两层随水纹游走的碎光，暮光下极淡
        '  float sp1 = pow( max(0.0, sin(wuv.y*311.0 + wt*1.9 + sin(wuv.x*53.0)*2.6 + turb*5.0)), 26.0 );',
        '  float sp2 = pow( max(0.0, sin(wuv.y*167.0 - wt*1.3 + wuv.x*29.0)), 40.0 );',
        '  diffuseColor.rgb += vec3(0.034,0.036,0.037) * (sp1*0.70 + sp2*0.50) * (0.35 + 0.65*fres);',
        // 实时平面反射：映出的是场景里真实的山脉、森林、天空，不是假剪影贴图
        '  vec2 ruv = vec2(-1.0);',
        '  if (vReflCoord.w > 0.0001) ruv = vReflCoord.xy / vReflCoord.w;',
        '  ruv += vec2(wa*0.0016 + wc*0.0008, wb*0.0024)*amp;',
        '  ruv += vec2(wakeWave*0.0019, wakeWave*0.0028);',
        '  float inside = step(0.0,ruv.x)*step(ruv.x,1.0)*step(0.0,ruv.y)*step(ruv.y,1.0);',
        '  vec3 rc = texture2D( uReflTex, clamp(ruv, vec2(0.002), vec2(0.998)) ).rgb * uReflGain;',
        '  float rw = uReflValid*inside*(0.34 + 0.52*fres)*(1.0 - bank*0.50);',
        '  diffuseColor.rgb = mix( diffuseColor.rgb, rc, rw );',
        '#endif'
      ].join('\n'));
  };
  WATER_MATS.push(wmat);
}
