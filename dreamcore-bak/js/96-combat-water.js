/* ====================================================================
   战斗：V24B 按裂痕切块 / 水吞噬 / 水中重组
   文件：js/96-combat-water.js    载入顺序：31 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 31 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ============ v24b：按裂痕切块 / 水吞噬 / 水中逐块组装 ============
   死亡时身上的模块严格按裂痕方位切成一块一块掉地上；
   碎片落地后水慢慢渗上来、把方块渐渐吞噬（吞的速度随水位上升加快）；
   在水池中原地固定，方块一块块从水下组装上来；
   裂痕在整个组装过程中都不消失，全部方块归位之后裂痕才慢慢淡去。 */
var V24B = {
  groups: [],   /* {actor, parts:[{mesh,base,fromY,t,delay}], t, dur, fade, water, keep} */
  pending: [],  /* 死亡延迟入队：{actor,wait} */
  makeWaterColumn: function (pos) {
    var g = new T.Group();
    var disc = new T.Mesh(new T.CircleGeometry(6.4, 64), CMAT.water.clone());
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.06; g.add(disc);
    var arc = new T.Mesh(new T.RingGeometry(5.7, 6.4, 64), CMAT.waterRing.clone());
    arc.rotation.x = -Math.PI / 2; arc.position.y = 0.09; g.add(arc);
    g.position.copy(pos); g.frustumCulled = false; scene.add(g);
    return g;
  },
  /* 从角色真实部件克隆出一块块"待组装方块"，按高度自下而上排队 */
  collectParts: function (actor) {
    var parts = [];
    var src = actor.shellParts && actor.shellParts.length ? actor.shellParts : null;
    if (!src || !src.length) {
      src = [];
      for (var zi = 0; zi < actor.zones.length; zi++) src.push(actor.zones[zi].mesh);
    }
    /* 裂痕方位优先：有裂痕的部件先Blockly参与组装（按裂痕切块复原） */
    var cracked = {};
    for (var ci = 0; ci < actor.cracks.length; ci++) {
      var h = actor.cracks[ci].host; if (h) cracked[h.uuid] = true;
    }
    var picked = [];
    for (var s = 0; s < src.length; s++) if (cracked[src[s].uuid]) picked.push(src[s]);
    for (var s2 = 0; s2 < src.length; s2++) if (!cracked[src[s2].uuid]) picked.push(src[s2]);
    picked.sort(function (a, b) {
      var ay = a.getWorldPosition(new T.Vector3()).y;
      var by = b.getWorldPosition(new T.Vector3()).y;
      return ay - by;   /* 脚先归位、头最后 */
    });
    var lim = Math.min(picked.length, 22);
    for (var i = 0; i < lim; i++) {
      var m = picked[i];
      if (!m || !m.geometry) continue;
      var geo;
      try { geo = m.geometry.clone(); } catch (e) { continue; }
      var mat = m.material;
      var pm = new T.Mesh(geo, mat);
      m.updateWorldMatrix(true, false);
      var base = m.getWorldPosition(new T.Vector3());
      var q = new T.Quaternion(); m.getWorldQuaternion(q);
      var sc = new T.Vector3(); m.getWorldScale(sc);
      pm.position.copy(base); pm.quaternion.copy(q); pm.scale.setScalar(0.01);
      pm.frustumCulled = false; scene.add(pm);
      parts.push({ mesh: pm, base: base, q: q, sc: sc,
        fromY: groundAt(base.x, base.z) - 2.6, delay: i * 0.055 });
    }
    return parts;
  },
  /* 启动水中重组：fixed=原地固定（玩家），幻影=只演不复活（小怪/BOSS） */
  begin: function (actor, mode) {
    if (!actor || !actor.pos) return;
    var parts = V24B.collectParts(actor);
    if (!parts.length) return;
    var water = V24B.makeWaterColumn(actor.pos);
    V24B.groups.push({ actor: actor, parts: parts, water: water, t: 0,
      dur: 2.7, mode: mode || 'phantom', done: false });
  },
  update: function (dt) {
    /* 延迟队列：到点后启动水中组装幻影 */
    if (V24B.pending) for (var pi = V24B.pending.length - 1; pi >= 0; pi--) {
      var P = V24B.pending[pi]; P.wait -= dt;
      if (P.wait <= 0) {
        if (V24B.groups.length < 6) V24B.begin(P.actor, 'phantom');
        V24B.pending.splice(pi, 1);
      }
    }
    for (var gi = V24B.groups.length - 1; gi >= 0; gi--) {
      var G = V24B.groups[gi]; G.t += dt;
      var colK = clamp(G.t / 1.4, 0, 1);                 /* 水慢慢渗上来 */
      G.water.children[0].scale.setScalar(1.4 + colK * 5.0);
      G.water.children[0].material.opacity = 0.46 * colK;
      G.water.children[1].scale.setScalar(2 + colK * 4.4);
      G.water.children[1].material.opacity = 0.32 * (1 - colK * 0.4);
      var assembled = 0;
      for (var i = 0; i < G.parts.length; i++) {
        var p = G.parts[i];
        var u = clamp((G.t - 0.45 - p.delay) / 1.15, 0, 1);
        if (u > 0) assembled++;
        var e = u * u * (3 - 2 * u);                     /* ease：方块从水下升起 */
        p.mesh.scale.set(Math.max(0.01, e), Math.max(0.01, e), Math.max(0.01, e));
        p.mesh.position.set(p.base.x,
          p.fromY + (p.base.y - p.fromY) * e + Math.sin(G.t * 5 + i) * 0.06 * (1 - e),
          p.base.z);
      }
      /* 方块全部归位后，裂痕才开始慢慢淡去：裂痕不提前消失 */
      if (assembled === G.parts.length && !G.done) {
        G.done = true; G.fadeT = 0;
        if (G.mode === 'real') {
          var a = G.actor;
          if (a.crackRoot) {
            var mats = [];
            a.crackRoot.traverse(function (o) { if (o.material) mats.push(o.material); });
            G.fadeMats = mats;
          }
        }
      }
      if (G.done) {
        G.fadeT += dt;
        var fk = clamp(G.fadeT / 1.0, 0, 1);
        if (G.fadeMats) for (var m = 0; m < G.fadeMats.length; m++) {
          if ('opacity' in G.fadeMats[m]) {
            G.fadeMats[m].transparent = true;
            G.fadeMats[m].opacity = 1 - fk;
          }
        }
        if (fk >= 1) {
          /* 幻影溶解：方块沉回水里消失，水退去；玩家真躯壳由 finishClone 接管 */
          for (var q = 0; q < G.parts.length; q++) {
            scene.remove(G.parts[q].mesh);
            if (G.parts[q].mesh.geometry) G.parts[q].mesh.geometry.dispose();
          }
          scene.remove(G.water);
          V24B.groups.splice(gi, 1);
        }
      }
      if (G.t > 9) {   /* 兜底清理，防止残留 */
        for (var z = 0; z < G.parts.length; z++) scene.remove(G.parts[z].mesh);
        scene.remove(G.water); V24B.groups.splice(gi, 1);
      }
    }
  },
  clear: function () {
    for (var i = 0; i < V24B.groups.length; i++) {
      var G = V24B.groups[i];
      for (var j = 0; j < G.parts.length; j++) scene.remove(G.parts[j].mesh);
      scene.remove(G.water);
    }
    V24B.groups.length = 0;
    if (V24B.pending) V24B.pending.length = 0;
  }
};
