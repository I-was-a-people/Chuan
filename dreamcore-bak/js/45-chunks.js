/* ====================================================================
   碰撞体集合 + 区块生成与刷新
   文件：js/45-chunks.js    载入顺序：08 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 8 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ======================= 碰撞体 ======================= */
/* type: cyl(树干) / sphere(树冠) / lake(水面) / meadow(草甸托举) */
var lakeObjects = new Map();       // 超大湖：全局管理，不绑在区块生命周期上
var colliderChunks = new Map();
var allColliders = [];
function rebuildColliders() {
  allColliders.length = 0;
  colliderChunks.forEach(function (list) { for (var i = 0; i < list.length; i++) allColliders.push(list[i]); });
  lakeObjects.forEach(function (o) {
    allColliders.push(o.collider);
    for (var i = 0; i < o.rocks.length; i++) allColliders.push(o.rocks[i]);
  });
  if (typeof DUEL_TREE_COLLIDERS !== 'undefined')
    for (var q = 0; q < DUEL_TREE_COLLIDERS.length; q++) allColliders.push(DUEL_TREE_COLLIDERS[q]);
}

/* ======================= 区块生成 ======================= */
var chunks = new Map(), queue = [], needSet = new Set(), lastCx = NaN, lastCz = NaN;
var density = 1.0;

