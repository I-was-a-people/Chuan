/* ====================================================================
   战斗：招式 MOVES / Actor 原型（出招 / 武器 / 命中）
   文件：js/81-combat-moves.js    载入顺序：16 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 16 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ---------------- 水：不是万物之源，只是分解 / 修补的介质 ---------------- */
function WaterFx(actor) {
  this.actor = actor; this.on = false; this.t = 0; this.mode = 'shell'; this.fading = false;
  this.group = new T.Group(); this.group.visible = false; scene.add(this.group);
  this.disc = new T.Mesh(new T.CircleGeometry(1, 72), CMAT.water.clone());
  this.disc.rotation.x = -Math.PI / 2; this.disc.position.y = 0.05; this.group.add(this.disc);
  this.rings = [];
  for (var i = 0; i < 3; i++) {
    var r = new T.Mesh(new T.RingGeometry(0.90, 1.0, 64), CMAT.waterRing.clone());
    r.rotation.x = -Math.PI / 2; r.position.y = 0.07 + i * 0.008; this.group.add(r); this.rings.push(r);
  }
  var n = 80, arr = new Float32Array(n * 3);
  this.seeds = [];
  for (var j = 0; j < n; j++) {
    var a = rnd(0, Math.PI * 2), rr = rnd(0.2, 7.0);
    arr[j * 3] = Math.cos(a) * rr; arr[j * 3 + 1] = rnd(0, 0.5); arr[j * 3 + 2] = Math.sin(a) * rr;
    this.seeds.push({ a: a, r: rr, ph: rnd(0, 6.28), sp: rnd(0.7, 1.8) });
  }
  var dg = new T.BufferGeometry(); dg.setAttribute('position', new T.BufferAttribute(arr, 3));
  this.drops = new T.Points(dg, new T.PointsMaterial({ color: 0x9fdcff, map: GLOW, size: 0.8,
    transparent: true, opacity: 0.65, blending: T.AdditiveBlending, depthWrite: false }));
  this.group.add(this.drops);
  this.pos = new T.Vector3();
}
WaterFx.prototype.begin = function (pos, mode) {
  this.on = true; this.fading = false; this.t = 0; this.mode = mode; this.fadeStart = undefined;
  this.pos.copy(pos); this.group.position.copy(pos); this.group.visible = true;
};
WaterFx.prototype.fade = function () { this.fading = true; this.fadeStart = this.t; };
WaterFx.prototype.update = function (dt, time) {
  if (!this.on) return;
  this.t += dt;
  var k = this.fading ? clamp(1 - (this.t - this.fadeStart) / 1.6, 0, 1) : clamp(this.t / 0.9, 0, 1);
  var R = (this.mode === 'core' ? 9.2 : 7.4) * ease(k) * (this.fading ? k : 1);
  this.disc.scale.setScalar(Math.max(0.001, R));
  this.disc.material.opacity = 0.52 * k;
  for (var i = 0; i < this.rings.length; i++) {
    var ph = (this.t * 0.55 + i / 3) % 1;
    this.rings[i].scale.setScalar(Math.max(0.001, R * (0.35 + ph * 0.75)));
    this.rings[i].material.opacity = 0.30 * (1 - ph) * k;
  }
  var pa = this.drops.geometry.attributes.position;
  for (var j = 0; j < this.seeds.length; j++) {
    var s = this.seeds[j];
    var h = ((this.t * s.sp + s.ph) % 2.2);
    pa.setXYZ(j, Math.cos(s.a + time * 0.2) * s.r * (0.3 + h * 0.32), h * 1.8, Math.sin(s.a + time * 0.2) * s.r * (0.3 + h * 0.32));
  }
  pa.needsUpdate = true;
  this.drops.material.opacity = 0.6 * k;
  if (this.fading && k <= 0.001) { this.on = false; this.group.visible = false; this.fadeStart = undefined; }
};

/* ---------------- 招式 / 连招（中国武术） ---------------- */
var MOVES = {
  '起势':    { w: 0.24, a: 0.16, r: 0.24, dmg: 0.00, drive: 'gather', r0: 1.1, r1: 1.75, a0: 0,    a1: 0 },
  '云手·挥': { w: 0.20, a: 0.32, r: 0.26, dmg: 0.34, drive: 'h',      r0: 2.2, r1: 2.65, a0: -1.15, a1: 1.15 },
  '白鹤·上挑':{w: 0.24, a: 0.30, r: 0.30, dmg: 0.44, drive: 'v',      r0: 2.2, r1: 2.50, a0: -0.88, a1: 0.98 },
  '劈':      { w: 0.28, a: 0.24, r: 0.34, dmg: 0.52, drive: 'v',      r0: 2.4, r1: 2.75, a0: 1.02,  a1: -0.92 },
  '撩':      { w: 0.20, a: 0.30, r: 0.26, dmg: 0.36, drive: 'v',      r0: 2.1, r1: 2.50, a0: -0.30, a1: 1.15 },
  '寸劲·点': { w: 0.18, a: 0.20, r: 0.28, dmg: 0.48, drive: 'thrust', r0: 0.9, r1: 2.90, a0: 0,     a1: 0 },
  '缠丝劲':  { w: 0.26, a: 0.40, r: 0.28, dmg: 0.30, drive: 'spiral', r0: 1.8, r1: 2.50, a0: -1.30, a1: 1.30, twice: true },
  '崩':      { w: 0.16, a: 0.22, r: 0.34, dmg: 0.60, drive: 'burst',  r0: 3.0, r1: LEASH_R, a0: 0, a1: 0 },
  '收势':    { w: 0.10, a: 0.14, r: 0.24, dmg: 0.00, drive: 'gather', r0: 2.5, r1: 1.75, a0: 0, a1: 0 }
};
/* 三层进攻用到的专用招式：蓄力重击 / 直线突刺 / 旋转扫击 / 危攻击 */
MOVES['蓄势']   = { w: 0.30, a: 0.12, r: 0.22, dmg: 0.00, drive: 'gather', r0: 1.1, r1: 1.6, a0: 0, a1: 0 };
MOVES['重劈']   = { w: 0.24, a: 0.32, r: 0.38, dmg: 0.92, drive: 'v', r0: 2.4, r1: 2.8, a0: 1.10, a1: -1.00, heavy: true };
MOVES['突刺']   = { w: 0.16, a: 0.24, r: 0.26, dmg: 0.66, drive: 'thrust', r0: 2.0, r1: LEASH_R, a0: 0, a1: 0, thrust: true };
MOVES['横扫']   = { w: 0.20, a: 0.38, r: 0.30, dmg: 0.46, drive: 'h', r0: 2.2, r1: 2.7, a0: -1.35, a1: 1.35, sweep: true };
MOVES['危·擒']  = { w: 0.86, a: 0.22, r: 0.42, dmg: 0.88, drive: 'thrust', r0: 2.0, r1: LEASH_R, a0: 0, a1: 0, peril: true };
/* V14C_MOVES_BEGIN 环绕飞剑 7 招：核心是自下而上斜抬劈(drive:'rise') */
MOVES['抬劈']       = { w: 0.16, a: 0.26, r: 0.24, dmg: 0.42, drive: 'rise', r0: 1.9, r1: 2.7, a0: -0.95, a1: 0.75 };
MOVES['抬劈·二']    = { w: 0.12, a: 0.24, r: 0.24, dmg: 0.50, drive: 'rise', r0: 2.0, r1: 2.8, a0: -0.80, a1: 0.95 };
MOVES['重抬斩']     = { w: 0.62, a: 0.34, r: 0.46, dmg: 0.96, drive: 'rise', r0: 1.5, r1: LEASH_R, a0: -1.25, a1: 1.15,
                        heavy: true, sweep: true, twice: true, charge: true, limbAll: true };
