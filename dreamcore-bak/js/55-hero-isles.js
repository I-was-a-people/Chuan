/* ====================================================================
   漂浮微尘 / 手绘玩家本体 / 浮岛与登岛
   文件：js/55-hero-isles.js    载入顺序：10 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 10 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ======================= 漂浮微尘 ======================= */
var DUST = 220, dustPos = new Float32Array(DUST * 3), dustSeed = [];
for (var di = 0; di < DUST; di++) {
  dustPos[di * 3] = (Math.random() - 0.5) * 170;
  dustPos[di * 3 + 1] = Math.random() * 42;
  dustPos[di * 3 + 2] = (Math.random() - 0.5) * 170;
  dustSeed.push(Math.random() * 100);
}
var dustGeo = new T.BufferGeometry();
dustGeo.setAttribute('position', new T.BufferAttribute(dustPos, 3));
var dust = new T.Points(dustGeo, new T.PointsMaterial({ color: 0xd8d2c2, map: DOT_TEX, size: 0.55, transparent: true, opacity: 0.14, blending: T.AdditiveBlending, depthWrite: false, fog: true }));
dust.frustumCulled = false;
dust.userData.noRef = true;
scene.add(dust);

/* ======================= 手绘角色：玩家前身（上天） =======================
   按设定图逐段构造，且全部是有真实前后厚度的闭合 3D 实体：
   1. 头 = 圆形中间挖空的球环（真通孔），洞里浮着一颗小球，小球才是头部本体；
   2. 第一节身体 = 图中带曲度的 V 形折带；
   3. 胸身 = 宽于头部的菱形折纸，表面按图补内部三角折线；
   4. 收腰 -> 下段菱形 -> 末端尖点。
   宽度关系：头 3.2，胸身 3.9，前后厚度 2.5，不再是扁片。 */
