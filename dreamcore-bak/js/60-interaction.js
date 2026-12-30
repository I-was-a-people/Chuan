/* ====================================================================
   场景交互：踩草倒伏 / 涉水下潜
   文件：js/60-interaction.js    载入顺序：11 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 11 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ======================= 场景交互：踩草 / 涉水 =======================
   草：人物走过时沿前进方向被压倒，身后留一条会慢慢弹回的倒伏轨迹。
   水：人物走进湖里会真实下潜（水面是不透明的，没入部分被水挡住），
       同时脚下激起额外波纹；按住 C 可以整个潜进水里。 */
var heroSubmerge = 0, wakeT = 0, wakeStrength = 0, wasDeep = 0;
var lastHeroX = 0, lastHeroZ = 0, trailTimer = 0, trailStr = [0, 0, 0];
function updateInteraction(dt, time) {
  var dx = heroPos.x - lastHeroX, dz = heroPos.z - lastHeroZ;
  var dist = Math.sqrt(dx * dx + dz * dz);
  var moving = dist > 0.004 && !flyMode;
  lastHeroX = heroPos.x; lastHeroZ = heroPos.z;

  var L = flyMode ? null : lakeAt(heroPos.x, heroPos.z), deep = 0;
  if (L) {
    var nl = lakeNorm(L, heroPos.x - L.x, heroPos.z - L.z);
    deep = 1 - smooth(0.60, 0.96, nl);          // 越往湖心越深
  }

  /* 草：只长在成片草原里，水里不长草 */
  var grassK = (1 - deep) * (flyMode ? 0 : grassRegion(heroPos.x, heroPos.z));
  if (moving && grassK > 0.01) {
    U.uHeroDir.value.set(dx / dist, dz / dist);
    trailTimer -= dt;
    if (trailTimer <= 0) {
      for (var i = 2; i > 0; i--) {
        U.uTrail.value[i].copy(U.uTrail.value[i - 1]);
        trailStr[i] = trailStr[i - 1];
      }
      U.uTrail.value[0].set(heroPos.x, heroPos.z);
      trailStr[0] = grassK;
      trailTimer = 0.15;
    }
  }
  for (var t = 0; t < 3; t++) trailStr[t] = Math.max(0, trailStr[t] - dt * 0.85);
  U.uTrailStr.value.set(trailStr[0], trailStr[1], trailStr[2]);
  U.uHeroPos.value.set(heroPos.x, heroPos.z);
  var wantPress = grassK * (moving ? 1.0 : 0.42);
  U.uHeroPress.value += (wantPress - U.uHeroPress.value) * Math.min(1, dt * 7);

  /* 水：下潜 + 波纹 */
  var wantSub = deep * (keys['c'] ? 10.8 : (moving ? 3.8 : 2.6));
  heroSubmerge += (wantSub - heroSubmerge) * Math.min(1, dt * 3.2);
  var splash = (deep > 0.35 && wasDeep < 0.12) ? 1.3 : 0;
  wasDeep = deep;
  var wantWake = deep * (moving ? 1.0 : 0.30) * (keys['c'] ? 1.5 : 1);
  wakeStrength += (wantWake + splash - wakeStrength) * Math.min(1, dt * 4);
  wakeT += dt;
  U.uWake.value.set(heroPos.x, heroPos.z, wakeStrength);
  U.uWakeT.value = wakeT;

  var wy = L ? L.level + 0.09 : heroPos.y + 0.09;
  for (var w = 0; w < WAKE_RINGS.length; w++) {
    var ring = WAKE_RINGS[w];
    ring.visible = !!L && wakeStrength > 0.02 && deep > 0.05;
    if (!ring.visible) continue;
    var ph = (wakeT * 0.42 + w / WAKE_RINGS.length) % 1;
    ring.position.set(heroPos.x, wy, heroPos.z);
    ring.scale.setScalar(1.4 + ph * 13.5);
    ring.material.opacity = (1 - ph) * (1 - ph) * 0.42 * Math.min(1.4, wakeStrength);
  }
}