MOVES['腾空上挑']   = { w: 0.20, a: 0.30, r: 0.30, dmg: 0.58, drive: 'rise', r0: 1.8, r1: 2.6, a0: -1.10, a1: 0.85,
                        launch: true };
MOVES['环绕旋斩']   = { w: 0.14, a: 1.30, r: 0.28, dmg: 0.30, drive: 'spiral', r0: 2.6, r1: 2.9, a0: -2.6, a1: 2.6,
                        sweep: true, whirl: true };
MOVES['格挡反击抬斩']= { w: 0.06, a: 0.20, r: 0.22, dmg: 0.62, drive: 'rise', r0: 1.8, r1: 2.7, a0: -0.70, a1: 0.85,
                        riposte: true };
MOVES['识破反抬斩'] = { w: 0.04, a: 0.22, r: 0.24, dmg: 0.72, drive: 'rise', r0: 1.7, r1: 2.8, a0: -0.90, a1: 1.00,
                        insight: true, coreCut: true };
MOVES['抛剑突袭']   = { w: 0.12, a: 0.22, r: 0.26, dmg: 0.55, drive: 'thrust', r0: 1.6, r1: LEASH_R, a0: 0, a1: 0,
                        throw: true };
/* V14C_MOVES_END */
/* V15A 单剑三式：明显前摇(w)是硬核惩罚，出招期间露破绽 */
MOVES['抬劈']       = { w: 0.26, a: 0.30, r: 0.26, dmg: 0.52, drive: 'h', r0: 2.2, r1: LEASH_R, a0: -1.50, a1: 1.50, windup: true, sweep: true };  /* V16 横向 */
MOVES['横斩']       = { w: 0.22, a: 0.28, r: 0.24, dmg: 0.50, drive: 'h', r0: 2.0, r1: LEASH_R, a0: 1.50, a1: -1.50, windup: true, sweep: true };      /* V16 横向回斩 */
MOVES['蓄力重劈']   = { w: 0.52, a: 0.38, r: 0.30, dmg: 0.95, drive: 'h', r0: 2.0, r1: LEASH_R + 0.5, a0: -1.75, a1: 1.75, windup: true, heavy: true, limbAll: true, sweep: true }; /* V16 横向大扫 */
MOVES['剑刃光刺']   = { w: 0.26, a: 0.10, r: 0.22, dmg: 0.58, drive: 'thrust', r0: 1.6, r1: LEASH_R, a0: 0, a1: 0, beam: true };
/* V19 真竖劈：剑竖直自上而下劈（drive v），与横向横斩互补，均参照视频攻击方式 */
MOVES['竖劈'] = { w: 0.26, a: 0.28, r: 0.28, dmg: 0.60, drive: 'v', r0: 2.2, r1: 3.0, a0: 1.12, a1: -1.06, windup: true };
/* V15A_END */

/* V16 ARROW 远程箭矢：拉弓动画 -> 慢速有轨迹的箭飞出 -> 命中目标走 applyHit。
   弓不再近战抡砍，玩家/NPC 通用。 */
