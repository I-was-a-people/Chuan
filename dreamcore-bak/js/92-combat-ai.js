/* ====================================================================
   战斗：V20 环形包围 / V21 跃起攻防
   文件：js/92-combat-ai.js    载入顺序：27 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 27 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ===== V20 原创战斗挑战：环形包围 / 轮流进攻 / 试探 / 落空抓空档 ===== */
var V20 = {
  token: null,          /* 当前持进攻令牌的敌人 */
  tokenT: 0,            /* 令牌剩余持有时间 */
  tokenCd: 0,           /* 令牌轮换间隔 */
  slotCache: {},
  fresh: 0,

  /* 当前存活、在场的敌人（含 BOSS），按数组顺序作为环位序号 */
  live: function () {
    var out = [];
    if (typeof enemies === 'undefined') return out;
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (e.state === 'shell' && !e.permaDead) out.push(e);
    }
    return out;
  },
  slotCount: function () { return Math.max(1, this.live().length); },
  slotOf: function (e, fallback) {
    var list = this.live(), idx = list.indexOf(e);
    return idx >= 0 ? idx : (fallback || 0);
  },
  /* 环形站位：前排 slot0 贴正面、侧位 1/2 左右包抄、远端 slot3+ 拉远牵制。
     角度绕玩家均分 + 半径分层，天然彼此分开；separateActors 再做硬性不重叠兜底。 */
  ringPoint: function (px, pz, slot, count, ex, ez) {
    var n = Math.max(1, count);
    /* 以玩家当前朝向为基准：正面是局部 -Z */
    var fyaw = (typeof heroYaw !== 'undefined') ? heroYaw : 0;
    var fx = -Math.sin(fyaw), fz = -Math.cos(fyaw);   /* 玩家正面 */
    var rx = -fz, rz = fx;                            /* 玩家右侧 */
    /* slot0 正前方 ±0°；其余按左右交替展开，最后一个放远端背后 */
    var ang;
    if (n === 1) ang = 0;
    else if (slot === 0) ang = 0;
    else {
      var order = Math.ceil(slot / 2);                 /* 1,1,2,2,... */
      var sgn = (slot % 2 === 1) ? 1 : -1;             /* 奇右偶左 */
      ang = sgn * Math.min(2.55, order * (Math.PI * 2 / Math.max(2, n + 1)));
    }
    /* 半径分层：前排逼近(≈4.0)、侧位包抄(≈5.2)、远端牵制(≈7.0) */
    var radius = (slot === 0) ? 4.0 : (slot >= 3 ? 7.0 : 5.2);
    if (n >= 4 && slot === n - 1) radius = 7.4;        /* 最远端永远牵制 */
    var x = px + fx * Math.cos(ang) * radius + rx * Math.sin(ang) * radius;
    var z = pz + fz * Math.cos(ang) * radius + rz * Math.sin(ang) * radius;
    return { x: x, z: z };
  },
  /* 远距虚晃：离自己环位还远 + 令牌不在自己手上时，小步试探 */
  probing: function (e, distToSlot) {
    return distToSlot > 2.2 && this.token !== e;
  },
  /* 轮流进攻令牌：持令牌者出招，出招后把令牌交下一个，形成围攻节奏而非齐射 */
  canAttack: function (e, dist) {
    if (this.token === null || this.token === e) return true;
    if (this.tokenT <= 0) return true;                 /* 超时强制轮换 */
    return false;
  },
  takeToken: function (e) {
    this.token = e;
    this.tokenT = rnd(0.85, 1.35);                      /* 一次出招窗口 */
    this.tokenCd = rnd(0.18, 0.42);                     /* 交棒给下一个前的间隔 */
  },
  update: function (dt) {
    if (this.tokenT > 0) this.tokenT = Math.max(0, this.tokenT - dt);
    if (this.tokenCd > 0) this.tokenCd = Math.max(0, this.tokenCd - dt);
    /* 令牌持有者已死/失去行动力，或令牌超时 + 交棒间隔结束 → 轮下一个 */
    var bad = !this.token || this.token.state !== 'shell' || this.token.permaDead;
    if ((this.tokenT <= 0 && this.tokenCd <= 0) || bad) {
      /* V22 令牌只发近战：远程弓手走独立射箭冷却，不占令牌，避免近战集体哑火 */
      var list = this.live().filter(function (x) {
        return typeof V22 === 'undefined' || !V22.isRanged(x);
      });
      if (!list.length) list = this.live();   // 极端：全是远程时仍给一个
      this.token = list.length ? list[Math.floor(Math.random() * list.length)] : null;
      this.tokenT = rnd(1.1, 1.9);
      this.tokenCd = 0;
    }
    /* 推进玩家空档计时（落空 / 落地）供 AI 读取 */
    if (typeof player !== 'undefined') {
      if (player.whiff > 0) player.whiff = Math.max(0, player.whiff - dt);
      /* player.landLag 由主世界 landLag 镜像，见 step 钩子 */
      player.landLag = (typeof landLag !== 'undefined') ? landLag : 0;
    }
  }
};
/* 令牌 + 玩家状态由 step 推进 */

