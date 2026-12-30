/* ====================================================================
   战斗：HUD 渲染 / 武器轮盘 / 战斗面板交互
   文件：js/84-combat-hud.js    载入顺序：19 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 19 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ---------------- HUD ---------------- */
var WEPS_HUD = [];
for (var wi = 0; wi < PLAYER_WEPS.length; wi++) {
  var wd = WDEF[PLAYER_WEPS[wi].k];
  WEPS_HUD.push({ key: String(wi + 1), label: wd.label, attr: wd.attr,
                  n: PLAYER_WEPS[wi].n, color: wd.color });
}
var COMBO_SEQ = COMBOS_P;
var battle = { auto: false, eT: 1.4, bT: 4.2, pT: 0, bigT: 19, bigIdx: 0,
               now: 0, comboIdx: 0, lastClick: -1e9,
               exec: null, freezeCd: 0, cloneCd: 0, transformCd: 0, clone: null,
               comboQueue: [] };                       /* V16 连招输入缓冲队列 */
var ckeys = {}, hudT = 0, holdNext = 0;
/* 武器轮盘：按住 Alt 打开、画面慢下来，鼠标拖到哪件武器就选哪件，松开确认（荒野大镖客式） */
var wheel = { open: false, idx: 0 };
function wheelOpen() { return wheel.open; }
function wheelHighlight() {
  var d = document.getElementById('wepwheel'); if (!d || !d.children) return;
  for (var i = 0; i < d.children.length; i++) {
    var c = d.children[i];
    if (c.className !== undefined) c.className = 'ww-item' + (i === wheel.idx ? ' on' : '');
  }
}
function openWheel() {
  if (player.state !== 'shell' || wheel.open) return;
  wheel.open = true; wheel.idx = player.wepSet;
  /* v10：已取消指针锁定与鼠标转视角，轮盘直接用鼠标位置选扇区即可 */
  var d = document.getElementById('wepwheel'); if (d) d.style.display = 'block';
  wheelHighlight();
}
function closeWheel() {
  if (!wheel.open) return;
  wheel.open = false;
  var d = document.getElementById('wepwheel'); if (d) d.style.display = 'none';
  player.selectWepSet(wheel.idx); renderHUD();
  logEvent('选定 ' + (WEPS_HUD[wheel.idx] ? WEPS_HUD[wheel.idx].label : '') + ' · 从背后裂隙飘出', 'cy');
}
function moveWheel(mx, my) {
  if (!wheel.open) return;
  var cx = window.innerWidth * 0.5, cy = window.innerHeight * 0.5;
  var a = Math.atan2(my - cy, mx - cx) + Math.PI / 2;
  var seg = Math.round(a / (Math.PI / 3));
  wheel.idx = ((seg % 6) + 6) % 6;
  wheelHighlight();
}
function renderHUD() {
  var h = '';
  for (var i = 0; i < WEPS_HUD.length; i++) {
    var o = WEPS_HUD[i], on = player.wepSet === i;
    var hex = '#' + ('000000' + o.color.toString(16)).slice(-6);
    h += '<span class="cw' + (on ? ' on' : '') + '"><b>' + o.key + '</b> ' +
         '<i style="display:inline-block;width:7px;height:7px;border-radius:50%;background:' + hex +
         ';margin-right:4px"></i>' + o.label + ' ×' + o.n + '</span>';
  }
  $('c-weps').innerHTML = h;
  var cur = WEPS_HUD[player.wepSet] || WEPS_HUD[0];
  $('c-attr').textContent = cur.label + '：' + cur.attr;
}
/* HUD 用的一行碎块状态：躯干 13/14 · 头 12/12 · 最脆 40% */
function pieceText(a) {
  if (typeof PIECE === 'undefined' || !PIECE.line) return '—';
  return PIECE.line(a);
}
function renderStatus() {
  renderHUD();
  var held = player.inPlay(), names = [];
  for (var i = 0; i < held.length; i++) names.push(held[i].def.label);
  $('c-hold').textContent = held.length + '/' + HOLD_MAX + '　' +
    (names.length ? names.join(' · ') : '空手') +
    '　格挡力 ' + Math.round(player.blockEnergy * 100) + '%' +
    '　【无体力·攻击零消耗】';
  $('c-move').textContent = player.move ? player.move.name :
    (player.blockMix > 0.05 ? '武器围圈中 ' + Math.round(player.blockMix * 100) + '%' : '待机');
  /* 没有血条：状态栏直接读碎块（躯干剩几块 / 头剩几块 / 最脆的一块还剩多少） */
  $('c-state').textContent = (STATE_LABEL[player.state] || player.state) +
    (player.state === 'shell' ? '　' + pieceText(player) : '');
  var el2 = $('c-enemy');
  if (el2) el2.textContent = (STATE_LABEL[enemy.state] || enemy.state) +
    (enemy.state === 'shell' ? '　' + pieceText(enemy) : '');
  var ls = $('c-leash'); if (ls) ls.textContent = 'R ≤ ' + LEASH_R.toFixed(1);
  var bl = '';
  for (var k = 0; k < enemies.length; k++) {
    var e = enemies[k];
    if (e.permaDead) continue;
    var c = e.cfg.glow;
    var hex = '#' + ('000000' + c.toString(16)).slice(-6);
    bl += '<span class="bs' + (e === enemy ? ' on' : '') + '">' +
          '<i style="background:' + hex + '"></i>' + e.name + ' ' +
          (e.state === 'shell' ? pieceText(e) : (STATE_LABEL[e.state] || e.state)) +
          '</span>';
  }
  $('c-bosses').innerHTML = bl;
  $('c-ground').textContent = WOUNDS.length ? (WOUNDS.length + ' 处破损 · 缓慢修复中') : '地面完好';
  /* V17 格挡能量 / 架势条 */
  var gb = $('c-guardbar'), gt = $('c-guardtxt');
  if (gb) gb.style.width = Math.round(player.blockEnergy * 100) + '%';
  if (gt) gt.textContent = Math.round(player.blockEnergy * 100) + '%';
  var sb = $('c-stancebar'), st = $('c-stancetxt');
  var pv = Math.round((enemy.poise || 0) / RES.POISE_MAX * 100);
  if (sb) sb.style.width = pv + '%';
  if (st) st.textContent = pv + '%' + (enemy.executable ? ' · 核心暴露' : '');
  var nclone = $('c-clones'); if (nclone) nclone.textContent =
    RESPAWN.clones + ' / ' + RESPAWN.maxClones + (RESPAWN.clones === 0 ? ' · 下一具是最后一局' : '');
  var nwave = $('c-wave'); if (nwave) nwave.textContent =
    '第 ' + RESPAWN.wave + ' 波 · 已清 ' + RESPAWN.waveKills + ' · 旧怪不复活';
  var ncheck = $('c-check'); if (ncheck) ncheck.textContent = RESPAWN.bossDead
    ? '关卡已推进' : (RESPAWN.checkpoint ? '已记录（首领战前）' : '无');
}
function syncAuto() {
  var b = $('c-auto'); if (!b) return;
  b.textContent = '托管演示：' + (battle.auto ? '开' : '关');
  b.classList.toggle('on', battle.auto);
}