var HERO_HEIGHT = 14.0, HERO_BODY_R = 2.2, HERO_TREE_R = 2.6;  // V14A 收窄身子可钻树缝；互斥碰撞另管角色彼此
var MOB_MAX = 4, ACTOR_GAP = 3.15;  // V14A 屏幕最多4只小怪；角色间最小水平间距(半径和)
var heroGroup = new T.Group(), heroBody = new T.Group();
heroGroup.add(heroBody);
var heroTweens = { chevrons: [], wings: [], head: null, ring: null, core: null };
(function buildHero() {
  function part(geo, mat, x, y, z, rx, ry, rz) {
    var m = new T.Mesh(geo, mat);
    // 有些棱杆的顶点坐标已烘进几何体里，此时不传位置 -> 必须落到 (0,0,0)，不能是 NaN
    m.position.set(x === undefined ? 0 : x, y === undefined ? 0 : y, z === undefined ? 0 : z);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.frustumCulled = false;
    heroBody.add(m);
    return m;
  }
  /* 头：一颗球，正面挖出真孔；孔里是真空腔，腔中那颗小球才是头部本体 */
  var HR = 1.60;
  heroTweens.head = part(heroRingHead(HR, 0.35), MAT.heroShell, 0, 12.35, 0);
  heroTweens.head.userData.piece = 'head';      // 碎块系统：这块要切成碎块（见 js/78-combat-pieces.js）
  /* 洞口描边：贴在球形开口的边沿上，不是第二个甜甜圈 */
  part(new T.TorusGeometry(HR * 0.35, 0.05, 4, 20), MAT.heroFrame, 0, 12.35, -HR * 0.93);
  /* 参考图：球头正面多层同心圆盘纹。圆环贴在真实球面上，洞仍是真通孔。 */
  for (var hrI = 0; hrI < 2; hrI++) {
    var rr = HR * (0.35 * (hrI + 1.55));
    var zz = -Math.sqrt(Math.max(0.01, HR * HR - rr * rr)) + 0.02;
    part(new T.TorusGeometry(rr, 0.038, 4, 28), MAT.heroFrame, 0, 12.35, zz);
  }
  heroTweens.core = part(new T.SphereGeometry(0.25, 14, 10), MAT.heroCore, 0, 12.35, 0);
  heroTweens.ring = part(new T.TorusGeometry(0.36, 0.045, 5, 16), MAT.heroRing, 0, 12.35, 0);
  /* 颈下小倒三角 */
  part(heroDiamond(0.60, 0.42, 0.52), MAT.heroFrame, 0, 10.72, 0);
  /* 第一节身体：按手绘图曲度做的 V 形折带（宽 3.9，深 1.3） */
  var cv = part(heroCurveV(1.95, 1.02, 0.30, 1.30, 8), MAT.heroFrame, 0, 10.05, 0);
  heroTweens.chevrons.push(cv);
  /* 胸身：宽于头部的菱形折纸，带真实前后厚度 */
  part(heroDiamond(1.95, 2.35, 1.25), MAT.heroShell, 0, 7.65, 0).userData.piece = 'chest';
  /* 手绘图里的内部三角分割线：前后各一组，都是 3D 棱杆 */
  for (var fz = -1; fz <= 1; fz += 2) {
    var z = fz * 1.28;
    part(heroRod(-1.95, 7.65, z, 0, 10.00, z, 0.052), MAT.heroFrame);
    part(heroRod( 1.95, 7.65, z, 0, 10.00, z, 0.052), MAT.heroFrame);
    part(heroRod(-1.95, 7.65, z, 0,  5.30, z, 0.052), MAT.heroFrame);
    part(heroRod( 1.95, 7.65, z, 0,  5.30, z, 0.052), MAT.heroFrame);
    part(heroRod( 0,   10.00, z, 0,  5.30, z, 0.045), MAT.heroFrame);
    part(heroRod(-1.10, 8.82, z, 1.10, 8.82, z, 0.045), MAT.heroFrame);
  }
  /* 外侧两枚尖角（图上的肩角） */
  part(heroDiamond(0.34, 0.50, 0.34), MAT.heroFrame,  2.02, 7.65, 0, 0, 0,  0.30);
  part(heroDiamond(0.34, 0.50, 0.34), MAT.heroFrame, -2.02, 7.65, 0, 0, 0, -0.30);
  /* 参考图：肩部两片长尖翼板，白面灰侧、有真实厚度，比头宽得多 */
  for (var sg = -1; sg <= 1; sg += 2) {
    part(heroDiamond(2.05, 0.46, 0.62), MAT.heroShell, sg * 3.15, 9.05, -0.05, 0, 0, sg * 0.30);
    part(heroDiamond(1.45, 0.34, 0.46), MAT.heroFrame, sg * 3.55, 8.35,  0.30, 0, 0, sg * 0.42);
  }
  /* 参考图：胸口两片 V 型折面 */
  part(heroDiamond(0.92, 1.55, 0.24), MAT.heroShell, -0.86, 8.10, -1.32, 0, 0, -0.52);
  part(heroDiamond(0.92, 1.55, 0.24), MAT.heroShell,  0.86, 8.10, -1.32, 0, 0,  0.52);
  /* 收腰 */
  part(heroDiamond(0.80, 0.84, 0.66), MAT.heroFrame, 0, 4.80, 0);
  /* 下段菱形 + 中间那道横线 */
  part(heroDiamond(0.68, 1.46, 0.62), MAT.heroShell, 0, 2.92, 0);
  for (var hz = -1; hz <= 1; hz += 2)
    part(heroRod(-0.68, 2.92, hz * 0.64, 0.68, 2.92, hz * 0.64, 0.048), MAT.heroFrame);
  /* 尖点落在 y=0 */
  part(heroDiamond(0.38, 0.74, 0.38), MAT.heroFrame, 0, 0.74, 0);
  /* 腰下两侧小翼片 */
  heroTweens.wings.push(part(heroDiamond(0.32, 0.64, 0.30), MAT.heroFrame,  1.10, 3.62, 0, 0, 0,  0.38));
  heroTweens.wings.push(part(heroDiamond(0.32, 0.64, 0.30), MAT.heroFrame, -1.10, 3.62, 0, 0, 0, -0.38));
  /* 参考图：下半身是两束尖锥而不是一根杆，锥尖朝下、闭合有厚度 */
  for (var lg = -1; lg <= 1; lg += 2) {
    var sp = part(heroSpike(0.42, 1.85), MAT.heroShell, lg * 0.62, 0.20, 0, Math.PI, 0, 0);
    sp.frustumCulled = false;
  }
  /* 「材质：光」：头后一圈柔光，不遮挡球环的空洞 */
  var halo = new T.Sprite(new T.SpriteMaterial({ map: GLOW_TEX, color: 0xffedc8,
    transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.30 }));
  halo.scale.set(7.4, 7.4, 1);
  halo.position.set(0, 12.35, -0.85);
  halo.frustumCulled = false;
  heroBody.add(halo);
  heroGroup.scale.setScalar(HERO_SCALE);
  scene.add(heroGroup);
})();