var ARROW = {
  shots: [],
  reset: function () {
    for (var i = 0; i < this.shots.length; i++) {
      scene.remove(this.shots[i].mesh); scene.remove(this.shots[i].trail);
      try { this.shots[i].mesh.geometry.dispose(); this.shots[i].mesh.material.dispose();
            this.shots[i].trail.geometry.dispose(); } catch (e) {}
    }
    this.shots.length = 0;
  },
  /* 拉弓动画：把在场弓的造型沿 Z 轻微压缩再回弹，模拟弦被拉开 */
  drawBow: function (shooter) {
    for (var i = 0; i < shooter.held.length; i++) {
      var w = shooter.held[i];
      if (w.state === 'stowed' || (WFORM[w.kind] || {}).form !== 'bow') continue;
      w.bowDraw = 0.001;                 /* update 里 0->1 再回弹 */
    }
  },
  fire: function (shooter, other) {
    if (!shooter || shooter.state !== 'shell' || !other) return false;
    if (!weaponIsBow(shooter)) return false;
    if (shooter.bowCd > 0) return false;
    shooter.bowCd = 1.4;
    this.drawBow(shooter);
    var ox = other.pos.x - shooter.pos.x, oz = other.pos.z - shooter.pos.z;
    var dl = Math.sqrt(ox * ox + oz * oz) || 0.0001;
    var dir = new T.Vector3(ox / dl, 0, oz / dl);
    var start = new T.Vector3(shooter.pos.x, shooter.pos.y + CORE_Y, shooter.pos.z)
                  .addScaledVector(dir, 1.8);
    var col = (shooter.def && shooter.def.color) || 0xcfefff;
    var g = new T.Group();
    var shaft = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 1.1, 6),
      mkMat(0xdfe8f2, col, 0.7, { roughness: 0.35, metalness: 0.6 }));
    shaft.rotation.z = Math.PI / 2; g.add(shaft);
    var head = new T.Mesh(new T.ConeGeometry(0.13, 0.42, 5),
      mkMat(col, col, 1.3, { roughness: 0.2, metalness: 0.7 }));
    head.rotation.z = -Math.PI / 2; head.position.x = 0.72; g.add(head);
    g.position.copy(start);
    g.quaternion.setFromUnitVectors(new T.Vector3(1, 0, 0), dir);
    g.frustumCulled = false; scene.add(g);
    var tg = new T.BufferGeometry();
    tg.setAttribute('position', new T.BufferAttribute(new Float32Array(16 * 3), 3));
    var trail = new T.Line(tg, new T.LineBasicMaterial({ color: col, transparent: true,
      opacity: 0.65, blending: T.AdditiveBlending, depthWrite: false }));
    trail.frustumCulled = false; scene.add(trail);
    var w = { kind: 'bowarrow', def: { color: col, label: '箭矢', fx: 'blade' }, index: -1 };
    this.shots.push({ mesh: g, trail: trail, pos: start.clone(), dir: dir, t: 0,
      speed: 12.5, life: 2.6, shooter: shooter, weapon: w, hist: [], hitSet: {} });
    sparkAt(start, col, 6);
    logEvent(shooter.name + ' · 拉弓射箭（远程轨迹箭矢，命中才造成伤害）', 'cy');
    return true;
  },
  update: function (dt) {
    /* 拉弓动画推进 */
    var actors = (typeof enemies !== 'undefined') ? enemies.concat([player]) : [];
    for (var ai = 0; ai < actors.length; ai++) {
      var ac = actors[ai];
      if (!ac || !ac.held) continue;
      if (ac.bowCd > 0) ac.bowCd = Math.max(0, ac.bowCd - dt);
      for (var hi = 0; hi < ac.held.length; hi++) {
        var hw = ac.held[hi];
        if (hw.bowDraw === undefined) continue;
        hw.bowDraw += dt / 0.34;
        var bd = hw.bowDraw, sq = bd < 0.5 ? bd * 2 : (1 - bd) * 2;  /* 0->1->0 */
        if (hw.group.userData.morph) {
          var shapes = hw.group.userData.morph.shape;
          for (var sj = 0; sj < shapes.length; sj++) shapes[sj].scale.z = 1 - 0.45 * sq;
        }
        if (bd >= 1) { hw.bowDraw = undefined;
          if (hw.group.userData.morph) {
            var sh2 = hw.group.userData.morph.shape;
            for (var sk = 0; sk < sh2.length; sk++) sh2[sk].scale.z = 1;
          }
        }
      }
    }
    /* 箭矢飞行 + 拖尾 */
    for (var i = this.shots.length - 1; i >= 0; i--) {
      var b = this.shots[i];
      b.t += dt;
      b.pos.addScaledVector(b.dir, b.speed * dt);       /* 慢速：肉眼可见飞行 */
      b.pos.y -= 1.6 * dt * dt * 30 * 0.02;              /* 轻微重力弧线 */
      b.mesh.position.copy(b.pos);
      b.hist.push(b.pos.clone());
      if (b.hist.length > 16) b.hist.shift();
      var pa = b.trail.geometry.attributes.position;
      for (var h = 0; h < b.hist.length; h++) pa.setXYZ(h, b.hist[h].x, b.hist[h].y, b.hist[h].z);
      for (var h2 = b.hist.length; h2 < 16; h2++) pa.setXYZ(h2, b.pos.x, b.pos.y, b.pos.z);
      pa.needsUpdate = true;
      /* 命中判定 */
      var foes = (b.shooter.side === 'player') ? enemies.slice(1) : [player];
      for (var k = 0; k < foes.length; k++) {
        var t = foes[k];
        if (!t || t.state !== 'shell' || b.hitSet[t.uid || (t.uid = Math.random())]) continue;
        var a1 = new T.Vector3(t.pos.x, t.pos.y + 1.0, t.pos.z);
        var b1 = new T.Vector3(t.pos.x, t.pos.y + BODY_TOP, t.pos.z);
        if (pointSegDist(b.pos, a1, b1) < BODY_R + 0.6) {
          b.hitSet[t.uid] = true;
          applyHit(b.shooter, t, b.weapon, MOVES['剑刃光刺'], b.pos.clone());
          sparkAt(b.pos.clone(), b.weapon.def.color, 14);
          break;
        }
      }
      if (b.t >= b.life || b.pos.y < groundAt(b.pos.x, b.pos.z)) {
        scene.remove(b.mesh); scene.remove(b.trail);
        try { b.mesh.geometry.dispose(); b.mesh.material.dispose(); b.trail.geometry.dispose(); } catch (e) {}
        this.shots.splice(i, 1);
      }
    }
  }
};

/* 七连招：单击左键推进一招，连按七下打完一整段，不再一次自动放完整串。
   每招都由人物重心随武器挥动微调转身，不是武器自己在空中乱晃。 */
var SEVEN_COMBO = ['横斩', '抬劈', '横斩', '蓄力重劈'];  // V16 简化为 4 招横向连击
var COMBOS_P = [
  SEVEN_COMBO,
  ['起势', '云手·挥', '缠丝劲', '寸劲·点', '收势'],
  ['白鹤·上挑', '劈', '收势'],
  ['云手·挥', '撩', '崩', '收势']
];
var COMBOS_E = [                                   // V12_5 出手就是能命中的招
  ['云手·挥', '白鹤·上挑', '劈', '收势'],
  ['劈', '崩', '收势'],
  ['缠丝劲', '寸劲·点', '劈', '收势']
];
var STATE_LABEL = {
  shell: '外壳完整', shatter: '外壳碎裂·核心暴露', seek: '核心另寻躯体',
  repair: '水中修补核心', core: '核心暴露'
};