/* ---------------- 玩家输入 ---------------- */

/* V14C_MOVES_BEGIN 飞剑招式入口：由键位调用，复用现有 startMove/applyHit 命中链 */
var FLY = { whirl: false, chargeT: 0, charging: false };
function flyMove(name) {
  if (typeof player === 'undefined' || player.state !== 'shell' || player.stagger > 0) return false;
  if (!MOVES[name]) return false;
  /* 抛剑突袭：复用零灵远程发射机制，但没有零灵时也能用（用飞剑直飞） */
  if (name === '抛剑突袭') {
    if (player.hasLing()) player.launchLing(enemy);
    else if (typeof launchFlyBlade === 'function') launchFlyBlade(enemy);
  }
  player.startCombo([name]);
  logEvent('飞剑 · ' + name, 'cy');
  return true;
}
function flyChargeStart() {
  if (typeof player === 'undefined' || player.state !== 'shell') return;
  FLY.charging = true; FLY.chargeT = 0;
  logEvent('重锋蓄力中……（蓄力时角色不动）', 'cy');
}
function flyChargeRelease(dt) {
  if (!FLY.charging) return;
  FLY.chargeT += dt;
  /* 蓄力期间角色定身：每帧把 move 清掉、frozen 小幅续上 */
  if (typeof player !== 'undefined') {
    player.move = null; player.combo = null;
    player.frozen = Math.max(player.frozen, 0.05);
    player.heavyBoost = 1 + Math.min(1.4, FLY.chargeT * 0.9);
  }
}
function flyChargeFire() {
  if (!FLY.charging) return;
  FLY.charging = false;
  if (typeof player !== 'undefined') player.frozen = 0;
  flyMove('蓄力重劈');
  logEvent('长光剑蓄力 ' + FLY.chargeT.toFixed(1) + 's：蓄力重劈，大范围多段切割', 'hi');
  FLY.chargeT = 0;
}
function flyWhirlToggle() {
  FLY.whirl = !FLY.whirl;
  logEvent(FLY.whirl ? '环绕旋斩：飞剑加速旋转成剑刃旋风，近身持续切割' : '环绕旋斩关闭', 'cy');
}
/* 抛剑突袭的无零灵版本：让一柄 blade 进入 out/back 直线飞行状态 */
function launchFlyBlade(other) {
  for (var i = 0; i < player.weapons.length; i++) {
    var w = player.weapons[i];
    if ((w.kind === 'blade' || w.kind === 'cleaver') && w.state === 'orbit') {
      w.state = 'out'; w.flyT = 0; w.hitCount = 0;
      w.flyFrom.copy(w.group.position);
      w.flyTo.set(w.group.position.x - Math.sin(player.yaw) * 6.2,
                  w.group.position.y + 0.4,
                  w.group.position.z - Math.cos(player.yaw) * 6.2);
      return;
    }
  }
}
/* V14C_MOVES_END */