function updateHero(time, moving) {
  heroGroup.position.copy(heroPos);
  heroGroup.position.y -= heroSubmerge;   // 涉水时身体真实没入水面之下
  /* 人物随武器挥动微调转身：像武将挥兵器时重心跟着走，但幅度小、不灵活 */
  var swayY = 0, swayLean = 0, swayX = 0, swayZ = 0, leanX = 0, v23Crouch = 0;
  var cm = (typeof player !== 'undefined' && player) ? player.move : null;
  if (cm && cm.M) {
    var M3 = cm.M, dir = (M3.a1 >= M3.a0) ? 1 : -1;
    if (cm.t < M3.w) {
      /* 前摇蓄力：重心后移、身体后坐，剑向后拉开——敌人能预判 */
      var wu = clamp(cm.t / Math.max(0.001, M3.w), 0, 1);
      /* v23：蓄力先屈膝下沉（整个人矮一截），再扭腰把重心压到后脚 */
      var snap = wu * wu * (3 - 2 * wu);
      swayZ = -0.68 * snap;          /* 重心后移更深，像蹬地之前的沉身 */
      leanX = -0.28 * snap;          /* 上身明显后仰拧过肩线 */
      swayY = -dir * 0.22 * snap;    /* 腰部先反向拧，出招才有力 */
      v23Crouch = -0.30 * snap;      /* 下沉量，写到 heroBody.position.y */
    } else if (cm.t < M3.w + M3.a) {
      /* 挥砍：拧腰横扫，重心随剑走 */
      var ce = clamp((cm.t - M3.w) / Math.max(0.001, M3.a), 0, 1);
      /* v23：发力是非线性的——前 30% 猛送肩、中段拧腰到极限、末段收住 */
      var sg = Math.sin(Math.PI * ce);
      var punch = Math.sin(Math.PI * Math.pow(ce, 0.62));   /* 发力提前，像抽鞭不是匀速挥 */
      swayY = dir * 0.58 * punch;
      swayLean = -dir * 0.20 * punch;
      swayX = dir * 0.52 * punch;
      leanX = 0.30 * punch;          /* 拧腰前倾，肩胯分离 */
      swayZ = -0.68 + 1.28 * (ce * ce * (3 - 2 * ce));  /* 后脚蹬地送出去 */
      v23Crouch = -0.30 * (1 - punch) + 0.10 * punch;   /* 出招腿蹬直、身体拔起 */
    } else {
      /* 收招：身体回正，留出一小段可乘之机（硬直） */
      var re = clamp(1 - (cm.t - M3.w - M3.a) / Math.max(0.001, M3.r), 0, 1);
      swayY = dir * 0.20 * re;
      swayLean = dir * 0.13 * re;    /* 回正略过，露出破绽 */
      swayZ = 0.34 * re;
      v23Crouch = -0.16 * re;        /* 收招坐回，不是瞬间弹回站直 */
    }
  }
  heroGroup.rotation.y = heroYaw + swayY;
  /* v23：攻击时把身体拧转量透传给武器父节点，剑随肩胯一起走而不是手臂单独抡 */
  if (typeof COMBAT !== 'undefined' && COMBAT.player && COMBAT.player.root) {
    COMBAT.player.root.rotation.y = heroYaw + swayY * 0.55;
  }
  heroBody.position.y = Math.sin(time * 1.35) * 0.22 + (moving ? Math.sin(time * 8.4) * 0.08 : 0) + v23Crouch;
  heroBody.position.x = swayX;
  heroBody.position.z = swayZ;
  heroBody.rotation.z = swayLean;
  heroBody.rotation.x = leanX;
  heroTweens.head.rotation.z = Math.sin(time * 0.55) * 0.06;
  heroTweens.ring.rotation.z = time * 0.42;
  heroTweens.ring.rotation.y = Math.sin(time * 0.8) * 0.30;
  /* 空洞里那颗小球：真的在洞中飘，不贴在任何面上 */
  heroTweens.core.position.set(Math.sin(time * 1.1) * 0.10,
                               12.35 + Math.sin(time * 1.7) * 0.13,
                               Math.cos(time * 0.9) * 0.10);
  /* V17 肩翼＝角色的手臂：跟剑一起发力，前摇收、发力甩、收招回位 */
  var wingSwing = 0;
  if (cm && cm.M && cm.t >= cm.M.w && cm.t < cm.M.w + cm.M.a)
    wingSwing = Math.sin(Math.PI * clamp((cm.t - cm.M.w) / Math.max(0.001, cm.M.a), 0, 1));
  else if (cm && cm.M && cm.t < cm.M.w)
    wingSwing = -0.35 * clamp(cm.t / Math.max(0.001, cm.M.w), 0, 1);
  for (var i = 0; i < heroTweens.chevrons.length; i++)
    heroTweens.chevrons[i].scale.x = 1 + Math.sin(time * 1.55 + i * 0.75) * 0.025 +
                                     Math.max(0, wingSwing) * 0.14;
  heroTweens.wings[0].rotation.z =  0.38 + Math.sin(time * 1.9) * 0.11 + wingSwing * 0.38;
  heroTweens.wings[1].rotation.z = -0.38 - Math.sin(time * 1.9 + 0.6) * 0.11 + wingSwing * 0.38;
}