/* ---------------- 角色 ---------------- */
function registerZones(actor) {
  var kids = actor.shell.children;
  for (var i = 0; i < kids.length; i++) {
    var m = kids[i];
    if (!m.isMesh || !m.geometry || !m.geometry.attributes.position) continue;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    var bb = m.geometry.boundingBox;
    var w = bb.max.x - bb.min.x, h = bb.max.y - bb.min.y, d = bb.max.z - bb.min.z;
    /* 棱杆把顶点烘进了世界局部坐标，包围盒会横跨整个身体，不拿来当受击面 */
    if (w > 5.2 || h > 6.2 || d > 4.2 || w < 0.22 || h < 0.22) continue;
    actor.zones.push({ mesh: m, kind: 'body', hits: 0, mat: m.material });
  }
}
function Actor(cfg) {
  this.cfg = cfg; this.name = cfg.name; this.side = cfg.side;
  this.pos = new T.Vector3(cfg.x, 0, cfg.z);
  this.yaw = cfg.yaw;
  this.life = 100; this.coreHp = 3;
  this.state = 'shell'; this.tState = 0;
  this.block = { active: false, t: 0, want: false };
  this.blockMix = 0; this.blockEnergy = 1; this.blockLock = 0;
  this.move = null; this.combo = null; this.comboIdx = 0;
  this.cooldown = 0; this.stagger = 0; this.slow = 0;
  this.wepSet = 0; this.active = null;
  this.cracks = []; this.shards = []; this.shellParts = [];
  this.zones = []; this.bmat = null;
  this.held = []; this.wepSets = [];
  this.knock = new T.Vector3(); this.impulse = 0;
  this.dodge = { t: 0, inv: 0, vx: 0, vz: 0 };
  this.deathWall = 0; this.fastForward = false; this.deadOnce = false;
  this.spec = cfg.spec || null;
  this.ai = { t: rnd(0.8, 2.0), guardCd: 0, dodgeCd: 0, feintCd: 0,
              last: [], strafe: Math.random() < 0.5 ? -1 : 1, phase: 0,
              idle: 0, readCd: 0, perilCd: rnd(7, 13) };
  /* 双资源 / 三层进攻 / 危攻击 的全部运行时状态 */
  this.momentum = 0; this.poise = 0;
  this.executable = false; this.execLeft = 0;
  this.stance = 0; this.school = 0;
  this.invuln = 0; this.superArmor = 0; this.heavyBoost = 1;
  this.frozen = 0; this.parryFlash = 0; this.peril = null;
  this.transform = { t: 0, ring: null, prevSet: 0 };
  this.charge = { on: false, t: 0 };
  /* V17 三层格挡运行时（敌人架势用现有 poise/executable，满则核心暴露可处决） */
  this.guard = { spin: 0, spinCd: 0, deflect: 0 };   /* spin:旋剑水幕剩余, deflect:弹反成功硬直 */

  /* external=true：直接接管主世界已经建好的第三人称玩家，绝不另造一个玩家身体 */
  this.external = !!cfg.root;
  if (this.external) { this.root = cfg.root; this.shell = cfg.shell; }
  else {
    this.root = new T.Group(); scene.add(this.root);
    this.shell = new T.Group(); this.root.add(this.shell);
  }
  this.crackRoot = new T.Group(); this.root.add(this.crackRoot);
  this.coreGroup = makeCore(cfg); this.root.add(this.coreGroup);
  if (!this.external) {
    if (cfg.mobShape) buildMobBody(this, cfg.mobShape);
    else if (cfg.style) buildBossBody(this, cfg.style);
    else if (cfg.side === 'player') buildPlayerBody(this);
    else buildEnemyBody(this);
  }
  if (!this.zones.length) registerZones(this);
  /* 中心身体 + 头部换成碎块（常驻跟随，死亡时才脱离），见 js/78-combat-pieces.js */
  if (typeof PIECE !== 'undefined') PIECE.build(this);
  if (typeof v24cDecorate === 'function') v24cDecorate(this);   /* v24：造型对照参考图 */

  /* 引力半径可视化 */
  var lr = new T.Mesh(new T.RingGeometry(LEASH_R - 0.06, LEASH_R + 0.06, 72),
    new T.MeshBasicMaterial({ color: cfg.glow, transparent: true, opacity: 0.20,
      side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }));
  lr.rotation.x = -Math.PI / 2; lr.position.y = 0.03; this.root.add(lr);
  this.leashRing = lr;

  /* 格挡不再是瞬变：所有在场武器慢慢围成一个圆圈，圈心才是引力壁 */
  this.shield = new T.Mesh(new T.CircleGeometry(2.35, 36), CMAT.shield.clone());
  this.shield.position.set(0, CORE_Y, -2.2); this.shield.visible = false; this.root.add(this.shield);
  this.guardRing = new T.Mesh(new T.TorusGeometry(2.52, 0.075, 6, 48),
    new T.MeshBasicMaterial({ color: cfg.glow, transparent: true, opacity: 0,
      side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending }));
  this.guardRing.position.set(0, CORE_Y, -2.15);
  this.guardRing.visible = false; this.root.add(this.guardRing);

  /* 四维裂隙：所有武器都从这里飘出来、飘回去 */
  this.rift = makeRift(this, cfg.glow);

  /* 武器初始全部收在四维空间里，不在场上 */
  this.weapons = [];
  var list = cfg.weps, total = 0, idx = 0;
  for (var t0 = 0; t0 < list.length; t0++) total += list[t0].n + (list[t0].n2 || 0);
  for (var ss = 0; ss < list.length; ss++) {
    this.wepSets[ss] = [];
    for (var qq = 0; qq < list[ss].n + (list[ss].n2 || 0); qq++) {   // V14B 混合组含 n2
      var kind = list[ss].k, def = WDEF[kind];
      /* V14B 混合组：这组前 n 把 k，后 n2 把 k2（默认组=2直剑+1重剑） */
      if (list[ss].k2 && qq >= list[ss].n) { kind = list[ss].k2; def = WDEF[kind]; }
      var g = weaponMesh(kind, def.color);
      g.visible = false;
      g.position.set(0, CORE_Y + 0.55, 2.45);
      g.scale.setScalar(0.05 * WEP_SCALE);
      this.root.add(g);
      var w = {
        index: idx, kind: kind, def: def, group: g, setIdx: ss,
        baseA: idx / total * Math.PI * 2, offR: rnd(-0.35, 0.55),
        offY: rnd(-0.9, 1.5), seed: rnd(0, 6.28), spin: rnd(0.7, 1.25),
        state: 'stowed', trans: 0, from: new T.Vector3(),
        flyT: 0, flyFrom: new T.Vector3(), flyTo: new T.Vector3(),
        targetPos: new T.Vector3(), swingPos: new T.Vector3(), swingW: 0, hitCount: 0,
        morphT: 1                                    /* V16 方块->兵器变形进度 */
      };
      this.weapons.push(w); this.wepSets[ss].push(w); idx++;
    }
  }
  var lg = new T.BufferGeometry();
  lg.setAttribute('position', new T.BufferAttribute(new Float32Array(this.weapons.length * 6), 3));
  this.leash = new T.LineSegments(lg, new T.LineBasicMaterial({ color: cfg.glow,
    transparent: true, opacity: 0.17, blending: T.AdditiveBlending, depthWrite: false }));
  this.leash.frustumCulled = false; this.root.add(this.leash);

  this.water = new WaterFx(this);
  this.light = new T.PointLight(cfg.glow, 1.15, 26);
  this.light.position.set(0, CORE_Y, 0); this.root.add(this.light);
  if (!this.external) { this.root.position.copy(this.pos); this.root.rotation.y = this.yaw; }
}

/* ---------------- 召出 / 收回 / 闪避 / 丢失全部 ---------------- */
var _tmpV = new T.Vector3(), _tmpV2 = new T.Vector3();
Actor.prototype.riftLocal = function () { return new T.Vector3(0, CORE_Y + 0.55, 2.45); };
/* v23：背后那个"小小的四维空间"——切换武器时开一道发光裂隙，武器从里面抽出来。
   每个角色一份，挂自己 root .localToWorld，不占主世界 isleGate。 */