function doAttack() {
  if (player.state !== 'shell') return;
  if (battle.auto) { battle.auto = false; syncAuto(); }
  var t = battle.now;
  /* V16 输入缓冲：隔太久没出招，队列与计数重置 */
  if (t - battle.lastClick > 1.5) { battle.comboIdx = 0; battle.comboQueue.length = 0; }
  battle.lastClick = t;
  var mv = SEVEN_COMBO[battle.comboIdx % SEVEN_COMBO.length];
  battle.comboIdx++;
  /* V16 当前招还在蓄力/发力中：先缓存，绝不打断，等它打完自动接上 */
  if (player.move && player.move.t < player.move.M.w + player.move.M.a) {
    if (battle.comboQueue.length < 4) battle.comboQueue.push(mv);
    logEvent('连招缓存：' + mv + '（当前招打完后自动接上）', 'cy');
    return;
  }
  /* 持弓：远程射箭而非抡砍 */
  if (typeof weaponIsBow === 'function' && weaponIsBow(player) &&
      typeof ARROW !== 'undefined' && ARROW.fire(player, enemy)) return;
  player.startMove(mv);
}
var downT = -1, downX = 0, downY = 0, dragMoved = false;
el.addEventListener('pointerdown', function (e) {
  if (e.button === 2) { battle.guardMouse = true; player.startBlock(1.0); return; }
  if (e.button !== 0) return;
  downT = performance.now(); downX = e.clientX; downY = e.clientY; dragMoved = false;
});
el.addEventListener('pointermove', function (e) {
  if (typeof COMBAT !== 'undefined' && COMBAT.wheelOpen()) { COMBAT.moveWheel(e.clientX, e.clientY); return; }
  if (downT < 0) return;
  if (Math.abs(e.clientX - downX) + Math.abs(e.clientY - downY) > 6) dragMoved = true;
});
el.addEventListener('pointerup', function (e) {
  if (e.button === 2) { battle.guardMouse = false; if (player.block) player.block.want = false; return; }
  if (e.button !== 0 || downT < 0) return;
  var held = performance.now() - downT; downT = -1;
  if (!dragMoved && held < 320) doAttack();
});
el.addEventListener('pointercancel', function () { downT = -1; });
el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
window.addEventListener('keydown', function (e) {
  var k = e.key.toLowerCase(); ckeys[k] = true;
  if (k === 'alt') { e.preventDefault(); openWheel(); return; }
  if (k >= '1' && k <= '6') {
    var idx = parseInt(k, 10) - 1;
    player.selectWepSet(idx);
    renderHUD();
    logEvent('按 ' + k + '：' + WEPS_HUD[idx].label + ' 从背后四维裂隙里飘出来', 'cy');
  } else if (k === 'z') {
    /* V15A 剑刃光刺：单剑远程穿刺，消耗能量 */
    if (battle.auto) { battle.auto = false; syncAuto(); }
    BEAM.fire(player, enemy);
  } else if (k === 'j' && !e.repeat) { flyChargeStart(); }   /* V15A 蓄力重劈 */
  else if (k === 'l' && !e.repeat) flyMove('横斩');          /* V15A 横斩 */
  else if (k === 'y' && !e.repeat) flyMove('竖劈');          /* V19 竖劈：剑竖直劈下（参照视频） */
  else if (k === 'k' && !e.repeat) player.startBlock(1.0);
  else if (k === 'n') {
    if (ARENA.active) lockOverride = 0;
    else lockOverride = (lockOverride + 1) % enemies.length;
    lockTarget(); logEvent('锁定切换到 ' + enemy.name, 'cy');
  } else if (k === 'v') {
    battle.auto = !battle.auto; syncAuto();
    logEvent(battle.auto ? '开启托管演示' : '关闭托管演示', 'cy');
  } else if (k === '0') {
    logEvent('碰撞箱已取消，无需切换', 'cy');
  } else if (k === 'shift' && !e.repeat) {
    /* v23：空格专职跳跃；侧闪改 Shift，两个动作不再抢同一个键 */
    dodgeAway();
  }
  else if (k === 'b') resetBattle();
  else if (k === 'x') {
    /* V15：跳过银月仪式，也跳过玩家水聚重构过渡 */
    if (typeof MOONRITE !== 'undefined') MOONRITE.skipRite();
    if (player.cloning && typeof RESPAWN !== 'undefined' && RESPAWN.finishClone) {
      RESPAWN.finishClone(player);
      logEvent('跳过水聚重构动画，直接续战', 'cy');
    }
  }
});
window.addEventListener('keyup', function (e) {
  ckeys[e.key.toLowerCase()] = false;
  if (e.key.toLowerCase() === 'j' && typeof FLY !== 'undefined' && FLY.charging) flyChargeFire();  // V14C
});

