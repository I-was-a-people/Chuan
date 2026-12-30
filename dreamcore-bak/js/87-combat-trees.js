/* ====================================================================
   战斗：可砍巨树
   文件：js/87-combat-trees.js    载入顺序：22 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 22 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ====================================================================
   可砍巨树：贴身刀砍命中树干 -> 树皮色凹槽裂纹 -> 逐击崩碎 -> 缓慢倾倒
   —— 打树与打人共用同一套 IMPACT.hit：卡刀、震屏、色差、碎屑都一样。
   ==================================================================== */
var DUEL_TREES = [];
var DUEL_TREE_COLLIDERS = [];

function makeDuelTree(x, z, h, R) {
  var gy = groundAt(x, z);
  var g = new T.Group(); g.position.set(x, gy, z);
  var bark = new T.MeshStandardMaterial({ color: 0x6b5946, roughness: 0.34, metalness: 0.42,
    flatShading: true, side: T.DoubleSide });
  if (typeof ENV_TEX !== 'undefined' && ENV_TEX) { bark.envMap = ENV_TEX; bark.envMapIntensity = 0.8; bark.needsUpdate = true; }
  var trunkGeo = new T.CylinderGeometry(R * 0.78, R, h, 9, 1);
  trunkGeo.translate(0, h * 0.5, 0);
  var trunk = new T.Mesh(trunkGeo, bark); trunk.frustumCulled = false; g.add(trunk);
  var leaf = new T.MeshStandardMaterial({ color: 0x4e6b3a, roughness: 0.36, metalness: 0.38, flatShading: true,
    side: T.DoubleSide });
  if (typeof ENV_TEX !== 'undefined' && ENV_TEX) { leaf.envMap = ENV_TEX; leaf.envMapIntensity = 0.7; leaf.needsUpdate = true; }
  var crown = new T.Group();
  for (var b = 0; b < 7; b++) {
    var r = rnd(R * 1.5, R * 2.9);
    var blob = new T.Mesh(new T.IcosahedronGeometry(r, 0), leaf);
    blob.position.set(rnd(-R * 1.6, R * 1.6), h * (0.72 + rnd(0, 0.30)), rnd(-R * 1.6, R * 1.6));
    blob.scale.set(1, rnd(0.7, 1.0), 1); blob.frustumCulled = false;
    crown.add(blob);
  }
  g.add(crown);
  scene.add(g);
  var col = { type: 'cyl', x: x, z: z, r: R + 0.4, y0: gy - 0.5, y1: gy + h };
  DUEL_TREE_COLLIDERS.push(col);
  rebuildColliders();
  var tr = { group: g, trunk: trunk, crown: crown, bark: bark, leaf: leaf,
    x: x, z: z, gy: gy, h: h, R: R, hp: 100, cracks: [], fallen: false,
    fallT: 0, fallDir: new T.Vector3(1, 0, 0), col: col };
  DUEL_TREES.push(tr);
  return tr;
}
/* 在树皮表面贴一道凹槽裂纹，颜色跟随树皮：不飘空、随树一起倾倒 */
function treeCrack(tr, worldPt) {
  var local = tr.group.worldToLocal(worldPt.clone());
  var a = Math.atan2(local.z, local.x);
  var r = tr.R * (0.80 + 0.12 * Math.random());
  var y0 = clamp(local.y - tr.h * 0.06, 0.4, tr.h - 0.6);
  var y1 = clamp(local.y + tr.h * 0.06, 0.4, tr.h - 0.6);
  var pts = [], ns = [], ws = [];
  for (var i = 0; i <= 5; i++) {
    var t = i / 5;
    var aa = a + Math.sin(i * 2.3) * 0.06;
    var yy = lerp(y0, y1, t);
    var px = Math.cos(aa) * r, pz = Math.sin(aa) * r;
    pts.push(new T.Vector3(px, yy, pz));
    ns.push(new T.Vector3(Math.cos(aa), 0, Math.sin(aa)));
    ws.push(0.03 + Math.abs(Math.sin(i * 2.1)) * 0.05);
  }
  var base = tr.bark.color;
  var groove = new T.Color(base.r, base.g, base.b).multiplyScalar(0.28);
  var lip = new T.Color(base.r, base.g, base.b).lerp(new T.Color(1, 1, 1), 0.28);
  var mg = new T.MeshBasicMaterial({ color: groove, side: T.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
  var ml = new T.MeshBasicMaterial({ color: lip, side: T.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  var crack = new T.Group();
  crack.add(crackMesh(pts, ns, ws.map(function (v) { return v * 1.9; }), 0.012, ml));
  crack.add(crackMesh(pts, ns, ws, -0.012, mg));
  crack.userData.mats = [mg, ml];
  tr.trunk.add(crack);
  tr.cracks.push(crack);
}
/* 命中巨树：与打人完全同款的冲击反馈，逐击碎裂、裂纹渐多、碎屑飞出 */
function hitDuelTree(tr, wp, M, w) {
  if (!tr || tr.fallen) return;
  var dmg = 10 + (M ? M.dmg : 0.4) * 26;
  tr.hp -= dmg;
  treeCrack(tr, wp);
  var attacker = player;
  var fakeTarget = { pos: { x: tr.x, z: tr.z }, external: false,
    knock: new T.Vector3(), impulse: 0 };
  IMPACT.hit(attacker, fakeTarget, clamp(dmg / 26, 0.3, 1), wp, false,
             (w && w.def && w.def.color) || 0xd8b27a);
  IMPACT.burst(w && w.def ? w.def.fx : 'wood', wp, 0.8, 0xc8a06a);
  /* 树皮碎屑 */
  for (var i = 0; i < 8; i++) {
    var s = new T.Mesh(new T.TetrahedronGeometry(rnd(0.12, 0.34), 0), tr.bark);
    s.position.copy(wp).add(new T.Vector3(rnd(-0.6, 0.6), rnd(-0.6, 0.6), rnd(-0.6, 0.6)));
    s.frustumCulled = false; scene.add(s);
    s.material = new T.MeshBasicMaterial({ color: 0xc8a06a, transparent: true, opacity: 0.9 });
    IMPACT.debris.push({ m: s, v: new T.Vector3(rnd(-7, 7), rnd(3, 10), rnd(-7, 7)),
                         t: 0, life: rnd(0.7, 1.1), spin: rnd(4, 9) });
  }
  logEvent('刀砍树干：' + tr.name + ' 崩开一道贴着树皮的凹槽裂纹（耐久 ' +
           Math.max(0, Math.round(tr.hp)) + '%）', 'hi');
  /* 打到耐久：像石膏墙体一样先裂满，再一次只掉一块，慢慢倒下 */
  if (tr.hp <= 0) {
    tr.fallen = true; tr.fallT = 0;
    var dx = wp.x - tr.x, dz = wp.z - tr.z, L = Math.hypot(dx, dz) || 1;
    tr.fallDir.set(dx / L, 0, dz / L);
    logEvent(tr.name + ' 裂到了根，开始缓缓倾倒，倒下后仍是一堵障碍', 'hi');
  }
}
/* 每帧检测：在场的武器（挥动中）与可砍树干求交，命中就砍 */
function updateDuelTrees(dt) {
  for (var t = 0; t < DUEL_TREES.length; t++) {
    var tr = DUEL_TREES[t];
    if (!tr) continue;
    if (tr.fallen) {
      tr.fallT = Math.min(1, tr.fallT + dt * 0.55);
      var e = tr.fallT * tr.fallT * (3 - 2 * tr.fallT);
      tr.group.rotation.z = -e * Math.PI * 0.46 * tr.fallDir.x;
      tr.group.rotation.x = e * Math.PI * 0.46 * tr.fallDir.z;
      /* 倒下：把竖直碰撞换成贴地的低矮障碍，仍不可穿过 */
      if (e > 0.5) { tr.col.y1 = tr.gy + tr.R * 1.6; tr.col.r = tr.R + 1.2; }
      continue;
    }
    var wa = player.activeWeapons ? player.activeWeapons() : [];
    for (var wi = 0; wi < wa.length; wi++) {
      var w = wa[wi];
      if (!w.swingW || w.swingW < 0.14 || !w.hitCount) continue;
      var wp = player.root.localToWorld(w.group.position.clone());
      var dxw = wp.x - tr.x, dzw = wp.z - tr.z;
      if (dxw * dxw + dzw * dzw < (tr.R + 2.6) * (tr.R + 2.6) &&
          wp.y > tr.gy + 1.5 && wp.y < tr.gy + tr.h * 0.95) {
        var key = 'tree' + t;
        if ((w.treeHitT || 0) <= 0) {
          w.treeHitT = 0.35;
          hitDuelTree(tr, wp, player.move ? player.move.M : MOVES['劈'], w);
        }
      }
    }
  }
  var wa2 = player.weapons || [];
  for (var q = 0; q < wa2.length; q++) if (wa2[q].treeHitT > 0) wa2[q].treeHitT -= dt;
}

/* 初始化几棵竞技场附近的巨树（树干粗、整株高、树冠茂密） */
function initDuelTrees() {
  if (DUEL_TREES.length) return;
  var cx = (typeof ARENA !== 'undefined') ? ARENA.x : heroPos.x + 20;
  var cz = (typeof ARENA !== 'undefined') ? ARENA.z : heroPos.z - 8;
  var spots = [[0, 22], [20, 10], [-22, 6], [6, -24], [-12, -20], [24, -12],
               [38, 30], [-34, 28], [30, -38], [-40, -30]];
  for (var i = 0; i < spots.length; i++) {
    var tr = makeDuelTree(cx + spots[i][0], cz + spots[i][1], rnd(48, 68), rnd(3.4, 4.6));
    tr.name = '巨树 ' + (i + 1);
  }
  /* 出生点附近也放几棵，确保玩家一开局就撞得到、砍得到树 */
  var bx = (typeof heroPos !== 'undefined') ? heroPos.x : 0, bz = (typeof heroPos !== 'undefined') ? heroPos.z : 0;
  var near = [[26, 4], [-25, 8], [10, 28], [-8, -27]];
  for (var n = 0; n < near.length; n++) {
    var nt = makeDuelTree(bx + near[n][0], bz + near[n][1], rnd(50, 70), rnd(3.6, 4.8));
    nt.name = '近处巨树 ' + (n + 1);
  }
}
initDuelTrees();

/* 把可砍树检测接进 step */
