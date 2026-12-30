/* ====================================================================
   战斗：V27 碎片拼合式碎裂
   文件：js/98-combat-v27.js    载入顺序：33 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 33 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ============================================================================
   v27：碎片拼合式碎裂（真实身体切分版）
   - 只对玩家与主对手生成碎片拼合体；其他角色保持原有死亡演出
   - 碎片直接从角色真实 shell 网格切三角形：头 2x3=6 块，身 3x3x2=18 块
   - 顶点以格心为原点，mesh.position=格心；拼合后顶点集合与原身体完全一致
   - 源网格在碎片生成后隐藏，reset 时恢复；裂痕空隙/封闭掉落/碰撞箱机制不变
   ============================================================================ */
var V26 = {
  TAG: { hittable: 'hittable', head: 'head', frag: 'frag' },
  showBoxes: false,   /* v28：碰撞箱永久取消 */
  HEAD_N: 6, BODY_N: 18, MAX_HP: 100, gapEps: 0.02, HEAD_SPLIT: 10.8,
  _X: new T.Vector3(1, 0, 0), _Y: new T.Vector3(0, 1, 0), _Z: new T.Vector3(0, 0, 1),
  actors: [], _strike: null,

  isDuelist: function (a) {
    return !!a && (a === player || (enemies[0] && a === enemies[0]));
  },

  ensure: function (actor) {
    /* 已被 js/78-combat-pieces.js 的碎块系统接管（PIECE.v26 = false）：
       两套都在画同一副身体会互相遮挡，所以这套格栅碎裂默认不再生成。
       想切回旧演出就把 78 里的 PIECE.v26 改成 true。 */
    if (typeof PIECE !== 'undefined' && !PIECE.v26) return null;
    if (!this.isDuelist(actor)) return null;
    return actor.__v26 || this.buildLattice(actor);
  },

  buildLattice: function (actor) {
    if (actor.__v26) return actor.__v26;
    var root = actor.root, group = new T.Group(); root.add(group);
    var st = { actor: actor, group: group, frags: [], gapMap: {}, falling: [],
               prevPos: (actor.pos || root.position).clone(), prevSpeed: 0,
               motion: 'idle', wasForward: false,
               strike: new T.Vector3(0, 0, -1), core: null, headDropped: 0,
               hidden: [], srcPts: [] };
    actor.__v26 = st; this.actors.push(st);

    var base = null, glow = actor.cfg && actor.cfg.glow ? actor.cfg.glow : 0xbfe9ff;
    for (var ci = 0; ci < actor.zones.length; ci++) {
      var cm = actor.zones[ci].mesh;
      if (cm.material && cm.material.color) { base = cm.material.color.clone(); break; }
    }
    if (!base) base = new T.Color(0xdfefff);
    var dark = base.clone().multiplyScalar(0.20);
    st.gapMat = new T.MeshStandardMaterial({ color: dark, emissive: dark,
      emissiveIntensity: 0.45, roughness: 0.88, metalness: 0.12 });
    var plateMat = new T.MeshStandardMaterial({ color: base.clone(), roughness: 0.56,
      metalness: 0.24, emissive: base.clone().multiplyScalar(0.05) });

    /* 源网格：角色真实身体。用 matrixWorld -> root 局部，external 玩家同样适用 */
    root.updateWorldMatrix(true, true);
    var invRoot = new T.Matrix4().copy(root.matrixWorld).invert();
    var kids = actor.shell ? actor.shell.children : [];
    var entries = [], p = new T.Vector3();
    for (var si = 0; si < kids.length; si++) {
      var m = kids[si];
      if (!m.isMesh || !m.geometry || !m.geometry.attributes.position) continue;
      var mx = new T.Matrix4().multiplyMatrices(invRoot, m.matrixWorld);
      var pa = m.geometry.attributes.position;
      var cy = 0;
      for (var vi = 0; vi < pa.count; vi++) {
        p.fromBufferAttribute(pa, vi).applyMatrix4(mx);
        st.srcPts.push(p.clone()); cy += p.y;
      }
      cy /= Math.max(1, pa.count);
      entries.push({ mesh: m, mx: mx, head: cy > this.HEAD_SPLIT });
      st.hidden.push({ mesh: m, was: m.visible });
    }
    for (var hi = 0; hi < st.hidden.length; hi++) st.hidden[hi].mesh.visible = false;

    function groupBounds(headFlag) {
      var b = new T.Box3();
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].head !== headFlag) continue;
        var pa = entries[i].mesh.geometry.attributes.position;
        for (var v = 0; v < pa.count; v++) {
          p.fromBufferAttribute(pa, v).applyMatrix4(entries[i].mx); b.expandByPoint(p);
        }
      }
      if (b.isEmpty()) b.set(new T.Vector3(-1, 0, -1), new T.Vector3(1, 13, 1));
      return b;
    }
    var hb = groupBounds(true), bb = groupBounds(false);
    var headY = (hb.min.y + hb.max.y) * 0.5;
    var self = this;

    var matCache = {};
    function plateFor(mat) {
      if (!mat || !mat.clone) return plateMat;
      var k = mat.uuid;
      if (!matCache[k]) {
        var c = mat.clone();
        /* 碎片用自身几何，没有原部件 UV：清掉贴图避免采样到 (0,0) 脏色 */
        c.normalMap = null; c.roughnessMap = null; c.bumpMap = null;
        matCache[k] = c;
      }
      return matCache[k];
    }

    function mkCells(box, nx, ny, nz, isHead) {
      var list = [], sx = (box.max.x - box.min.x) / nx,
          sy = (box.max.y - box.min.y) / ny,
          sz = (box.max.z - box.min.z) / nz;
      for (var z = 0; z < nz; z++) for (var y = 0; y < ny; y++) for (var x = 0; x < nx; x++) {
        list.push({ gx: x, gy: y, gz: z, isHead: isHead, exposed: isHead ? true : !(x === 1 && y === 1),
          gx0: box.min.x + x * sx, gx1: box.min.x + (x + 1) * sx,
          gy0: box.min.y + y * sy, gy1: box.min.y + (y + 1) * sy,
          gz0: box.min.z + z * sz, gz1: box.min.z + (z + 1) * sz,
          center: new T.Vector3(box.min.x + (x + 0.5) * sx,
                                box.min.y + (y + 0.5) * sy,
                                box.min.z + (z + 0.5) * sz),
          pos: [], nrm: [], tally: {} });
      }
      return list;
    }
    var hCells = mkCells(hb, 3, 2, 1, true);
    var bCells = mkCells(bb, 3, 3, 2, false);

    function cellFor(cells, q) {
      for (var i = 0; i < cells.length; i++) {
        var c = cells[i];
        if (q.x >= c.gx0 - 1e-4 && q.x <= c.gx1 + 1e-4 &&
            q.y >= c.gy0 - 1e-4 && q.y <= c.gy1 + 1e-4 &&
            q.z >= c.gz0 - 1e-4 && q.z <= c.gz1 + 1e-4) return c;
      }
      var best = cells[0], bd = 1e9;
      for (var k = 0; k < cells.length; k++) {
        var d = cells[k].center.distanceToSquared(q);
        if (d < bd) { bd = d; best = cells[k]; }
      }
      return best;
    }

    var v0 = new T.Vector3(), v1 = new T.Vector3(), v2 = new T.Vector3(),
        n0 = new T.Vector3(), n1 = new T.Vector3(), n2 = new T.Vector3(), ctr = new T.Vector3();
    for (var ei = 0; ei < entries.length; ei++) {
      var en = entries[ei], geo = en.mesh.geometry,
          att = geo.attributes.position, na = geo.attributes.normal,
          idx = geo.index, nmat = new T.Matrix3().getNormalMatrix(en.mx);
      var cells = en.head ? hCells : bCells;
      var triN = idx ? idx.count / 3 : att.count / 3;
      for (var ti = 0; ti < triN; ti++) {
        var i0 = idx ? idx.getX(ti * 3) : ti * 3,
            i1 = idx ? idx.getX(ti * 3 + 1) : ti * 3 + 1,
            i2 = idx ? idx.getX(ti * 3 + 2) : ti * 3 + 2;
        v0.fromBufferAttribute(att, i0).applyMatrix4(en.mx);
        v1.fromBufferAttribute(att, i1).applyMatrix4(en.mx);
        v2.fromBufferAttribute(att, i2).applyMatrix4(en.mx);
        ctr.copy(v0).add(v1).add(v2).multiplyScalar(1 / 3);
        var cell = cellFor(cells, ctr), cc = cell.center;
        var vs = [v0, v1, v2];
        for (var q2 = 0; q2 < 3; q2++) {
          cell.pos.push(vs[q2].x - cc.x, vs[q2].y - cc.y, vs[q2].z - cc.z);
        }
        var ns = [n0, n1, n2];
        if (na) {
          ns[0].fromBufferAttribute(na, i0).applyMatrix3(nmat).normalize();
          ns[1].fromBufferAttribute(na, i1).applyMatrix3(nmat).normalize();
          ns[2].fromBufferAttribute(na, i2).applyMatrix3(nmat).normalize();
        } else { ns[0].set(0, 1, 0); ns[1].copy(ns[0]); ns[2].copy(ns[0]); }
        for (var nq = 0; nq < 3; nq++)
          cell.nrm.push(ns[nq].x, ns[nq].y, ns[nq].z);
        cell.tally[ei] = (cell.tally[ei] || 0) + 1;
      }
    }

    function addFrag(cell, isHead) {
      var g;
      if (cell.pos.length >= 9) {
        g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(cell.pos, 3));
        g.setAttribute('normal', new T.Float32BufferAttribute(cell.nrm, 3));
      } else {
        g = new T.BoxGeometry(0.46, 0.46, 0.46);
      }
      var top = -1, topN = 0;
      for (var tk in cell.tally) if (cell.tally[tk] > topN) { topN = cell.tally[tk]; top = +tk; }
      var mat = top >= 0 ? plateFor(entries[top].mesh.material) : plateMat;
      var mesh = new T.Mesh(g, mat);
      mesh.position.copy(cell.center);
      var frag = { id: st.frags.length, pos: cell.center.clone(),
        sx: cell.gx1 - cell.gx0, sy: cell.gy1 - cell.gy0, sz: cell.gz1 - cell.gz0,
        gx: cell.gx, gy: cell.gy, gz: cell.gz,
        isHead: isHead, edge: isHead ? true : (cell.gx === 0 || cell.gx === 2 ||
          cell.gy === 0 || cell.gy === 2),
        exposed: cell.exposed, hp: self.MAX_HP, dropped: false, pending: false,
        gaps: [], neighbors: [], mesh: mesh, box: null };
      mesh.userData = { tag: isHead ? self.TAG.head : (cell.exposed ? self.TAG.hittable : 'inner'),
        hittable: cell.exposed, head: isHead, v26frag: frag };
      frag.box = null;   /* v28：不生成碰撞箱线框 */
      mesh.visible = true; group.add(mesh);
      st.frags.push(frag);
      return frag;
    }
    for (var hc = 0; hc < hCells.length; hc++) addFrag(hCells[hc], true);
    for (var bc = 0; bc < bCells.length; bc++) addFrag(bCells[bc], false);
    for (var f0 = 0; f0 < st.frags.length; f0++) {
      if (!st.frags[f0].exposed) st.frags[f0].mesh.visible = false;
    }

    var coreColor = actor.cfg && actor.cfg.coreColor ? actor.cfg.coreColor : glow;
    var core = new T.Mesh(new T.OctahedronGeometry(0.24, 0),
      new T.MeshStandardMaterial({ color: coreColor, emissive: coreColor, emissiveIntensity: 1.2 }));
    core.position.set(0, headY, 0); core.visible = false; group.add(core); st.core = core;

    for (var i = 0; i < st.frags.length; i++) for (var j = i + 1; j < st.frags.length; j++) {
      var a = st.frags[i], b = st.frags[j];
      var dx = Math.abs(a.gx - b.gx), dy = Math.abs(a.gy - b.gy), dz = Math.abs(a.gz - b.gz);
      if (dx + dy + dz === 1) { a.neighbors.push(b); b.neighbors.push(a); }
    }
    for (var gi = 0; gi < st.frags.length; gi++) {
      var fa = st.frags[gi];
      for (var gj = 0; gj < fa.neighbors.length; gj++) {
        var fb = fa.neighbors[gj];
        if (fa.id < fb.id) { var gp = this.ensureGap(st, fa, fb); gp.group.visible = false; }
      }
    }
    return st;
  },

  auditOutline: function (actor) {
    var st = actor && actor.__v26;
    if (!st || !st.srcPts || !st.srcPts.length) return { ok: false, reason: 'no lattice' };
    var keys = Object.create(null), i, pa, j, q;
    function key(x, y, z) {
      return Math.round(x * 100) + '|' + Math.round(y * 100) + '|' + Math.round(z * 100);
    }
    for (i = 0; i < st.frags.length; i++) {
      var f = st.frags[i]; pa = f.mesh.geometry.attributes.position;
      for (j = 0; j < pa.count; j++) {
        keys[key(pa.getX(j) + f.pos.x, pa.getY(j) + f.pos.y, pa.getZ(j) + f.pos.z)] = 1;
      }
    }
    var miss = 0;
    var sb = new T.Box3(), fb = new T.Box3();
    for (i = 0; i < st.srcPts.length; i++) {
      q = st.srcPts[i]; sb.expandByPoint(q);
      if (!keys[key(q.x, q.y, q.z)]) miss++;
    }
    for (i = 0; i < st.frags.length; i++) {
      var fr = st.frags[i]; pa = fr.mesh.geometry.attributes.position;
      for (j = 0; j < pa.count; j++)
        fb.expandByPoint(new T.Vector3(pa.getX(j) + fr.pos.x,
          pa.getY(j) + fr.pos.y, pa.getZ(j) + fr.pos.z));
    }
    var boxErr = Math.max(sb.min.distanceTo(fb.min), sb.max.distanceTo(fb.max));
    return { ok: miss / st.srcPts.length < 0.01 && boxErr < 0.03,
             total: st.srcPts.length, miss: miss, boxErr: boxErr };
  },

  ensureGap: function (st, a, b) {
    var key = Math.min(a.id, b.id) + '-' + Math.max(a.id, b.id);
    var g = st.gapMap[key];
    if (g) return g;
    var mid = a.pos.clone().add(b.pos).multiplyScalar(0.5);
    var dir = b.pos.clone().sub(a.pos).normalize();
    var tan = new T.Vector3().crossVectors(dir, this._Z);
    if (tan.lengthSq() < 0.01) tan.crossVectors(dir, this._Y);
    tan.normalize();
    var half = (Math.abs(dir.y) > 0.5 ? a.sy : a.sx) * 0.48;
    var geo = new T.BoxGeometry(1, 0.075, 0.075);
    var sA = new T.Mesh(geo, st.gapMat), sB = new T.Mesh(geo, st.gapMat);
    var q = new T.Quaternion().setFromUnitVectors(this._X, tan);
    sA.quaternion.copy(q); sB.quaternion.copy(q);
    var grp = new T.Group(); grp.add(sA); grp.add(sB); st.group.add(grp);
    g = { a: a, b: b, group: grp, sA: sA, sB: sB, tan: tan.clone(),
          mid: mid, half: half, open: 0 };
    st.gapMap[key] = g; a.gaps.push(g); b.gaps.push(g);
    return g;
  },

  syncGap: function (g) {
    var open = Math.max(1 - g.a.hp / this.MAX_HP, 1 - g.b.hp / this.MAX_HP);
    g.open = open;
    var L = Math.max(0.0008, open * g.half);
    g.sA.scale.x = L; g.sB.scale.x = L;
    var off = g.half - L * 0.5;
    g.sA.position.copy(g.mid).addScaledVector(g.tan, off);
    g.sB.position.copy(g.mid).addScaledVector(g.tan, -off);
    g.group.visible = open > this.gapEps && !g.a.dropped && !g.b.dropped;
  },

  hit: function (actor, dmg, wp) {
    var st = this.ensure(actor);
    if (!st || !wp || actor.state !== 'shell') return st;
    if (this._strike && this._strike.target === actor) st.strike.copy(this._strike.dir);
    actor.root.updateWorldMatrix(true, false);
    var lp = actor.root.worldToLocal(wp.clone());
    var best = null, bd = 1e9;
    for (var i = 0; i < st.frags.length; i++) {
      var f = st.frags[i];
      if (f.dropped || !f.exposed) continue;
      var d = f.mesh.position.distanceTo(lp);
      if (d < bd) { bd = d; best = f; }
    }
    if (!best) return st;
    var ring = [best];
    for (var n = 0; n < best.neighbors.length; n++) {
      var nb = best.neighbors[n];
      if (!nb.dropped && nb.exposed) ring.push(nb);
    }
    for (var r = 0; r < ring.length; r++) {
      var fr = ring[r];
      fr.hp = Math.max(0, fr.hp - dmg * (r === 0 ? 7 : 2.6));
      for (var gg = 0; gg < fr.gaps.length; gg++) this.syncGap(fr.gaps[gg]);
    }
    for (var k = 0; k < ring.length; k++) {
      var ck = ring[k];
      if (ck.hp > 0 || ck.dropped) continue;
      if (actor === player) { ck.hp = 1; continue; }  /* v28：玩家身体不脱落、不透明 */
      if (ck.edge || st.motion !== 'forward') this.drop(st, ck);
      else ck.pending = true;
    }
    return st;
  },

  drop: function (st, f) {
    if (!st || f.dropped) return;
    f.pending = false; f.dropped = true;
    f.mesh.userData.hittable = false;
    for (var gi = 0; gi < f.gaps.length; gi++) {
      f.gaps[gi].group.visible = false;
      this.syncGap(f.gaps[gi]);
    }
    if (f.box) f.box.visible = this.showBoxes;
    f.mesh.updateWorldMatrix(true, false);
    var wp = f.mesh.getWorldPosition(new T.Vector3());
    if (f.mesh.parent) f.mesh.parent.remove(f.mesh);
    scene.add(f.mesh); f.mesh.position.copy(wp);
    var mode = st.motion, rev = st.strike.clone().negate();
    var vel;
    if (f.edge) vel = rev.multiplyScalar(11).add(new T.Vector3(0, 4.5, 0));
    else if (mode === 'backward') vel = rev.multiplyScalar(8).add(new T.Vector3(0, -1.2, 0));
    else if (mode === 'jump') vel = new T.Vector3(rev.x * 2, 3.2, rev.z * 2);
    else if (mode === 'stopSlow') vel = rev.multiplyScalar(2.2).add(new T.Vector3(0, 1.8, 0));
    else vel = new T.Vector3(0, -2.2, 0);
    st.falling.push({ mesh: f.mesh, frag: f, pos: wp.clone(), vel: vel,
      spin: new T.Vector3(rnd(-5, 5), rnd(-5, 5), rnd(-5, 5)), t: 0,
      restT: 0, landed: false, bounce: 0, lift: mode === 'jump' ? 0.26 : 0 });
    for (var ni = 0; ni < f.neighbors.length; ni++) {
      var nb = f.neighbors[ni];
      if (nb.dropped || nb.exposed) continue;
      nb.exposed = true; nb.mesh.visible = true;
      nb.mesh.userData.hittable = true;
      if (nb.box) nb.box.visible = this.showBoxes;
      logEvent(st.actor.name + '：内部碎片暴露，获得可受击标记', 'cy');
    }
    if (f.isHead) {
      st.headDropped++;
      if (st.headDropped >= this.HEAD_N && st.core) {
        st.core.visible = true;
        logEvent(st.actor.name + '：头部碎裂，藏在头里的核心显露', 'hi');
      }
    }
    logEvent(st.actor.name + '：' + (f.isHead ? '头部' : '身体') + '碎片整块掉落', 'lo');
  },

  shatterAll: function (actor, style) {
    if (!this.isDuelist(actor)) return null;
    var st = this.ensure(actor);
    if (!st) return null;
    for (var i = 0; i < st.frags.length; i++) {
      var f = st.frags[i];
      if (f.dropped) continue;
      f.exposed = true; f.mesh.visible = true;
      f.mesh.userData.hittable = true; f.hp = 0;
      this.drop(st, f);
    }
    if (st.core) st.core.visible = true;
    if (style === 'decapitate') {
      for (var z = st.falling.length - 1; z >= 0; z--) {
        var q = st.falling[z];
        if (q.frag && q.frag.isHead) { q.vel.multiplyScalar(1.5); q.vel.y += 6; }
      }
      logEvent(actor.name + '：头部被斩首，碎片连同头颅一起崩飞', 'hi');
    }
    return st;
  },

  reset: function (actor) {
    var st = actor && actor.__v26;
    if (!st) return;
    for (var i = 0; i < st.falling.length; i++) {
      var m = st.falling[i].mesh;
      if (m.parent) m.parent.remove(m);
      if (m.geometry) m.geometry.dispose();
    }
    for (var h = 0; h < st.hidden.length; h++)
      st.hidden[h].mesh.visible = st.hidden[h].was;
    if (st.group.parent) st.group.parent.remove(st.group);
    var idx = this.actors.indexOf(st);
    if (idx >= 0) this.actors.splice(idx, 1);
    delete actor.__v26;
  },

  update: function (dt, time) {
    for (var ai = 0; ai < this.actors.length; ai++) {
      var st = this.actors[ai], a = st.actor;
      var p = a.pos || a.root.position;
      var dx = p.x - st.prevPos.x, dy = p.y - st.prevPos.y, dz = p.z - st.prevPos.z;
      var sp = Math.sqrt(dx * dx + dz * dz) / Math.max(dt, 1e-4);
      var yaw = a.root ? a.root.rotation.y : 0;
      var fwd = dx * (-Math.sin(yaw)) + dz * (-Math.cos(yaw));
      var motion = 'idle';
      if (dy / Math.max(dt, 1e-4) > 0.35 || p.y - groundAt(p.x, p.z) > 0.5) motion = 'jump';
      else if (fwd > 0.008) motion = 'forward';
      else if (fwd < -0.008) motion = 'backward';
      else if (st.prevSpeed > 1.0 && sp < 0.22)
        motion = (st.prevSpeed > 2.5 && st.wasForward) ? 'stopFast' : 'stopSlow';
      st.motion = motion; st.wasForward = motion === 'forward';
      st.prevSpeed = sp; st.prevPos.copy(p);
      if (motion !== 'forward') {
        for (var pi = 0; pi < st.frags.length; pi++) {
          var pf = st.frags[pi];
          if (pf.pending && !pf.dropped && pf.hp <= 0) this.drop(st, pf);
        }
      }
      var gk;
      for (gk in st.gapMap) if (st.gapMap.hasOwnProperty(gk)) this.syncGap(st.gapMap[gk]);
      for (var fi = st.falling.length - 1; fi >= 0; fi--) {
        var q = st.falling[fi]; q.t += dt;
        if (q.lift > 0) { q.lift -= dt; q.pos.y += 2.6 * dt; }
        else q.vel.y -= 24 * dt;
        q.pos.addScaledVector(q.vel, dt);
        var gy = groundAt(q.pos.x, q.pos.z) + 0.25;
        if (q.pos.y <= gy) {
          q.pos.y = gy;
          if (Math.abs(q.vel.y) > 2 && q.bounce < 2) {
            q.vel.y *= -0.30; q.vel.x *= 0.62; q.vel.z *= 0.62; q.bounce++;
          } else { q.vel.set(0, 0, 0); if (!q.landed) { q.landed = true; q.restT = q.t; } }
        }
        q.mesh.position.copy(q.pos);
        q.mesh.rotation.x += q.spin.x * dt;
        q.mesh.rotation.y += q.spin.y * dt;
        q.mesh.rotation.z += q.spin.z * dt;
        if (q.landed) {
          var k = clamp((q.t - q.restT - 1.8) / 4.5, 0, 1);
          q.mesh.scale.setScalar(Math.max(0.02, 1 - k * 0.98));
        }
        if (q.t > 9 || (q.landed && q.mesh.scale.x < 0.03)) {
          if (q.mesh.parent) q.mesh.parent.remove(q.mesh);
          if (q.mesh.geometry) q.mesh.geometry.dispose();
          st.falling.splice(fi, 1);
        }
      }
    }
  },

  refreshBoxes: function () {
    for (var ai = 0; ai < this.actors.length; ai++) {
      var st = this.actors[ai];
      for (var i = 0; i < st.frags.length; i++) {
        var f = st.frags[i];
        if (f.box) f.box.visible = this.showBoxes && (f.exposed || f.dropped);
      }
    }
  },

  selftest: function () {
    try {
      var p = (typeof player !== 'undefined') ? player : null;
      if (!p) return { ok: false, reason: 'no player' };
      this.reset(p);
      var st = this.ensure(p);
      if (!st) return { ok: false, reason: 'not duelist' };
      var outline = this.auditOutline(p);
      var head = st.frags.filter(function (f) { return f.isHead; }).length;
      var body = st.frags.filter(function (f) { return !f.isHead; }).length;
      var inner = st.frags.filter(function (f) { return !f.exposed; }).length;
      var target = null;
      for (var i = 0; i < st.frags.length; i++) {
        var cand = st.frags[i];
        if (!cand.exposed || cand.isHead) continue;
        var hasInner = cand.neighbors.some(function (n) { return !n.exposed; });
        if (hasInner) { target = cand; break; }
        if (!target) target = cand;
      }
      if (!target) return { ok: false, reason: 'no outer frag' };
      var wp = target.mesh.getWorldPosition(new T.Vector3());
      this.hit(p, 50, wp);
      var gapOpen = Object.keys(st.gapMap).some(function (k) { return st.gapMap[k].open > 0.2; });
      target.hp = 0; st.motion = 'backward'; this.drop(st, target);
      var dropped = target.dropped && st.falling.length > 0;
      var exposedNeighbor = target.neighbors.some(function (n) {
        return n.exposed && n.mesh.userData.hittable;
      });
      this.reset(p);
      return { ok: head >= 4 && head <= 8 && body >= 15 && body <= 20 && inner > 0 &&
        gapOpen && dropped && exposedNeighbor && outline.ok,
        head: head, body: body, inner: inner, outline: outline,
        gapOpen: gapOpen, dropped: dropped, exposedNeighbor: exposedNeighbor };
    } catch (e) { return { ok: false, reason: String(e && e.message || e) }; }
  }
};



/* v27 钩子：命中 -> 碎片受击；死亡 -> 全部碎片掉落；重置 -> 清除碎片 */

/* V26_MODULE_END */