/* 塞尔达式块状云：实体白灰棱面，跟着相机缓慢漂移，永远不闪现 */
var clouds = [];
for (var ci = 0; ci < 11; ci++) {
  var cm = new T.Mesh(CLOUD_GEO, MAT.cloud);
  cm.frustumCulled = false;
  cm.userData.noRef = true;
  var ca = ci * 2.399, cr = 360 + (ci % 4) * 210;
  cm.userData.ox = Math.cos(ca) * cr;
  cm.userData.oz = Math.sin(ca) * cr;
  cm.userData.oy = 420 + (ci % 3) * 105;
  cm.userData.sc = 40 + (ci % 5) * 19;
  cm.userData.cy = cm.userData.oy;
  cm.scale.setScalar(cm.userData.sc);
  cm.renderOrder = -2;
  scene.add(cm); clouds.push(cm);
}
function updateClouds(time) {
  for (var i = 0; i < clouds.length; i++) {
    var c = clouds[i];
    var wx = camera.position.x + c.userData.ox + Math.sin(time * 0.018 + i) * 26;
    var wz = camera.position.z + c.userData.oz + Math.cos(time * 0.015 + i) * 20;
    /* 不跟山体穿模：云底永远高于它正下方的山脊，且平滑过渡不闪跳 */
    var hill = groundAt(wx, wz) + c.userData.sc * 0.9;
    var want = Math.max(c.userData.oy + Math.sin(time * 0.06 + i) * 5, hill + 110);
    c.userData.cy += (want - c.userData.cy) * 0.08;
    c.position.set(wx, c.userData.cy, wz);
    c.rotation.y = time * 0.004 + i;
  }
}
/* ======================= 漂浮岛屿 / 四维登岛 / 跳跃 =======================
   天上几座上宽下尖的不规则浮岛，慢慢起伏自转。玩家是四维生物：
   按 T 在背后开一道极小的四维门，穿过去就站到最近的岛顶；再按 T 回地面。
   空格是小跳（限高 1.8），击退是带摩擦的速度而不是瞬移。 */
