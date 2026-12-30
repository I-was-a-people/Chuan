/* ====================================================================
   战斗：每帧流水线 step
   文件：js/85-combat-step.js    载入顺序：20 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 20 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ============================================================================
   每帧流水线：原先 step 被 9 层包裹，执行顺序是「V28 → V26 → V24/V24B/V25 →
   世界本体 → 残影 → 巨树 → 断肢 → 波次 → 各子系统 → V20 → 裂隙」。
   现在就是这一个函数，读一遍就知道一帧里发生了什么。
   ============================================================================ */
function step(dt, time) {
  /* ---- 帧首：战场站位约束 + 碎裂系统 ---- */
  V28.enforce();
  V26.update(dt, time);
  PIECE.update(dt);            /* 碎块：常驻跟随主体；脱离后重力 -> 落地 -> 沉入地下 */
  if (V24C_FLOAT) V24C_FLOAT(dt, time);
  V24.update(dt);
  V24B.update(dt);
  V25.update(dt, time);

  /* ---- 世界与战斗主推进 ---- */
  stepWorldFrame(dt, time);

  /* ---- 帧尾：演出、巨树、断肢、波次、各子系统 ---- */
  updateSideFlash(dt);
  updateDuelTrees(dt);
  ensureDismember(player);
  stepWaveAndMoonrite(dt);
  stepCombatSystems(dt, time);
  if (typeof V20 !== 'undefined') V20.update(dt);
  if (typeof v23RiftUpdate === 'function') v23RiftUpdate(dt, time);
}

/* 波次清空 -> 银月归序仪式 -> 新一波（旧怪永久销毁，不复活） */
function stepWaveAndMoonrite(dt) {var alive = 0;
for (var i = 1; i < enemies.length; i++)
  if (!enemies[i].permaDead && enemies[i].state === 'shell') alive++;
if (alive === 0 && !RESPAWN.wavePending && !RESPAWN.bossDead && MOONRITE.phase === 'idle') {
  RESPAWN.wavePending = true; RESPAWN.waveDelay = 2.6;
  logEvent('当前波清空：旧怪永久销毁，银月归序仪式开始', 'cy');
  MOONRITE.begin();                       // V14D 天象过渡替代瞬间刷怪
}
if (typeof MOONRITE !== 'undefined') MOONRITE.update(dt);  // V14D 推进仪式
if (RESPAWN.wavePending) {
  RESPAWN.waveDelay -= dt;
  if (RESPAWN.waveDelay <= 0 && MOONRITE.phase === 'idle') {
    RESPAWN.wavePending = false;
    /* 刷怪已由 MOONRITE.finish 完成，这里只兜底：若仪式没启动过 */
    if (!MOONRITE.moon) {
      RESPAWN.wave++;
      for (var m = 0; m < MOB_SPEC.length; m++) RESPAWN.makeMob(m);
      if (typeof capMobs === 'function') capMobs();
      renderStatus();
    }
  }
}
}

/* 各子系统每帧推进：拖影 / 角色分离 / 光束 / 箭矢 / 战术 / 残影 / 核心漂流 / 陷阱 / 飞剑 */
function stepCombatSystems(dt, time) {WTRAIL.update(dt);
if (typeof collideHero === 'function' && typeof heroPos !== 'undefined') collideHero(heroPos);
if (typeof separateActors === 'function') separateActors();   // V14A 角色互斥不堆叠
if (typeof BEAM !== 'undefined') BEAM.update(dt);   // V15A 剑刃光刺推进
if (typeof ARROW !== 'undefined') ARROW.update(dt);  // V16 弓箭远程轨迹推进
if (typeof V17 !== 'undefined') V17.update(dt);       // V17 旋剑水幕 / 能量恢复
if (typeof V17 !== 'undefined' && V17.updateGhosts) V17.updateGhosts(dt);  /* V17 微弱运动残影 */
if (typeof V22 !== 'undefined') V22.update(dt);       // V22 八方位战术/包围旋转/弓手归位
if (typeof V22FEEL !== 'undefined') V22FEEL.update(dt);  // V22 受击白闪回退
if (typeof V22FX !== 'undefined') V22FX.update(dt);       // V22 武器属性粒子推进
if (typeof CORE_DRIFT !== 'undefined') CORE_DRIFT.update(dt, time);  // V15B 核心漂流寻躯
if (typeof TRAPS !== 'undefined') TRAPS.update(dt);                 // V15C 陷阱
if (typeof FLY !== 'undefined') {
  flyChargeRelease(dt);                                        // V14C 蓄力定身
  if (FLY.whirl && player.state === 'shell' && !player.move && ORBIT.cd <= 0) {
    var ww = player.weapons.filter(function(w){return (w.kind==='blade'||w.kind==='cleaver')&&w.state==='orbit';})[0];
    if (ww) { var ring = (typeof EXTRA_TARGETS !== 'undefined' && EXTRA_TARGETS.length) ? enemies.concat(EXTRA_TARGETS) : enemies;
      for (var ei=1; ei<ring.length; ei++){ var en=ring[ei];
      if (en && en.state==='shell' && !en.permaDead && Math.hypot(en.pos.x-player.pos.x,en.pos.z-player.pos.z)<4.2){
        applyHit(player, en, ww, MOVES['环绕旋斩'], en.coreWorld?en.coreWorld():new T.Vector3(en.pos.x,en.pos.y+4,en.pos.z));
        ORBIT.cd=0.28; break; } } }
  }
}
}