/* 角色专用碰撞：忽略草甸托举（否则角色会在草区边缘忽上忽下），其余障碍一律挡住 */
/* 角色专用碰撞：全身是一根从脚到头顶的竖直胶囊，树叶/树冠/树干都要挡住身体任意高度。
   旧版只拿脚底坐标 (p.y) 去和树冠球心比距离，树冠悬在半空时永远判不到 -> 人物直接穿过树叶。 */
function collideHero(p, groundOnly) {
  var fl = groundOnly ? groundAt(p.x, p.z) + 0.35 : surfaceAt(p.x, p.z);
  if (p.y < fl) p.y = fl;
  var lo = p.y + 0.30, hi = p.y + HERO_HEIGHT;
  for (var i = 0; i < allColliders.length; i++) {
    var c = allColliders[i];
    var dx = p.x - c.x, dz = p.z - c.z;
    if ((dx > 90 || dx < -90 || dz > 90 || dz < -90) && c.type !== 'lake') continue;
    if (c.type === 'lake') {
      if (lakeNorm(c.L, dx, dz) < 0.94 && p.y < c.y + 0.45) p.y = c.y + 0.45;
      continue;
    }
    if (c.type === 'meadow') continue;   // 草区托举会让人忽上忽下，角色忽略
    if (c.type === 'cyl') {
      // 身体竖直区间与树干高度区间有重叠就参与判定
      if (hi < c.y0 || lo > c.y1) continue;
      var rr = c.r + HERO_TREE_R, d2 = dx * dx + dz * dz;   // V12_2 树干用大半径，肩翼不插进树里
      if (d2 < rr * rr) {
        /* V12：正好落在树干轴上时没有方向，取一个固定方位推出，绝不原地穿模 */
        if (d2 < 1e-6) { dx = 1; dz = 0; d2 = 1; }
        var d = Math.sqrt(d2) || 0.0001;
        p.x = c.x + dx / d * rr; p.z = c.z + dz / d * rr;
      }
      continue;
    }
    if (c.type === 'sphere') {
      // 胶囊轴线上离树冠球心最近的点；树冠完全在头顶之上时 dy 很大，不会误挡
      var cy = clamp(c.y, lo, hi);
      var dy = cy - c.y, rs = c.r + HERO_BODY_R;
      var dd = dx * dx + dy * dy + dz * dz;
      if (dd < rs * rs) {
        var need2 = rs * rs - dy * dy;
        if (need2 > 0) {
          var hd = Math.sqrt(dx * dx + dz * dz) || 0.0001;
          var need = Math.sqrt(need2);
          if (hd < need) { p.x = c.x + dx / hd * need; p.z = c.z + dz / hd * need; }
        }
      }
    }
  }
  var fl2 = groundOnly ? groundAt(p.x, p.z) + 0.35 : surfaceAt(p.x, p.z);
  if (p.y < fl2) p.y = fl2;
}