var ISLES = [], onIsle = -1, CB_LOG = null;
function irand(a, b) { return a + Math.random() * (b - a); }
var jumpOff = 0, jumpV = 0, JUMP_MAX = 4.6;   /* V17 调高：不再是贴地小跳 */
var jumpCd = 0, landLag = 0;   /* V20 跳跃冷却 + 落地微硬直：禁止反复横跳无敌 */
var heroKnock = new T.Vector3();          // 击退冲量（速度），每帧按摩擦衰减
var isleGate = null;
(function buildIsles() {
  var spec = [
    { x: 190,  z: -125, top: 168, r: 34, h: 52, tint: 0x8fae6c },
    { x: -285, z: 190,  top: 214, r: 29, h: 46, tint: 0x9aa88c },
    { x: 95,   z: 355,  top: 258, r: 38, h: 60, tint: 0x7fa087 },
    { x: -120, z: -330, top: 192, r: 25, h: 42, tint: 0xa2ab92 }
  ];
  for (var i = 0; i < spec.length; i++) {
    var S = spec[i], g = new T.Group();
    /* 岛体：七棱倒锥 + 逐环扰动，不做规整圆锥 */
    var rock = new T.ConeGeometry(S.r, S.h, 7, 3);
    rock.rotateX(Math.PI);
    var pa = rock.attributes.position, rr = mulberry32(9137 + i * 71);
    for (var v = 0; v < pa.count; v++) {
      var k = 0.86 + rr() * 0.30;
      pa.setXYZ(v, pa.getX(v) * k, pa.getY(v) * (0.92 + rr() * 0.16), pa.getZ(v) * k);
    }
    rock.computeVertexNormals();
    var rockMat = new T.MeshStandardMaterial({ color: 0xc9c9c0, emissive: 0x4a4f4a,
      emissiveIntensity: 0.18, flatShading: true, roughness: 0.92, side: T.DoubleSide });
    var rm = new T.Mesh(rock, rockMat);
    rm.position.y = -S.h * 0.5;
    g.add(rm);
    /* 顶盖：草皮色的不规则平面 */
    var cap = new T.CircleGeometry(S.r * 0.99, 9);
    cap.rotateX(-Math.PI / 2);
    var capMat = new T.MeshStandardMaterial({ color: S.tint, emissive: 0x2f4426,
      emissiveIntensity: 0.20, flatShading: true, side: T.DoubleSide, roughness: 1 });
    var cm2 = new T.Mesh(cap, capMat); cm2.position.y = 0.06; g.add(cm2);
    /* 岛边几块伸出来的碎石，手工感，不规整 */
    for (var q = 0; q < 5; q++) {
      var a = q * 2.399 + i, rad = S.r * (0.72 + rr() * 0.28);
      var chunk = new T.Mesh(new T.IcosahedronGeometry(S.r * (0.10 + rr() * 0.12), 0), rockMat);
      chunk.position.set(Math.cos(a) * rad, -S.h * (0.12 + rr() * 0.45), Math.sin(a) * rad);
      chunk.rotation.set(rr() * 3, rr() * 3, rr() * 3);
      g.add(chunk);
    }
    g.position.set(S.x, S.top, S.z);
    g.userData.y0 = S.top; g.userData.ph = i * 1.7;
    scene.add(g);
    ISLES.push({ group: g, x: S.x, z: S.z, top: S.top, y0: S.top, r: S.r, h: S.h, tint: S.tint });
  }
  /* 四维门：登岛那一刻在角色位置炸开的一个小超立方体线框 */
  var box = new T.BoxGeometry(1.6, 2.6, 1.6);
  isleGate = new T.LineSegments(new T.EdgesGeometry(box),
    new T.LineBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0,
      blending: T.AdditiveBlending, depthWrite: false }));
  isleGate.visible = false; isleGate.frustumCulled = false; scene.add(isleGate);
})();
function updateIsles(time, dt) {
  for (var i = 0; i < ISLES.length; i++) {
    var I = ISLES[i];
    I.group.position.y = I.y0 + Math.sin(time * 0.21 + I.group.userData.ph) * 2.4;
    I.group.rotation.y = time * 0.012 + I.group.userData.ph;
    I.top = I.group.position.y;
  }
  if (isleGate.visible) {
    isleGate.material.opacity = Math.max(0, isleGate.material.opacity - dt * 1.1);
    isleGate.rotation.y += dt * 3.1; isleGate.rotation.x += dt * 1.7;
    isleGate.scale.multiplyScalar(1 + dt * 0.7);
    if (isleGate.material.opacity <= 0.001) isleGate.visible = false;
  }
}
function surfaceAt(x, z) {
  if (onIsle >= 0) {
    var I = ISLES[onIsle], dx = x - I.x, dz = z - I.z;
    if (dx * dx + dz * dz < I.r * I.r * 0.70) return I.top + 0.35;
  }
  return groundAt(x, z) + 0.35;
}
function teleportToIsle() {
  if (onIsle >= 0) {
    onIsle = -1;
    heroPos.y = groundAt(heroPos.x, heroPos.z) + 0.35;
    jumpOff = 0; jumpV = 0;
    if (CB_LOG) CB_LOG('四维门合拢，回到地面', 'cy');
  } else {
    var best = 0, bd = 1e9;
    for (var i = 0; i < ISLES.length; i++) {
      var dx = ISLES[i].x - heroPos.x, dz = ISLES[i].z - heroPos.z;
      var d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = i; }
    }
    onIsle = best;
    var I2 = ISLES[best];
    heroPos.set(I2.x, I2.top + 0.35, I2.z);
    jumpOff = 0; jumpV = 0; heroKnock.set(0, 0, 0);
    if (CB_LOG) CB_LOG('背后张开极小的四维空间，穿过门站上「浮岛 ' + (best + 1) + '」', 'cy');
  }
  isleGate.position.copy(heroPos); isleGate.position.y += 3.0;
  isleGate.scale.setScalar(1); isleGate.visible = true; isleGate.material.opacity = 0.9;
}
