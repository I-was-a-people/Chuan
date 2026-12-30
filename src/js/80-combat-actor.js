/* ====================================================================
   战斗：环境贴图 / PBR 材质 / 武器几何 / Actor 构造
   文件：js/80-combat-actor.js    载入顺序：15 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 15 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ============================================================================
   v10 全反光：程序化 equirect 环境贴图（暖白天光 + 冷灰地面 + 太阳亮斑），
   经 PMREM 后作为 scene.environment 与所有 PBR 材质的 envMap。
   所有物体表面镜面反射天空与彼此，得到 3A 级金属/镜面质感。失败时安全降级。
   ============================================================================ */
var ENV_TEX = null;
(function buildEnvMap() {
  try {
    var c = document.createElement('canvas'); c.width = 1024; c.height = 512;
    var x = c.getContext('2d');
    /* 竖直渐变：顶部冷亮天光 → 地平线暖白 → 下方冷灰地面 */
    var g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.00, '#eef3f7');
    g.addColorStop(0.34, '#e6ecef');
    g.addColorStop(0.50, '#fff3e0');
    g.addColorStop(0.56, '#d8d2c8');
    g.addColorStop(1.00, '#7f8890');
    x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
    /* 太阳：一处高亮暖斑，让金属上有明确的高光来源 */
    var sg = x.createRadialGradient(300, 150, 4, 300, 150, 150);
    sg.addColorStop(0, 'rgba(255,248,224,1)');
    sg.addColorStop(0.25, 'rgba(255,238,200,0.75)');
    sg.addColorStop(1, 'rgba(255,230,190,0)');
    x.fillStyle = sg; x.fillRect(120, 0, 380, 320);
    /* 几条水平柔光带：镜面里能读到层次，不是一片死灰 */
    for (var b = 0; b < 5; b++) {
      var by = 250 + b * 46;
      x.fillStyle = 'rgba(255,255,255,' + (0.10 - b * 0.015) + ')';
      x.fillRect(0, by, 1024, 16);
    }
    var tex = new T.CanvasTexture(c);
    tex.mapping = T.EquirectangularReflectionMapping;
    if (T.sRGBEncoding !== undefined) tex.encoding = T.sRGBEncoding;
    var pmrem = new T.PMREMGenerator(renderer);
    try { pmrem.compileEquirectangularShader(); } catch (e) {}
    var rt = pmrem.fromEquirectangular(tex);
    ENV_TEX = rt.texture;
    scene.environment = ENV_TEX;
    try { tex.dispose(); pmrem.dispose(); } catch (e) {}
  } catch (e) {
    ENV_TEX = null;   /* 降级：仅靠提高 metalness + 现有灯光，仍比原来亮 */

  }

})();

/* 统一镜面化：地面/树/山/角色/武器全部更反光；保留不同材质的底色与发光。
   envMapIntensity 控制反射强度，roughness 越低越像镜面。 */
function mirrorize(m, rough, metal, envI) {
  if (!m || !m.isMeshStandardMaterial || m.__mirrorized) return;
  m.__mirrorized = true;
  if (ENV_TEX) m.envMap = ENV_TEX;
  m.metalness = Math.max(m.metalness || 0, metal);
  m.roughness = Math.min(m.roughness === undefined ? 1 : m.roughness, rough);
  if (m.envMapIntensity !== undefined) m.envMapIntensity = envI;
  if (m.needsUpdate !== undefined) m.needsUpdate = true;
}
(function applyMirror() {
  var mats = [];
  for (var k in MAT) if (MAT[k] && MAT[k].isMeshStandardMaterial) mats.push(MAT[k]);
  for (var k2 in CMAT) if (CMAT[k2] && CMAT[k2].isMeshStandardMaterial) mats.push(CMAT[k2]);
  for (var i = 0; i < mats.length; i++) {
    var m = mats[i];
    /* 地面与草皮：半镜面湿地/露珠反光；树皮/树冠：清漆般反光；山脉：岩面微光；角色/武器：强镜面 */
    if (m === MAT.ground)      mirrorize(m, 0.30, 0.38, 0.9);
    else if (m === MAT.grass)  mirrorize(m, 0.34, 0.30, 0.7);
    else if (m === MAT.trunk || m === MAT.crown || m === MAT.bush || m === MAT.flowerA || m === MAT.flowerB)
                               mirrorize(m, 0.28, 0.34, 0.9);
    else if (m === MAT.rock || m === MAT.cloud) mirrorize(m, 0.36, 0.30, 0.8);
    else                       mirrorize(m, 0.16, 0.62, 1.15);  /* 角色/武器/核心：镜面金属 */
  }
})();

