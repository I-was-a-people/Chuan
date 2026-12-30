/* ====================================================================
   世界材质 MAT 与着色器注入
   文件：js/35-materials.js    载入顺序：06 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 6 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ======================= 材质 ======================= */
var MAT = {};
MAT.ground = new T.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, flatShading: true,
  side: T.DoubleSide, transparent: false, opacity: 1, roughness: 0.95, metalness: 0.0 });
MAT.trunk = new T.MeshStandardMaterial({ color: COL.trunk, flatShading: true, side: T.DoubleSide });
MAT.crown = new T.MeshStandardMaterial({ color: COL.crown, flatShading: true, side: T.DoubleSide, emissive: 0x37432f, emissiveIntensity: 0.06 });
MAT.rock = new T.MeshStandardMaterial({ color: COL.rock, flatShading: true, side: T.DoubleSide });
MAT.ripple = new T.MeshBasicMaterial({ color: COL.ripple, transparent: true, opacity: 0.17, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending });
MAT.mist = new T.MeshBasicMaterial({ map: DOT_TEX, color: 0xd6d8d2, transparent: true, opacity: 0.12, side: T.DoubleSide, depthWrite: false, fog: true });

/* 塞尔达式景物材质：全部是实体棱面，不用贴图 */
MAT.flowerA = new T.MeshStandardMaterial({ color: COL.flowerA, flatShading: true, side: T.DoubleSide, emissive: 0x54492f, emissiveIntensity: 0.10 });
MAT.flowerB = new T.MeshStandardMaterial({ color: COL.flowerB, flatShading: true, side: T.DoubleSide, emissive: 0x42364c, emissiveIntensity: 0.10 });
MAT.bush    = new T.MeshStandardMaterial({ color: COL.bush, flatShading: true, side: T.DoubleSide, emissive: 0x24331f, emissiveIntensity: 0.06 });
MAT.cloud   = new T.MeshStandardMaterial({ color: COL.cloud, flatShading: true, side: T.DoubleSide,
             emissive: 0xb8c2c4, emissiveIntensity: 0.13, fog: false,
             transparent: true, opacity: 0.32, depthWrite: false });   // 半透明，不写深度，山体永远在云后清晰
/* 角色 =「光」：亮白躯体 + 冷灰折纸外框 + 发光核心，全是有厚度的实体棱面 */
MAT.heroShell = new T.MeshStandardMaterial({ color: COL.heroShell, flatShading: true, side: T.DoubleSide,
  transparent: false, emissive: 0xaebfd0, emissiveIntensity: 0.32, roughness: 0.42, metalness: 0.06 });
MAT.heroFrame = new T.MeshStandardMaterial({ color: COL.heroFrame, flatShading: true, side: T.DoubleSide,
  transparent: false, emissive: 0x7f97ac, emissiveIntensity: 0.18, roughness: 0.55 });
MAT.heroCore  = new T.MeshStandardMaterial({ color: COL.heroCore, flatShading: true, side: T.DoubleSide,
  emissive: 0xffe2a0, emissiveIntensity: 1.05 });
MAT.heroRing  = new T.MeshStandardMaterial({ color: 0xffffff, flatShading: true, side: T.DoubleSide,
  emissive: 0xffdc9c, emissiveIntensity: 0.85 });

/* 人物涉水：脚下扩散的同心波纹环；水面本身仍是绝对水平的一张面 */
MAT.wake = new T.MeshBasicMaterial({ color: 0xdcefff, transparent: true, opacity: 0.30,
  side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending, fog: true });
var WAKE_RINGS = [], wakeGroup = new T.Group();
for (var wi = 0; wi < 4; wi++) {
  var wring = new T.Mesh(new T.RingGeometry(0.88, 1.0, 72), MAT.wake.clone());
  wring.rotation.x = -Math.PI * 0.5;
  wring.frustumCulled = false; wring.visible = false;
  wring.userData.noRef = true;
  wakeGroup.add(wring); WAKE_RINGS.push(wring);
}
scene.add(wakeGroup);

