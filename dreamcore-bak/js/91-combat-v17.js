/* ====================================================================
   战斗：V17 分层格挡 / 旋剑水幕 / 分色
   文件：js/91-combat-v17.js    载入顺序：26 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 26 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ============================================================================
   V17 分层格挡系统（单超长水属性长剑 · 硬核）
   白光轻斩：可基础架剑 / 精准弹反；红光重击：格挡无效，须闪避或识破；
   紫光大突刺：普通格挡被刺穿，只能精准闪避。
   三层：① 基础架剑（长按耗能、侧背无效、能量空破防）
         ② 精准弹反（命中前短按窗口，免伤不耗能，弹开硬直+抬劈反击）
         ③ 剑技识破（进攻中遇红光，无敌帧反向劈砍，重创躯干）
   旋剑格挡：长剑旋转成环形水幕，击落远程投射物并近身切割，移动减速。
   ============================================================================ */
var V17 = {
  TIER: { white: 0xbfe9ff, red: 0xff4a3a, purple: 0xc06bff },   /* 白 / 红 / 紫 */
  PARRY_W: 0.15,        /* 精准弹反窗口：成盾后 0.15 秒内被击中 = 完美 */
  GUARD_DRAIN: 0.30,    /* 基础架剑每秒耗能 */
  GUARD_REGEN: 0.11,    /* 缓慢恢复，不能无脑防守 */
  SPIN_COST: 0.34,      /* 旋剑开启耗能 */
  SPIN_TIME: 1.15,      /* 旋剑水幕持续 */
  SPIN_CD: 2.2,
  GUARD_REC: 0.13,      /* 格挡/弹反短后摇 */
  DEFLECT_STAG: 0.9,    /* 弹反使敌人硬直 */
  SPIN_R: 3.4,

  /* 攻击分级：重击/危 = 红，突刺/光刺/抛剑 = 紫，其余轻击 = 白 */
  tierOf: function (M) {
    if (!M) return 'white';
    if (M.peril || M.heavy) return 'red';
    if (M.thrust || M.beam || M.throw) return 'purple';
    return 'white';
  },
  tierColor: function (M) { return this.TIER[this.tierOf(M)]; },

  /* 来袭是否在目标正面（±78°）；侧背一律挡不住 */
  frontal: function (target, attacker) {
    var dx = attacker.pos.x - target.pos.x, dz = attacker.pos.z - target.pos.z;
    var fx = -Math.sin(target.yaw), fz = -Math.cos(target.yaw);
    var L = Math.hypot(dx, dz) || 1;
    return (dx / L) * fx + (dz / L) * fz > 0.20;
  },

  /* 旋剑格挡：环形水幕视觉（挂在角色 root 上） */
  curtain: function (a) {
    if (a._v17Curtain) return a._v17Curtain;
    var g = new T.Group();
    var ring = new T.Mesh(new T.TorusGeometry(this.SPIN_R, 0.12, 8, 60),
      new T.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.55,
        depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }));
    ring.position.y = CORE_Y; g.add(ring);
    var disc = new T.Mesh(new T.RingGeometry(this.SPIN_R - 0.7, this.SPIN_R, 48),
      new T.MeshBasicMaterial({ color: 0xbfefff, transparent: true, opacity: 0.18,
        depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }));
    disc.position.y = CORE_Y; disc.rotation.x = -Math.PI / 2; g.add(disc);
    g.visible = false; a.root.add(g);
    a._v17Curtain = g; return g;
  },

  /* 开启旋剑格挡（按 C） */
  spin: function (a) {
    if (a.state !== 'shell' || a.stagger > 0 || a.guard.spinCd > 0) return false;
    if (a.blockEnergy < this.SPIN_COST) { logEvent('架剑力不足，旋不起来', 'hi'); return false; }
    a.blockEnergy -= this.SPIN_COST;
    a.guard.spin = this.SPIN_TIME; a.guard.spinCd = this.SPIN_CD;
    a.block.active = false; a.block.want = false; a.blockMix = 0;
    this.curtain(a).visible = true;
    SFX17.tone(520, 0.18, 'sine', 0.10);
    logEvent('旋剑格挡：长剑化作环形水幕，击落远程并切割近身（移动减速）', 'cy');
    return true;
  },

  /* 每帧推进：水幕计时/旋转、格挡能量恢复、命中硬直 */
  update: function (dt) {
    var all = [player].concat(enemies);
    for (var i = 0; i < all.length; i++) {
      var a = all[i]; if (!a || !a.guard) continue;
      if (a.guard.spinCd > 0) a.guard.spinCd = Math.max(0, a.guard.spinCd - dt);
      if (a.guard.deflect > 0) a.guard.deflect = Math.max(0, a.guard.deflect - dt);
      if (a.guard.spin > 0) {
        a.guard.spin = Math.max(0, a.guard.spin - dt);
        var cu = this.curtain(a);
        cu.rotation.y += dt * 9;
        cu.children[0].rotation.z += dt * 11;
        var op = Math.min(1, a.guard.spin / 0.35);
        cu.children[0].material.opacity = 0.55 * op;
        cu.children[1].material.opacity = 0.18 * op;
        if (a.guard.spin <= 0) cu.visible = false;
      }
      /* 能量缓慢恢复：旋剑/举剑中不回 */
      var holding = a.block.active || a.guard.spin > 0;
      if (!holding)
        a.blockEnergy = Math.min(1, a.blockEnergy + dt * this.GUARD_REGEN *
                                 (a.side === 'player' ? 1 : 0.8));
    }
  },

  /* 旋剑是否挡下这个远程来击（光刺 / 箭矢 / beam） */
  catchesProjectile: function (target, M, w) {
    return target.guard && target.guard.spin > 0 && (M && (M.beam) || (w && w.kind === 'bowarrow'));
  },

  /* 高速挥砍的微弱残影：只在发力段生成、0.18 秒淡出，不铺满全屏 */
  ghosts: [], ghostCd: 0,
  updateGhosts: function (dt) {
    if (this.ghostCd > 0) this.ghostCd = Math.max(0, this.ghostCd - dt);
    var m = player && player.move;
    if (m && m.M && m.M.dmg > 0 && m.t >= m.M.w && m.t < m.M.w + m.M.a && this.ghostCd <= 0) {
      var w = player.activeWeapons ? player.activeWeapons()[0] : null;
      if (w && w.swingPos && typeof glowSprite === 'function') {
        var wp = player.root.localToWorld(w.swingPos.clone());
        var g = glowSprite((w.def && w.def.color) || 0xbfe9ff, 1.4, 0.28);
        g.position.copy(wp); scene.add(g);
        this.ghosts.push({ s: g, t: 0 });
        this.ghostCd = 0.045;
      }
    }
    for (var i = this.ghosts.length - 1; i >= 0; i--) {
      var o = this.ghosts[i]; o.t += dt;
      o.s.material.opacity = Math.max(0, 0.28 * (1 - o.t / 0.18));
      if (o.t >= 0.18) { scene.remove(o.s); this.ghosts.splice(i, 1); }
    }
  }
};