/* ---------------- 几何工具：全部按面构造闭合 3D 实体 ---------------- */
function poly(V, F) {
  var pos = [], nor = [];
  for (var i = 0; i < F.length; i++) {
    var f = F[i], A = V[f[0]], B = V[f[1]], C = V[f[2]];
    var ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
    var vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    var L = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= L; ny /= L; nz /= L;
    pos.push(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2]);
    for (var k = 0; k < 3; k++) nor.push(nx, ny, nz);
  }
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  return g;
}
/* 2D 菱形 -> 3D 八面体（上下两锥底对底），有真实前后厚度 */
function diamond(w, h, d) {
  var V = [[0, h, 0], [0, -h, 0], [w, 0, 0], [0, 0, d], [-w, 0, 0], [0, 0, -d]], F = [];
  for (var i = 0; i < 4; i++) {
    var a = 2 + i, b = 2 + (i + 1) % 4;
    F.push([0, b, a]); F.push([1, a, b]);
  }
  return poly(V, F);
}
/* 有厚度的 3D 棱杆：胸甲内部折线、裂纹都用它，不是线段贴图 */
function rod(ax, ay, az, bx, by, bz, r) {
  var A = new T.Vector3(ax, ay, az), B = new T.Vector3(bx, by, bz);
  var dir = new T.Vector3().subVectors(B, A), len = dir.length() || 0.0001;
  var g = new T.CylinderGeometry(r, r, len, 4, 1);
  var m = new T.Matrix4().compose(
    new T.Vector3((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5),
    new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize()),
    new T.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}
/* 带曲度的 V 形折带（手绘第一节身体） */
function curveV(halfW, drop, thick, depth, n) {
  var V = [], F = [];
  for (var i = 0; i <= n; i++) {
    var t = -1 + 2 * i / n, u = Math.abs(t);
    var x = halfW * t, y = -drop * 0.5 + drop * (0.80 * u + 0.20 * u * u);
    V.push([x, y, -depth * 0.5], [x, y - thick, -depth * 0.5],
           [x, y, depth * 0.5], [x, y - thick, depth * 0.5]);
  }
  function quad(a, b, c, d) { F.push([a, b, c], [a, c, d]); }
  for (var s = 0; s < n; s++) {
    var A = 4 * s, B = 4 * (s + 1);
    quad(A + 0, B + 0, B + 1, A + 1);
    quad(A + 2, A + 3, B + 3, B + 2);
    quad(A + 0, A + 2, B + 2, B + 0);
    quad(A + 1, B + 1, B + 3, A + 3);
  }
  quad(0, 1, 3, 2); quad(4 * n, 4 * n + 2, 4 * n + 3, 4 * n + 1);
  return poly(V, F);
}
/* 真通孔的环状球壳：圆形中间空一块 */
function ringHead(R, holeRatio) {
  var hole = R * holeRatio;
  return new T.TorusGeometry((R + hole) * 0.5, (R - hole) * 0.5, 9, 24);
}
function pyramid(r, h, down) {
  var V = [[-r, 0, -r], [r, 0, -r], [r, 0, r], [-r, 0, r], [0, down ? -h : h, 0]];
  var F = [[4, 1, 0], [4, 2, 1], [4, 3, 2], [4, 0, 3], [0, 1, 2], [0, 2, 3]];
  return poly(V, F);
}

/* ---------------- 角色躯体 ---------------- */
function addPart(actor, geo, mat, x, y, z, rx, ry, rz) {
  var m = new T.Mesh(geo, mat);
  // 折线棱杆的顶点坐标已烘进几何体；不传位置时必须默认 (0,0,0)，否则整块网格坐标为 NaN
  m.position.set(x === undefined ? 0 : x, y === undefined ? 0 : y, z === undefined ? 0 : z);
  if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
  m.frustumCulled = false;
  actor.shell.add(m);
  actor.shellParts.push(m);
  return m;
}
/* 玩家：中空球环头 + 洞内漂浮小球；第一节身体按手绘 V 形曲度；身体宽于头 */
function buildPlayerBody(actor) {
  var HR = 1.58;
  actor.headRing = addPart(actor, ringHead(HR, 0.36), CMAT.pShell, 0, 11.90, 0);
  actor.headRing.userData.piece = 'head';      // 碎块系统：头部切成碎块
  addPart(actor, new T.TorusGeometry(HR * 0.37, 0.055, 4, 20), CMAT.pFrame, 0, 11.90, 0);
  actor.headCore = addPart(actor, new T.SphereGeometry(0.25, 14, 10), CMAT.pCore, 0, 11.90, 0);
  actor.headHalo = addPart(actor, new T.TorusGeometry(0.37, 0.04, 5, 16), CMAT.pCore, 0, 11.90, 0);
  var hg = glowSprite(0xfff0cf, 3.2, 0.42); hg.position.set(0, 11.90, 0); actor.shell.add(hg);
  /* 颈下小倒三角 */
  addPart(actor, diamond(0.58, 0.42, 0.50), CMAT.pFrame, 0, 10.32, 0);
  /* 第一节身体：曲度 V 形折带 */
  addPart(actor, curveV(1.92, 1.02, 0.30, 1.28, 8), CMAT.pFrame, 0, 9.72, 0);
  /* 胸身：宽 3.84 > 头 3.16，前后厚 2.5 */
  addPart(actor, diamond(1.92, 2.30, 1.25), CMAT.pShell, 0, 7.40, 0).userData.piece = 'chest';
  for (var fz = -1; fz <= 1; fz += 2) {
    var z = fz * 1.28;
    addPart(actor, rod(-1.92, 7.40, z, 0, 9.70, z, 0.050), CMAT.pFrame);
    addPart(actor, rod( 1.92, 7.40, z, 0, 9.70, z, 0.050), CMAT.pFrame);
    addPart(actor, rod(-1.92, 7.40, z, 0, 5.10, z, 0.050), CMAT.pFrame);
    addPart(actor, rod( 1.92, 7.40, z, 0, 5.10, z, 0.050), CMAT.pFrame);
    addPart(actor, rod(0, 9.70, z, 0, 5.10, z, 0.042), CMAT.pFrame);
    addPart(actor, rod(-1.05, 8.55, z, 1.05, 8.55, z, 0.042), CMAT.pFrame);
  }
  addPart(actor, diamond(0.32, 0.48, 0.32), CMAT.pFrame,  2.00, 7.40, 0, 0, 0,  0.30);
  addPart(actor, diamond(0.32, 0.48, 0.32), CMAT.pFrame, -2.00, 7.40, 0, 0, 0, -0.30);
  addPart(actor, diamond(0.80, 0.82, 0.66), CMAT.pFrame, 0, 4.66, 0);
  addPart(actor, diamond(0.66, 1.44, 0.62), CMAT.pShell, 0, 2.84, 0);
  for (var hz = -1; hz <= 1; hz += 2)
    addPart(actor, rod(-0.66, 2.84, hz * 0.64, 0.66, 2.84, hz * 0.64, 0.046), CMAT.pFrame);
  addPart(actor, diamond(0.38, 0.72, 0.38), CMAT.pFrame, 0, 0.72, 0);
  actor.wings = [
    addPart(actor, diamond(0.30, 0.62, 0.30), CMAT.pFrame,  1.08, 3.50, 0, 0, 0,  0.38),
    addPart(actor, diamond(0.30, 0.62, 0.30), CMAT.pFrame, -1.08, 3.50, 0, 0, 0, -0.38)
  ];
}
/* 人马座：方框＋十字＋中心圆、两侧浮點、外张翼、星形方块、三尖、心形领、收腰、末端菱形 */
function buildEnemyBody(actor) {
  /* 头框：方形外框 + 正反十字 + 中心圆环 + 中心小球 + 两侧浮點 */
  var Q = 1.28, dz = 0.55;
  for (var zz = -1; zz <= 1; zz += 2) {
    var z = zz * dz;
    addPart(actor, rod(-Q, 12.95 - Q, z,  Q, 12.95 - Q, z, 0.065), CMAT.eFrame);
    addPart(actor, rod(-Q, 12.95 + Q, z,  Q, 12.95 + Q, z, 0.065), CMAT.eFrame);
    addPart(actor, rod(-Q, 12.95 - Q, z, -Q, 12.95 + Q, z, 0.065), CMAT.eFrame);
    addPart(actor, rod( Q, 12.95 - Q, z,  Q, 12.95 + Q, z, 0.065), CMAT.eFrame);
    addPart(actor, rod(-Q, 12.95 - Q, z,  Q, 12.95 + Q, z, 0.048), CMAT.eFrame);
    addPart(actor, rod( Q, 12.95 - Q, z, -Q, 12.95 + Q, z, 0.048), CMAT.eFrame);
  }
  addPart(actor, rod(-Q, 12.95 - Q, -dz, -Q, 12.95 - Q, dz, 0.065), CMAT.eFrame);
  addPart(actor, rod( Q, 12.95 - Q, -dz,  Q, 12.95 - Q, dz, 0.065), CMAT.eFrame);
  addPart(actor, rod(-Q, 12.95 + Q, -dz, -Q, 12.95 + Q, dz, 0.065), CMAT.eFrame);
  addPart(actor, rod( Q, 12.95 + Q, -dz,  Q, 12.95 + Q, dz, 0.065), CMAT.eFrame);
  addPart(actor, new T.TorusGeometry(0.72, 0.085, 5, 18), CMAT.eShell, 0, 12.95, dz + 0.02);
  addPart(actor, new T.TorusGeometry(0.72, 0.085, 5, 18), CMAT.eShell, 0, 12.95, -dz - 0.02);
  addPart(actor, new T.SphereGeometry(0.20, 12, 9), CMAT.eCore, 0, 12.95, 0);
  actor.sideDots = [
    addPart(actor, new T.IcosahedronGeometry(0.16, 0), CMAT.eCore,  1.78, 12.95, 0),
    addPart(actor, new T.IcosahedronGeometry(0.16, 0), CMAT.eCore, -1.78, 12.95, 0)
  ];
  /* 外张翼：宽 V + 两端上翘尖角 + 中间倒三角 */
  addPart(actor, curveV(2.55, 1.15, 0.28, 1.05, 10), CMAT.eFrame, 0, 11.10, 0);
  addPart(actor, diamond(0.34, 0.78, 0.34), CMAT.eFrame,  2.52, 11.55, 0, 0, 0,  0.32);
  addPart(actor, diamond(0.34, 0.78, 0.34), CMAT.eFrame, -2.52, 11.55, 0, 0, 0, -0.32);
  addPart(actor, pyramid(0.36, 0.55, true), CMAT.eShell, 0, 10.60, 0);
  /* 星形方块：菱形 + 八向折线 */
  addPart(actor, diamond(1.05, 1.05, 0.80), CMAT.eShell, 0, 9.20, 0).userData.piece = 'chest';
  for (var sz = -1; sz <= 1; sz += 2) {
    var z2 = sz * 0.84;
    addPart(actor, rod(-1.05, 9.20, z2, 1.05, 9.20, z2, 0.042), CMAT.eFrame);
    addPart(actor, rod(0, 10.25, z2, 0, 8.15, z2, 0.042), CMAT.eFrame);
    addPart(actor, rod(-1.05, 9.20, z2, 0, 10.25, z2, 0.042), CMAT.eFrame);
    addPart(actor, rod( 1.05, 9.20, z2, 0, 10.25, z2, 0.042), CMAT.eFrame);
    addPart(actor, rod(-1.05, 9.20, z2, 0, 8.15, z2, 0.042), CMAT.eFrame);
    addPart(actor, rod( 1.05, 9.20, z2, 0, 8.15, z2, 0.042), CMAT.eFrame);
  }
  addPart(actor, pyramid(0.34, 0.52, true), CMAT.eFrame, 0, 8.05, 0);
  /* 三尖：中间长矛 + 两侧斜刃 */
  addPart(actor, diamond(0.34, 1.30, 0.34), CMAT.eShell, 0, 6.50, 0);
  addPart(actor, pyramid(0.30, 0.95, false), CMAT.eShell, 0, 7.65, 0);
  addPart(actor, diamond(0.28, 0.92, 0.28), CMAT.eFrame,  0.92, 6.50, 0, 0, 0,  0.52);
  addPart(actor, diamond(0.28, 0.92, 0.28), CMAT.eFrame, -0.92, 6.50, 0, 0, 0, -0.52);
  /* 心形 / 杯形领：开口向上的弧 + 顶端两个内扣小角 */
  var cup = new T.TorusGeometry(0.82, 0.15, 6, 22, Math.PI * 1.55);
  cup.rotateZ(Math.PI * 0.72);
  addPart(actor, cup, CMAT.eShell, 0, 4.95, 0);
  addPart(actor, diamond(0.24, 0.40, 0.24), CMAT.eFrame,  0.42, 5.55, 0, 0, 0, -0.6);
  addPart(actor, diamond(0.24, 0.40, 0.24), CMAT.eFrame, -0.42, 5.55, 0, 0, 0,  0.6);
  /* 收腰 + 末端菱形 */
  addPart(actor, diamond(0.52, 0.86, 0.52), CMAT.eFrame, 0, 3.72, 0);
  addPart(actor, diamond(0.52, 0.86, 0.52), CMAT.eFrame, 0, 2.60, 0);
  addPart(actor, diamond(0.76, 1.62, 0.72), CMAT.eShell, 0, 1.62, 0);
  for (var ez = -1; ez <= 1; ez += 2)
    addPart(actor, rod(-0.76, 1.62, ez * 0.74, 0.76, 1.62, ez * 0.74, 0.048), CMAT.eFrame);
  var eg = glowSprite(0xffc79a, 4.2, 0.36); eg.position.set(0, 12.95, -0.9); actor.shell.add(eg);
}
/* 核心：自身的极简版 —— 方块 + 底下倒三角锥 */
function makeCore(cfg) {
  var g = new T.Group(), m = mkMat(cfg.coreColor, cfg.coreColor, 1.7);
  var cube = new T.Mesh(new T.BoxGeometry(1.05, 1.05, 1.05), m); cube.position.y = 0.72; g.add(cube);
  var cone = new T.Mesh(new T.ConeGeometry(0.82, 1.26, 3), m);
  cone.rotation.x = Math.PI; cone.rotation.y = Math.PI / 6; cone.position.y = -0.12; g.add(cone);
  var sp = glowSprite(cfg.coreColor, 5.0, 0.55); g.add(sp);
  g.visible = false;
  return g;
}

/* ---------------- 武器：约身体 1/10，全部悬浮 ---------------- */
var WDEF = {
  /* V15A 单把超长光剑：细长科幻光剑，剑身远长于身高 */
  longsword:{ label: '长光剑', attr: '超长科幻光剑 · 抬劈/横斩/蓄力重劈 + 剑刃光刺', color: 0xcfefff, mult: 1.10, fx: 'blade' },
  /* V14B 环绕飞剑：银白光直剑 ×2 + 宽厚弧刃重剑 ×1 */
  blade:  { label: '光刃', attr: '环绕直剑 · 银白细刃，近身自动刮伤', color: 0xeaf6ff, mult: 0.96, fx: 'blade' },
  cleaver:{ label: '重锋', attr: '环锋利刃 · 宽厚弧刃，蓄力重斩破防', color: 0xbcd8ff, mult: 1.28, fx: 'spike' },
  /* 玩家六组，颜色彼此分开，命中的爆发形状也各不相同 */
  ling:  { label: '零灵', attr: '引力回旋 · 远程发射并收回，去/回各判一次', color: 0x8fe4ff, mult: 1.15, fx: 'ripple' },
  light: { label: '光',   attr: '轨迹留光 · 命中致盲，对方短暂迟滞',       color: 0xffdc86, mult: 1.00, fx: 'blade' },
  frost: { label: '霜',   attr: '凝滞 · 命中留冰棱，削慢对方起手',         color: 0x76c8ff, mult: 0.94, fx: 'ice' },
  volt:  { label: '雷',   attr: '迅击 · 电弧连跳，出招最快',               color: 0xc3a2ff, mult: 1.10, fx: 'arc' },
  ring:  { label: '环',   attr: '格挡锚 · 围成圆圈更稳，可弹反',           color: 0x9db9ff, mult: 0.90, fx: 'rings' },
  wood:  { label: '木',   attr: '缠丝 · 连击段数最多，命中叠裂痕',         color: 0x9ee08a, mult: 1.08, fx: 'leaf' },
  /* 五个新首领各自的兵器，也不重色 */
  stone: { label: '磐',   attr: '重锤 · 破防，打歪会砸裂地面',             color: 0xe0bb84, mult: 1.34, fx: 'rubble' },
  blaze: { label: '烬',   attr: '灼烧 · 命中留下余烬，持续叠裂痕',         color: 0xff8a4e, mult: 1.16, fx: 'rubble' },
  shade: { label: '翳',   attr: '蚀影 · 出手无声，读招最难',               color: 0x9a7ccb, mult: 1.05, fx: 'rings' },
  mist:  { label: '白雾', attr: '雾障 · 命中留下雾区、遮蔽视野',           color: 0xdce7f5, mult: 0.85, fx: 'rings' },
  wedge: { label: '楔',   attr: '破甲 · 上挑判定，单发裂痕更深',           color: 0xffb98a, mult: 1.22, fx: 'spike' },
  tri:   { label: '三角', attr: '劈斩 · 自上而下，破防窗口短',             color: 0xffa07c, mult: 1.05, fx: 'spike' },
  ering: { label: '缚环', attr: '束缚 · 短暂锁住对方引力半径',             color: 0xffd2a8, mult: 0.88, fx: 'rings' },
  knot:  { label: '缠',   attr: '多段 · 一次挥动可连判两次',               color: 0xffc47c, mult: 0.95, fx: 'rings' }
};
var PLAYER_WEPS = [
  { k: 'longsword', n: 1 },   /* V15A 数字1：单把超长光剑，禁多武器/环绕剑 */
  { k: 'ling', n: 3 }, { k: 'light', n: 3 }, { k: 'frost', n: 2 },
  { k: 'volt', n: 2 }, { k: 'ring', n: 1 }, { k: 'wood', n: 3 }];
var ENEMY_WEPS  = [{ k: 'mist', n: 3 }, { k: 'wedge', n: 3 }, { k: 'tri', n: 3 },
                   { k: 'ering', n: 2 }, { k: 'knot', n: 4 }];

/* 五个新首领：外形、配色、兵器、战术都不同，也绝不照抄玩家或人马座。
   read=读玩家起手的概率，guard=格挡意识，dodge=闪避意识，feint=佯攻，
   aggr=压迫性，reach=偏爱交战距离，phase=裂痕过半后的凶暴程度。 */
var BOSS_SPEC = [
  { name: '石胎·磐', style: 'bulwark', glow: 0xe0bb84, coreColor: 0xf3d8a6,
    atkMin: 8, atkMax: 52, reach: 7.0, read: 0.28, guard: 0.62, dodge: 0.10,
    feint: 0.10, aggr: 0.62, phase: 0.9, weps: [{ k: 'stone', n: 2 }, { k: 'wedge', n: 1 }],
    off: [24, -10] },
  { name: '霜魄·寒', style: 'frost', glow: 0x76c8ff, coreColor: 0xbfeaff,
    atkMin: 6, atkMax: 44, reach: 12.5, read: 0.55, guard: 0.35, dodge: 0.72,
    feint: 0.45, aggr: 0.52, phase: 1.15, weps: [{ k: 'frost', n: 2 }, { k: 'tri', n: 1 }],
    off: [-34, 18] },
  { name: '雷脊·迅', style: 'volt', glow: 0xc3a2ff, coreColor: 0xe0d0ff,
    atkMin: 7, atkMax: 48, reach: 5.5, read: 0.48, guard: 0.28, dodge: 0.60,
    feint: 0.62, aggr: 0.92, phase: 1.35, weps: [{ k: 'volt', n: 2 }, { k: 'knot', n: 1 }],
    off: [8, 38] },
  { name: '镜相·妄', style: 'mirror', glow: 0x9a7ccb, coreColor: 0xd8c2ff,
    atkMin: 9, atkMax: 58, reach: 9.0, read: 0.88, guard: 0.86, dodge: 0.42,
    feint: 0.78, aggr: 0.58, phase: 1.25, weps: [{ k: 'shade', n: 2 }, { k: 'ering', n: 1 }],
    off: [-18, -36] },
  { name: '渊喉·蚀', style: 'abyss', glow: 0xff8a4e, coreColor: 0xffc79a,
    atkMin: 10, atkMax: 66, reach: 8.5, read: 0.60, guard: 0.48, dodge: 0.30,
    feint: 0.40, aggr: 0.74, phase: 1.55, weps: [{ k: 'blaze', n: 2 }, { k: 'stone', n: 1 }],
    off: [46, 30] }
];
var BOSS_PAL = {
  bulwark: { shell: 0xd9c6a2, frame: 0x8f7c5e, core: 0xffe6ac, dark: 0x4a4033, headR: 1.45, hole: 0.30, headX: 0.10 },
  frost:   { shell: 0xa8dcf2, frame: 0x5a8fb0, core: 0xe8fbff, dark: 0x2b4d63, headR: 1.30, hole: 0.46, headX: -0.16 },
  volt:    { shell: 0xbaa8e8, frame: 0x62528e, core: 0xf0e4ff, dark: 0x322a4d, headR: 1.26, hole: 0.38, headX: 0.30 },
  mirror:  { shell: 0xc4b2dd, frame: 0x74628f, core: 0xf2e6ff, dark: 0x352c48, headR: 1.50, hole: 0.42, headX: -0.10 },
  abyss:   { shell: 0xe2a27c, frame: 0x8d4e3c, core: 0xffd2a4, dark: 0x40241e, headR: 1.36, hole: 0.33, headX: 0.06 }
};
/* 四个几何小怪的配色：三角锥 / 正方形 / 菱形 / 圆形，比首领简单得多 */
BOSS_PAL.tetra   = { shell: 0xf0c9a0, frame: 0xb98a5e, core: 0xffe0b0, dark: 0x4a3524, headR: 1.28, hole: 0.40, headX: 0 };
BOSS_PAL.cube    = { shell: 0xc8d6e2, frame: 0x72889c, core: 0xeaf4ff, dark: 0x2f3d4a, headR: 1.30, hole: 0.34, headX: 0 };
BOSS_PAL.diamond = { shell: 0xe0c2ee, frame: 0x8b6aa4, core: 0xf6e6ff, dark: 0x3a2846, headR: 1.26, hole: 0.44, headX: 0 };
BOSS_PAL.sphere  = { shell: 0xbfe4cf, frame: 0x6e9d82, core: 0xe6fff0, dark: 0x2c4738, headR: 1.34, hole: 0.38, headX: 0 };
function buildMobBody(actor, shape) {
  var P = BOSS_PAL[shape], G = actor.cfg.glow;
  var A = mkMat(P.shell, G, 0.72), B = mkMat(P.frame, G, 0.46), C = mkMat(P.core, G, 1.5);
  actor.bmat = [A, B, C, mkMat(P.dark, 0x000000, 0.12)];
  function bp(geo, mat, x, y, z, rx, ry, rz, zone) {
    var m = addPart(actor, geo, mat, x, y, z, rx, ry, rz);
    if (zone) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      actor.zones.push({ mesh: m, kind: zone, hits: 0, mat: mat });
      /* 碎块系统：中心身体与头部切成碎块（见 js/78-combat-pieces.js） */
      if (zone === 'head' || zone === 'chest') m.userData.piece = zone;
    }
    return m;
  }
  /* 头：球开真孔，孔里浮着小球（所有角色统一规则） */
  var HR = P.headR;
  actor.headRing = bp(heroRingHead(HR, P.hole), A, 0, 11.55, 0, 0, 0, 0, 'head');
  actor.headCore = bp(new T.SphereGeometry(0.23, 12, 9), C, 0, 11.55, 0);
  actor.headHalo = bp(new T.TorusGeometry(HR * P.hole, 0.045, 4, 16), C, 0, 11.55, -HR * 0.92);
  /* 身子就是这一几何本身，宽于头、有前后厚度，都是闭合实体 */
  var body;
  if (shape === 'tetra') body = new T.TetrahedronGeometry(2.45, 0);
  else if (shape === 'cube') body = new T.BoxGeometry(3.50, 4.40, 2.60);
  else if (shape === 'diamond') body = new T.OctahedronGeometry(2.55, 0);
  else body = new T.SphereGeometry(2.05, 10, 7);
  bp(body, A, 0, 7.10, 0, 0, 0.14, 0, 'chest');
  bp(diamond(0.95, 1.20, 0.78), B, 0, 4.35, 0, 0, 0, 0, 'waist');
  bp(bossPrism(0.85, 2.10, 0.80, 5, 0.6), A, 0.95, 2.25, 0.05, 0, 0, 0.10, 'leg');
  bp(bossPrism(0.85, 2.10, 0.80, 5, 1.2), A, -0.95, 2.25, -0.05, 0, 0, -0.10, 'leg');
  bp(pyramid(0.72, 0.92, true), B, 0, 0.52, 0);
  var eg = glowSprite(P.core, 3.4, 0.28);
  eg.position.set(0, 11.55, -0.9); actor.shell.add(eg);
}
/* V13_WEAPONS_BEGIN */
/* ---------------- 兵器造型：剑 / 弓 / 锤，按 kind 绑定材质 ----------------
   命中判定走抽象 swingPos，与这里的外形无关；这里只负责让武器一眼能认出是
   剑、弓还是锤，并用不同材质（金属/石/木/冰/雷/暗影）彼此区分。            */
