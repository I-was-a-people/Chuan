/* ====================================================================
   战斗：V25 程序化裂纹遮罩与法线
   文件：js/95-combat-v25.js    载入顺序：30 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 30 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ============================================================================
   v25a：程序化裂纹遮罩 + 法线贴图系统
   机制对齐需求文档（Hy3D 贴图包 / Godot 材质驱动在单文件 Three.js 的等价实现）：
   - 裂痕不是漂浮贴纸：射线投影命中点 -> 部件局部 UV -> 在部件自己的高度图上绘制，
     经 Sobel 转法线贴图，光照产生阴影与窄边高光；曲面由几何 UV 与法线贴图共同承担。
   - 四级遮罩梯度：无痕(0) -> 轻微细纹(1) -> 明显主裂(2) -> 重度崩裂(3)，
     三层离屏高度图按浮点等级平滑插值合成，不瞬间跳变。
   - 从冲击原点放射，主裂宽大带错位凹陷与崩口毛刺，次级分支，末梢微裂逐细消失；
     疏密不均匀，命中处聚集（关节命中自然密），禁止均匀网格铺满。
   - 水修复：脱离伤害后计时，缓慢降级并保留旧痕（不回零），对应"水融合修补"。
   - 密度上限：沿用 MAX_CRACKS=16 条数上限，另加每部件三层的层级上限。
   - 几何破碎扩展点：V25.geometryBurst(actor, z) 预留（当前只用遮罩渐变，低压力）。
   - Godot 等价映射（便于移植）：本模块的 layers[] 对应 TextureArray，level 浮点对应
     ShaderMaterial 的 uniform float crack_level，recompose 的加权混合对应 shader 里
     texture(layers, ...) 的 lerp；normalMap 对应 Godot 的 normal_texture；修复计时器对应
     Tween 从当前 level 补间到 OLD_SCARS。脚本逻辑与引擎无关，只依赖"材质参数 + 贴图"。
   ============================================================================ */
