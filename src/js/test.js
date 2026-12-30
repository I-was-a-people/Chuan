/* ====================================================================
   调试文件：镜像实体
   文件：js/test.js
   说明：index.html 末尾会尝试加载这个文件；文件不存在就静默跳过，
         所以正式发布只要删掉本文件即可，不用改任何其它代码。
         加载成功后顶部出现「调试模式」提示条。

   按键：
     Tab  在玩家脚下原地生成一个镜像实体（和玩家一模一样，但不能操控）
     Y    让最后一个还活着的镜像实体立刻死亡（走真实死亡流程：演出 + 碎块脱离）

   镜像能被真的打死了：
     它不是玩家也不是敌人，死亡阈值按「普通小怪」走 —— 核心（头 / 胸）
     累计 2 次命中、且身体崩到阈值，就会像小怪一样碎裂解体。
     碎块脱离 / 落地 / 下沉仍然全部由 PIECE.detach 接管，这里不改一行。

   软复制：直接克隆玩家已经建好的躯体（几何、材质、碎块全部共用），
           不复制任何建模代码，也不新建一套身体。
   ==================================================================== */
'use strict';

var DBG = {
  MAX: 4,          // 最多同时留几个活着的镜像，防止刷太多把内存吃满
  list: [],

  /* 还活着的镜像（已经碎掉的还留在 list 里等 clear） */
  alive: function () {
    var out = [];
    for (var i = 0; i < DBG.list.length; i++)
      if (DBG.list[i].state === 'shell') out.push(DBG.list[i]);
    return out;
  },

  /* ---------------- 生成镜像 ---------------- */
  spawn: function () {
    if (typeof heroBody === 'undefined' || typeof player === 'undefined' || !player.root) return null;
    var live = DBG.alive().length;
    if (live >= DBG.MAX) {
      logEvent('镜像实体已有 ' + live + ' 个（上限 ' + DBG.MAX + '）：先按 Y 杀掉或按 B 重置战场', 'lo');
      return null;
    }

    /* 1) 躯体：深克隆玩家这一副（几何 / 材质 / 碎块几何共用，不复制代码） */
    var body = heroBody.clone(true);
    /* 克隆会连「碎块持有组」一起带过来：先摘掉，交给 PIECE.build 重新切一份，
       否则一个身子上会叠两层碎块 */
    for (var i = body.children.length - 1; i >= 0; i--) {
      var c = body.children[i];
      if (c.userData && c.userData.pieceHolder) body.remove(c);
    }

    var root = new T.Group();
    root.position.copy(player.root.position);   // 原地：站玩家脚下
    root.rotation.copy(player.root.rotation);   // 朝向也一样
    root.scale.copy(player.root.scale);
    root.add(body);
    body.visible = true;                        // 玩家贴脸被镜头隐身时，克隆别跟着隐身
    scene.add(root);

    /* 2) 包成一个真的 Actor：有受击部位、有碎块，但没人给它输入、也不跑 AI */
    var d = new Actor({
      name: '镜像#' + (DBG.list.length + 1),
      side: 'dummy',
      root: root, shell: body,
      x: root.position.x, z: root.position.z, yaw: 0,
      glow: 0xbfe9ff, coreColor: 0xdfefff,
      weps: []
    });
    d.light.intensity = 0.35;                   // 别把场地照成两倍亮
    if (typeof tagZonesByHeight === 'function') tagZonesByHeight(d);
    /* 受击胶囊用的是 pos，必须和玩家站同一个高度，否则刀再近也判不到 */
    d.pos.copy(player.pos);
    d.root.position.copy(player.root.position);
    /* 登记成「额外受击目标」：挥砍 / 旋扫 / 环绕刮伤都会连它一起判 */
    if (typeof EXTRA_TARGETS !== 'undefined') EXTRA_TARGETS.push(d);
    /* 3) 死亡：走真实的 shatter（演出 + 碎块脱离），只把它不该沾的东西还回去 */
    DBG.attachDeath(d);

    DBG.list.push(d);
    logEvent('调试：' + d.name + ' 已在原地生成，外观与玩家完全一致，不可操控，可以被砍死（Y 键直接杀）', 'cy');
    return d;
  },

  /* ---------------- 靶子的死亡：真的会碎，但不污染战绩 ----------------
     核心（头 / 胸）累计 2 次命中就会被 checkDeath 判死，届时它会调 this.shatter()。
     这里给镜像单独挂一层瘦包装：演出、碎块脱离、板片、水全都原样走，
     只把它作为「非玩家非敌人」本不该产生的东西撤销掉：
       · 不算波次击杀 / meta 击杀（否则会提前触发清波）；
       · 不挤占真实尸体的「残灵重组」名额（V24B 延迟队列）；
       · 死后不挂一个浮空核心（它没有核心漂流）；
       · 尸体立刻退出受击目标表。 */
  attachDeath: function (d) {
    var base = Actor.prototype.shatter;
    d.shatter = function (style) {
      if (this.state !== 'shell') return;
      var wk = (typeof RESPAWN !== 'undefined') ? RESPAWN.waveKills : 0;
      var mk = (typeof RESPAWN !== 'undefined') ? RESPAWN.metaKills : 0;
      base.call(this, style);
      if (typeof RESPAWN !== 'undefined') { RESPAWN.waveKills = wk; RESPAWN.metaKills = mk; }
      if (typeof V24B !== 'undefined' && V24B.pending) {
        for (var i = V24B.pending.length - 1; i >= 0; i--)
          if (V24B.pending[i].actor === this) V24B.pending.splice(i, 1);
      }
      if (this.coreGroup) this.coreGroup.visible = false;
      if (this.light) this.light.intensity = 0;
      var et = (typeof EXTRA_TARGETS !== 'undefined') ? EXTRA_TARGETS.indexOf(this) : -1;
      if (et >= 0) EXTRA_TARGETS.splice(et, 1);
      logEvent('调试：' + this.name + ' 已碎裂解体（碎块脱离、落地、下沉）', 'hi');
      DBG.addCorpse(this);
    };
  },

  /* ---------------- 尸体收尾 ----------------
     镜像的 update() 没人调（它不在 player / enemies 任何一条更新链里），
     所以碎块、板片、水柱都停在第 0 帧，会一直悬在那里 —— 这就是"留东西"。
     这里挂在 PIECE.update（主循环每帧都调它）上替尸体把死亡演出跑完：
     板片/碎块落地 -> 被水吸下去 -> 到期自己删；水柱淡出；
     全清干净后把整副 root 从场景摘掉，地上什么都不剩。
     不用额外的 rAF：主循环本来就 3fps 起步，再多一条循环只会更卡。 */
  corpses: [],
  _hooked: false,

  addCorpse: function (d) {
    for (var i = 0; i < DBG.corpses.length; i++) if (DBG.corpses[i].actor === d) return;
    DBG.corpses.push({ actor: d, t: 0, faded: false });
    DBG.hook();
  },

  /* 把尸体推进挂到主循环上（只挂一次） */
  hook: function () {
    if (DBG._hooked || typeof PIECE === 'undefined' || !PIECE.update) return;
    var base = PIECE.update;
    PIECE.update = function (dt) {
      base.call(PIECE, dt);
      if (DBG.corpses.length) DBG.stepCorpses(dt, performance.now() / 1000);
    };
    DBG._hooked = true;
  },

  /* 推进一小步 */
  stepCorpses: function (dt, nowSec) {
    for (var i = DBG.corpses.length - 1; i >= 0; i--) {
      var c = DBG.corpses[i], d = c.actor;
      c.t += dt;
      if (typeof d.updateShards === 'function') d.updateShards(dt);   /* 板片 + 普通碎块，到期的自己删 */
      if (d.water && d.water.update) d.water.update(dt, nowSec);
      if (!c.faded && c.t > 3.6) {                                    /* 水柱淡出 */
        c.faded = true;
        if (d.water && d.water.fade) d.water.fade();
      }
      var shardsLeft = d.shards ? d.shards.length : 0;
      var waterOn = d.water ? d.water.on : false;
      if (c.t > 2 && !shardsLeft && !waterOn) { DBG.reap(d); DBG.corpses.splice(i, 1); }
      else if (c.t > 18) { DBG.reap(d); DBG.corpses.splice(i, 1); }    /* 兜底：演出卡住也不留东西 */
    }
  },

  /* 手动快进死亡演出（控制台调，机器慢时不用干等） */
  fastForward: function (sec) {
    var n = Math.min(4000, Math.round((sec || 20) * 60));
    for (var i = 0; i < n && DBG.corpses.length; i++)
      DBG.stepCorpses(1 / 60, performance.now() / 1000 + i / 60);
    return DBG.corpses.length;
  },

  /* 把这副镜像彻底从场景里摘掉（共享几何 / 材质不动，只删自己克隆出来的） */
  reap: function (d) {
    if (!d) return;
    if (d.shards && d.shards.length) {
      for (var i = 0; i < d.shards.length; i++) {
        var s = d.shards[i];
        if (s.mesh) {
          if (s.mesh.parent) s.mesh.parent.remove(s.mesh);
          if (s.mesh.geometry && s.mesh.geometry.dispose && s.plate) s.mesh.geometry.dispose();
          if (s.plate && s.mesh.material && s.mesh.material.dispose) s.mesh.material.dispose();
        }
      }
      d.shards.length = 0;
    }
    /* 水柱不是 root 的子节点，是 WaterFx 自己挂到 scene 上的 */
    if (d.water && d.water.group) {
      if (d.water.group.parent) d.water.group.parent.remove(d.water.group);
      d.water.on = false;
    }
    if (d.light) d.light.intensity = 0;
    if (d.root && d.root.parent) d.root.parent.remove(d.root);
  },

  /* ---------------- 杀死一个镜像：直接走它的死亡流程 ---------------- */
  kill: function (d, style) {
    if (!d || d.state !== 'shell') return false;
    d.shatter(style || 'pierce');
    return true;
  },

  /* Y 键：杀掉最后一个还活着的镜像 */
  killLast: function () {
    var live = DBG.alive();
    if (!live.length) { logEvent('调试：没有还活着的镜像实体，先按 Tab 生成一个', 'lo'); return null; }
    var d = live[live.length - 1];
    DBG.kill(d, 'pierce');
    return d;
  },

  /* 只让碎块脱离、不进死亡流程（看重力 / 落地 / 下沉用，控制台手动调） */
  dropLast: function () {
    var live = DBG.alive();
    var d = live[live.length - 1];
    if (!d) { logEvent('调试：还没有活着的镜像实体，先按 Tab 生成一个', 'lo'); return; }
    if (typeof PIECE === 'undefined') return;
    var n = PIECE.detach(d, 'shatter');
    if (n) {
      d.shell.visible = false;
      logEvent('调试：' + d.name + ' 的 ' + n + ' 块碎块已脱离，几秒后会沉入地下', 'cy');
    }
  },

  /* ---------------- 清空镜像（重置战场时顺手调用） ---------------- */
  clear: function () {
    for (var i = 0; i < DBG.list.length; i++) {
      var d = DBG.list[i];
      DBG.reap(d);                         /* 场景里的残留（板片 / 水柱 / root）全清掉 */
      if (typeof EXTRA_TARGETS !== 'undefined') {
        var et = EXTRA_TARGETS.indexOf(d);
        if (et >= 0) EXTRA_TARGETS.splice(et, 1);
      }
      if (typeof PIECE !== 'undefined') {
        PIECE.restore(d);                    // 先收回这具身体还在地上的碎块
        var b = PIECE.bodyOf(d);
        if (b) {
          var idx = PIECE.bodies.indexOf(b);
          if (idx >= 0) PIECE.bodies.splice(idx, 1);
        }
      }
    }
    DBG.list.length = 0;
    DBG.corpses.length = 0;
  }
};

/* ---------------- 按键 ---------------- */
window.addEventListener('keydown', function (e) {
  if (e.key === 'Tab') {
    e.preventDefault();          // 别让 Tab 去切页面焦点
    if (!e.repeat) DBG.spawn();
  } else if (e.key === 'y' || e.key === 'Y') {
    if (!e.repeat) DBG.killLast();
  }
});