var V23_RIFT = { open: 0, target: 0, mesh: null, owner: null };
function v23RiftEnsure(owner) {
  if (V23_RIFT.mesh && V23_RIFT.owner === owner) return V23_RIFT.mesh;
  if (V23_RIFT.mesh && V23_RIFT.mesh.parent) V23_RIFT.mesh.parent.remove(V23_RIFT.mesh);
  var g = new T.Group();
  var ring = new T.Mesh(
    new T.TorusGeometry(0.62, 0.045, 6, 24),
    new T.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0,
      blending: T.AdditiveBlending, depthWrite: false }));
  var frame = new T.LineSegments(
    new T.EdgesGeometry(new T.BoxGeometry(1.15, 1.75, 0.36)),
    new T.LineBasicMaterial({ color: 0xcfe9ff, transparent: true, opacity: 0,
      blending: T.AdditiveBlending, depthWrite: false }));
  g.add(ring); g.add(frame); g.userData.ring = ring; g.userData.frame = frame;
  g.position.set(0, CORE_Y + 0.55, 2.45);
  g.frustumCulled = false; g.visible = false;
  owner.root.add(g);
  V23_RIFT.mesh = g; V23_RIFT.owner = owner; V23_RIFT.open = 0; V23_RIFT.target = 0;
  return g;
}
function v23RiftPulse(owner) {
  var g = v23RiftEnsure(owner);
  V23_RIFT.target = 1;
  V23_RIFT.open = Math.max(V23_RIFT.open, 0.12);
  g.visible = true;
}
function v23RiftUpdate(dt, time) {
  var g = V23_RIFT.mesh; if (!g) return;
  V23_RIFT.target = Math.max(0, V23_RIFT.target - dt * 1.6);
  var k = clamp(V23_RIFT.target, 0, 1);
  V23_RIFT.open = lerp(V23_RIFT.open, k, Math.min(1, dt * 8));
  var o = V23_RIFT.open;
  g.userData.ring.material.opacity = o * 0.85;
  g.userData.frame.material.opacity = o * 0.55;
  g.userData.ring.scale.setScalar(0.4 + o * 0.85 + Math.sin(time * 6) * 0.03);
  g.userData.frame.rotation.y = time * 1.8;
  g.userData.frame.rotation.x = Math.sin(time * 2.4) * 0.20;
  g.rotation.z = Math.sin(time * 3) * 0.06;
  if (o <= 0.002 && k <= 0.002) g.visible = false;
}
Actor.prototype.inPlay = function () {
  var out = [];
  for (var i = 0; i < this.held.length; i++) {
    var w = this.held[i];
    if (w.state !== 'stowed') out.push(w);
  }
  return out;
};
Actor.prototype.summon = function (w) {
  if (!w || w.state !== 'stowed') return;
  w.state = 'summoning'; w.trans = 0; w.flyT = 0; w.swingW = 0;
  w.group.visible = true; w.group.position.copy(this.riftLocal());
  w.group.scale.setScalar(0.05 * WEP_SCALE);
  this.held.push(w);
  /* 最多两件：多出来的那件自动飘回四维空间 */
  while (this.held.length > HOLD_MAX) {
    var old = this.held.shift();
    this.recall(old);
  }
  this.active = null;
};
Actor.prototype.recall = function (w) {
  if (!w || w.state === 'stowed' || w.state === 'recalling') return;
  var k = this.held.indexOf(w);
  if (k >= 0) this.held.splice(k, 1);
  w.state = 'recalling'; w.trans = 1; w.flyT = 0;
  w.from.copy(w.group.position);
  this.active = null;
  logEvent(this.name + '：' + w.def.label + '飘回四维裂隙（手上最多两件）', 'cy');
};
Actor.prototype.selectWepSet = function (i) {
  if (this.state !== 'shell' || !this.wepSets[i]) return;
  /* v23：切换前先开四维裂隙，武器从裂隙里"抽"出来，不是凭空出现 */
  if (this.side === 'player' && typeof v23RiftPulse === 'function') v23RiftPulse(this);
  this.wepSet = i;
  var grp = this.wepSets[i];
  /* 「有几个就整出来几个」：这一组每一件都依次从背后冒出来，超两件的自动飘回 */
  for (var q = 0; q < grp.length; q++) this.summon(grp[q]);
  this.active = null;
};
function weaponIsBow(a) {                              /* V16 当前在场武器是否弓 */
  if (!a || !a.held) return false;
  for (var i = 0; i < a.held.length; i++) {
    var w = a.held[i];
    if (w.state === 'stowed' || w.state === 'recalling') continue;
    if ((WFORM[w.kind] || {}).form === 'bow') return true;
  }
  return false;
}
Actor.prototype.hasLing = function () {
  for (var i = 0; i < this.held.length; i++)
    if (this.held[i].kind === 'ling' && this.held[i].state !== 'recalling') return true;
  return false;
};
Actor.prototype.dropAll = function () {
  for (var i = 0; i < this.weapons.length; i++) {
    var w = this.weapons[i];
    w.state = 'stowed'; w.trans = 0; w.flyT = 0; w.swingW = 0;
    w.group.visible = false; w.hitCount = 0;
  }
  this.held.length = 0; this.active = null;
  this.slow = 0; this.stagger = 0; this.cooldown = 0;
  this.block.active = false; this.block.want = false; this.blockMix = 0;
  this.move = null; this.combo = null;
  this.knock.set(0, 0, 0);
  logEvent(this.name + ' 死后，身上所有武器与状态全部丢失', 'hi');
};
Actor.prototype.dodgeTo = function (vx, vz) {
  if (this.state !== 'shell' || this.dodge.t > 0 || this.stagger > 0) return;
  this.dodge.t = 0.52; this.dodge.inv = 0.34;   /* V17 侧跳：更长的有效位移 */
  this.dodge.vx = vx * 27; this.dodge.vz = vz * 27;
  this.move = null; this.combo = null; this.active = null;
  this.block.active = false; this.block.want = false;
  logEvent(this.name + ' · 侧身闪避（有短暂无敌帧）', 'cy');
};
Actor.prototype.coreWorld = function () {
  return this.root.localToWorld(new T.Vector3(0, CORE_Y, 0));
};
Actor.prototype.faceTarget = function (other) {
  var dx = other.pos.x - this.pos.x, dz = other.pos.z - this.pos.z;
  var want = Math.atan2(-dx, -dz);   /* 角色正面是 -Z，与主世界移动朝向一致 */
  var d = want - this.yaw;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  this.yaw += clamp(d, -0.06, 0.06);
  if (this.external && this.move && Math.sqrt(dx * dx + dz * dz) < 30) {
    heroYaw = this.yaw; this.root.rotation.y = this.yaw;
  }
};

