/* ====================================================================
   战斗：V28 战场规则 / 公开 API / 启动
   文件：js/99-boot.js    载入顺序：34 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 34 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ============================================================================
   v28：
   - 战场只留玩家 + 人马座（小怪留在测试池，不进场、不刷新、不 AI）
   - 玩家身体材质强制不透明；碎片不脱落形成空洞
   - 碰撞箱完全取消
   - 玩家伤害减免 + 核心阈值提高
   ============================================================================ */
var V28 = {
  duelMode: true, testMobs: false, mobPool: [], showBoxes: false,
  PLAYER_DMG: 0.35, PLAYER_CORE_HITS: 6, PLAYER_CORE_PARTS: 4,

  init: function () {
    if (this.mobPool.length) return;
    this.mobPool = enemies.splice(1);
    for (var i = 0; i < this.mobPool.length; i++) {
      this.mobPool[i].root.visible = false;
      this.mobPool[i].ai.standby = true;
    }
    this.enforce();
  },

  /* 验证脚本用的测试钩子：把小怪放回数组，仅为跑旧机制断言；游戏本身不调用 */
  enableTestMobs: function () {
    if (!this.mobPool.length) return;
    this.testMobs = true;
    for (var i = 0; i < this.mobPool.length; i++) {
      var m = this.mobPool[i];
      if (enemies.indexOf(m) < 0) enemies.push(m);
      m.ai.standby = false;
    }
  },

  /* 每帧强制玩家本体与碎片完全不透明 */
  enforce: function () {
    var p = (typeof player !== 'undefined') ? player : null;
    if (!p) return;
    var i, m;
    if (p.shellParts) for (i = 0; i < p.shellParts.length; i++) {
      m = p.shellParts[i];
      if (!m || !m.material) continue;
      var mats = Array.isArray(m.material) ? m.material : [m.material];
      for (var k = 0; k < mats.length; k++) {
        var mat = mats[k];
        if (mat && 'opacity' in mat) {
          mat.transparent = false; mat.opacity = 1; mat.depthWrite = true;
        }
      }
    }
    var st = p.__v26;
    if (st) for (i = 0; i < st.frags.length; i++) {
      m = st.frags[i].mesh;
      if (!m || !m.material) continue;
      if ('opacity' in m.material) {
        m.material.transparent = false; m.material.opacity = 1; m.material.depthWrite = true;
      }
    }
  },

  checkOpaque: function (a) {
    if (!a || !a.shellParts) return false;
    for (var i = 0; i < a.shellParts.length; i++) {
      var mat = a.shellParts[i] && a.shellParts[i].material;
      if (mat && 'opacity' in mat && (mat.transparent || mat.opacity < 0.999)) return false;
    }
    return true;
  },

  refreshBoxes: function () {
    if (typeof V26 !== 'undefined') V26.refreshBoxes();
  }
};
V28.init();





var COMBAT = {
         battle: battle, step: step, doAttack: doAttack, resetBattle: resetBattle,
         renderHUD: renderHUD, renderStatus: renderStatus, WEPS_HUD: WEPS_HUD,
         MOVES: MOVES, COMBOS_P: COMBOS_P, COMBOS_E: COMBOS_E, BREAK_COMBOS: BREAK_COMBOS,
         WDEF: WDEF, WFORM: WFORM, WMATS: WMATS, weaponMesh: weaponMesh, ORBIT: ORBIT, FLY: FLY, flyMove: flyMove, BEAM: BEAM,
         MOONRITE: MOONRITE, CORE_DRIFT: CORE_DRIFT, separateActors: separateActors, capMobs: capMobs, HERO_TREE_R: HERO_TREE_R,
         LEASH_R: LEASH_R, CORE_Y: CORE_Y, logLines: logLines,
         applyHit: applyHit, sparks: sparks, IMPACT: IMPACT, ImpactShader: ImpactShader,
         CMAT: CMAT, HOLD_MAX: HOLD_MAX, BOSS_SPEC: BOSS_SPEC, WOUNDS: WOUNDS,
         groundSmash: groundSmash, REVIVE_MS: REVIVE_MS, MAX_CRACKS: MAX_CRACKS, V21: V21,
         ISLES: ISLES, lockTarget: lockTarget, updateBosses: updateBosses,
         enemyAI: enemyAI, fmtClock: fmtClock, log: logEvent,
         RES: RES, STANCES: STANCES, SCHOOLS: SCHOOLS,
         SEVEN_COMBO: SEVEN_COMBO, WEP_SCALE: WEP_SCALE,
         ARROW: ARROW, weaponIsBow: weaponIsBow,
         ARENA: ARENA, arenaClamp: arenaClamp, updateArena: updateArena,
         MOB_SPEC: MOB_SPEC, TRAPS: TRAPS, ARENA_SEALS: ARENA_SEALS, arenaSealAt: arenaSealAt, sealBossArena: sealBossArena,
         wheelOpen: wheelOpen, openWheel: openWheel, closeWheel: closeWheel,
         moveWheel: moveWheel, wheel: wheel,
         gainMomentum: gainMomentum, gainPoise: gainPoise, onDeflect: onDeflect,
         startPeril: startPeril, counterPeril: counterPeril, updatePerils: updatePerils,
         executeBegin: executeBegin, updateExecution: updateExecution,
         heavyStrike: heavyStrike, castFreeze: castFreeze, summonClone: summonClone,
         updateClone: updateClone, toggleTransform: toggleTransform,
         updateTransform: updateTransform, switchStance: switchStance,
         switchSchool: switchSchool, updateResources: updateResources,
         DUEL_TREES: DUEL_TREES, DUEL_TREE_COLLIDERS: DUEL_TREE_COLLIDERS,
         hitDuelTree: hitDuelTree, updateDuelTrees: updateDuelTrees,
         WTRAIL: WTRAIL, STRIKE_R: STRIKE_R, HERO_TREE_R: HERO_TREE_R,  // V12_10
         dodgeAway: dodgeAway, RESPAWN: RESPAWN, spawnVideoPlates: Actor.prototype.spawnVideoPlates,
         V17: V17, SFX17: SFX17, swingOrientation: swingOrientation, SWORD_L: 2.8,
         V20: V20, V22: V22, V22FEEL: V22FEEL, V22FX: V22FX, SFX17: SFX17,
         V24: V24, V24B: V24B, v24cDecorate: v24cDecorate, V25: V25, V26: V26,
         V28: V28, __enableTestMobs: function () { V28.enableTestMobs(); } };


animate();