function resetBattleBase() {
  if (typeof ARENA !== 'undefined') { ARENA.active = false; if (ARENA.ring) ARENA.ring.material.opacity = 0; }
  var all = [player].concat(enemies);
  for (var n = 0; n < all.length; n++) {
    var a = all[n];
    a.clearShards(); a.clearCracks();
    a.shell.visible = true; a.crackRoot.visible = true; a.coreGroup.visible = false;
    a.coreGroup.scale.setScalar(1); a.coreGroup.position.set(0, 4.2, 0);
    a.life = 100; a.coreHp = 3; a.state = 'shell'; a.tState = 0; a.coreHits = 0;  // V12_7
    a.block.active = false; a.block.want = false; a.blockMix = 0;
    a.blockEnergy = 1; a.blockLock = 0;
    a.move = null; a.combo = null; a.active = null;
    a.stagger = 0; a.cooldown = 0; a.slow = 0;
    a.impulse = 0; a.knock.set(0, 0, 0);
    a.deathWall = 0; a.fastForward = false; a.fastBonus = 0; a.deadOnce = false;
    a.root.rotation.z = 0;
    /* 重置必须把闪避 / 读招冷却也一起清掉，否则上一局的残状态会卡住新一局的 AI */
    a.dodge.t = 0; a.dodge.inv = 0; a.dodge.vx = 0; a.dodge.vz = 0;
    a.ai.last.length = 0; a.ai.phase = 0; a.ai.t = rnd(0.8, 2.0);
    a.ai.guardCd = 0; a.ai.dodgeCd = 0; a.ai.feintCd = 0; a.ai.readCd = 0; a.ai.burn = 0;
    a._repairLogged = false; a._releaseLogged = false;
    a.momentum = 0; a.poise = 0; a.executable = false; a.execLeft = 0;
    a.stance = 0; a.school = 0;
    a.invuln = 0; a.superArmor = 0; a.heavyBoost = 1;
    a.frozen = 0; a.parryFlash = 0; a.peril = null;
    a.ai.perilCd = rnd(7, 13);
    /* 恢复被砍落的部件：重置时身体重新完整 */
    for (var zi2 = 0; zi2 < a.zones.length; zi2++) {
      a.zones[zi2].mesh.visible = true; a.zones[zi2].chopped = false;
    }
    a.charge.on = false; a.charge.t = 0;
    if (a.transform.ring) { a.root.remove(a.transform.ring); a.transform.ring = null; }
    a.transform.t = 0;
    a.water.on = false; a.water.group.visible = false; a.water.fadeStart = undefined;
    for (var i = 0; i < a.weapons.length; i++) {
      var w = a.weapons[i];
      w.state = 'stowed'; w.trans = 0; w.flyT = 0;
      w.swingW = 0; w.hitCount = 0; w.group.visible = false;
    }
    a.held.length = 0;
  }
  player.selectWepSet(0);
  for (var q = 0; q < enemies.length; q++) enemies[q].selectWepSet(0);
  for (var w2 = WOUNDS.length - 1; w2 >= 0; w2--) scene.remove(WOUNDS[w2].group);
  WOUNDS.length = 0;
  logLines.length = 0;
  logEvent('战斗重置：六名对手外壳完整、裂痕清零、地面复原', 'cy');
  battle.eT = 1.4; battle.bT = 4.2; battle.pT = 0; battle.bigT = 19; battle.bigIdx = 0;
  battle.comboIdx = 0; battle.lastClick = -1e9;
  battle.exec = null; battle.freezeCd = 0; battle.cloneCd = 0; battle.transformCd = 0;
  if (battle.clone) { scene.remove(battle.clone.group); battle.clone = null; }
  var pw = $('peril-warn'); if (pw) pw.style.display = 'none';
  var ew2 = $('exec-warn'); if (ew2) ew2.style.display = 'none';
  IMPACT.reset(); lockOverride = -1; lockTarget(); renderStatus();
}
/* 重置一局：清战斗状态 -> 重建对象 -> 清首领战场地（原来 2 层包装） */
function resetBattle() {
  /* --- 波次 / 复活 / 仪式 / 各子系统状态 --- */
  RESPAWN.clones = RESPAWN.maxClones; RESPAWN.wave = 1; RESPAWN.waveKills = 0;
  RESPAWN.wavePending = false; RESPAWN.waveDelay = 0;
  if (typeof MOONRITE !== 'undefined') {
    MOONRITE.clearThreads(); MOONRITE.phase = 'idle';
    if (MOONRITE.moon) MOONRITE.moon.material.opacity = 0;
    if (MOONRITE.banner) MOONRITE.banner.style.display = 'none';
  }
  RESPAWN.bossDead = false; RESPAWN.checkpoint = null; RESPAWN.bossAttempt = 0;
  RESPAWN.clonePending = false; RESPAWN.runEndPending = false; RESPAWN.bossRetryPending = false;
  if (typeof BEAM !== 'undefined' && BEAM.reset) BEAM.reset();
  if (typeof ARROW !== 'undefined' && ARROW.reset) ARROW.reset();
  if (typeof battle !== 'undefined') battle.comboQueue.length = 0;
  if (typeof CORE_DRIFT !== 'undefined' && CORE_DRIFT.reset) CORE_DRIFT.reset();
  if (typeof TRAPS !== 'undefined' && TRAPS.reset) TRAPS.reset();
  if (player.clonePod) { scene.remove(player.clonePod); player.clonePod = null; }
  player.cloning = false;
  for (var i = 0; i < enemies.length; i++) {
    enemies[i].permaDead = false; enemies[i].cloning = false;
    enemies[i].root.visible = true;
  }

  resetBattleBase();

  logEvent('复活规则：玩家有备用机体则原地续战；小怪/BOSS 核心碎了永不复活', 'cy');

  /* --- 首领战固定场地：测试池小怪清场 --- */
  if (V28.duelMode && !V28.testMobs && V28.mobPool.length) {
    for (var j = 0; j < V28.mobPool.length; j++) {
      var m = V28.mobPool[j], idx = enemies.indexOf(m);
      if (idx >= 0) enemies.splice(idx, 1);
      m.root.visible = false; m.ai.standby = true;
    }
  }
  if (V28.duelMode && enemies[0]) { enemy = enemies[0]; player.other = enemy; }
  V28.enforce();
}