/* --- 武器常态：绕核心公转，永远不手持 --- */
Actor.prototype.updateWeapons = function (dt, time) {
  var rl = this.riftLocal(), bm = this.blockMix;
  var inPlay = this.inPlay(), n = Math.max(1, inPlay.length);
  var riftBusy = false;
  for (var i = 0; i < this.weapons.length; i++) {
    var w = this.weapons[i];
    if (w.state === 'stowed') { w.group.visible = false; continue; }
    w.group.visible = true;
    var a = w.baseA + time * 0.45 * w.spin;
    var r = ORBIT_R + w.offR;
    _tmpV.set(Math.cos(a) * r, CORE_Y + w.offY + Math.sin(time * 1.3 + w.seed) * 0.22,
              Math.sin(a) * r);
    /* v23：不同武器不同格挡方式——剑横举斜墙 / 弓拉弦横挡 / 锤举过头顶下压 */
    var pi = inPlay.indexOf(w);
    var bi = pi - (n - 1) / 2;
    var form = (WFORM[w.kind] || {}).form;
    if (form === 'bow') {
      /* 弓：横在胸前，弦朝前，像拉满弓挡箭 */
      _tmpV2.set(bi * 0.52, CORE_Y + 1.05, -1.72);
    } else if (form === 'hammer') {
      /* 锤：高举过顶再压在身前，重物下压式格挡 */
      _tmpV2.set(bi * 0.30, CORE_Y + 2.05 - Math.abs(bi) * 0.30, -1.55);
    } else {
      /* 剑/匕：中国武将式横举斜墙，刀刃交叠 */
      _tmpV2.set(bi * 0.72, CORE_Y + 1.15 + Math.abs(bi) * 0.22, -2.05 - Math.abs(bi) * 0.05);
    }
    w.targetPos.copy(_tmpV).lerp(_tmpV2, bm);

    if (w.state === 'out' || w.state === 'back') {
      w.flyT += dt;
      var u = w.state === 'out' ? clamp(w.flyT / 0.55, 0, 1) : clamp(1 - w.flyT / 0.62, 0, 1);
      w.targetPos.lerpVectors(w.flyFrom, w.flyTo, ease(u));
      w.targetPos.y += Math.sin(w.flyT * 9 + w.seed) * 0.35;
      if ((w.state === 'out' && u >= 1) || (w.state === 'back' && u <= 0.02)) {
        if (w.state === 'out') { w.state = 'back'; w.flyT = 0; w.hitCount = 0;
                                 logEvent(this.name + ' · 零灵折返', 'cy'); }
        else { w.state = 'orbit'; w.flyT = 0; w.hitCount = 0; }
      }
    } else if (w.state === 'summoning') {
      riftBusy = true;
      w.trans = Math.min(1, w.trans + dt / SUMMON_T);
      _tmpV.copy(rl);
      w.targetPos.lerpVectors(_tmpV, w.targetPos, ease(w.trans));
      /* v23：抽取用 easeOutBack 收尾，末尾轻轻回弹一下，不生硬 */
      var u2 = w.trans, back = 1 + 2.2 * Math.pow(u2 - 1, 3) + 1.2 * Math.pow(u2 - 1, 2);
      w.group.scale.setScalar((0.05 + 0.95 * Math.max(0.05, back)) * WEP_SCALE);
      if (w.trans >= 1) { w.state = 'orbit'; w.group.scale.setScalar(WEP_SCALE); }
    } else if (w.state === 'recalling') {
      riftBusy = true;
      w.trans = Math.max(0, w.trans - dt / RECALL_T);
      _tmpV.copy(rl);
      w.targetPos.lerpVectors(_tmpV, w.from, w.trans);
      w.group.scale.setScalar((0.05 + 0.95 * w.trans) * WEP_SCALE);
      if (w.trans <= 0) { w.state = 'stowed'; w.group.visible = false; }
    } else {
      w.group.scale.setScalar(WEP_SCALE);
    }
    /* 变化都要慢：武器自转也放慢 */
    w.group.rotation.y += dt * 1.05;
    w.group.rotation.x += dt * 0.55;
    if (typeof updateV16Morph === 'function') updateV16Morph(w);   /* V16 方块变形 */
  }
  /* 不要魔法盾圆圈，格挡就是身前横举的兵器本身 */
  this.shield.visible = false;
  if (this.guardRing) this.guardRing.visible = false;
  updateRift(this.rift, dt, riftBusy ? 1 : (this.held.length ? 0.42 : 0));
};
Actor.prototype.activeWeapons = function () {
  if (this.active) return this.active;
  var out = [];
  for (var i = 0; i < this.held.length; i++)
    if (this.held[i].state === 'orbit') out.push(this.held[i]);
  if (!out.length) {
    for (var j = 0; j < this.held.length; j++)
      if (this.held[j].state === 'summoning') out.push(this.held[j]);
  }
  this.active = out;
  return out;
};
function swingPosition(M, e, i, n, t, target) {
  var ang = lerp(M.a0, M.a1, e), rad = lerp(M.r0, M.r1, e), off = i - (n - 1) / 2;
  var p = target;
  switch (M.drive) {
    case 'gather':
      var ga = i / n * Math.PI * 2;
      p.set(Math.cos(ga) * rad, CORE_Y + Math.sin(ga) * 0.5, -Math.sin(ga) * rad); break;
    case 'h':
      var ha = ang + off * 0.16;
      p.set(Math.sin(ha) * rad, CORE_Y + 0.18 * Math.cos(ha * 2), -Math.cos(ha) * rad); break;
    case 'v':
      var va = ang + off * 0.10;
      p.set(off * 0.34, CORE_Y + Math.sin(va) * rad, -(Math.cos(va) * rad * 0.85 + 0.55)); break;
    case 'spiral':
      var sa = ang + off * 0.28;
      p.set(Math.sin(sa) * rad, CORE_Y + Math.sin(sa * 1.6 + t * 7) * rad * 0.55, -Math.cos(sa) * rad); break;
    case 'thrust':
      p.set(off * 0.42, CORE_Y + Math.sin(t * 9 + i) * 0.14, -rad); break;
    case 'burst':
      var ba = i / n * Math.PI * 2, bu = Math.sin(Math.PI * e);
      p.set(Math.cos(ba) * rad * bu, CORE_Y + Math.sin(ba) * rad * bu * 0.55,
            -(Math.sin(ba) * rad * bu + 2.0)); break;
    case 'rise':
      /* V14C 自下而上斜抬劈：进程 e 从低位扫到高位，同时横向带一点斜度 */
      var ra = lerp(M.a0, M.a1, e);
      p.set(Math.sin(ra) * rad * 0.7 + off * 0.28,
            CORE_Y - 1.5 + e * 3.4,
            -(Math.cos(ra) * rad * 0.8 + 0.5));
      break;
    default:
      p.set(0, CORE_Y, -rad);
  }
  /* 引力核心硬约束：任何武器都出不了 R ≤ LEASH_R */
  var d = new T.Vector3(p.x, p.y - CORE_Y, p.z);
  if (d.length() > LEASH_R) d.setLength(LEASH_R);
  p.set(d.x, CORE_Y + d.y, d.z);
  return p;
}