/* V14B 科幻光剑造型：有厚度的发光刃 + 护手 + 柄，没有方块感 */
function scifiBladeGeo(len, wide, curve) {
  var h = len * 0.5, w = wide, t = 0.05, V = [
    [-w, -h, 0], [0, -h, t], [w, -h, 0], [0, -h, -t],
    [-w * 0.7, h * 0.72, curve], [0, h * 0.72, t * 0.7 + curve], [w * 0.7, h * 0.72, curve], [0, h * 0.72, -t * 0.7 + curve],
    [w * 0.5, h, curve * 1.4]
  ], F = [], i;
  for (i = 0; i < 4; i++) { var a = i, b = (i + 1) % 4; F.push([a, b, 4 + b], [a, 4 + b, 4 + a]); }
  for (i = 0; i < 4; i++) F.push([4 + i, 4 + (i + 1) % 4, 8]);
  F.push([0, 2, 1], [0, 3, 2]);
  return poly(V, F);
}
var WFORM = {
  longsword: { form: 'greatblade', mat: 'spirit' },  /* V15A 超长光剑 */
  blade:   { form: 'scifi', mat: 'spirit' },   /* 银白细长光直剑 */
  cleaver: { form: 'scifiheavy', mat: 'gold' },/* 宽厚弧刃重剑 */
  /* 玩家六组 */
  ling:  { form: 'sword', mat: 'spirit' },  /* 零灵：青色灵体长剑 */
  light: { form: 'sword', mat: 'gold'   },  /* 光：圣金阔剑 */
  frost: { form: 'sword', mat: 'ice'    },  /* 霜：冰晶细剑 */
  volt:  { form: 'bow',   mat: 'volt'   },  /* 雷：紫电弓 */
  ring:  { form: 'hammer',mat: 'steel'  },  /* 环：钢环锤 */
  wood:  { form: 'bow',   mat: 'wood'   },  /* 木：藤木弓 */
  /* 敌人 / 首领 */
  stone: { form: 'hammer',mat: 'stone'  },  /* 磐：巨岩锤 */
  blaze: { form: 'hammer',mat: 'lava'   },  /* 烬：熔岩战锤 */
  shade: { form: 'sword', mat: 'shadow' },  /* 翳：暗影匕 */
  mist:  { form: 'bow',   mat: 'mist'   },  /* 白雾：雾白弓 */
  wedge: { form: 'sword', mat: 'steel'  },  /* 楔：破甲楔剑 */
  tri:   { form: 'sword', mat: 'steel'  },  /* 三角：三棱剑 */
  ering: { form: 'hammer',mat: 'steel'  },  /* 缚环：束环锤 */
  knot:  { form: 'bow',   mat: 'wood'   }   /* 缠：缠丝弓 */
};
/* 材质预设：roughness 越低越光、metalness 越高越像金属，ice/ghost 走半透 */
var WMATS = {
  spirit: { rough: 0.16, metal: 0.55, ei: 1.25, glow: true  },
  gold:   { rough: 0.20, metal: 0.92, ei: 0.75 },
  ice:    { rough: 0.08, metal: 0.10, ei: 1.10, glow: true, opacity: 0.78 },
  volt:   { rough: 0.22, metal: 0.60, ei: 1.20, glow: true },
  steel:  { rough: 0.26, metal: 0.95, ei: 0.45 },
  wood:   { rough: 0.88, metal: 0.02, ei: 0.20 },
  stone:  { rough: 0.96, metal: 0.03, ei: 0.10 },
  lava:   { rough: 0.72, metal: 0.15, ei: 1.05, glow: true },
  shadow: { rough: 0.40, metal: 0.35, ei: 0.55, opacity: 0.82 },
  mist:   { rough: 0.30, metal: 0.05, ei: 0.85, glow: true, opacity: 0.70 }
};
function wmat(color, preset) {
  var p = WMATS[preset] || WMATS.steel;
  var extra = { roughness: p.rough, metalness: p.metal };
  if (p.opacity !== undefined) { extra.transparent = true; extra.opacity = p.opacity; extra.depthWrite = false; }
  return mkMat(color, p.glow ? color : 0x101018, p.ei, extra);
}
/* 剑：一根有厚度的四棱刃 + 护手 + 柄 + 柄首，剑尖朝 +Y，刃有中脊亮线 */
function swordGeo() {
  var V = [
    [-0.14, -0.10, 0], [0, -0.10, 0.055], [0.14, -0.10, 0], [0, -0.10, -0.055],
    [-0.11, 0.52, 0], [0, 0.52, 0.040], [0.11, 0.52, 0], [0, 0.52, -0.040],
    [0, 0.86, 0]
  ], F = [], i;
  for (i = 0; i < 4; i++) { var a = i, b = (i + 1) % 4; F.push([a, b, 4 + b], [a, 4 + b, 4 + a]); }
  for (i = 0; i < 4; i++) F.push([4 + i, 4 + (i + 1) % 4, 8]);
  F.push([0, 2, 1], [0, 3, 2]);
  return poly(V, F);
}
/* 弓：两段弧形弓臂（rod 折线近似）+ 弓弦 + 握把，竖持，弦在 -Z 面 */
function buildBow(g, mat, edgeMat, gripMat) {
  function put(geo, m) { var o = new T.Mesh(geo, m); o.frustumCulled = false; g.add(o); return o; }
  var segs = 8, last = null;
  for (var i = 0; i <= segs; i++) {
    var t = i / segs, y = -1.08 + 2.16 * t;                    /* V22 弓身加长：1.44 -> 2.16 */
    var z = 0.30 * (1 - Math.pow(2 * t - 1, 2));   /* 中段向 +Z 弯，两端回收 */
    var pt = [0, y, z];
    if (last) put(rod(last[0], last[1], last[2], pt[0], pt[1], pt[2], 0.050), mat);
    last = pt;
  }
  put(rod(0, -1.08, 0, 0, 1.08, 0, 0.014), edgeMat);          /* 弓弦（随弓身加长） */
  put(new T.BoxGeometry(0.15, 0.30, 0.15), gripMat);           /* 握把 */
  put(new T.OctahedronGeometry(0.06, 0), edgeMat).position.set(0, 1.08, 0);
  put(new T.OctahedronGeometry(0.06, 0), edgeMat).position.set(0, -1.08, 0);
}
/* 锤：锤柄 + 锤头（按材质换几何：石=十二面体 / 熔岩=锥冠 / 钢=方块）+ 端面 */
function buildHammer(g, mat, edgeMat, matKey) {
  function put(geo, m) { var o = new T.Mesh(geo, m); o.frustumCulled = false; g.add(o); return o; }
  put(new T.CylinderGeometry(0.075, 0.075, 1.05, 8), mat).position.y = -0.14;  /* V16 圆柱柄 */
  put(rod(0, -0.62, 0, 0, 0.34, 0, 0.05), mat);               /* 柄芯 */
  if (matKey === 'stone') {
    put(new T.DodecahedronGeometry(0.36, 0), mat).position.y = 0.46;
    put(new T.BoxGeometry(0.30, 0.10, 0.30), edgeMat).position.y = 0.10;
  } else if (matKey === 'lava') {
    put(new T.CylinderGeometry(0.10, 0.34, 0.52, 6), mat).position.y = 0.52;
    for (var k = 0; k < 5; k++) {
      var spike = new T.Mesh(new T.ConeGeometry(0.07, 0.22, 4), edgeMat);
      spike.position.set(Math.cos(k * 1.256) * 0.26, 0.74, Math.sin(k * 1.256) * 0.26);
      spike.frustumCulled = false; g.add(spike);
    }
  } else { /* steel */
    put(new T.BoxGeometry(0.56, 0.34, 0.34), mat).position.y = 0.48;
    put(new T.BoxGeometry(0.62, 0.07, 0.40), edgeMat).position.y = 0.48;
  }
  put(new T.IcosahedronGeometry(0.07, 0), edgeMat).position.y = -0.66;
}