function buildChunk(cx, cz) {
  var rnd = mulberry32(chunkSeed(cx, cz) ^ 0x7a31c9);
  var data = nearData(cx, cz);
  var village = null;   // 村庄已移除
  var ox = cx * CHUNK, oz = cz * CHUNK;
  var group = new T.Group(), owned = [], colliders = [];

  /* ---- 地形：连续高度场（含山与平底湖），平面三角形 + 顶点色区分山/地/草甸 ---- */
  var plane = new T.PlaneGeometry(CHUNK, CHUNK, SEG, SEG);
  plane.rotateX(-Math.PI * 0.5);
  var pa = plane.attributes.position, colors = new Float32Array(pa.count * 3);
  var cLow = new T.Color(COL.groundLow), cHigh = new T.Color(COL.groundHigh),
      cMeadow = new T.Color(COL.meadow), cLake = new T.Color(COL.lakeBed),
      cSnow = new T.Color(COL.snow), cRock = new T.Color(COL.rockMid), tmpC = new T.Color();
  // 草毯整片铺满低地，不再有「草甸中心」这种一簇一簇的圆形斑点
  for (var i = 0; i < pa.count; i++) {
    var wx = ox + pa.getX(i) + CHUNK * 0.5, wz = oz + pa.getZ(i) + CHUNK * 0.5;
    var h = terrainAt(wx, wz, data);
    pa.setY(i, h);
    var t = smooth(8, 110, h);
    tmpC.copy(cLow).lerp(cHigh, t);            // 山体明确上灰，不与白地面糊在一起
    tmpC.lerp(cRock, smooth(120, 330, h) * 0.30);  // 山腰岩带：实体深灰，受光/背光拉开
    // 雪线：高处转冷白，与暖灰天空分得开；噪声让雪线自然破碎
    var snow = smooth(320, 560, h) * (0.80 + 0.20 * fbm(wx * 0.033, wz * 0.033));
    tmpC.lerp(cSnow, snow * 0.90);
    tmpC.multiplyScalar(0.95 + 0.05 * fbm(wx * 0.02, wz * 0.02));
    // 草皮只出现在成片草原里；其余地方露出柔白地面，山上一根草也没有
    var greg = grassRegion(wx, wz) * (1 - smooth(50, 190, h));
    tmpC.lerp(cMeadow, greg * 0.40);
    var L = lakeAt(wx, wz);
    if (L) tmpC.lerp(cLake, 0.75);
    colors[i * 3] = tmpC.r; colors[i * 3 + 1] = tmpC.g; colors[i * 3 + 2] = tmpC.b;
  }
  plane.setAttribute('color', new T.BufferAttribute(colors, 3));
  plane.computeVertexNormals();
  var ground = new T.Mesh(plane, MAT.ground);
  ground.position.set(ox + CHUNK * 0.5, 0, oz + CHUNK * 0.5);
  ground.frustumCulled = false;
  group.add(ground); owned.push(plane);

  /* ---- 树：棱柱树干 + 平面多面体叶簇，全部带碰撞 ---- */
  var tParts = [], cParts = [];
  // 森林成片分布：区块覆盖度决定树量，逐点概率让林缘自然过渡，山顶裸岩不长树
  var fBase = forestAt(ox + CHUNK * 0.5, oz + CHUNK * 0.5);
  var nTree = Math.floor(6 + fBase * 54);
  for (var t2 = 0; t2 < nTree; t2++) {
    var tx = ox + (0.05 + 0.90 * rnd()) * CHUNK, tz = oz + (0.05 + 0.90 * rnd()) * CHUNK;
    if (rnd() > 0.10 + 0.90 * forestAt(tx, tz)) continue;
    if (lakeAt(tx, tz) || slopeAt(tx, tz) > 12) continue;
    var gy = terrainAt(tx, tz, data);
    if (gy > 140) continue;
    /* 巨树：树干极粗、整株高耸、树冠层叠茂密，真正的巨物感 */
    var H = 46 + rnd() * 34, ry = rnd() * 6.283;
    var trunkR = 3.4 + rnd() * 1.8;
    tParts.push({ geo: TRUNK_GEOS[Math.floor(rnd() * 3)], matrix: mat4(tx, gy + H * 0.5, tz, trunkR * 3.2, H, trunkR * 3.2, ry) });
    colliders.push({ type: 'cyl', x: tx, z: tz, r: trunkR * 3.2 * 0.5 + 0.3, y0: gy - 0.5, y1: gy + H });
    var nb = 6 + Math.floor(rnd() * 3), cr = 10.5 + rnd() * 6.0;
    for (var b = 0; b < nb; b++) {
      // 叶簇沿树干中上段分层分布：高树不是只在顶端顶一坨
      var by = gy + H * (0.52 + 0.50 * rnd()), bx = tx + (rnd() - 0.5) * cr * 1.4, bz = tz + (rnd() - 0.5) * cr * 1.4;
      var sc = cr * (0.58 + rnd() * 0.42);
      cParts.push({ geo: CROWN_GEOS[Math.floor(rnd() * 3)], matrix: mat4(bx, by, bz, sc * 1.1, sc * 0.82, sc, rnd() * 6.283) });
      colliders.push({ type: 'sphere', x: bx, y: by, z: bz, r: sc * 0.78 });
    }
  }
  if (tParts.length) {
    var tg = combine(tParts), cg = combine(cParts);
    var tm = new T.Mesh(tg, MAT.trunk), cm = new T.Mesh(cg, MAT.crown);
    tm.frustumCulled = false; cm.frustumCulled = false;
    group.add(tm); group.add(cm); owned.push(tg, cg);
  }

  /* 聚落渲染：应用户要求已移除 */

  /* ---- 塞尔达式景物：成片野花、低矮灌木、山脚棱面岩石 ---- */
  {
    var fA = [], fB = [], bP = [], rP = [];
    for (var fi = 0; fi < 168; fi++) {
      var fx = ox + rnd() * CHUNK, fz = oz + rnd() * CHUNK;
      if (lakeAt(fx, fz)) continue;
      var fy = terrainAt(fx, fz, data);
      if (fy > 150) continue;
      var fr = grassRegion(fx, fz) * (1 - smooth(40, 150, fy));
      if (rnd() > fr * 0.92) continue;
      var fs = 0.72 + rnd() * 0.92;
      (rnd() < 0.56 ? fA : fB).push(mat4e(fx, fy + 0.02, fz, fs, fs, fs, 0, rnd() * 6.283, 0));
    }
    for (var bi = 0; bi < 54; bi++) {
      var bx = ox + rnd() * CHUNK, bz = oz + rnd() * CHUNK;
      if (lakeAt(bx, bz)) continue;
      var by = terrainAt(bx, bz, data);
      if (by > 170) continue;
      var br = grassRegion(bx, bz) * 0.55 + (1 - grassRegion(bx, bz)) * 0.22;
      if (rnd() > br) continue;
      var bs = 1.1 + rnd() * 1.9;
      bP.push(mat4e(bx, by + 0.05, bz, bs, bs * (0.8 + rnd() * 0.4), bs, 0, rnd() * 6.283, 0));
    }
    for (var ri = 0; ri < 34; ri++) {
      var rx2 = ox + rnd() * CHUNK, rz2 = oz + rnd() * CHUNK;
      if (lakeAt(rx2, rz2)) continue;
      var ry2 = terrainAt(rx2, rz2, data), sl2 = slopeAt(rx2, rz2);
      // 石头更爱长在山坡和草区边缘，不是漫山遍野乱撒
      var rr = 0.12 + smooth(6, 26, sl2) * 0.46 + (1 - grassRegion(rx2, rz2)) * 0.18;
      if (rnd() > rr) continue;
      var rs2 = 0.7 + rnd() * 2.3;
      rP.push(mat4e(rx2, ry2 + rs2 * 0.16, rz2, rs2 * 1.3, rs2 * 0.72, rs2, rnd() * 0.2, rnd() * 6.283, rnd() * 0.2));
    }
    function mkInst(baseGeo, mat, mats) {
      if (!mats.length) return;
      var g2 = baseGeo.clone();
      var im = new T.InstancedMesh(g2, mat, mats.length);
      im.frustumCulled = false;
      for (var q2 = 0; q2 < mats.length; q2++) im.setMatrixAt(q2, mats[q2]);
      im.instanceMatrix.needsUpdate = true;
      im.userData.noRef = true;    // 细小景物不进反射，省一遍渲染
      group.add(im); owned.push(g2);
    }
    mkInst(FLOWER_GEO, MAT.flowerA, fA);
    mkInst(FLOWER_GEO, MAT.flowerB, fB);
    mkInst(BUSH_GEO,   MAT.bush,    bP);
    mkInst(ROCK_GEOS[0], MAT.rock,  rP);
  }

  /* 湖面由全局 buildLake / syncLakes 管理，不随区块回收而闪现 */

  /* ---- 草海：分层随机采样 + 低频草斑。每格必有草（连片无空洞），
     但位置、株数、高度、粗细、颜色、抗风程度都随草斑成片变化，没有可见的行列。 */
  {
    var phases = [], waves = [], seeds = [], stiffs = [], gMatrices = [], sMatrices = [], sPhase = [], sDir = [], sSpin = [];
    var gm = new T.Matrix4();
    var gstep = CHUNK / GRASS_GRID;
    for (var ix = 0; ix < GRASS_GRID; ix++) {
      for (var iz = 0; iz < GRASS_GRID; iz++) {
        var cx0 = ox + (ix + 0.5) * gstep, cz0 = oz + (iz + 0.5) * gstep;
        // 低频草斑：真实草原有的地方草高而密、有的地方矮而稀，成片连续过渡
        var patch = fbm(cx0 * 0.013 + 7.31, cz0 * 0.013 - 3.87);
        var patch2 = vnoise(cx0 * 0.041 - 12.6, cz0 * 0.041 + 5.4);
        /* 每格两株、草叶加宽交叠：草区里几乎看不到土缝，又不至于把实例堆到爆 */
        var nHere = 2 + (patch > 0.62 && patch2 > 0.5 ? 1 : 0);
        for (var gn = 0; gn < nHere; gn++) {
          // 抖动接近整格：既保证每格必有草（无空洞），又不形成任何可见的行列
          var gx = cx0 + (rnd() - 0.5) * gstep * 0.62;
          var gz = cz0 + (rnd() - 0.5) * gstep * 0.62;
          if (lakeAt(gx, gz) || slopeAt(gx, gz) > 28) continue;
          var gy2 = terrainAt(gx, gz, data);
          // 参考现实：草只集中在平缓谷地的成片草原，山坡 / 雪线 / 裸岩一律不长
          var greg = grassRegion(gx, gz) * (1 - smooth(55, 195, gy2));
          if (greg < 0.05 || rnd() > Math.min(1, greg * 1.35 + 0.25)) continue;
          // 草毯托举碰撞：锚点圆彼此重叠，整片草地都托得住；不伸进湖面
          if (gn === 0 && ix % SHARD_ANCHOR === 0 && iz % SHARD_ANCHOR === 0 &&
              !lakeAt(gx + 18, gz) && !lakeAt(gx - 18, gz) &&
              !lakeAt(gx, gz + 18) && !lakeAt(gx, gz - 18)) {
            colliders.push({ type: 'meadow', x: gx, z: gz, r: 18, y1: gy2 + 5.8 });
          }
          // 高度 / 粗细大幅参差，不再是一片割平的草坪；平均仍比上一版略大
          /* 高低、粗细、偶尔拔高的草穗都拉开差距：不再是一片割平的草坪 */
          var H2 = 4.2 + patch2 * 3.4 + rnd() * 4.0 + (rnd() < 0.12 ? irand(1.0, 3.0) : 0);  /* v23：草更高，齐腰 */
          var W2 = 2.35 + patch * 1.4 + rnd() * 1.2;
          var ph = rnd() * 6.283;
          // 折断相位由世界坐标沿风向决定：同一道波前上的草一起被压倒
          var wave = -(gx * WIND.x + gz * WIND.y) * 0.050;
          // 全局风向仍唯一：不随机 yaw，倾斜与倒伏完全由风向决定
          /* 轻微静态倾侧：草尖高低与朝向参差；倒伏方向仍只由全局唯一风向决定 */
          var lean = new T.Quaternion().setFromEuler(
            new T.Euler(irand(-0.10, 0.10), 0, irand(-0.10, 0.10)));
          gm.compose(new T.Vector3(gx, gy2 - 0.02, gz), lean,
                     new T.Vector3(W2, H2, W2));
          gMatrices.push(gm.clone());
          phases.push(ph); waves.push(wave);
          seeds.push(rnd() * 6.283);
          // 不同草斑抗风程度不同：整片不是齐刷刷一起倒
          stiffs.push(0.78 + patch2 * 0.30 + rnd() * 0.22);
          // 碎块只在少数草上出现：折断时零零散散，不铺天盖地
          if (rnd() < SHARD_RATE) {
            for (var s2 = 0; s2 < SHARDS_PER; s2++) {
              sMatrices.push(gm.clone());
              sPhase.push(wave);
              var sa = rnd() * 6.283, sr = 0.20 + rnd() * 0.62;
              sDir.push(Math.cos(sa) * sr, Math.sin(sa) * sr);
              sSpin.push(0.8 + rnd() * 2.2);
            }
          }
        }
      }
    }

    var grassCount = gMatrices.length;
    // 格点是按行生成的；打散实例顺序后，远处按 count 平滑稀释是「整片均匀变稀」，
    // 不会把草毯的半边一刀切掉 —— 这是防止景物闪现的关键一步
    var sg = mulberry32(chunkSeed(cx, cz) ^ 0x5bf03635);
    for (var sw = grassCount - 1; sw > 0; sw--) {
      var sj = Math.floor(sg() * (sw + 1));
      var tM = gMatrices[sw]; gMatrices[sw] = gMatrices[sj]; gMatrices[sj] = tM;
      var tP = phases[sw];    phases[sw] = phases[sj];       phases[sj] = tP;
      var tW = waves[sw];     waves[sw] = waves[sj];         waves[sj] = tW;
      var tS = seeds[sw];     seeds[sw] = seeds[sj];         seeds[sj] = tS;
      var tF = stiffs[sw];    stiffs[sw] = stiffs[sj];       stiffs[sj] = tF;
    }
    if (grassCount > 0) {
      var grassGeo = clonedGeo(GRASS_BASE, {
        aPhase: { data: phases, itemSize: 1 },
        aWave:  { data: waves,  itemSize: 1 },
        aSeed:  { data: seeds,  itemSize: 1 },
        aStiff: { data: stiffs, itemSize: 1 }
      });
      var grassMesh = new T.InstancedMesh(grassGeo, MAT.grass, grassCount);
      grassMesh.frustumCulled = false;
      for (var z2 = 0; z2 < grassCount; z2++) grassMesh.setMatrixAt(z2, gMatrices[z2]);
      grassMesh.instanceMatrix.needsUpdate = true;
      grassMesh.userData.noRef = true;
      group.add(grassMesh); owned.push(grassGeo);

      var shardGeo = clonedGeo(SHARD_BASE, {
        aWave:  { data: sPhase, itemSize: 1 },
        aDir: { data: sDir, itemSize: 2 },
        aSpin: { data: sSpin, itemSize: 1 }
      });
      var shardMesh = new T.InstancedMesh(shardGeo, MAT.shard, sMatrices.length);
      shardMesh.frustumCulled = false;
      for (var z3 = 0; z3 < sMatrices.length; z3++) shardMesh.setMatrixAt(z3, sMatrices[z3]);
      shardMesh.instanceMatrix.needsUpdate = true;
      shardMesh.userData.noRef = true;
      group.add(shardMesh); owned.push(shardGeo);

      group.userData.cx = ox + CHUNK * 0.5;
      group.userData.cz = oz + CHUNK * 0.5;
      group.userData.grass = grassMesh;
      group.userData.shards = shardMesh;
      group.userData.grassMax = grassCount;
      group.userData.shardMax = sMatrices.length;
      applyDensity(group);
    }
  }

  scene.add(group);
  colliderChunks.set(cx + ',' + cz, colliders);
  chunks.set(cx + ',' + cz, { group: group, owned: owned });
  rebuildColliders();
}
function applyDensity(group) {
  if (!group.userData.grass) return;
  var dx = group.userData.cx - camera.position.x, dz = group.userData.cz - camera.position.z;
  var d = Math.sqrt(dx * dx + dz * dz);
  // 260 以外草已被 gFade 压平、融进连续的草皮纹理：平滑减到 0，不闪现也省下大量顶点
  var far = 1 - smooth(260, 370, d);
  group.userData.grass.count = Math.max(0, Math.floor(group.userData.grassMax * density * far));
}
/* 碎块只在近处绘制：远处草已平滑融入地面纹理，小方块本来也看不见 */
function updateShards() {
  chunks.forEach(function (c) {
    var g = c.group;
    if (!g.userData.shards) return;
    var dx = Math.abs(g.userData.cx - camera.position.x);
    var dz = Math.abs(g.userData.cz - camera.position.z);
    g.userData.shards.count = (dx + dz < 190)
      ? Math.floor(g.userData.shardMax * density) : 0;
    applyDensity(g);   // 每帧平滑更新草实例数
  });
}
function destroyChunk(key) {
  var c = chunks.get(key);
  if (!c) return;
  scene.remove(c.group);
  c.owned.forEach(function (g) { g.dispose(); });
  chunks.delete(key);
  colliderChunks.delete(key);
  rebuildColliders();
}
/* 超大湖：整片水域一次生成，独立于区块，玩家沿湖飞多久都不会闪现或消失 */
function buildLake(L) {
  var rnd = mulberry32(Math.floor(L.seed * 10000) + 17);
  var data = nearData(Math.floor(L.x / CHUNK), Math.floor(L.z / CHUNK));
  var group = new T.Group(), owned = [];

  // 倒影「远岸」一侧朝向最近的山
  var best = null, bd = 1e9;
  for (var qm = 0; qm < data.mountains.length; qm++) {
    var mm = data.mountains[qm], ddx = mm.x - L.x, ddz = mm.z - L.z;
    var dd2 = ddx * ddx + ddz * ddz;
    if (dd2 < bd) { bd = dd2; best = mm; }
  }
  var lang = best ? Math.atan2(-(best.x - L.x), -(best.z - L.z)) : L.seed;
  // lakeFaceGeometry 本身就是水平面（y=0 / 法线 +Y）：只绕 Y 调整倒影朝向。
  // 绝不能再叠 X 轴 -90°，那会把整片湖竖起来 —— 这是「水立起来」的根因。
  var face = new T.Mesh(lakeFaceGeometry(L), WATER_MATS[Math.floor(L.seed) % 4]);
  face.rotation.y = lang;   // 直接绕 Y：绕 π 时不会退化成 Euler(x=±π)，姿态绝对干净
  face.position.set(L.x, L.level, L.z);
  face.frustumCulled = false;
  face.userData.noRef = true;
  group.add(face); owned.push(face.geometry);

  // 几何波纹：细长折线平面片，随水纹漂移；水面圆盘仍绝对水平
  var nR = Math.min(420, Math.round(90 + L.r * 1.15));
  var ripGeo = clonedGeo(RIPPLE_BASE, {
    aWavePhase: { data: (function () { var a = []; for (var k = 0; k < nR; k++) a.push(rnd() * 6.283); return a; })(), itemSize: 1 }
  });
  var rip = new T.InstancedMesh(ripGeo, MAT.ripple, nR);
  rip.frustumCulled = false;
  var mtx = new T.Matrix4(), rr = mulberry32(Math.floor(L.seed * 10000) + 91);
  for (var w = 0; w < nR; w++) {
    var rang = rr() * 6.283, rad = Math.sqrt(rr()) * lakeRadiusAt(L, rang) * 0.86;
    var sc = 0.55 + rr() * 1.05;
    mtx.compose(
      new T.Vector3(L.x + Math.cos(rang) * rad, L.level + 0.03, L.z + Math.sin(rang) * rad),
      new T.Quaternion().setFromEuler(new T.Euler(0, rr() * 6.283, 0)),
      new T.Vector3(sc * 2.6, 1, sc * 0.34)
    );
    rip.setMatrixAt(w, mtx);
  }
  rip.instanceMatrix.needsUpdate = true;
  rip.userData.noRef = true;
  group.add(rip); owned.push(ripGeo);

  // 贴水薄雾带
  for (var mf = 0; mf < 2; mf++) {
    var mist = new T.Mesh(new T.PlaneGeometry(L.r * 1.55, L.r * 0.95), MAT.mist);
    mist.rotation.x = -Math.PI * 0.5;
    mist.position.set(L.x + (mf ? L.r * 0.22 : -L.r * 0.18), L.level + 0.55 + mf * 0.42, L.z);
    mist.frustumCulled = false;
    mist.userData.noRef = true;
    group.add(mist); owned.push(mist.geometry);
  }

  // 岸边棱面石块
  var rockParts = [], rocks = [];
  for (var rs = 0; rs < 7; rs++) {
    var ra = rnd() * 6.283, rrad = lakeRadiusAt(L, ra) * (0.92 + rnd() * 0.14);
    var rx = L.x + Math.cos(ra) * rrad, rz = L.z + Math.sin(ra) * rrad;
    var ry = terrainAt(rx, rz, data), rsc = 0.9 + rnd() * 1.7;
    rockParts.push({ geo: ROCK_GEOS[Math.floor(rnd() * 3)], matrix: mat4(rx, ry + rsc * 0.22, rz, rsc * 1.35, rsc * 0.6, rsc, rnd() * 6.283) });
    rocks.push({ type: 'sphere', x: rx, y: ry + rsc * 0.3, z: rz, r: rsc * 0.85 });
  }
  var rg2 = combine(rockParts), rm = new T.Mesh(rg2, MAT.rock);
  rm.frustumCulled = false;
  group.add(rm); owned.push(rg2);

  scene.add(group);
  return { group: group, owned: owned, rocks: rocks,
           collider: { type: 'lake', x: L.x, z: L.z, r: L.r, y: L.level, L: L } };
}
function syncLakes() {
  var px = camera.position.x, pz = camera.position.z;
  var span = LAKE_GRID * CHUNK;
  var gx0 = Math.floor(px / span), gz0 = Math.floor(pz / span);
  var keep = new Set();
  for (var ga = -2; ga <= 2; ga++) for (var gb = -2; gb <= 2; gb++) {
    var gx = gx0 + ga, gz = gz0 + gb, key = gx + ',' + gz;
    var L = lakeForCell(gx, gz);
    if (!L) continue;
    var ddx = L.x - px, ddz = L.z - pz, reach = FOG_FAR + L.reach + CHUNK;
    if (ddx * ddx + ddz * ddz > reach * reach) continue;
    keep.add(key);
    if (!lakeObjects.has(key)) lakeObjects.set(key, buildLake(L));
  }
  lakeObjects.forEach(function (o, k) {
    if (keep.has(k)) return;
    scene.remove(o.group);
    o.owned.forEach(function (g) { g.dispose(); });
    lakeObjects.delete(k);
  });
  rebuildColliders();
}
function refreshChunks() {
  var cx = Math.floor(camera.position.x / CHUNK), cz = Math.floor(camera.position.z / CHUNK);
  if (cx === lastCx && cz === lastCz) return;
  lastCx = cx; lastCz = cz;
  var next = new Set();
  for (var a = -RADIUS; a <= RADIUS; a++) for (var b = -RADIUS; b <= RADIUS; b++) next.add((cx + a) + ',' + (cz + b));
  needSet = next;
  chunks.forEach(function (v, k) { if (!next.has(k)) destroyChunk(k); });
  queue.length = 0;
  next.forEach(function (k) { if (!chunks.has(k)) queue.push(k); });
  queue.sort(function (a, b) {
    var pa = a.split(','), pb = b.split(',');
    return (Math.abs(+pa[0] - cx) + Math.abs(+pa[1] - cz)) - (Math.abs(+pb[0] - cx) + Math.abs(+pb[1] - cz));
  });
  syncLakes();
}