/* V19 剑身朝向：让剑尖（局部 +Y）对齐挥砍轨迹的切线方向。
   横斩 drive:'h' 的切线在水平面 -> 剑躺平横扫；竖劈 drive:'v' 切线竖直 -> 剑竖直劈下；
   突刺指向正前；抬劈斜上。用前后两点差分求切线，对所有 drive 通用。 */
var _SW_UP = new T.Vector3(0, 1, 0);
var _SW_DIR = new T.Vector3(), _SW_A = new T.Vector3(), _SW_B = new T.Vector3();
function swingOrientation(M, e, i, n, t, out) {
  var d = 0.05, e0 = Math.max(0, e - d), e1 = Math.min(1, e + d);
  if (e1 - e0 < 1e-5) { e0 = 0; e1 = 0.05; }
  swingPosition(M, e0, i, n, t, _SW_A);
  swingPosition(M, e1, i, n, t, _SW_B);
  out.subVectors(_SW_B, _SW_A);
  if (out.lengthSq() < 1e-8) out.set(0, 0, -1);
  out.normalize();
  return out;
}
/* V19_END */

Actor.prototype.startMove = function (name) {
  this.move = { name: name, t: 0, M: MOVES[name], hitCount: {} };
  this.active = null;
  if (this.side === 'player' && typeof SFX17 !== 'undefined') SFX17.swish();  /* V17 破空声 */
  /* v10：玩家攻击不修正朝向——打哪全靠玩家自己走位对准，武器只在身前有限范围命中 */
  logEvent(this.name + ' · ' + name, this.side === 'player' ? 'cy' : 'hi');
};
Actor.prototype.startCombo = function (list) {
  if (this.state !== 'shell' || this.stagger > 0) return;
  this.combo = list; this.comboIdx = 0;
  this.startMove(list[0]);
};
Actor.prototype.updateAttackBase = function (dt, time, other) {
  if (this.state !== 'shell') { this.move = null; this.combo = null; return; }
  if (this.frozen > 0) { this.move = null; this.combo = null; return; }  /* 定身术 */
  if (this.stagger > 0) { this.stagger -= dt; this.move = null; this.combo = null; return; }
  if (this.cooldown > 0) this.cooldown -= dt;
  if (!this.move) return;
  /* 卡刀：命中瞬间把这一招定在发力位置，武器不立刻滑走 */
  if (this.move.freeze > 0) { this.move.freeze -= dt; return; }

  var mv = this.move;                 // V12：tryHit 里弹反可能把 this.move 置空，先快照
  var M = this.move.M, t = (this.move.t += dt);
  var total = M.w + M.a + M.r;
  var u = clamp((t - M.w) / M.a, 0, 1), e = ease(u);
  var inAct = t >= M.w && t < M.w + M.a;
  var act = this.activeWeapons(), n = Math.max(1, act.length);
  /* 蓄力慢慢提权、发力满权、收势把武器还给引力公转 */
  var wgt = t < M.w ? clamp(t / M.w, 0, 1) * 0.75
          : (inAct ? 1 : clamp(1 - (t - M.w - M.a) / M.r, 0, 1));

  for (var i = 0; i < act.length; i++) {
    var w = act[i];
    w.swingW = wgt;
    swingPosition(M, e, i, n, t, w.swingPos);
    /* V19 剑身朝向跟随轨迹：出招中姿态由朝向决定，收招后交还缓慢自转 */
    if (typeof swingOrientation === 'function') {
      swingOrientation(M, e, i, n, t, _SW_DIR);
      if (_SW_DIR.lengthSq() > 1e-8 && w.group.quaternion && w.group.quaternion.setFromUnitVectors)
        w.group.quaternion.setFromUnitVectors(_SW_UP, _SW_DIR);
    }
    if (typeof recordWeaponTrail === 'function') recordWeaponTrail(this, w, M, t, e, i, n);  // V12_8
    if (inAct && M.dmg > 0) {
      var maxHit = M.twice ? 2 : 1;
      if (this.move !== mv) break;       // V12：这一招已被弹反打断，别再解引用空 move
      if ((mv.hitCount[w.index] || 0) < maxHit) {
        var wp = this.root.localToWorld(w.swingPos.clone());
        /* 锁定对手 + 额外目标（调试镜像）：谁在刀锋上就打谁，一件武器一招只记一次 */
        var cands = hitCandidates(this, other);
        for (var ci = 0; ci < cands.length; ci++) {
          if (this.tryHit(w, wp, M, cands[ci])) {
            mv.hitCount[w.index] = (mv.hitCount[w.index] || 0) + 1;
            break;
          }
        }
      }
    }
  }
  if (t >= total) {
    /* 打歪：这一招一件武器都没碰到人，就砸在地上，地面同样要碎 + 震动 */
    if (M.dmg > 0 && this.move && !Object.keys(this.move.hitCount).length &&
        Math.random() < (this.side === 'player' ? 0.5 : 0.24))   // V12_4 偶尔挥空才砸地
      groundSmash(this, M, act[0]);
    this.move = null;
    /* V16：玩家优先消费输入缓冲，当前招彻底打完才接下一招 */
    if (this.side === 'player' && typeof battle !== 'undefined' && battle.comboQueue.length) {
      var nx = battle.comboQueue.shift();
      this.startMove(nx);
      if (typeof weaponIsBow === 'function' && weaponIsBow(this) &&
          typeof ARROW !== 'undefined' && ARROW.fire(this, other)) { this.move = null; }
    } else if (this.combo) {
      this.comboIdx++;
      if (this.comboIdx < this.combo.length) this.startMove(this.combo[this.comboIdx]);
      else { this.combo = null; this.cooldown = 0.35; }
    }
  }
};
/* 出招推进：本体更新招式；打完这一招却一个人都没碰到 = 挥空，收招硬直变长 */
Actor.prototype.updateAttack = function (dt, time, other) {
  var mv = this.move, before = mv ? mv.M : null;
  var hadHit = mv && Object.keys(mv.hitCount || {}).length > 0;

  this.updateAttackBase(dt, time, other);

  if (this.side === 'player' && before && before.dmg > 0 && this.move !== mv && !hadHit) {
    this.cooldown = Math.max(this.cooldown, 0.52);
    this.whiff = 0.46;
    if (typeof logEvent === 'function') logEvent('剑刃落空：收招失衡，露出破绽！', 'hi');
  }
};