/* 地面：整片低地都铺上细密草海纹理 + 沿风向行进的草浪明暗，远处不会露出空地 */
MAT.ground.onBeforeCompile = function (sh) {
  sh.uniforms.uTime = U.uTime; sh.uniforms.uWind = U.uWind;
  sh.uniforms.uHeroPos = U.uHeroPos; sh.uniforms.uHeroDir = U.uHeroDir;
  sh.uniforms.uHeroPress = U.uHeroPress; sh.uniforms.uTrail = U.uTrail;
  sh.uniforms.uTrailStr = U.uTrailStr;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying float vSlopeY;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position,1.0)).xyz;\nvSlopeY = normal.y;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying float vSlopeY;\nuniform float uTime;\nuniform vec2 uWind;\n' + GLSL_GREGION + '\n' + GLSL_PRESS)
    .replace('#include <color_fragment>', [
      '#include <color_fragment>',
      'float low = 1.0 - smoothstep(4.0, 20.0, vWPos.y);',
      // 缓坡草甸：法线朝上且不高的地方同样铺草皮，山脊陡岩保持冷灰
      'float gentle = smoothstep(0.60, 0.94, vSlopeY) * (1.0 - smoothstep(180.0, 300.0, vWPos.y));',
      'float cover = max(low, gentle*0.86) * gRegion(vWPos.xz);',
      'float press = gPressAt(vWPos.xz);',
      'float sG = dot(vWPos.xz, normalize(uWind));',
      'float wvA = 0.5+0.5*sin(sG*0.052 - uTime*1.10);',
      'float wvB = 0.5+0.5*sin(sG*0.128 - uTime*2.25 + 1.4);',
      'float wvC = 0.5+0.5*sin(sG*0.018 - uTime*0.46);',
      'float wvAll = clamp(wvA*0.50 + wvB*0.20 + wvC*0.34, 0.0, 1.0) * (1.0 - 0.88*press);',
      // 细密草叶纹理：两层交叉高频纹，白地面上也不露空地
      // 低频柔纹 + 行进草浪：一片连续的草毯，不是密密麻麻的小网点
      'float bpA = 0.5+0.5*sin(vWPos.x*0.013+1.7)*sin(vWPos.z*0.011-0.9);',
      'float bpB = 0.5+0.5*sin(vWPos.x*0.037-2.3+vWPos.z*0.021);',
      'float fine = sin(vWPos.x*2.2 + sin(vWPos.z*1.4)*1.2 + bpA*2.6) * sin(vWPos.z*2.5 + sin(vWPos.x*1.7)*1.1 + bpB*2.2);',
      'float fine2 = sin((vWPos.x + vWPos.z*0.6)*3.8 + uTime*0.22 + bpB*1.9) * sin((vWPos.z - vWPos.x*0.4)*3.4 + bpA*1.7);',
      'float gr = 0.5 + 0.20*fine + 0.13*fine2;',
      'vec3 gcol = mix(vec3(0.76,0.77,0.74), vec3(0.94,0.95,0.92), gr*0.55 + wvAll*0.30 + 0.12);',
      'gcol *= 0.90 + 0.14*bpA + 0.06*bpB;',
      // 被踩过的草皮：顺着人物前进方向压平、颜色压暗，过一会儿自己弹回来
      'gcol = mix(gcol, vec3(0.58,0.60,0.56), press*0.42);',
      'diffuseColor.rgb = mix(diffuseColor.rgb, gcol, cover*0.78);'
    ].join('\n'));
};
MAT.mist.onBeforeCompile = function (sh) {
  sh.uniforms.uTime = U.uTime;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uTime;')
    .replace('#include <begin_vertex>', [
      'vec3 transformed = vec3(position);',
      'transformed.x += sin(uTime*0.10)*2.0;'
    ].join('\n'));
};