var V25 = {
  N: 128,                 /* 单部件贴图分辨率：足够读清主次裂痕，逐像素 Sobel 可控 */
  REPAIR_DELAY: 3.4,      /* 脱离伤害多久后启动水修复（秒） */
  REPAIR_SPEED: 0.22,     /* 修复慢：淡去留旧痕 */
  GROW_SPEED: 3.6,        /* 生长快：命中后迅速蔓延到位 */
  MAX_LEVEL: 3,
  OLD_SCARS: 0.55,        /* 修复最低停在轻微细纹，保留淡淡旧痕 */
  zones: [],
  redrawBudget: 2,        /* 每帧最多重算几张贴图，防止主线程卡顿 */

  now: 0,
  _tmpV: null,

  /* 给部件准备独占材质与三层高度图。材质必须 clone：CMAT 是全身共享的。 */
  ensure: function (actor, z) {
    if (z.__v25) return z.__v25;
    if (!z || !z.mesh || !z.mesh.geometry) return null;
    var N = V25.N;
    var own = (z.mat && z.mat.clone) ? z.mat.clone() : CMAT.pShell.clone();
    z.mesh.material = own; z.mat = own;

    var layers = [];
    for (var L = 0; L < 3; L++) {
      var c = document.createElement('canvas'); c.width = c.height = N;
      var x = c.getContext('2d');
      x.fillStyle = '#808080'; x.fillRect(0, 0, N, N);
      layers.push({ canvas: c, ctx: x, tex: new T.CanvasTexture(c) });
    }
    var hc = document.createElement('canvas'); hc.width = hc.height = N;
    var hx = hc.getContext('2d'); hx.fillStyle = '#808080'; hx.fillRect(0, 0, N, N);
    var nc = document.createElement('canvas'); nc.width = nc.height = N;
    var nx = nc.getContext('2d'); nx.fillStyle = '#808080'; nx.fillRect(0, 0, N, N);
    var hTex = new T.CanvasTexture(hc);
    var nTex = new T.CanvasTexture(nc);
    if (T.LinearFilter !== undefined) { hTex.minFilter = T.LinearFilter; nTex.minFilter = T.LinearFilter; }

    /* 法线贴图负责凹凸/阴影/窄边高光；高度图复用为粗糙度：裂缝暗=平滑反光(水光通道)，崩边亮=粗糙 */
    own.normalMap = nTex;
    own.normalScale = new T.Vector2(0.85, 0.85);
    own.__v25Rough0 = own.roughness;
    own.roughnessMap = hTex;
    own.needsUpdate = true;

    var rec = {
      actor: actor, zone: z, layers: layers,
      hc: hc, hx: hx, hTex: hTex, nc: nc, nx: nx, nTex: nTex,
      level: 0, target: 0, lastHit: -999, lastDrawn: 0,
      u: 0.5, v: 0.5, seed: 0, marks: 0,
      active: false
    };
    z.__v25 = rec;
    V25.zones.push(rec);
    return rec;
  },

  /* 在一层离屏高度图上画一组放射裂痕：主裂 -> 分支 -> 末梢，宽度渐变、崩口毛刺 */
  paint: function (rec, u, v, L) {
    if (!rec || L < 0 || L > 2) return;
    var N = V25.N, lay = rec.layers[L], x = lay.ctx;
    var ox = u * N, oy = v * N;
    rec.seed = (rec.seed + 1.7) % 1000;
    var r = function (a, b) { return a + Math.random() * (b - a); };
    /* 关节位置裂痕更容易聚集：命中点越靠部件边缘（u/v 接近 0 或 1），主裂越多越长 */
    var edge = Math.min(u, v, 1 - u, 1 - v);
    var jointBoost = edge < 0.22 ? 1 : 0;
    var arms = (L === 0 ? 2 : (L === 1 ? 3 : 5)) + jointBoost;
    var baseLen = N * (0.11 + L * 0.075) * (jointBoost ? 1.22 : 1);
    var coreW = (L + 1) * 1.55;
    var dark = L === 2 ? '#202020' : '#383838';
    var lip  = L === 2 ? '#ececec' : '#c8c8c8';

    for (var a = 0; a < arms; a++) {
      /* 角度不均：随机跳位，避免均匀放射 */
      var ang = (a / arms) * Math.PI * 2 + r(-0.42, 0.42) + rec.seed * 0.11;
      var len = baseLen * r(0.65, 1.4);
      var segs = 7 + L * 2;
      var px = ox, py = oy;
      for (var k = 0; k <= segs; k++) {
        var t = k / segs;
        var bend = Math.sin(t * 8.5 + rec.seed + a) * N * 0.019 * (L + 1) +
                   r(-1, 1) * N * 0.008;
        var qx = ox + Math.cos(ang) * len * t - Math.sin(ang) * bend;
        var qy = oy + Math.sin(ang) * len * t + Math.cos(ang) * bend;
        /* 中段最粗、两端收细；越重度越宽 */
        var w = Math.max(0.45, coreW * (0.22 + Math.sin(t * Math.PI) * 0.78) * (1 - t * 0.42));
        x.strokeStyle = dark; x.lineWidth = w; x.lineCap = 'round';
        x.beginPath(); x.moveTo(px, py); x.lineTo(qx, qy); x.stroke();
        /* 崩边翻起：沿裂纹一侧错位描一道亮边，产生"凹陷+翻边"的立体断面 */
        x.strokeStyle = lip; x.lineWidth = Math.max(0.4, w * 0.34);
        x.beginPath(); x.moveTo(px + 1.1, py - 0.8); x.lineTo(qx + 1.1, qy - 0.8); x.stroke();
        px = qx; py = qy;
      }
      /* 次级分支：从主裂中段分出，短而细，角度偏转 */
      var nb = 1 + L;
      for (var b = 0; b < nb; b++) {
        var t0 = r(0.25, 0.78);
        var bx = ox + Math.cos(ang) * len * t0, by = oy + Math.sin(ang) * len * t0;
        var ba = ang + (Math.random() < 0.5 ? 1 : -1) * r(0.55, 1.25);
        var bl = len * r(0.20, 0.42);
        x.strokeStyle = dark; x.lineWidth = Math.max(0.4, w * 0.52);
        x.beginPath(); x.moveTo(bx, by);
        x.lineTo(bx + Math.cos(ba) * bl * 0.55, by + Math.sin(ba) * bl * 0.55);
        x.lineTo(bx + Math.cos(ba + 0.25) * bl, by + Math.sin(ba + 0.25) * bl);
        x.stroke();
        /* 末梢微裂：再收细一截，自然消失 */
        if (L >= 1) {
          x.strokeStyle = '#585858'; x.lineWidth = 0.5;
          x.beginPath();
          x.moveTo(bx + Math.cos(ba + 0.25) * bl, by + Math.sin(ba + 0.25) * bl);
          x.lineTo(bx + Math.cos(ba + 0.45) * bl * 1.35, by + Math.sin(ba + 0.45) * bl * 1.35);
          x.stroke();
        }
      }
    }
    /* 崩裂级：主裂周围错位凹陷块 + 崩碎毛刺，大小不均 */
    if (L === 2) {
      for (var g = 0; g < 6; g++) {
        var ga = r(0, Math.PI * 2), gr = r(3, 11), gx = ox + Math.cos(ga) * gr, gy = oy + Math.sin(ga) * gr;
        var sz = r(2, 7);
        x.fillStyle = '#242424';
        x.beginPath(); x.moveTo(gx, gy);
        x.lineTo(gx + sz * r(0.5, 1.3), gy + sz * r(-0.5, 0.5));
        x.lineTo(gx + sz * r(-0.4, 0.4), gy + sz * r(0.6, 1.2));
        x.closePath(); x.fill();
        x.strokeStyle = '#e8e8e8'; x.lineWidth = 0.6;
        x.beginPath(); x.moveTo(gx, gy - 1); x.lineTo(gx + sz * 0.7, gy - 1); x.stroke();
      }
    }
    lay.tex.needsUpdate = true;
    rec.marks++;
  },

  /* 三层按浮点等级平滑插值合成高度图，再 Sobel 生成法线贴图 */
  recompose: function (rec) {
    var N = V25.N, lv = rec.level;
    var w0 = Math.min(1, lv);
    var w1 = Math.max(0, Math.min(1, lv - 1));
    var w2 = Math.max(0, Math.min(1, lv - 2));
    var src = [rec.layers[0].ctx.getImageData(0, 0, N, N).data,
               rec.layers[1].ctx.getImageData(0, 0, N, N).data,
               rec.layers[2].ctx.getImageData(0, 0, N, N).data];
    var w = [w0, w1, w2];
    var hd = rec.hx.createImageData(N, N), H = new Float32Array(N * N);
    for (var i = 0, p = 0; i < N * N; i++, p += 4) {
      var h = 128 + (src[0][p] - 128) * w[0] + (src[1][p] - 128) * w[1] + (src[2][p] - 128) * w[2];
      h = h < 0 ? 0 : (h > 255 ? 255 : h);
      H[i] = h;
      hd.data[p] = hd.data[p + 1] = hd.data[p + 2] = h; hd.data[p + 3] = 255;
    }
    rec.hx.putImageData(hd, 0, 0); rec.hTex.needsUpdate = true;

    var nd = rec.nx.createImageData(N, N);
    var STR = 2.2;
    for (var y = 0; y < N; y++) for (var xx = 0; xx < N; xx++) {
      var xm = xx > 0 ? xx - 1 : 0, xp = xx < N - 1 ? xx + 1 : N - 1;
      var ym = y > 0 ? y - 1 : 0, yp = y < N - 1 ? y + 1 : N - 1;
      var dx = (H[y * N + xm] - H[y * N + xp]) * STR / 255;
      var dy = (H[ym * N + xx] - H[yp * N + xx]) * STR / 255;
      var len = Math.sqrt(dx * dx + dy * dy + 1);
      var q = (y * N + xx) * 4;
      nd.data[q]     = (dx / len * 0.5 + 0.5) * 255;
      nd.data[q + 1] = (dy / len * 0.5 + 0.5) * 255;
      nd.data[q + 2] = (1 / len * 0.5 + 0.5) * 255;
      nd.data[q + 3] = 255;
    }
    rec.nx.putImageData(nd, 0, 0); rec.nTex.needsUpdate = true;
    rec.lastDrawn = rec.level;
  },

  /* 命中：记录扩散原点，伤害量决定遮罩等级目标 */
  hit: function (actor, z, wp, dmg) {
    if (!wp || !z || !z.mesh) return;
    var rec = V25.ensure(actor, z);
    if (!rec) return;
    z.mesh.updateWorldMatrix(true, false);
    var lp = z.mesh.worldToLocal(wp.clone());
    var bb = z.mesh.geometry.boundingBox;
    if (!bb) { z.mesh.geometry.computeBoundingBox(); bb = z.mesh.geometry.boundingBox; }
    var bw = Math.max(0.001, bb.max.x - bb.min.x), bh = Math.max(0.001, bb.max.y - bb.min.y);
    rec.u = clamp((lp.x - bb.min.x) / bw, 0.05, 0.95);
    rec.v = clamp((lp.y - bb.min.y) / bh, 0.05, 0.95);
    var L = dmg < 5 ? 0 : (dmg < 9 ? 1 : (dmg < 13 ? 2 : 3));
    V25.paint(rec, rec.u, rec.v, Math.min(2, L));
    rec.target = Math.max(rec.target, L);
    rec.lastHit = V25.now;
    rec.active = true;
  },

  /* 每帧：生长插值 + 脱伤后的水修复衰减（保留旧痕） */
  update: function (dt, time) {
    V25.now = time;
    var budget = V25.redrawBudget;
    for (var i = 0; i < V25.zones.length; i++) {
      var rec = V25.zones[i];
      if (!rec.active) continue;
      var prev = rec.level;
      if (rec.level < rec.target) {
        rec.level = Math.min(rec.target, rec.level + dt * V25.GROW_SPEED);
      } else if (time - rec.lastHit > V25.REPAIR_DELAY && rec.target > V25.OLD_SCARS) {
        rec.target = Math.max(V25.OLD_SCARS, rec.target - dt * V25.REPAIR_SPEED);
        rec.level = Math.max(rec.target, rec.level - dt * V25.REPAIR_SPEED);
        /* 水修补：裂缝内预留的水光通道随修复推进更亮（整体粗糙度缓降） */
        if (rec.zone.mat && rec.zone.mat.__v25Rough0 !== undefined) {
          var rk = Math.max(0, Math.min(1, (time - rec.lastHit - V25.REPAIR_DELAY) / 4));
          rec.zone.mat.roughness = Math.max(0.08, rec.zone.mat.__v25Rough0 - rk * 0.14);
        }
      }
      if (Math.abs(rec.level - rec.lastDrawn) > 0.02 && budget > 0) {
        V25.recompose(rec); budget--;
      }
    }
  },

  /* 复活/换壳清零：把遮罩等级压回 0，几何裂痕由原 clearCracks 处理 */
  clear: function (actor) {
    if (!actor || !actor.zones) return;
    for (var i = 0; i < actor.zones.length; i++) {
      var rec = actor.zones[i].__v25;
      if (!rec) continue;
      rec.level = 0; rec.target = 0; rec.lastDrawn = -1; rec.marks = 0;
      rec.active = true;
      V25.recompose(rec);
    }
  },

  /* 真浏览器自测：造一个临时部件跑完整贴图链路，返回法线图非中性像素数。
     沙箱里的 canvas 是 mock（getImageData 全 0），像素级验证只能用真浏览器钩子。 */
  selftest: function () {
    try {
      var fake = {
        mesh: { geometry: { boundingBox: null }, material: CMAT.pShell.clone(),
                updateWorldMatrix: function () {}, localToWorld: function (v) { return v; } },
        mat: CMAT.pShell.clone()
      };
      var r = V25.ensure(null, fake);
      if (!r) return { ok: false, reason: 'ensure failed' };
      V25.paint(r, 0.5, 0.5, 2);
      r.level = 2.4; V25.recompose(r);
      var nd = r.nx.getImageData(0, 0, V25.N, V25.N).data;
      var non = 0;
      for (var i = 0; i < nd.length; i += 4) if (Math.abs(nd[i] - 128) > 3) non++;
      return { ok: non > 50, normalNonNeutral: non, marks: r.marks, level: r.level,
               hasNormalMap: !!fake.mat.normalMap, hasRoughMap: !!fake.mat.roughnessMap };
    } catch (e) { return { ok: false, reason: String(e && e.message || e) }; }
  },

  /* 预留高级几何破碎扩展：当前不启用（优先遮罩渐变，低压力）。
     若后续要真碎块：在这里按 rec.level>=2 的 zone 生成 deform 后的碎片网格。 */
  geometryBurst: function (actor, z) { /* extension point */ }
};
/* V25_MODULE_END */

/* v25a：命中同时驱动部件自己的裂纹高度图/法线——几何凹槽仍在，贴图负责凹凸光影与主次层级 */