Actor.prototype.finalizeWeapons = function (dt, time) {
  var la = this.leash.geometry.attributes.position;
  for (var i = 0; i < this.weapons.length; i++) {
    var w = this.weapons[i];
    if (w.state === 'stowed') {
      la.setXYZ(i * 2, 0, CORE_Y, 0);
      la.setXYZ(i * 2 + 1, 0, CORE_Y, 0);
      w.swingW = 0;
      continue;
    }
    if (w.swingW > 0.001 && w.state === 'orbit')
      w.group.position.lerpVectors(w.targetPos, w.swingPos, w.swingW);
    else w.group.position.copy(w.targetPos);
    w.group.position.y = Math.max(0.6, w.group.position.y);
    /* 核心引力硬约束：除零灵远程发射外，任何武器都不可能跑出 R ≤ LEASH_R */
    if (w.state !== 'out' && w.state !== 'back') {
      var dd = new T.Vector3(w.group.position.x, w.group.position.y - CORE_Y, w.group.position.z);
      if (dd.length() > LEASH_R) {
        dd.setLength(LEASH_R);
        w.group.position.set(dd.x, CORE_Y + dd.y, dd.z);
      }
    }
    /* 在场武器都亮着，收在四维空间里的才压暗 */
    var sp = w.group.children[w.group.children.length - 1];
    if (sp && sp.isSprite) sp.material.opacity = 0.14 + 0.30 * w.trans;
    if (typeof V21 !== 'undefined' && w.swingW > 0.001) V21.weapon(this, w);
    w.swingW = Math.max(0, w.swingW - dt * 2.4);
    la.setXYZ(i * 2, 0, CORE_Y, 0);
    la.setXYZ(i * 2 + 1, w.group.position.x, w.group.position.y, w.group.position.z);
  }
  la.needsUpdate = true;
};
/* --- 命中判定：武器尖 vs 对方身体胶囊 --- */
function pointSegDist(p, a, b) {
  var ab = new T.Vector3().subVectors(b, a);
  var t = clamp(new T.Vector3().subVectors(p, a).dot(ab) / (ab.lengthSq() || 1), 0, 1);
  var c = a.clone().addScaledVector(ab, t);
  return p.distanceTo(c);
}
/* 额外受击目标（调试镜像实体等）：默认空表，test.js 生成镜像时往这里塞。
   挥砍除了锁定对手，也会依次试这里面的目标，所以假人能被真的砍到。 */
var EXTRA_TARGETS = [];
function hitCandidates(self, other) {
  if (!EXTRA_TARGETS.length) return [other];
  var out = [other];
  for (var i = 0; i < EXTRA_TARGETS.length; i++) {
    var t = EXTRA_TARGETS[i];
    if (!t || t === self || t === other || t.state !== 'shell') continue;
    out.push(t);
  }
  return out;
}
Actor.prototype.tryHit = function (w, wp, M, other) {
  if (!other) return false;
  if (other.state === 'repair' || other.state === 'shatter') return false;
  if (other.dodge && other.dodge.inv > 0) return false;   /* 闪避真的能躲开 */
  if (this.peril && this.peril.countered) return false;    /* 危攻击被专门动作反制掉 */
  /* 扫棍·旋扫：一招扫到周围所有对手，不是只打锁定那一个 */
  if (M.sweep && this.side === 'player') {
    var any = false;
    var ring = enemies.concat(EXTRA_TARGETS);
    for (var si = 0; si < ring.length; si++) {
      var e2 = ring[si];
      if (!e2 || e2 === this) continue;
      if (e2.state === 'repair' || e2.state === 'shatter') continue;
      if (Math.hypot(e2.pos.x - wp.x, e2.pos.z - wp.z) < 3.6) {
        applyHit(this, e2, w, M, wp); any = true;
      }
    }
    return any;
  }
  var hit;
  if (other.state === 'core' || other.state === 'seek') {
    var c = new T.Vector3(other.pos.x, other.pos.y + other.coreGroup.position.y + 0.4, other.pos.z);
    hit = wp.distanceTo(c) < 1.35;
  } else {
    var a = new T.Vector3(other.pos.x, other.pos.y + 1.0, other.pos.z);
    var b = new T.Vector3(other.pos.x, other.pos.y + BODY_TOP, other.pos.z);
    hit = pointSegDist(wp, a, b) < BODY_R + 0.30;
  }
  if (!hit) return false;
  /* v10 范围 + 朝向硬约束：距离本身已由武器尖到胶囊判定限制；再要求目标在身前扇形内。
     从背后 / 侧面贴着也砍不到，必须自己转身对准。 */
  var tdx = other.pos.x - this.pos.x, tdz = other.pos.z - this.pos.z;
  var fdx = -Math.sin(this.yaw), fdz = -Math.cos(this.yaw);
  var tl = Math.hypot(tdx, tdz);
  /* 和对方几乎完全重叠（调试镜像就生成在脚下）时方向没有意义，方向约束自动失效 */
  if (tl > 0.45 && (tdx / tl) * fdx + (tdz / tl) * fdz < 0.34) return false;  /* cos(110°)≈-0.34，要求前方 ±70° */
  applyHit(this, other, w, M, wp);
  return true;
};

var sparks = [];
function sparkAt(p, color, n) {
  for (var i = 0; i < (n || 7); i++) {
    var s = glowSprite(color, rnd(0.8, 2.0), 0.9);
    s.position.copy(p);
    scene.add(s);
    sparks.push({ s: s, v: new T.Vector3(rnd(-5, 5), rnd(1, 7), rnd(-5, 5)), t: 0 });
  }
}
function updateSparks(dt) {
  for (var i = sparks.length - 1; i >= 0; i--) {
    var o = sparks[i]; o.t += dt;
    o.s.position.addScaledVector(o.v, dt); o.v.y -= 12 * dt;
    o.s.material.opacity = Math.max(0, 0.9 - o.t * 1.9);
    o.s.scale.multiplyScalar(1 - dt * 0.9);
    if (o.t > 0.55) { scene.remove(o.s); o.s.material.dispose(); sparks.splice(i, 1); }
  }
}

var logLines = [];
function logEvent(text, cls) {
  logLines.push({ text: text, cls: cls || '' });
  if (logLines.length > 14) logLines.shift();
  var el = $('loglist'), h = '';
  for (var i = 0; i < logLines.length; i++)
    h += '<div class="' + logLines[i].cls + '">· ' + logLines[i].text + '</div>';
  el.innerHTML = h;
}