$('c-auto').addEventListener('click', function () { battle.auto = !battle.auto; syncAuto(); });
$('c-shatter').addEventListener('click', function () {
  battle.auto = false; syncAuto();
  var t = enemy.state === 'shell' ? enemy : player;
  if (t.state === 'shell') t.shatter();
});
$('c-core').addEventListener('click', function () {
  battle.auto = false; syncAuto();
  var t = enemy.state === 'shell' ? enemy : player;
  if (t.state === 'shell') t.shatter();
  setTimeout(function () { if (t.state !== 'repair') t.coreBreak(); }, 900);
});
$('c-reset').addEventListener('click', function () { resetBattle(); });

/* ---------------- 托管演示 ---------------- */
function autoDirector(dt) {
  battle.pT -= dt; battle.bigT -= dt;
  if (battle.pT <= 0 && player.state === 'shell' && !player.move) {
    player.startCombo(COMBOS_P[Math.floor(Math.random() * COMBOS_P.length)]);
    battle.pT = rnd(2.2, 3.4);
  }
  if (battle.bigT <= 0) {
    var target = battle.bigIdx % 2 === 0 ? enemy : player;
    if (target.state === 'shell') {
      target.shatter();
      target.fastForward = true;      /* 演示才快进，真实世界仍是 2 小时 */
      if (battle.bigIdx % 4 === 2)
        setTimeout(function () { if (target.state !== 'repair') target.coreBreak(); }, 1200);
      battle.bigIdx++;
    }
    battle.bigT = rnd(17, 21);
  }
}

/* ---------------- 每帧由主世界 animate 调用 ---------------- */
function stepWorldFrame(dt, time) {
  battle.now = time;
  updateArena(dt);
  if (downT >= 0 && !dragMoved && performance.now() - downT > 320 && time >= holdNext) {
    holdNext = time + 0.42;
    doAttack();
  }
  if (battle.auto) autoDirector(dt);
  lockTarget();
  updateBosses(dt);
  player.update(dt, time, enemy);
  for (var i = 0; i < enemies.length; i++) enemies[i].update(dt, time, player);
  updateSparks(dt);
  updateGroundWounds(dt);
  hudT += dt;
  if (hudT > 0.10) { hudT = 0; renderStatus(); }
}