/* V17 声音：轻量 WebAudio 合成（无外部资源），浏览器未授权时静默降级 */
var SFX17 = {
  ctx: null,
  ac: function () {
    if (this.ctx) return this.ctx;
    try { var A = window.AudioContext || window.webkitAudioContext; if (A) this.ctx = new A(); } catch (e) {}
    return this.ctx;
  },
  tone: function (freq, dur, type, vol) {
    var c = this.ac(); if (!c) return;
    try {
      if (c.state === 'suspended') c.resume();
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine'; o.frequency.value = freq;
      o.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.35), c.currentTime + dur);
      g.gain.setValueAtTime(vol || 0.12, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + dur);
    } catch (e) {}
  },
  swish: function () { this.tone(720, 0.09, 'triangle', 0.06); },          /* 破空 */
  cut: function () { this.tone(340, 0.07, 'sawtooth', 0.09); },            /* 切割 */
  parry: function () { this.tone(1500, 0.20, 'square', 0.11); },           /* 清脆弹反 */
  guard: function () { this.tone(260, 0.10, 'triangle', 0.07); },          /* 架剑相碰 */
  breakg: function () { this.tone(150, 0.28, 'sawtooth', 0.14); }          /* 破防 */
};
/* V22 三层打击音：低频冲击(重量) + 中频打击(实感) + 高频碎裂(清脆)，音高 ±5% 随机防复读 */
SFX17.impact = function (heavy, power) {
  var p = 1 + (Math.random() * 0.10 - 0.05);
  if (heavy) {
    this.tone(72 * p, 0.17, 'sine', 0.16);          /* 低频冲击 */
    this.tone(190 * p, 0.11, 'square', 0.085);      /* 中频打击 */
    this.tone(2350 * p, 0.055, 'triangle', 0.06);   /* 高频碎裂 */
  } else {
    this.tone(165 * p, 0.075, 'sine', 0.085 + power * 0.03);
    this.tone(760 * p, 0.05, 'triangle', 0.045);
  }
};

/* ---- 包装 applyHit：注入三级分色判定 / 旋剑拦截 / 精准弹反 / 识破 ---- */
/* ---- 包装 startBlock：进攻中遇近战攻击 = 剑技识破 ---- */
/* ---- 旋剑格挡键 C（按住）---- */
window.addEventListener('keydown', function (e) {
  var k = e.key.toLowerCase();
  if (k === 'c' && !e.repeat && typeof COMBAT !== 'undefined') {
    V17.spin(player);
  }
});


/* V16A_BEGIN */
/* V16B_BEGIN */
/* V16C_MARK */
/* V16D_MARK */

/* V20_BEGIN 落空硬直：一招打完一件武器都没命中 → 长收招硬直 whiff，敌人可抓空档。
   普通攻击不消耗任何体力/资源（本作无 stamina，只有格挡力与远程能量，攻击零消耗）。 */
if (typeof player !== 'undefined') { player.whiff = 0; player.landLag = 0; }
/* V17C_BEGIN */
/* V17D_BEGIN */
/* V18A_BEGIN */
/* V18B_BEGIN */
