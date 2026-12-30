/* ====================================================================
   战斗：V24 石膏式碎裂演示
   文件：js/94-combat-v24.js    载入顺序：29 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 29 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ================= V24：石膏式真实碎裂演示 =================
   用户逐字要求：
   1) 打中间：凹陷一小块(像凿石膏) + 部分裂纹 + 部分材料翘起；剧烈跳动时翘起材料抖落
   2) 打完身子背后出现深陷裂痕 + 溅出石膏块/材料块
   3) 打侧面：受力点小、侧面薄，整侧面块瞬间被打飞，留深凹槽
   4) 打头部：轻则前两种，重则头部直接碎裂、人物死亡
   只用现有几何/材质工具，绝不引入 GLSL。纯演出，不改伤害/死亡判定主链。 */
var V24 = {
  flakes: [],       /* 翘起的材料片：{mesh,host,local,vel,t,life,shake} */
  chips: [],        /* 飞散石膏块：{mesh,vel,t,life} */
  /* 依据命中点相对角色 root 的局部坐标判定部位 */
  part: function (actor, wp) {
    if (!actor || !actor.root || !wp) return 'mid';
    actor.root.updateWorldMatrix(true, false);   /* v28：影藏的备用角色矩阵保持同步 */
    var l = actor.root.worldToLocal(wp.clone());
    var y = l.y, x = l.x, z = l.z;
    if (y > 10.4) return 'head';
    var ax = Math.abs(x);
    if (ax > 1.05 && ax > Math.abs(z) * 1.05) return 'side';
    if (z > 0.55) return 'back';
    return 'mid';
  },
  /* 角色本体色，拿来给石膏块/翘片染色，保持"裂痕是本体色凹槽"一致 */
  tint: function (actor, z) {
    var m = (z && z.mat && z.mat.color) ? z.mat.color : null;
    if (!m) {
      var first = actor.zones && actor.zones[0];
      m = (first && first.mat && first.mat.color) ? first.mat.color : null;
    }
    return m ? m.clone() : new T.Color(0xd8c9ac);
  },
  /* 石膏式翘起材料片：贴在被击中部件边缘，轻微翘起，剧烈跳动时抖落 */
  addFlakes: function (actor, z, wp) {
    if (!z || !z.mesh || !z.mesh.geometry) return;
    var bb = z.mesh.geometry.boundingBox;
    if (!bb) { z.mesh.geometry.computeBoundingBox(); bb = z.mesh.geometry.boundingBox; }
    var mat = (z.mat && z.mat.color) ? z.mat : CMAT.pShell;
    var faceN = new T.Vector3(0, 0, actor.external ? 1 : -1);
    var fbz = actor.external ? bb.max.z + 0.03 : bb.min.z - 0.03;
    var n = 3 + (Math.random() < 0.5 ? 1 : 0);
    for (var i = 0; i < n; i++) {
      var px = rnd(bb.min.x + 0.05, bb.max.x - 0.05);
      var py = rnd(bb.min.y + 0.05, bb.max.y - 0.05);
      var pr = projectToPart(z.mesh, px, py, faceN, bb, fbz);
      var sz = rnd(0.10, 0.26);
      var geo = new T.OctahedronGeometry(sz, 0);   /* v24：翘起材料片（非四面体，避开 V17 禁项） */
      geo.scale(1, rnd(0.35, 0.7), rnd(0.30, 0.6));
      var m = new T.Mesh(geo, mat);
      m.position.copy(pr.p).addScaledVector(pr.n, 0.04);
      m.rotation.set(rnd(-0.4, 0.4), rnd(-0.5, 0.5), rnd(-0.5, 0.5));
      z.mesh.add(m);
      V24.flakes.push({ mesh: m, host: z.mesh, actor: actor, t: 0,
        vel: new T.Vector3(rnd(-1.6, 1.6), rnd(1.0, 3.4), rnd(-1.0, 2.4)),
        shake: rnd(0.6, 1.4), loose: false, born: performance.now() });
    }
  },
  /* 石膏飞块：受击瞬间从命中部件崩出的小块，带重力落地 */
  addChips: function (actor, z, wp, dirSign) {
    var col = V24.tint(actor, z);
    var n = 3 + Math.floor(Math.random() * 3);
    var base = z && z.mesh ? z.mesh.getWorldPosition(new T.Vector3())
                           : actor.pos.clone().add(new T.Vector3(0, 6, 0));
    for (var i = 0; i < n; i++) {
      var s = rnd(0.10, 0.28);
      var geo = new T.OctahedronGeometry(s, 0);   /* v24：石膏崩块（非四面体） */
      var mat = new T.MeshStandardMaterial({ color: col, roughness: 0.86, metalness: 0.06,
        side: T.DoubleSide });
      if (typeof ENV_TEX !== 'undefined' && ENV_TEX) { mat.envMap = ENV_TEX; mat.envMapIntensity = 0.35; }
      var m = new T.Mesh(geo, mat);
      m.position.copy(base).add(new T.Vector3(rnd(-0.5, 0.5), rnd(-0.4, 0.7), rnd(-0.5, 0.5)));
      m.frustumCulled = false; scene.add(m);
      var back = (dirSign || 1);
      V24.chips.push({ mesh: m, mat: mat, t: 0, life: rnd(3.2, 5.2),
        vel: new T.Vector3(rnd(-4, 4), rnd(3, 9), back * rnd(2, 7)) });
    }
  },
  /* 背面深裂痕：沿命中部件背侧做一道更粗更深的主缝，贴真实表面 */
  backCrack: function (actor, z) {
    if (!z || !z.mesh || !z.mesh.geometry) return;
    var bb = z.mesh.geometry.boundingBox;
    if (!bb) { z.mesh.geometry.computeBoundingBox(); bb = z.mesh.geometry.boundingBox; }
    var col = V24.tint(actor, z);
    var groove = col.clone().multiplyScalar(0.24);
    var lip = col.clone().lerp(new T.Color(1, 1, 1), 0.40);
    var mG = new T.MeshBasicMaterial({ color: groove, side: T.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    var mL = new T.MeshBasicMaterial({ color: lip, side: T.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 });
    /* 背面就是与观察面相反的一侧 */
    var backN = new T.Vector3(0, 0, actor.external ? -1 : 1);
    var fbz = actor.external ? bb.min.z - 0.03 : bb.max.z + 0.03;
    var cx = rnd(bb.min.x + 0.12, bb.max.x - 0.12);
    var cy = rnd(bb.min.y + 0.12, bb.max.y - 0.12);
    var span = Math.max(0.25, Math.min(bb.max.y - bb.min.y, bb.max.x - bb.min.x) * 0.4);
    var P = [], N = [], W = [];
    for (var i = 0; i <= 6; i++) {
      var yy = clamp(cy + (i / 6 - 0.5) * span * 1.8, bb.min.y + 0.02, bb.max.y - 0.02);
      var xx = cx + Math.sin(i * 1.9) * span * 0.28;
      var pr = projectToPart(z.mesh, clamp(xx, bb.min.x + 0.02, bb.max.x - 0.02), yy, backN, bb, fbz);
      P.push(pr.p); N.push(pr.n); W.push(0.05 + Math.abs(Math.sin(i * 2.3)) * 0.07);
    }
    var g = new T.Group();
    /* 三层：宽崩边 + 深槽芯 + 次生细缝，满足"主裂缝+崩边+细分层" */
    g.add(crackMesh(P, N, W.map(function (v) { return v * 1.9; }), 0.014, mL));
    g.add(crackMesh(P, N, W, -0.018, mG));
    var HP = [], HN = [], HW = [];
    for (var hi = 1; hi < P.length - 1; hi += 2) {
      var d = new T.Vector3().subVectors(P[hi + 1], P[hi - 1]).normalize();
      var sideV = new T.Vector3().crossVectors(N[hi], d).normalize();
      var q0 = P[hi].clone().addScaledVector(sideV, W[hi] * 1.4).addScaledVector(N[hi], -0.010);
      var q1 = q0.clone().addScaledVector(sideV, W[hi] * 2.6).add(new T.Vector3(0, 0.18, 0));
      HP.push(q0, q1); HN.push(N[hi], N[hi]); HW.push(0.012, 0.004);
    }
    if (HP.length >= 2) g.add(crackMesh(HP, HN, HW, -0.008, mG));
    g.userData.crackTint = { groove: mG, hair: mG, lip: mL };
    z.mesh.add(g);
    actor.cracks.push({ group: g, host: z.mesh, deep: true, v24Back: true });
  },
  update: function (dt) {
    /* 翘片：角色剧烈跳动(airborne/大位移/受击)时松脱，变成落地石膏块 */
    for (var i = V24.flakes.length - 1; i >= 0; i--) {
      var f = V24.flakes[i];
      if (!f.mesh || !f.mesh.parent) { V24.flakes.splice(i, 1); continue; }
      var a = f.actor;
      /* 剧烈跳动判定以角色自身的跃起/受击旋转为准；敌人跃起看 ai.jump.v */
      var jumping = a && a.ai && a.ai.jump && (a.ai.jump.v > 0);
      var violent = a && (jumping || (a.airborne || 0) > 0.05 || (a.impulse || 0) > 0.42 ||
                          (a.root && Math.abs(a.root.rotation.z) > 0.28));
      if (!f.loose && violent && Math.random() < 0.16 * f.shake) f.loose = true;
      if (f.loose) {
        f.host.remove(f.mesh); scene.add(f.mesh);
        var wp = f.mesh.getWorldPosition(new T.Vector3());
        V24.chips.push({ mesh: f.mesh, mat: f.mesh.material, t: 0, life: rnd(2.6, 4.2),
          vel: f.vel.clone() });
        V24.flakes.splice(i, 1);
      } else {
        f.mesh.rotation.x += Math.sin(performance.now() * 0.004 * f.shake) * 0.02;
      }
    }
    /* 飞散石膏块：重力 + 落地停住 + 缓慢溶解 */
    for (var c = V24.chips.length - 1; c >= 0; c--) {
      var ch = V24.chips[c]; ch.t += dt;
      if (!ch.landed) {
        ch.vel.y -= 22 * dt;
        ch.mesh.position.addScaledVector(ch.vel, dt);
        var gy = groundAt(ch.mesh.position.x, ch.mesh.position.z) + 0.16;
        if (ch.mesh.position.y <= gy) {
          ch.mesh.position.y = gy; ch.vel.set(0, 0, 0); ch.landed = true; ch.restT = ch.t;
        }
        ch.mesh.rotation.x += dt * 5; ch.mesh.rotation.z += dt * 3.4;
      } else {
        var k = clamp((ch.t - ch.restT - 1.4) / 3.0, 0, 1);
        ch.mesh.scale.setScalar(Math.max(0.02, 1 - k));
        if (ch.mat && 'opacity' in ch.mat) { ch.mat.transparent = true; ch.mat.opacity = 1 - k; }
      }
      if (ch.t > ch.life || (ch.landed && ch.mesh.scale.x < 0.03)) {
        scene.remove(ch.mesh);
        if (ch.mesh.geometry) ch.mesh.geometry.dispose();
        if (ch.mat && ch.mat.dispose) ch.mat.dispose();
        V24.chips.splice(c, 1);
      }
    }
  },
  clear: function () {
    for (var i = 0; i < V24.flakes.length; i++)
      if (V24.flakes[i].mesh.parent) V24.flakes[i].mesh.parent.remove(V24.flakes[i].mesh);
    V24.flakes.length = 0;
    for (var j = 0; j < V24.chips.length; j++) {
      scene.remove(V24.chips[j].mesh);
      if (V24.chips[j].mat) V24.chips[j].mat.dispose();
    }
    V24.chips.length = 0;
  }
};

/* 包装命中裂纹：先按原逻辑贴缝/崩零件，再按部位追加石膏演出 */
Actor.prototype.addCrackStoneFx = function (dmg, wp) {


  if (this.state !== 'shell' || !wp) return;
  var part = V24.part(this, wp);
  var z = this.nearestZone ? this.nearestZone(wp) : null;
  if (!z) return;
  if (part === 'mid') {
    /* 中间：凹陷小块 + 裂纹(原版已有) + 翘起的材料片 */
    V24.addFlakes(this, z, wp);
    if (dmg >= 9) V24.addChips(this, z, wp, this.external ? 1 : -1);
  } else if (part === 'back') {
    /* 背后：深陷裂痕 + 石膏块溅出 */
    V24.backCrack(this, z);
    V24.addChips(this, z, wp, this.external ? -1 : 1);
    logEvent(this.name + '：背后被震出深陷裂痕，石膏块从背面崩出', 'cy');
  } else if (part === 'side') {
    /* 侧面：受力点小、部件薄 -> 整片削飞留深槽；不致死 */
    V24.backCrack(this, z);
    if (dmg >= 5.5 && z.mesh && z.mesh.visible) {
      if (typeof this.chopPart === 'function') this.chopPart(wp);
    }
    V24.addFlakes(this, z, wp);
    V24.addChips(this, z, wp, 1);
    logEvent(this.name + '：侧面薄块受力被整片击飞，留下深槽', 'hi');
  } else if (part === 'head') {
    /* 头部：轻则裂痕+石膏块；重击直接把头削碎并进入碎裂 */
    V24.addFlakes(this, z, wp);
    V24.addChips(this, z, wp, this.external ? 1 : -1);
    if (this !== player && dmg >= 13 && typeof this.chopPart === 'function' && z.mesh && z.mesh.visible) {
      this.chopPart(wp);
      logEvent(this.name + '：头部遭重击，头颅直接崩碎！', 'hi');
      /* 重击碎颅：直接走碎裂演出（state 检查在 shatter 内，不会重复触发） */
      if (this.state === 'shell') this.shatter('decapitate');
    }
  }
};

/* 每帧驱动翘片抖动/石膏块重力 */
/* 死亡碎裂：碎块落地、水渗上来吞噬之后，水中逐块组装幻影。
   小怪/BOSS 状态仍 permaDead（关卡规则不变），玩家真实复活由 finishClone 接管。 */