/* V22 漂浮几何：形状只由「武器种类」决定——不同武器飘的形状不同；
   玩家与敌人拿同一种武器时，因走同一个 weaponMesh(kind) 而天然形状一致。 */
function floatGeoFor(kind) {
  var wf = WFORM[kind] || {}, form = wf.form;
  /* 弓：弧形弓臂（辨识度最高），不同弓弧度/粗细各异 */
  if (form === 'bow') {
    if (kind === 'volt') return new T.TorusGeometry(0.34, 0.050, 4, 12, Math.PI * 1.15);
    if (kind === 'wood') return new T.TorusGeometry(0.39, 0.062, 4, 12, Math.PI * 1.30);
    if (kind === 'mist') return new T.TorusGeometry(0.32, 0.044, 4, 12, Math.PI * 1.05);
    return new T.TorusGeometry(0.37, 0.055, 4, 12, Math.PI * 1.22);   /* knot 缠丝弓 */
  }
  /* 锤：锤头形（环锤=环、岩锤=石块、熔岩锤=锥冠锤头），带柄感 */
  if (form === 'hammer') {
    if (kind === 'ring')  return new T.TorusGeometry(0.30, 0.11, 6, 14);
    if (kind === 'stone') return new T.DodecahedronGeometry(0.38, 0);
    if (kind === 'blaze') return new T.CylinderGeometry(0.22, 0.34, 0.50, 6);
    if (kind === 'ering') return new T.TorusGeometry(0.26, 0.095, 6, 14);
  }
  /* 剑 / 匕：细长剑刃或剑尖，段数与宽窄带各武器特征 */
  switch (kind) {
    case 'longsword': return new T.ConeGeometry(0.09, 0.94, 3);   /* 光剑：超长三棱刃 */
    case 'blade':     return new T.ConeGeometry(0.11, 0.80, 4);   /* 直剑：四棱刃 */
    case 'cleaver':   return new T.BoxGeometry(0.26, 0.74, 0.09); /* 重剑：宽扁刃 */
    case 'ling':      return new T.ConeGeometry(0.13, 0.78, 5);   /* 零灵：五棱灵刃 */
    case 'light':     return new T.OctahedronGeometry(0.42, 0);   /* 光：八面圣刃 */
    case 'frost':     return new T.ConeGeometry(0.10, 0.86, 4);   /* 霜：四棱冰刃 */
    case 'shade':     return new T.TetrahedronGeometry(0.44, 0);  /* 翳：影匕 */
    case 'wedge':     return new T.ConeGeometry(0.20, 0.70, 3);   /* 楔：楔形刃 */
    case 'tri':       return new T.ConeGeometry(0.16, 0.74, 3);   /* 三角：三棱刃 */
    default:          return new T.ConeGeometry(0.12, 0.78, 4);
  }
}
function weaponMesh(kind, color) {
  var g = new T.Group();
  var cfg = WFORM[kind] || { form: 'sword', mat: 'steel' };
  var mat = wmat(color, cfg.mat);
  var edgeMat = mkMat(0xffffff, color, 0.55, { roughness: 0.25, metalness: 0.4 });
  var gripMat = mkMat(0x2b2630, 0x000000, 0, { roughness: 0.9, metalness: 0.05 });
  var shapeMeshes = [];                         /* V16 造型本体：变形时聚拢成剑 */
  function put(geo, m) { var o = new T.Mesh(geo, m); o.frustumCulled = false; g.add(o); shapeMeshes.push(o); return o; }
  if (cfg.form === 'greatblade') {
    /* V19：白色发光光条（参照视频）——高亮内核 + 半透外晕 + 短柄，长度低于身高 3/5。
       剑身朝向由 swingOrientation 对齐挥砍轨迹切线：横斩躺平横扫、竖劈竖直劈下。 */
    var L = 2.8;                                   /* V19 含柄/尖未缩放≈4.3，×1.9≈8.2，身高14的≈59%，低于3/5 */
    var coreMat = mkMat(color, color, 2.2, { roughness: 0.05, metalness: 0.0,
      transparent: true, opacity: 0.98, blending: T.AdditiveBlending, depthWrite: false });
    var haloMat = mkMat(0xffffff, color, 1.4, { roughness: 0.1, metalness: 0.0,
      transparent: true, opacity: 0.34, blending: T.AdditiveBlending, depthWrite: false });
    var core = put(new T.CylinderGeometry(0.05, 0.05, L, 8), coreMat);  /* V19 更细：贴合视频光条 */
    core.position.y = 0.1;
    var halo = put(new T.CylinderGeometry(0.15, 0.15, L, 8), haloMat);  /* V19 外晕收窄 */
    halo.position.y = 0.1;
    var tip = put(new T.ConeGeometry(0.15, 0.55, 8), haloMat);  /* V19 剑尖收窄 */
    tip.position.y = L * 0.5 + 0.35;
    put(rod(0, -L * 0.5, 0, 0, -L * 0.5 - 0.72, 0, 0.09), gripMat);   /* 短柄 */
    put(new T.OctahedronGeometry(0.13, 0), edgeMat).position.y = -L * 0.5 - 0.78;
  } else if (cfg.form === 'scifi' || cfg.form === 'scifiheavy') {
    var heavy = cfg.form === 'scifiheavy';
    put(scifiBladeGeo(heavy ? 0.92 : 1.02, heavy ? 0.19 : 0.10, heavy ? 0.10 : 0.02), mat);
    put(rod(0, -0.30, 0.06, 0, (heavy ? 0.70 : 0.80), 0.04, 0.014), edgeMat); /* 刃光中脊 */
    put(rod(-0.22, -0.32, 0, 0.22, -0.32, 0, 0.035), edgeMat);                 /* 护手 */
    put(rod(0, -0.32, 0, 0, -0.60, 0, 0.040), gripMat);                         /* 柄 */
    put(new T.OctahedronGeometry(0.07, 0), edgeMat).position.y = -0.63;
  } else if (cfg.form === 'bow') {
    buildBow(g, mat, edgeMat, gripMat);
  } else if (cfg.form === 'hammer') {
    buildHammer(g, mat, edgeMat, cfg.mat);
  } else {
    var blade = put(swordGeo(), mat);
    put(rod(0, -0.05, 0.060, 0, 0.78, 0.045, 0.012), edgeMat);   /* 刃中脊亮线 */
    put(rod(-0.24, -0.10, 0, 0.24, -0.10, 0, 0.038), edgeMat);   /* 护手 */
    put(rod(0, -0.10, 0, 0, -0.42, 0, 0.045), gripMat);          /* 柄 */
    put(new T.IcosahedronGeometry(0.08, 0), edgeMat).position.y = -0.46;
  }
  /* V16 方块变形：不用时散布成小正方体，出招时先拼合再压扁展开成兵器 */
  var cubes = [], boxGeo = (typeof floatGeoFor === 'function' ? floatGeoFor(kind) : new T.ConeGeometry(0.30, 0.72, 3));  /* V22 漂浮几何按武器种类区分：不同武器不同形状，敌我同武器同形 */
  var cubeMat = mkMat(color, color, 1.05, { roughness: 0.28, metalness: 0.52 });
  for (var ci = 0; ci < 7; ci++) {
    var cb = new T.Mesh(boxGeo, cubeMat); cb.frustumCulled = false; g.add(cb);
    var ang = ci / 7 * Math.PI * 2;
    cb.userData.scatter = new T.Vector3(Math.cos(ang) * 2.35, (ci % 3 - 1) * 1.0 + 0.4, Math.sin(ang) * 2.35);
    cb.userData.assemble = new T.Vector3(0, -2.7 + ci * 0.9, 0);
    cb.position.copy(cb.userData.scatter);
    cubes.push(cb);
  }
  g.userData.morph = { shape: shapeMeshes, cubes: cubes };  /* V16_MORPH */
  var sp = glowSprite(color, 2.2, 0.42); g.add(sp);  /* 必须最后：finalizeWeapons 取 last child */
  return g;
}