/* ===================================================================
   V21：敌人跃起攻防 / 抗抖动分离 / 砸地震动不碎裂 / 武器环境碰撞
   =================================================================== */
var V21 = {
  DEAD: 0.06, RELAX: 0.80,
  /* 两两分离：死区避免微小重叠反复推；阻尼逐帧收敛；推后重做环境碰撞。
     被障碍顶回的一侧记 detour，AI 改走切向绕开，不再和障碍/彼此拉锯。 */
  separate: function () {
    if (typeof player === 'undefined' || typeof heroPos === 'undefined') return;
    var list = [], i;
    if (player.state === 'shell' && !player.cloning) list.push({ a: player, hero: true });
    for (i = 1; i < enemies.length; i++) {
      var e = enemies[i];
      if (e.state === 'shell' && !e.permaDead) list.push({ a: e, hero: false });
    }
    var gap = ACTOR_GAP - this.DEAD;
    for (var pass = 0; pass < 3; pass++) {
      for (i = 0; i < list.length; i++) {
        for (var j = i + 1; j < list.length; j++) {
          var A = list[i].a, B = list[j].a;
          var pa = list[i].hero ? heroPos : A.pos, pb = list[j].hero ? heroPos : B.pos;
          var dx = pb.x - pa.x, dz = pb.z - pa.z, d2 = dx * dx + dz * dz;
          if (d2 >= gap * gap) continue;
          if (d2 < 1e-6) { dx = Math.cos(i * 2.4 + j); dz = Math.sin(i * 2.4 + j); d2 = 1; }
          var d = Math.sqrt(d2), push = (gap - d) * 0.5 * this.RELAX;
          var ux = dx / d, uz = dz / d;
          pa.x -= ux * push; pa.z -= uz * push;
          pb.x += ux * push; pb.z += uz * push;
          if (!list[i].hero) A.pos.copy(pa);
          if (!list[j].hero) B.pos.copy(pb);
        }
      }
    }
    for (i = 0; i < list.length; i++) {
      if (list[i].hero) {
        collideHero(heroPos);
        heroGroup.position.x = heroPos.x; heroGroup.position.z = heroPos.z;
      } else {
        var en = list[i].a, bx = en.pos.x, bz = en.pos.z;
        collideHero(en.pos, true);
        if (Math.hypot(en.pos.x - bx, en.pos.z - bz) > 0.03) {
          en.ai.detour = 0.9;   /* 被障碍顶回 -> 绕行，别顶着墙抖 */
        }
      }
    }
  },
  /* 每帧敌人高度：跳跃重力积分 + 落地轻震 + 卡死切向绕行 */
  move: function (e, dt, nx, nz, sp) {
    var ai = e.ai;
    if (!ai.jump) ai.jump = { h: e.pos.y, v: 0, cd: 0 };
    var j = ai.jump, gy = groundAt(e.pos.x, e.pos.z) + 0.35;
    if (ai.detour > 0) {
      ai.detour = Math.max(0, ai.detour - dt);
      var sd = ai.strafe || 1;
      e.pos.x += -nz * sp * 0.8 * dt * sd;
      e.pos.z += nx * sp * 0.8 * dt * sd;
      if (typeof V20 !== 'undefined' && V20.token === e) V20.tokenT = Math.max(V20.tokenT, 0.4);
    }
    j.cd = Math.max(0, j.cd - dt);
    if (j.v > 0 || j.h > gy + 0.02) {
      j.v -= 26 * dt; j.h += j.v * dt;
      if (j.h <= gy) {
        j.h = gy; j.v = 0; j.cd = 0.95; e.landLag = 0.16;
        IMPACT.shakeDur = Math.max(IMPACT.shakeDur, 0.12);
        IMPACT.shakeT = Math.max(IMPACT.shakeT, 0.12);
        IMPACT.amt = Math.max(IMPACT.amt, 0.14);
        IMPACT.burst('ring', new T.Vector3(e.pos.x, gy, e.pos.z), 0.32, 0xbfe9ff);
      }
      e.pos.y = j.h;
    } else {
      e.pos.y = lerp(e.pos.y, gy, clamp(dt * 6, 0, 1));
      j.h = e.pos.y;
    }
    collideHero(e.pos, true);
    if (e.pos.y < gy) { e.pos.y = gy; j.h = gy; }
  },
  /* 起跳决策：中距离、持令牌、冷却就绪时跃起；多数是空中劈砍，少数空中格挡 */
  jumpDecide: function (e, dt, d, tokenOK, turtling) {
    if (e.state !== 'shell' || e.stagger > 0 || e.move || e.dodge.t > 0 || e.block.want) return;
    var j = e.ai.jump;
    if (!j || j.cd > 0 || j.v > 0 || d < 2.6 || d > 8.5) return;
    var aggr = (e.spec && e.spec.aggr) || 0.5;
    if (Math.random() > 0.0045 * aggr * (tokenOK ? 2.2 : 0.25)) return;
    j.v = 11.5; j.h = e.pos.y + 0.05; j.cd = 2.4;
    if (tokenOK && Math.random() < 0.68) {
      e.startCombo(chooseCombo(e, turtling ? BREAK_COMBOS : COMBOS_E));
      if (typeof V20 !== 'undefined') V20.takeToken(e);
      logEvent(e.name + ' 跃起劈砍！空中压剑下来', 'hi');
    } else {
      e.startBlock(0.42);
      logEvent(e.name + ' 腾空举剑格挡', 'cy');
    }
  },
  /* 武器环境碰撞：挥砍中剑身进入树干/山石时沿法线推回并溅水花，不穿模 */
  weapon: function (a, w) {
    if (typeof allColliders === 'undefined' || !a.root || !w.group) return;
    var gp;
    try { gp = a.root.localToWorld(w.group.position.clone()); } catch (err) { return; }
    for (var i = 0; i < allColliders.length; i++) {
      var c = allColliders[i];
      if (c.type !== 'cyl' && c.type !== 'sphere') continue;
      if (c.type === 'cyl') {
        if (gp.y < c.y0 || gp.y > c.y1) continue;
        var dx = gp.x - c.x, dz = gp.z - c.z, rr = c.r + 0.32;
        if (dx * dx + dz * dz >= rr * rr) continue;
        var d = Math.hypot(dx, dz) || 1;
        var wx = c.x + dx / d * rr, wz = c.z + dz / d * rr;
      } else {
        var sy = clamp(gp.y, c.y - c.r, c.y + c.r);
        var ox = gp.x - c.x, oy = sy - c.y, oz = gp.z - c.z;
        var sr = c.r + 0.32, dd = ox * ox + oy * oy + oz * oz;
        if (dd >= sr * sr) continue;
        var hd = Math.hypot(ox, oz) || 1;
        var wx = c.x + ox / hd * sr, wz = c.z + oz / hd * sr;
      }
      try {
        var lp = a.root.worldToLocal(new T.Vector3(wx, gp.y, wz));
        w.group.position.lerp(lp, 0.35);
        IMPACT.spawnFx(gp, 0.22, false, 0xbfe9ff);
      } catch (err2) {}
      break;
    }
  }
};