/* 草：细长方锥，底部一节永不倒；多层行进草浪 + 连续柔软弯曲 + 与波前同步的折断重组；全程 GPU */
MAT.grass = new T.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, flatShading: true, side: T.DoubleSide, emissive: 0x1d2a12, emissiveIntensity: 0.08 });
MAT.grass.onBeforeCompile = function (sh) {
  sh.uniforms.uTime = U.uTime; sh.uniforms.uWind = U.uWind;
  sh.uniforms.uH0 = U.uH0; sh.uniforms.uCam = U.uCam;
  sh.uniforms.uWindAmp = U.uWindAmp;
  sh.uniforms.uHeroPos = U.uHeroPos; sh.uniforms.uHeroDir = U.uHeroDir;
  sh.uniforms.uHeroPress = U.uHeroPress; sh.uniforms.uTrail = U.uTrail;
  sh.uniforms.uTrailStr = U.uTrailStr;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nuniform vec2 uCam;\n' + GLSL_COMMON)
    .replace('#include <color_vertex>', [
      '#include <color_vertex>',
      // 明暗条纹跟着同一道风浪走，形成视频里滚动的草海明暗带
      'float windC = gWind(gWorld(), uWind, uTime);',
      'float ckC = gCrack(gPhase(uTime, aWave));',
      'vec2 cW = gWorld();',
      'float bpA = 0.5+0.5*sin(cW.x*0.013+1.7)*sin(cW.y*0.011-0.9);',
      'float bpB = 0.5+0.5*sin(cW.x*0.037-2.3+cW.y*0.021);',
      'vColor.rgb *= (0.66 + 0.52*windC) * (0.82 + 0.30*bpA + 0.10*bpB) * (0.92 + 0.08*aStiff);',  /* v23：草浪明暗更强，看得出一波波滚过 */
      // 折断瞬间只做中性提亮，不改色相
      'vColor.rgb = mix(vColor.rgb, min(vColor.rgb*1.30 + vec3(0.05), vec3(1.0)), ckC*0.55);'
    ].join('\n'))
    .replace('#include <begin_vertex>', [
      'vec3 transformed = vec3(position);',
      'vec2 wXZ = gWorld();',
      'float fade = gFade(wXZ, uCam);',
      'float hy = clamp(position.y, 0.0, 1.0);',
      // 底部一节 up=0 永远直立；往上位移连续增大，草是弯的、不是折的
      'float up = clamp((hy - uH0)/(1.0 - uH0), 0.0, 1.0);',
      // 每株草有自己的相位 / 刚度 / 湍流：整体仍由同一道风浪推进，但不再像刷子一样齐步
      'float wind = gWind(wXZ + uWind*aSeed*0.42, uWind, uTime + aSeed*0.11);',
      'float shiver = sin(uTime*3.10 + dot(wXZ,uWind)*0.21 + aPhase)*0.022;',
      'float flutter = sin(uTime*5.1 + aSeed*2.7 + dot(wXZ,uWind)*0.55)*0.028;',
      'float bend = clamp((uWindAmp*(0.24 + 0.86*wind)*aStiff + shiver + flutter) * pow(up, 1.35), 0.0, 1.15);',
      'vec2 sideDir = vec2(-uWind.y, uWind.x);',
      'float side = sin(uTime*2.1 + aSeed*3.3 + dot(wXZ,uWind)*0.12)*0.035*up*up;',
      'float tw = sin(uTime*1.7 + aSeed*1.9)*0.14*up*up;',
      'vec2 cross0 = mat2(cos(tw),-sin(tw),sin(tw),cos(tw))*position.xz;',
      // 草叶沿垂直风向略展宽成扁叶：相邻草更容易搭接成片，仍是底小上长的平面方锥
      'cross0 += sideDir * dot(cross0, sideDir) * 0.55;',
      'transformed.x = cross0.x + uWind.x*bend + sideDir.x*side;',
      'transformed.z = cross0.y + uWind.y*bend + sideDir.y*side;',
      // 弧长近似：被压弯的草尖会明显降低，而不是原地平移
      'transformed.y = max(transformed.y - 0.46*bend*bend*up, 0.02*hy);',
      'float gp = gPhase(uTime, aWave);',
      'float bk = gBreak(gp);',
      'float ck = gCrack(gp);',
      'vec3 gaxis = normalize(vec3(uWind.y, 0.0, -uWind.x));',
      // 折断不再是刚体 80 度硬折，只是风浪顶上的额外加深；同一波前成片发生
      'float a1 = 0.02*sin(uTime*1.3 + aPhase*0.8) + bk*0.52*uWindAmp;',
      'float a2 = bk*0.30*uWindAmp;',
      'vec3 gh0 = vec3(0.0, uH0, 0.0);',
      'vec3 gh1 = vec3(0.0, 0.54, 0.0);',
      'if (aPart > 0.5) {',
      '  transformed = gRot(transformed-gh0, gaxis, a1) + gh0;',
      '  if (aPart > 1.5) {',
      '    vec3 gh1r = gRot(gh1-gh0, gaxis, a1) + gh0;',
      '    transformed = gRot(transformed-gh1r, gaxis, a2) + gh1r;',
      '  }',
      // 以下位移都乘 up，关节处为 0，底部与上部不会断开
      '  transformed.y -= bk*0.045*up;',
      '  transformed.xz += uWind*bk*0.07*up;',
      '  float sep = ck*0.020*up*(0.45+0.55*sin(aFacet*7.0+aPhase));',
      '  vec2 rad = normalize(vec2(position.x,position.z)+vec2(0.0001));',
      '  transformed.xz += rad*sep;',
      '}',
      // 人物踩过：整株沿行走方向被压倒（不是随风），底部方锥仍然不动
      'float press = gPressAt(wXZ);',
      'vec2 pd = gPushDir(wXZ);',
      'float pb = press * pow(up, 1.12) * 1.10;',
      'transformed.x += pd.x * pb;',
      'transformed.z += pd.y * pb;',
      'transformed.y = max(transformed.y - press*up*0.62, 0.02*hy);',
      'transformed.y *= mix(0.03, 1.0, fade);',
      'transformed.xz *= mix(0.45, 1.0, fade);'
    ].join('\n'));
};
MAT.shard = new T.MeshStandardMaterial({ color: COL.shard, flatShading: true, emissive: 0x3a4626, emissiveIntensity: 0.16 });
MAT.shard.onBeforeCompile = function (sh) {
  sh.uniforms.uTime = U.uTime; sh.uniforms.uWind = U.uWind; sh.uniforms.uH0 = U.uH0;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', [
      '#include <common>',
      'uniform float uTime; uniform float uH0; uniform vec2 uWind;',
      'attribute float aWave; attribute vec2 aDir; attribute float aSpin;',
      'float sPhase(float t,float ph){ return fract((t+ph)/3.6); }',
      'float sShard(float p){ return smoothstep(0.32,0.45,p)*(1.0-smoothstep(0.58,0.82,p)); }'
    ].join('\n'))
    .replace('#include <begin_vertex>', [
      'float sk = sShard(sPhase(uTime, aWave));',
      'float HH = instanceMatrix[1][1];',
      'vec3 q = position * (0.030*sk);',
      'float sa = uTime*aSpin + aWave*0.7;',
      'q.xz = mat2(cos(sa),-sin(sa),sin(sa),cos(sa))*q.xz;',
      'vec3 bp = vec3(0.0, uH0*HH, 0.0);',
      'vec3 lp = vec3(aDir.x, 0.035, aDir.y)*HH*0.28;',
      'vec3 ctr = mix(bp, lp, sk) + vec3(0.0, sin(sk*3.14159)*0.19*HH, 0.0);',
      'vec3 transformed = q + ctr;'
    ].join('\n'));
};
MAT.ripple.onBeforeCompile = function (sh) {
  sh.uniforms.uTime = U.uTime;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aWavePhase;')
    .replace('#include <begin_vertex>', [
      'vec3 transformed = vec3(position);',
      'float ph = aWavePhase;',
      // 细碎水纹沿同一方向缓慢漂移、忽明忽暗；水面圆盘仍是绝对水平
      // 每片朝自己的方向漂移、长度随时间呼吸：水纹会生长消退，不再整齐平移
      'vec2 dir = vec2(cos(ph), sin(ph));',
      'float drift = sin(uTime*0.48 + ph)*0.22;',
      'transformed.xz += dir*drift;',
      'float pulse = 0.55 + 0.45*sin(uTime*0.62 + ph*1.7);',
      'transformed.x *= pulse;',
      'transformed.y += sin(uTime*0.85 + ph)*0.006;',
      'float wa = sin(uTime*0.22 + ph)*0.13;',
      'transformed.xz = mat2(cos(wa),-sin(wa),sin(wa),cos(wa))*transformed.xz;'
    ].join('\n'));
};