/* V16 方块->兵器变形：swingW>0 出招中拼合成剑，待机散成小方块 */
function updateV16Morph(w) {
  var mo = w.group && w.group.userData && w.group.userData.morph;
  if (!mo) return;
  var target = (w.swingW > 0.03 || w.state === 'out' || w.state === 'back') ? 1 : 0;
  if (w.morphT === undefined) w.morphT = 1;
  w.morphT += (target - w.morphT) * 0.22;                       /* 慢过渡，不瞬变 */
  var t = w.morphT;
  var gather = Math.max(0, Math.min(1, t / 0.55));             /* 方块聚拢进度 */
  var fade = Math.max(0.02, 1 - Math.max(0, (t - 0.42) / 0.58));/* 方块淡出 */
  for (var i = 0; i < mo.cubes.length; i++) {
    var c = mo.cubes[i];
    c.visible = t < 0.985;
    /* V22 待机：三棱锥绕身体公转（绕 Y 轴转散布位），出招时收拢拼合 */
    var orbitA = (typeof performance !== 'undefined' ? performance.now() * 0.0009 : 0) + i * 0.9;
    var sc = c.userData.scatter, ca = Math.cos(orbitA), sa = Math.sin(orbitA);
    var sx = sc.x * ca - sc.z * sa, sz = sc.x * sa + sc.z * ca;
    c.position.lerpVectors({ x: sx, y: sc.y, z: sz }, c.userData.assemble, gather);
    c.position.x = sx + (c.userData.assemble.x - sx) * gather;
    c.position.y = sc.y + (c.userData.assemble.y - sc.y) * gather;
    c.position.z = sz + (c.userData.assemble.z - sz) * gather;
    c.scale.setScalar(fade);
    c.rotation.y += 0.03; c.rotation.x += 0.02;
  }
  var sy = Math.max(0.02, Math.min(1, (t - 0.28) / 0.72));     /* 聚拢后压扁->展开成兵器 */
  for (var j = 0; j < mo.shape.length; j++) {
    mo.shape[j].visible = t > 0.24;
    mo.shape[j].scale.y = sy;
  }
}
/* V13_WEAPONS_END */

/* ---------------- 四维背后裂隙 ----------------
   角色是四维生物，武器不凭空出现：背后张开一道极小的四维空间（超立方体在
   三维里的投影：内外两个线框立方 + 八条连接棱），兵器从里面慢慢飘出来。 */
function makeRift(actor, color) {
  var g = new T.Group();
  g.position.set(0, CORE_Y + 0.55, 2.45);       // 背后 +Z：第三人称相机正对这一面，尺寸很小
  g.scale.setScalar(0.46);
  var outer = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(2.0, 2.0, 2.0)),
    new T.LineBasicMaterial({ color: color, transparent: true, opacity: 0.62,
      blending: T.AdditiveBlending, depthWrite: false }));
  var inner = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(1.05, 1.05, 1.05)),
    new T.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45,
      blending: T.AdditiveBlending, depthWrite: false }));
  var arr = new Float32Array(8 * 6);
  var lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(arr, 3));
  var links = new T.LineSegments(lg, new T.LineBasicMaterial({ color: color,
    transparent: true, opacity: 0.32, blending: T.AdditiveBlending, depthWrite: false }));
  var face = new T.Mesh(new T.PlaneGeometry(1.5, 1.5),
    new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.18,
      side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }));
  var sp = glowSprite(color, 3.0, 0.30);
  g.add(outer, inner, links, face, sp);
  g.userData.noRef = true;
  g.visible = false;
  actor.root.add(g);
  return { group: g, outer: outer, inner: inner, links: links, face: face, sp: sp,
           t: 0, open: 0 };
}
function updateRift(rift, dt, want) {
  rift.t += dt;
  rift.open += (want - rift.open) * Math.min(1, dt * 3.2);
  rift.group.visible = rift.open > 0.02;
  if (!rift.group.visible) return;
  /* 内外立方沿不同轴反向自转 + 呼吸缩放，就是四维超立方体投影到三维的样子 */
  rift.outer.rotation.y = rift.t * 0.55; rift.outer.rotation.x = rift.t * 0.31;
  rift.inner.rotation.y = -rift.t * 1.15; rift.inner.rotation.z = rift.t * 0.83;
  var b = 0.82 + Math.sin(rift.t * 3.3) * 0.16;
  rift.inner.scale.setScalar(b);
  rift.face.rotation.z = rift.t * 0.7;
  rift.face.material.opacity = 0.24 * rift.open;
  rift.sp.material.opacity = 0.36 * rift.open;
  rift.outer.material.opacity = 0.62 * rift.open;
  rift.inner.material.opacity = 0.45 * rift.open;
  var pa = rift.links.geometry.attributes.position, k = 0;
  for (var i = 0; i < 8; i++) {
    var sx = (i & 1) ? 1 : -1, sy = (i & 2) ? 1 : -1, sz = (i & 4) ? 1 : -1;
    pa.setXYZ(k++, sx * 1.0, sy * 1.0, sz * 1.0);
    pa.setXYZ(k++, sx * 0.525 * b, sy * 0.525 * b, sz * 0.525 * b);
  }
  pa.needsUpdate = true;
  rift.links.material.opacity = 0.32 * rift.open;
}

/* ---------------- 五个新首领的躯体 ----------------
   规则不变：头是「球开真孔 + 孔里浮小球」，身体一定宽于头，
   每一件都由几何面缝成有前后厚度的闭合实体，不是平面拉长。
   五个彼此不同：截面、层次、倾角、比例都手工调过，不做统一模板缩放。 */
function bossPrism(r, h, d, n, skew) {
  var V = [], F = [];
  for (var i = 0; i < n; i++) {
    var a = Math.PI * 2 * i / n + skew;
    var k = 0.82 + 0.30 * ((i * 7) % 5) / 5;
    V.push([Math.cos(a) * r * k, -h * 0.5, Math.sin(a) * d * k]);
    V.push([Math.cos(a) * r * k * 0.88, h * 0.5, Math.sin(a) * d * k * 0.88]);
  }
  for (var j = 0; j < n; j++) {
    var p = j * 2, q = ((j + 1) % n) * 2;
    F.push([p, q, q + 1], [p, q + 1, p + 1]);
    F.push([1, p + 1, q + 1]); F.push([0, q, p]);
  }
  return poly(V, F);
}
function buildBossBody(actor, style) {
  var P = BOSS_PAL[style], G = actor.cfg.glow;
  var A = mkMat(P.shell, G, 0.72), B = mkMat(P.frame, G, 0.46),
      C = mkMat(P.core, G, 1.5), D = mkMat(P.dark, 0x000000, 0.12);
  actor.bmat = [A, B, C, D];
  function bp(geo, mat, x, y, z, rx, ry, rz, zone) {
    var m = addPart(actor, geo, mat, x, y, z, rx, ry, rz);
    if (zone) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      actor.zones.push({ mesh: m, kind: zone, hits: 0, mat: mat });
      /* 碎块系统：中心身体与头部切成碎块（见 js/78-combat-pieces.js） */
      if (zone === 'head' || zone === 'chest') m.userData.piece = zone;
    }
    return m;
  }
  /* 头：球开真孔，孔里那颗小球才是本体 */
  var HR = P.headR;
  actor.headRing = bp(heroRingHead(HR, P.hole), A, P.headX, 11.90, 0, 0, 0, 0, 'head');
  actor.headCore = bp(new T.SphereGeometry(0.23, 12, 9), C, P.headX, 11.90, 0);
  actor.headHalo = bp(new T.TorusGeometry(HR * P.hole, 0.045, 4, 16), C,
                      P.headX, 11.90, -HR * 0.92);

  if (style === 'bulwark') {
    /* 石胎·磐：六棱厚躯 + 三层错落岩甲 + 短粗下肢；宽 4.9 > 头 2.9 */
    bp(bossPrism(2.45, 4.30, 1.35, 6, 0.18), A, 0, 7.35, 0, 0, 0.12, 0, 'chest');
    bp(new T.BoxGeometry(3.30, 0.92, 1.90), B, -0.18, 9.35, 0.10, 0, 0.08, -0.06, 'plate');
    bp(new T.BoxGeometry(2.60, 0.80, 1.70), B, 0.30, 5.55, -0.10, 0, -0.10, 0.05, 'plate');
    bp(diamond(1.05, 1.30, 0.85), B,  2.20, 8.55, 0, 0, 0,  0.26, 'shoulder');
    bp(diamond(1.10, 1.18, 0.82), B, -2.25, 8.45, 0, 0, 0, -0.30, 'shoulder');
    bp(bossPrism(1.05, 2.20, 0.85, 5, 0.6), A,  0.95, 2.30, 0.06, 0, 0,  0.10, 'leg');
    bp(bossPrism(1.00, 2.15, 0.86, 5, 1.2), A, -0.98, 2.28, -0.05, 0, 0, -0.12, 'leg');
    bp(pyramid(0.75, 0.95, true), B, 0, 0.55, 0);
  } else if (style === 'frost') {
    /* 霜魄·寒：细长三棱主身 + 长短不一的悬浮冰棱肩，刻意不对称 */
    bp(bossPrism(2.05, 5.40, 1.05, 3, 0.30), A, 0, 7.20, 0, 0, 0.22, 0.05, 'chest');
    bp(rod(-1.90, 9.20, 0.85, 1.85, 5.40, -0.80, 0.11), B, 0, 0, 0, 0, 0, 0, 'brace');
    bp(rod( 1.90, 9.15, -0.80, -1.85, 5.35, 0.85, 0.11), B, 0, 0, 0, 0, 0, 0, 'brace');
    var fh = [1.55, 1.10, 1.85, 0.95, 1.40, 1.20];
    for (var fi = 0; fi < 6; fi++) {
      var side = fi % 2 ? 1 : -1;
      var ice = new T.ConeGeometry(0.28 + fi * 0.025, fh[fi], 3);
      bp(ice, fi % 3 === 0 ? C : B, side * (1.55 + fi * 0.14),
         9.95 - fi * 0.42, (fi % 3 - 1) * 0.55, 0.2 * fi, 0, side * (0.30 + fi * 0.09), 'ice');
    }
    bp(diamond(0.92, 1.55, 0.72), A, 0, 3.35, 0, 0, 0.2, 0, 'waist');
    bp(pyramid(0.70, 1.65, true), C, 0.12, 1.15, 0);
  } else if (style === 'volt') {
    /* 雷脊·迅：交叉 X 棱带 + 细腰 + 两根长刺，瘦但比头宽 */
    bp(rod(-2.15, 9.70, 0.55, 2.05, 5.10, -0.55, 0.30), A, 0, 0, 0, 0, 0, 0, 'brace');
    bp(rod( 2.15, 9.70, -0.55, -2.05, 5.10, 0.55, 0.30), A, 0, 0, 0, 0, 0, 0, 'brace');
    bp(diamond(1.75, 1.90, 0.95), B, 0, 7.45, 0, 0, 0.12, 0, 'chest');
    bp(diamond(0.78, 1.15, 0.66), C, 0.10, 4.75, 0, 0, 0, 0.12, 'waist');
    bp(rod(-0.85, 3.95, 0, -2.20, 1.10, 0.30, 0.20), B, 0, 0, 0, 0, 0, 0, 'leg');
    bp(rod( 0.85, 3.95, 0,  2.20, 1.10, -0.30, 0.20), B, 0, 0, 0, 0, 0, 0, 'leg');
    bp(new T.ConeGeometry(0.30, 2.30, 4), C, -2.35, 9.05, 0, 0, 0,  0.42, 'spike');
    bp(new T.ConeGeometry(0.28, 1.95, 4), C,  2.38, 9.30, 0, 0, 0, -0.36, 'spike');
  } else if (style === 'mirror') {
    /* 镜相·妄：两块倾斜厚折面 + 中空方框 + 镜像小翼 */
    bp(new T.BoxGeometry(2.05, 4.70, 0.80), A, -1.06, 7.40, 0.15, 0, 0.22,  0.20, 'mirror');
    bp(new T.BoxGeometry(2.05, 4.70, 0.80), A,  1.06, 7.40, -0.15, 0, -0.22, -0.20, 'mirror');
    for (var mz = -1; mz <= 1; mz += 2) {
      bp(rod(-2.05, 9.85, mz * 0.55, 2.05, 9.85, mz * 0.55, 0.075), B, 0, 0, 0, 0, 0, 0, 'frame');
      bp(rod(-2.05, 5.05, mz * 0.55, 2.05, 5.05, mz * 0.55, 0.075), B, 0, 0, 0, 0, 0, 0, 'frame');
      bp(rod(-2.05, 9.85, mz * 0.55, -2.05, 5.05, mz * 0.55, 0.075), B, 0, 0, 0, 0, 0, 0, 'frame');
      bp(rod( 2.05, 9.85, mz * 0.55,  2.05, 5.05, mz * 0.55, 0.075), B, 0, 0, 0, 0, 0, 0, 'frame');
    }
    bp(diamond(0.85, 1.35, 0.70), B, 0.10, 4.10, 0, 0, 0, 0.14, 'waist');
    bp(diamond(0.60, 1.10, 0.58), A, 0, 2.15, 0, 0, 0.4, 0, 'leg');
    bp(new T.BoxGeometry(0.55, 1.55, 0.30), C, -2.35, 7.60, 0, 0, 0,  0.55, 'wing');
    bp(new T.BoxGeometry(0.55, 1.55, 0.30), C,  2.35, 7.60, 0, 0, 0, -0.55, 'wing');
  } else {
    /* 渊喉·蚀：三层宽棱环 + 下垂大锥 + 两只角，宽 5.2 */
    bp(bossPrism(2.60, 1.25, 1.35, 6, 0.12), A, 0, 9.20, 0, 0, 0.10, 0, 'ring');
    bp(bossPrism(2.40, 1.35, 1.28, 6, 0.48), B, 0.10, 7.65, 0, 0, -0.12, 0.04, 'ring');
    bp(bossPrism(2.20, 1.30, 1.20, 6, 0.86), A, -0.10, 6.15, 0, 0, 0.16, -0.04, 'ring');
    bp(pyramid(1.55, 3.60, true), A, 0, 3.05, 0, 0, 0.3, 0, 'maw');
    bp(new T.ConeGeometry(0.36, 2.10, 3), C, -1.85, 10.75, 0, 0, 0,  0.48, 'horn');
    bp(new T.ConeGeometry(0.34, 1.85, 3), C,  1.90, 10.62, 0, 0, 0, -0.52, 'horn');
    bp(diamond(0.75, 0.85, 0.65), B, 0, 1.05, 0);
  }
  var eg = glowSprite(P.core, 4.0, 0.30);
  eg.position.set(P.headX, 11.90, -0.9); actor.shell.add(eg);
}
