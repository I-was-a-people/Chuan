/* ====================================================================
   战斗：碎块（中心身体 / 头部 -> 十几块近似凸多边形）
   文件：js/78-combat-pieces.js    载入顺序：14 / 35
   说明：把「中心身体」和「头部」这两个部件切成十几块碎块，常驻显示，
         外观与整块建模完全一致（因为碎块顶点就是原网格的顶点，一块没挪）。
         死亡时由 PIECE.detach() 让碎块脱离：受重力、各自落地、一段时间后沉入地下。
         脱离以后的演出都在 detach / update 里，以后要改只改这两处。

   为什么不用旧方案：
     V26（98-combat-v27.js）是 3×3×2 的规则格栅，切面是笔直的方格，
     只覆盖玩家与人马座；这套 Voronoi 切法对任意几何（球壳、八面体、棱柱）
     都能保形，且不依赖裂纹数据。所以 V26 默认让位（PIECE.v26 = false）。
   ==================================================================== */
'use strict';

/* 旧死亡碎屑开关：碎块系统接管头 / 中心身体之后，原来那套「克隆板片 + 克隆碎屑」
   就是多余的（地上会多出一堆和原建模同形状的东西）。现在默认全关，
   死亡时只剩 PIECE 自己的真实碎块。想看回旧演出改成 true 即可。 */
var DEATH_FX = {
  shards: false,   // spawnShards：落地后被水慢慢吸走的那批克隆碎屑（死亡 30 块 / 核心碎裂 14 块）
  plates: false    // spawnVideoPlates：46~58 片方块板片 + 方块头 + 核心方块
};

var PIECE = {
  /* ---------------- 总开关 ---------------- */
  enabled: true,        // 碎块系统总开关
  crackVisuals: false,  // 受击裂纹（几何裂纹 / 裂纹贴图 / 石膏飞屑）默认关闭
  v26: false,           // 旧格栅碎裂系统：默认让位给本文件

  /* ---------------- 手感参数 ---------------- */
  CHEST_N: 14,          // 中心身体切几块
  HEAD_N: 12,           // 头部切几块
  GRAVITY: 26,          // 碎块下落重力
  SINK_DELAY: 5.0,      // 落地后多久开始沉入地下（原来 3 秒，太赶，来不及看清）
  SINK_SPEED: 0.30,     // 下沉速度（米/秒）
  LAND_LIFT: 4.2,       // 草区落点抬高：草高 4~11，块落在草根等于直接被埋掉，看不见
  collideAttached: true, // 掉下来的块要不要和还挂在身上的块顶开

  /* ---------------- 耐久：角色没有血条，命全在碎块上 ----------------
     每一块碎块各自有耐久，被砍就掉；耐久到 0 这块就碎掉、从身上缺口、落地。
     头部任意一块碎掉 = 立刻死亡；中心身体的碎块碎掉超过 ratio 也死。
     不同角色伤害量级差太多（玩家一刀 3~10，首领一刀 1~2），
     所以伤害先按受击方的 ref 折算成「标准击」，耐久也按标准击算。 */
  dura: {
    on: true,
    ref: { player: 6.5, enemy: 1.05, dummy: 6.5 },  // 参考伤害：把实际伤害折算成标准击
    chest: 3.0,       // 中心身体每块耐久（标准击）
    head: 6.0,        // 头部每块耐久（碎一块就死，所以更硬）
    conduct: 0.4,     // 身体碎块把 40% 伤害传导给相邻碎块（四舍五入，取整为 0 就不传）
    splash: 0,        // 旧版「碎块碎掉时相邻溅射」已并入 conduct，默认关
    /* 头被命中时的「祸及躯干」：只对开了 actor.headSplash 的角色生效（目前是开局的人马座）。
       它的头比身体小得多、很难打中，所以打中一次要顺手随机削几块身体碎块，
       不然玩家会觉得「明明砍到脑袋，血都没掉」。 */
    headSplash: { on: true, count: 2, ratio: 0.4 },
    /* 开了 headSplash 的角色（人马座）头部比身体高得多、也小得多：
       命中点落在头顶那一段时离最近的身体碎块接近 3.4，正好卡在 reach 外面，
       于是「明明砍到脑袋却一点反应没有」。给这类角色放宽命中距离。 */
    headReach: 4.4,
    ratio: 1 / 3,     // 身体碎块碎掉超过这个比例就死
    reach: 3.2        // 命中点离最近的块超过这么远就不算打到块
  },

  /* ---------------- 运行时 ---------------- */
  bodies: [],           // 每个角色一条：{actor, parts:[{kind,src,holder,pieces,links}], detached}
  falling: [],          // 已脱离、正在下落的碎块
  holderOf: {},         // 原部件 mesh.uuid -> 碎块持有组（供砍落部件时同步隐藏）
  seedSeq: 1,           // 切分种子自增，保证每次切法一致可复现
  _solidPool: [],       // 复用的「挂在身上的碎块」缓冲，避免每帧 new

  /* ==================================================================
     一、几何切分：把一块网格切成 N 块「近似凸多边形」的封闭壳块
     ================================================================== */

  /* 可复现随机数（mulberry32），同一个种子切出来的块永远一样 */
  _rng: function (seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  /* 读网格：顶点按位置去重（相邻面共用同一个点，便于认出「内部边」），
     法线按三角形角点各自保存——球壳是逐面法线，去重会切坏光影。 */
  readTris: function (geo) {
    var pos = geo.attributes.position, nrm = geo.attributes.normal, idx = geo.index;
    var total = idx ? idx.count : pos.count;
    var verts = [], vmap = {}, tris = [];
    function key(x, y, z) {
      return Math.round(x * 1e4) + '|' + Math.round(y * 1e4) + '|' + Math.round(z * 1e4);
    }
    function vid(i) {
      var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = key(x, y, z), id = vmap[k];
      if (id === undefined) { id = verts.length; verts.push(new T.Vector3(x, y, z)); vmap[k] = id; }
      return id;
    }
    function vn(i) {
      if (!nrm) return new T.Vector3(0, 1, 0);
      return new T.Vector3(nrm.getX(i), nrm.getY(i), nrm.getZ(i)).normalize();
    }
    for (var t = 0; t + 2 < total; t += 3) {
      var i0 = idx ? idx.getX(t) : t,
          i1 = idx ? idx.getX(t + 1) : t + 1,
          i2 = idx ? idx.getX(t + 2) : t + 2;
      var a = vid(i0), b = vid(i1), c = vid(i2);
      if (a === b || b === c || a === c) continue;      // 退化三角形直接丢
      tris.push({ v: [a, b, c], n: [vn(i0), vn(i1), vn(i2)] });
    }
    return { verts: verts, tris: tris };
  },

  /* 三角形细分：只把面拆细，顶点位置全部落在原面上，外形一点不变。
     八面体只有 8 个三角形，不细分就切不出 14 块。 */
  subdivide: function (mesh) {
    var verts = mesh.verts, tris = mesh.tris, mids = {}, out = [];
    function mid(a, b) {
      var k = Math.min(a, b) + '_' + Math.max(a, b), id = mids[k];
      if (id === undefined) {
        id = verts.length;
        verts.push(verts[a].clone().add(verts[b]).multiplyScalar(0.5));
        mids[k] = id;
      }
      return id;
    }
    for (var i = 0; i < tris.length; i++) {
      var tr = tris[i], a = tr.v[0], b = tr.v[1], c = tr.v[2],
          na = tr.n[0], nb = tr.n[1], nc = tr.n[2];
      var ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      var nab = na.clone().add(nb).normalize(),
          nbc = nb.clone().add(nc).normalize(),
          nca = nc.clone().add(na).normalize();
      out.push({ v: [a, ab, ca], n: [na, nab, nca] });
      out.push({ v: [ab, b, bc], n: [nab, nb, nbc] });
      out.push({ v: [ca, bc, c], n: [nca, nbc, nc] });
      out.push({ v: [ab, bc, ca], n: [nab, nbc, nca] });
    }
    mesh.tris = out;
  },

  /* 选种子点：第一个随机挑，之后每次挑「离已有点最远」的三角形。
     这样切出来的块大小接近，不会出现一块占半个身子、另一块只有指甲盖。 */
  pickSeeds: function (cents, k, rnd) {
    var seeds = [], i;
    var first = Math.floor(rnd() * cents.length) % cents.length;
    seeds.push(cents[first].clone());
    var dmin = [];
    for (i = 0; i < cents.length; i++) dmin.push(cents[i].distanceToSquared(seeds[0]));
    while (seeds.length < k) {
      var best = -1, bd = -1;
      for (i = 0; i < cents.length; i++) if (dmin[i] > bd) { bd = dmin[i]; best = i; }
      if (best < 0) break;
      seeds.push(cents[best].clone());
      for (i = 0; i < cents.length; i++) {
        var d = cents[i].distanceToSquared(cents[best]);
        if (d < dmin[i]) dmin[i] = d;
      }
    }
    return seeds;
  },

  /* 把一批三角形做成一块几何：外表面照抄原网格，边界边朝「体内一点」收成锥面，
     于是每块都是封闭的厚块（从哪儿看都没有破洞）。 */
  buildChunk: function (mesh, list, bodyCenter) {
    var i, j, pos = [], nor = [], edgeCnt = {}, edgeDir = {};
    var ctr = new T.Vector3();
    for (i = 0; i < list.length; i++) {
      var tr = mesh.tris[list[i]];
      var A = mesh.verts[tr.v[0]], B = mesh.verts[tr.v[1]], C = mesh.verts[tr.v[2]];
      ctr.x += (A.x + B.x + C.x) / 3;
      ctr.y += (A.y + B.y + C.y) / 3;
      ctr.z += (A.z + B.z + C.z) / 3;
      for (j = 0; j < 3; j++) {
        var a = tr.v[j], b = tr.v[(j + 1) % 3];
        var k = Math.min(a, b) + '_' + Math.max(a, b);
        edgeCnt[k] = (edgeCnt[k] || 0) + 1;
        if (!edgeDir[k]) edgeDir[k] = [a, b];       // 记下真实走向，锥面朝向才对
      }
    }
    ctr.multiplyScalar(1 / list.length);
    var ic = ctr.clone().lerp(bodyCenter, 0.55);    // 往体内收缩 -> 块有厚度

    /* 外表面：逐三角形照抄顶点与法线 */
    for (i = 0; i < list.length; i++) {
      var t2 = mesh.tris[list[i]];
      for (j = 0; j < 3; j++) {
        var P = mesh.verts[t2.v[j]], N = t2.n[j];
        pos.push(P.x - ctr.x, P.y - ctr.y, P.z - ctr.z);
        nor.push(N.x, N.y, N.z);
      }
    }
    /* 侧壁：只出现在「本块独有的边」上，也就是块与块之间的切面。
       顺便把这些「切面边」记下来 —— 两块共用同一条切面边就是相邻，
       相邻关系在 linkChunks 里预处理，后面做分离 / 裂缝 / 受力传递直接用。 */
    var r2 = 0, seam = [];
    for (var key in edgeCnt) {
      if (!edgeCnt.hasOwnProperty(key) || edgeCnt[key] !== 1) continue;
      var d = edgeDir[key], P0 = mesh.verts[d[0]], P1 = mesh.verts[d[1]];
      var ux = P1.x - P0.x, uy = P1.y - P0.y, uz = P1.z - P0.z,
          vx = ic.x - P0.x, vy = ic.y - P0.y, vz = ic.z - P0.z;
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      var L = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= L; ny /= L; nz /= L;
      pos.push(P0.x - ctr.x, P0.y - ctr.y, P0.z - ctr.z,
               P1.x - ctr.x, P1.y - ctr.y, P1.z - ctr.z,
               ic.x - ctr.x, ic.y - ctr.y, ic.z - ctr.z);
      for (j = 0; j < 3; j++) nor.push(nx, ny, nz);
      /* 接缝线段（源网格局部坐标，块与块完全共用同一份坐标，接缝严丝合缝） */
      seam.push({ k: key, x0: P0.x, y0: P0.y, z0: P0.z, x1: P1.x, y1: P1.y, z1: P1.z });
    }
    /* 只用本块自己的顶点算尺寸：外接半径用于飞行，平均半径用于贴地 */
    var dSum = 0, dN = 0;
    for (i = 0; i < list.length; i++) {
      var tt = mesh.tris[list[i]];
      for (j = 0; j < 3; j++) {
        var dd2 = mesh.verts[tt.v[j]].distanceTo(ctr);
        if (dd2 > r2) r2 = dd2;
        dSum += dd2; dN++;
      }
    }
    var rMean = dN ? dSum / dN : 0.2;
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    geo.computeBoundingSphere();
    return { geo: geo, ctr: ctr, r: Math.max(0.12, r2), rest: Math.max(0.05, rMean * 0.62),
             seam: seam };
  },

  /* 预处理碎块之间的相邻关系：两块共用同一条「切面边」就是相邻。
     产出 [{a, b, edges, pts}]：
       a / b  碎块下标      edges  共用切面边的条数（接缝越长越大）
       pts    接缝线段坐标，源网格局部坐标，按 [x0,y0,z0,x1,y1,z1, …] 平铺。
     接缝两端坐标就是原网格顶点，所以两块拼起来的这条缝严丝合缝，
     以后要做「裂缝从这条缝张开、张力沿邻居传递」直接取 pts / neighbors 即可。 */
  linkChunks: function (chunks) {
    var byKey = {}, links = [], seen = {}, i, j;
    for (i = 0; i < chunks.length; i++) {
      var seam = chunks[i].seam || [];
      for (j = 0; j < seam.length; j++) {
        var s = seam[j], rec = byKey[s.k];
        if (!rec) { byKey[s.k] = { owner: i, s: s }; continue; }
        if (rec.owner === i) continue;
        var a = Math.min(rec.owner, i), b = Math.max(rec.owner, i);
        var id = a + '-' + b, lk = seen[id];
        if (!lk) { lk = seen[id] = { a: a, b: b, edges: 0, pts: [] }; links.push(lk); }
        lk.edges++;
        lk.pts.push(rec.s.x0, rec.s.y0, rec.s.z0, rec.s.x1, rec.s.y1, rec.s.z1);
      }
    }
    return links;
  },

  /* 切一块网格 -> 一组 {geo, ctr, r} */
  split: function (src, count, seed) {
    var mesh = PIECE.readTris(src.geometry);
    if (!mesh.tris.length) return [];
    /* 三角形太少就先细分（只拆面，外形不变），够切了才停 */
    var guard = 0;
    while (mesh.tris.length < count * 6 && guard < 4) { PIECE.subdivide(mesh); guard++; }

    var cents = [], i;
    for (i = 0; i < mesh.tris.length; i++) {
      var tr = mesh.tris[i],
          A = mesh.verts[tr.v[0]], B = mesh.verts[tr.v[1]], C = mesh.verts[tr.v[2]];
      cents.push(new T.Vector3((A.x + B.x + C.x) / 3, (A.y + B.y + C.y) / 3, (A.z + B.z + C.z) / 3));
    }
    var seeds = PIECE.pickSeeds(cents, Math.min(count, cents.length), PIECE._rng(seed));
    var groups = [];
    for (i = 0; i < seeds.length; i++) groups.push([]);
    for (i = 0; i < cents.length; i++) {
      var bi = 0, bd = 1e18;
      for (var s = 0; s < seeds.length; s++) {
        var dd = cents[i].distanceToSquared(seeds[s]);
        if (dd < bd) { bd = dd; bi = s; }
      }
      groups[bi].push(i);
    }
    src.geometry.computeBoundingBox();
    var bodyCenter = new T.Vector3();
    src.geometry.boundingBox.getCenter(bodyCenter);

    var out = [];
    for (var g = 0; g < groups.length; g++) {
      if (!groups[g].length) continue;
      out.push(PIECE.buildChunk(mesh, groups[g], bodyCenter));
    }
    return out;
  },

  /* ==================================================================
     二、装配：给一个角色把「中心身体 + 头部」换成碎块
     ================================================================== */

  build: function (actor) {
    if (!PIECE.enabled || !actor || !actor.shell) return null;
    var shell = actor.shell, i, j;

    /* 克隆出来的副本会带着原件的碎块组：先清掉，避免出现双份身子 */
    for (i = shell.children.length - 1; i >= 0; i--) {
      var ch = shell.children[i];
      if (ch.userData && ch.userData.pieceHolder) shell.remove(ch);
    }

    var body = { actor: actor, parts: [], detached: false };
    var kids = shell.children.slice();
    for (j = 0; j < kids.length; j++) {
      var m = kids[j];
      if (!m.isMesh || !m.userData || !m.userData.piece) continue;
      var kind = m.userData.piece;
      var n = kind === 'head' ? PIECE.HEAD_N : PIECE.CHEST_N;
      var chunks = PIECE.split(m, n, PIECE.seedSeq++ * 7919 + 13);
      if (!chunks.length) continue;

      /* 持有组：站在原部件的位姿上，原件动它就动 */
      var holder = new T.Group();
      holder.name = 'pieceHolder_' + kind;
      holder.userData.pieceHolder = true;
      holder.position.copy(m.position);
      holder.quaternion.copy(m.quaternion);
      holder.scale.copy(m.scale);

      var pieces = [];
      for (var k = 0; k < chunks.length; k++) {
        var pm = new T.Mesh(chunks[k].geo, m.material);   // 材质共用：颜色质感与原件一模一样
        pm.position.copy(chunks[k].ctr);
        pm.userData.pieceOf = kind;
        holder.add(pm);
        pieces.push({ mesh: pm, r: chunks[k].r, rest: chunks[k].rest,
                      idx: k, neighbors: [] });
      }
      /* 相邻关系预处理：链接表 + 每块自己的邻居下标（以后做裂缝/受力传递直接取用） */
      var links = PIECE.linkChunks(chunks);
      for (var li = 0; li < links.length; li++) {
        pieces[links[li].a].neighbors.push(links[li].b);
        pieces[links[li].b].neighbors.push(links[li].a);
      }
      shell.add(holder);
      m.visible = false;                                  // 原建模保留、只是不显示
      PIECE.holderOf[m.uuid] = holder;
      body.parts.push({ kind: kind, src: m, holder: holder, pieces: pieces, links: links });
    }
    if (body.parts.length) { PIECE.initHP(body); PIECE.bodies.push(body); }
    return body;
  },

  bodyOf: function (actor) {
    for (var i = 0; i < PIECE.bodies.length; i++)
      if (PIECE.bodies[i].actor === actor) return PIECE.bodies[i];
    return null;
  },

  /* ==================================================================
     三、每帧：常驻跟随 + 脱离后的重力/落地/下沉
     ================================================================== */

  update: function (dt) {
    var i, j, b, p;

    /* 1) 常驻状态：碎块跟着原部件走，外观和整块建模完全一样 */
    for (i = 0; i < PIECE.bodies.length; i++) {
      b = PIECE.bodies[i];
      if (b.detached) continue;
      for (j = 0; j < b.parts.length; j++) {
        p = b.parts[j];
        if (p.holder.parent !== p.src.parent) continue;
        p.holder.position.copy(p.src.position);
        p.holder.quaternion.copy(p.src.quaternion);
        p.holder.scale.copy(p.src.scale);
      }
    }

    if (!PIECE.falling.length) return;

    /* 2) 已经掉下来的块 vs 仍然挂在身体上的块：互相顶开。
       现在大多看不出来（脱离时整副身体一起掉），等以后做「先崩一块再逐块解体」
       或两个角色的碎块互相砸到时就会体现出来。 */
    var solids = PIECE.collideAttached ? PIECE.collectSolid() : null;

    /* 3) 脱离后的碎块：受重力 -> 各自落地 -> 一段时间后沉入地下 */
    for (i = PIECE.falling.length - 1; i >= 0; i--) {
      var f = PIECE.falling[i];
      f.t += dt;

      if (f.state === 'sink') {
        /* 缩放下限 0.8（原来 0.55 会缩成一小撮），并且按初始缩放等比缩，
           不要用 setScalar 把非均匀缩放拉平（块会突然变形） */
        if (!f.baseScale) f.baseScale = f.mesh.scale.clone();
        f.mesh.position.y -= PIECE.SINK_SPEED * dt;
        var kk = Math.max(0.8, 1 - (f.t - (f.sinkT || f.t)) * 0.16);
        f.mesh.scale.copy(f.baseScale).multiplyScalar(kk);
        if (f.mesh.position.y < f.groundY - (f.lift || 0) - 1.2) {
          if (f.mesh.parent) f.mesh.parent.remove(f.mesh);
          PIECE.falling.splice(i, 1);
        }
        continue;
      }

      if (!f.landed) {
        f.vel.y -= PIECE.GRAVITY * dt;
        f.mesh.position.addScaledVector(f.vel, dt);
        f.mesh.rotation.x += f.spin.x * dt;
        f.mesh.rotation.y += f.spin.y * dt;
        f.mesh.rotation.z += f.spin.z * dt;
        if (solids) PIECE.pushOutOfSolid(f, solids);
        /* 草区落点抬高：草高 4~11，块按地形高度落地等于埋进草丛根部，
           从任何机位都看不见。按草区密度抬高，块就落在草叶上半段。 */
        if (f.lift === undefined)
          f.lift = (PIECE.LAND_LIFT || 0) * (typeof grassRegion === 'function' ? grassRegion(f.mesh.position.x, f.mesh.position.z) : 0);
        var gy = groundAt(f.mesh.position.x, f.mesh.position.z) + f.rest + f.lift;
        f.groundY = gy;
        if (f.mesh.position.y <= gy) {
          f.mesh.position.y = gy;
          if (Math.abs(f.vel.y) > 2.2 && f.bounce < 2) {
            f.vel.y *= -0.32; f.vel.x *= 0.60; f.vel.z *= 0.60;
            f.spin.multiplyScalar(0.6); f.bounce++;
          } else {
            f.vel.set(0, 0, 0);
            f.landed = true; f.restT = f.t;
          }
        }
      } else {
        f.restT += dt;
        if (f.restT > PIECE.SINK_DELAY) { f.state = 'sink'; f.sinkT = f.t; }
      }
    }
  },

  /* 收集「还挂在身上」的碎块世界坐标（球近似）：位置 + 半径。
     已经整副脱离的身体不算，隐藏掉的持有组也不算。 */
  collectSolid: function () {
    var out = PIECE._solidPool, n = 0, i, j, k;
    for (i = 0; i < PIECE.bodies.length; i++) {
      var b = PIECE.bodies[i];
      if (b.detached) continue;
      for (j = 0; j < b.parts.length; j++) {
        var part = b.parts[j];
        if (!part.holder.visible || part.holder.parent !== part.src.parent) continue;
        part.holder.updateWorldMatrix(true, false);
        var hm = part.holder.matrixWorld.elements;
        for (k = 0; k < part.pieces.length; k++) {
          var pc = part.pieces[k], lp = pc.mesh.position;
          if (pc.broken) continue;                 /* 碎掉的块已经不挡路 */
          var o = out[n] || (out[n] = { x: 0, y: 0, z: 0, r: 0 });
          /* 用持有组的世界矩阵换算块心，避免依赖子节点上一帧的 matrixWorld */
          o.x = hm[0] * lp.x + hm[4] * lp.y + hm[8] * lp.z + hm[12];
          o.y = hm[1] * lp.x + hm[5] * lp.y + hm[9] * lp.z + hm[13];
          o.z = hm[2] * lp.x + hm[6] * lp.y + hm[10] * lp.z + hm[14];
          o.r = pc.rest;
          n++;
        }
      }
    }
    out.length = n;
    PIECE.debugSolids = n;
    return out;
  },

  /* 球-球分离：掉下来的块被顶出去，速度沿法线反射一点再衰减。
     挂着的身体视为不动的一方（将来要给身体反向受力，在这里加质量比即可）。 */
  pushOutOfSolid: function (f, solids) {
    var p = f.mesh.position;
    for (var i = 0; i < solids.length; i++) {
      var s = solids[i], dx = p.x - s.x, dy = p.y - s.y, dz = p.z - s.z;
      var rr = f.rest + s.r;
      var d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= rr * rr || d2 < 1e-8) continue;
      var d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, pen = rr - d;
      p.x += nx * pen; p.y += ny * pen; p.z += nz * pen;
      PIECE.debugPushes = (PIECE.debugPushes || 0) + 1;
      var vn = f.vel.x * nx + f.vel.y * ny + f.vel.z * nz;
      if (vn < 0) {                       /* 迎面撞上才反弹，不然会被卡住 */
        var k = 1.45 * vn;
        f.vel.x -= k * nx; f.vel.y -= k * ny; f.vel.z -= k * nz;
        f.spin.multiplyScalar(0.85);
      }
    }
  },

  /* ==================================================================
     三·五、耐久：没有血条，每一块碎块各自抗打
     ================================================================== */

  /* 建完碎块就发耐久：头块更硬，胸块薄一些 */
  initHP: function (body) {
    var cfg = PIECE.dura;
    for (var i = 0; i < body.parts.length; i++) {
      var part = body.parts[i];
      part.total = part.pieces.length;
      part.broken = 0;
      var hp = part.kind === 'head' ? cfg.head : cfg.chest;
      for (var j = 0; j < part.pieces.length; j++) {
        var pc = part.pieces[j];
        pc.hpMax = hp; pc.hp = hp; pc.broken = false;
        pc.mesh.visible = true;
      }
    }
  },

  /* 离命中点最近、还完好的一块（按球心距离减去半径的一半算） */
  nearestPiece: function (b, wp) {
    var best = null, bd = 1e9;
    for (var i = 0; i < b.parts.length; i++) {
      var part = b.parts[i];
      if (!part.holder.visible || part.holder.parent !== part.src.parent) continue;
      part.holder.updateWorldMatrix(true, false);
      var e = part.holder.matrixWorld.elements;
      for (var j = 0; j < part.pieces.length; j++) {
        var pc = part.pieces[j];
        if (pc.broken || !pc.mesh.visible) continue;
        var lp = pc.mesh.position;
        var wx = e[0] * lp.x + e[4] * lp.y + e[8] * lp.z + e[12],
            wy = e[1] * lp.x + e[5] * lp.y + e[9] * lp.z + e[13],
            wz = e[2] * lp.x + e[6] * lp.y + e[10] * lp.z + e[14];
        var dx = wp.x - wx, dy = wp.y - wy, dz = wp.z - wz;
        var d = Math.sqrt(dx * dx + dy * dy + dz * dz) - (pc.r || 0) * 0.55;
        if (d < bd) { bd = d; best = { part: part, pc: pc, d: d }; }
      }
    }
    return best;
  },

  /* 结算一次伤害：扣最近那块碎块的耐久，扣到 0 就让它碎掉。
     返回 { part, hp, hpMax, broken, dead, style }；dead 由调用方去 shatter。 */
  hurt: function (actor, wp, dmg, attacker, opts) {
    var cfg = PIECE.dura;
    if (!cfg.on || !wp) return null;
    if (!(dmg > 0)) return null;                 /* 0 / NaN / 负伤害直接忽略 */
    var b = PIECE.bodyOf(actor);
    if (!b || b.detached) return null;
    var hit = PIECE.nearestPiece(b, wp);
    var reach = (actor.headSplash && cfg.headReach) ? cfg.headReach : cfg.reach;
    if (!hit || hit.d > reach) return null;

    var ref = (opts && opts.ref) || cfg.ref[(attacker && attacker.side) || 'enemy'] || cfg.ref.player;
    var u = dmg / Math.max(0.2, ref);          /* 折算成标准击 */
    var out = { part: hit.part.kind, hp: hit.pc.hp, hpMax: hit.pc.hpMax,
                u: u, broken: false, dead: false, style: null, head: false, passed: 0, spilled: 0 };

    hit.pc.hp -= u;
    if (hit.pc.hp <= 0) {
      PIECE.breakPiece(actor, hit.part, hit.pc, wp);
      out.broken = true;
      if (!(opts && opts.flat)) PIECE.spill(actor, hit.part, hit.pc, u, 1);
    }
    /* 传导：身体碎块吃到的伤害有 40% 传给相邻块（头部不传）。
       四舍五入成整数，取整为 0 就一下都不传；只传一层，不再往外扩散。
       一次挥击会在 checkDeath 里结算一次主体伤害，chopPart 那一刀算「附带」，
       用 flat 标住不再传导，否则一刀会传导两三次，一块钱打三份工。 */
    if (hit.part.kind !== 'head' && !(opts && opts.flat))
      out.passed = PIECE.conduct(actor, hit.part, hit.pc, u, opts);
    /* 打中头 = 祸及躯干：随机挑几块身体碎块一起受伤（只给开了 headSplash 的角色） */
    if (hit.part.kind === 'head' && actor.headSplash && !(opts && opts.flat))
      out.spilled = PIECE.splashBody(actor, u);
    out.hp = Math.max(0, hit.pc.hp);

    /* 死亡规则：头部任意一块碎掉就死；身体碎块碎掉超过 1/3 也死 */
    var chest = null, head = null;
    for (var i = 0; i < b.parts.length; i++) {
      if (b.parts[i].kind === 'head') head = b.parts[i];
      else if (b.parts[i].kind === 'chest') chest = b.parts[i];
    }
    if (head && head.broken > 0) { out.dead = true; out.head = true; out.style = 'decapitate'; }
    else if (chest && chest.total && chest.broken > chest.total * cfg.ratio) {
      out.dead = true; out.style = 'bisect';
    }
    return out;
  },

  /* 头被命中时祸及躯干：随机挑 count 块还没碎的身体碎块，各吃 ratio×伤害（四舍五入）。
     挑选是随机、且每块每刀只吃一次（从池子里取走），不会盯着同一块死命打。
     只服务 PIECE.dura.headSplash，并且要角色自己标了 headSplash 才生效。 */
  splashBody: function (actor, u) {
    var cfg = PIECE.dura.headSplash;
    if (!cfg || !cfg.on || !actor.headSplash) return 0;
    var b = PIECE.bodyOf(actor);
    if (!b) return 0;
    var chest = null, i;
    for (i = 0; i < b.parts.length; i++) if (b.parts[i].kind !== 'head') chest = b.parts[i];
    if (!chest) return 0;
    var dmg = Math.round(u * (cfg.ratio || 0));
    if (dmg <= 0) return 0;                       /* 取整为 0 就不造成伤害 */
    var pool = [];
    for (i = 0; i < chest.pieces.length; i++) if (!chest.pieces[i].broken) pool.push(chest.pieces[i]);
    var n = Math.min(cfg.count || 3, pool.length);
    for (var k = 0; k < n; k++) {
      var pc = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      pc.hp -= dmg;
      if (pc.hp <= 0) PIECE.breakPiece(actor, chest, pc, null);
    }
    PIECE.debugSplash = (PIECE.debugSplash || 0) + n;
    return n;
  },

  /* 伤害传导：一块身体碎块挨打，把 40% 的伤害（四舍五入成整数，0 就不传）
     分给与它相邻的碎块。用的是切块时预处理好的 neighbors 关系。
     只传一层：邻居再碎也不再往外传，避免一次命中崩掉半个身子。 */
  conduct: function (actor, part, pc, u, opts) {
    var cfg = PIECE.dura;
    var c = cfg.conduct || 0;
    if (c <= 0 || !pc.neighbors || !pc.neighbors.length) return 0;
    var pass = Math.round(u * c);                 /* 四舍五入 */
    if (pass <= 0) return 0;                      /* 取整为 0：一点伤害都不造成 */
    var n = 0;
    for (var i = 0; i < pc.neighbors.length; i++) {
      var nb = part.pieces[pc.neighbors[i]];
      if (!nb || nb.broken) continue;
      nb.hp -= pass;
      n++;
      if (nb.hp <= 0) PIECE.breakPiece(actor, part, nb, null);
    }
    PIECE.debugConduct = (PIECE.debugConduct || 0) + n;
    return n;
  },

  /* 相邻碎块吃溅射：用预处理好的 neighbors 关系，最多连锁两层，避免一次全崩 */
  spill: function (actor, part, pc, u, depth) {
    if (!(PIECE.dura.splash > 0)) return;         /* 默认已由 conduct 取代 */
    if (!pc.neighbors || !pc.neighbors.length) return;
    for (var i = 0; i < pc.neighbors.length; i++) {
      var nb = part.pieces[pc.neighbors[i]];
      if (!nb || nb.broken) continue;
      nb.hp -= u * PIECE.dura.splash;
      if (nb.hp <= 0 && depth < 3) {
        PIECE.breakPiece(actor, part, nb, null);
        PIECE.spill(actor, part, nb, u * 0.5, depth + 1);
      }
    }
  },

  /* 一块碎块碎掉：隐掉原块（身上留缺口）+ 变成一块独立实体飞出去 */
  breakPiece: function (actor, part, pc, wp) {
    pc.broken = true; pc.hp = 0;
    pc.mesh.visible = false;
    part.broken = (part.broken || 0) + 1;

    var src = pc.mesh;
    src.updateWorldMatrix(true, false);
    var m = new T.Mesh(src.geometry, src.material);
    var q = new T.Quaternion(), sc = new T.Vector3();
    src.matrixWorld.decompose(m.position, q, sc);
    m.quaternion.copy(q); m.scale.copy(sc);
    m.frustumCulled = false;
    scene.add(m);

    actor.root.updateWorldMatrix(true, false);
    var center = actor.root.localToWorld(new T.Vector3(0, part.kind === 'head' ? 9.2 : 6.4, 0));
    var dir = m.position.clone().sub(center);
    if (wp) {
      var push = wp.clone().sub(center);
      dir.lerp(push, 0.45);                     /* 朝受击方向崩，不只是径向 */
      dir.y = Math.max(dir.y, 0.6);
    }
    if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
    dir.normalize();
    var vel = dir.multiplyScalar(2.2 + Math.random() * 2.8);
    vel.y += 2.2 + Math.random() * 2.2;

    PIECE.falling.push({
      mesh: m, actor: actor, vel: vel,
      spin: new T.Vector3(rnd(-5, 5), rnd(-5, 5), rnd(-5, 5)),
      t: 0, restT: 0, bounce: 0, landed: false, state: 'fly',
      r: pc.r, rest: pc.rest, groundY: 0
    });
    PIECE.debugBreaks = (PIECE.debugBreaks || 0) + 1;
  },

  /* 被整片「砍落」的部位如果是中身 / 头：不打掉整块，改成打掉离命中点最近的碎块 */
  chopAt: function (actor, wp) {
    return PIECE.hurt(actor, wp, 1e6, null, { flat: true });   /* 直接击碎一块，不连锁 */
  },

  /* 查询：还能用几块 */
  status: function (actor) {
    var out = { chest: [0, 0], head: [0, 0], min: 1, has: false };
    var b = PIECE.bodyOf(actor);
    if (!b) return out;
    out.has = true;
    for (var i = 0; i < b.parts.length; i++) {
      var part = b.parts[i], total = part.pieces.length;
      var left = total - (part.broken || 0);
      if (part.kind === 'head') out.head = [left, total];
      else out.chest = [left, total];
      for (var j = 0; j < part.pieces.length; j++) {
        var pc = part.pieces[j];
        if (pc.broken) continue;
        var f = pc.hpMax ? pc.hp / pc.hpMax : 1;
        if (f < out.min) out.min = f;
      }
    }
    return out;
  },

  /* 一行文字，HUD 与日志共用 */
  line: function (actor) {
    var s = PIECE.status(actor);
    if (!s.has) return '—';
    var txt = '';
    if (s.chest[1]) txt += '躯干 ' + s.chest[0] + '/' + s.chest[1];
    if (s.head[1]) txt += (txt ? ' · ' : '') + '头 ' + s.head[0] + '/' + s.head[1];
    if (!txt) return '—';
    if (s.min < 0.999) txt += ' · 最脆 ' + Math.round(s.min * 100) + '%';
    return txt;
  },

  /* ==================================================================
     四、死亡：碎块脱离（单独一个方法，以后要换死亡演出只改这里）
     ================================================================== */
  detach: function (actor, style) {
    var b = PIECE.bodyOf(actor);
    if (!b || b.detached) return 0;
    b.detached = true;

    var center = new T.Vector3();
    actor.root.updateWorldMatrix(true, false);
    center.copy(actor.root.localToWorld(new T.Vector3(0, 8, 0)));

    var n = 0, i, j, q = new T.Quaternion(), sc = new T.Vector3();
    for (i = 0; i < b.parts.length; i++) {
      var part = b.parts[i];
      part.holder.visible = false;
      for (j = 0; j < part.pieces.length; j++) {
        var src = part.pieces[j].mesh;
        if (part.pieces[j].broken) continue;      /* 早就碎掉的块不再飞一次 */
        src.updateWorldMatrix(true, false);
        /* 软克隆：新网格共用同一份几何与材质，只拆一个变换出来飞 */
        var m = new T.Mesh(src.geometry, src.material);
        src.matrixWorld.decompose(m.position, q, sc);
        m.quaternion.copy(q);
        m.scale.copy(sc);
        m.frustumCulled = false;
        scene.add(m);

        var dir = m.position.clone().sub(center);
        dir.y = Math.abs(dir.y) * 0.4 + 0.8;
        dir.normalize();
        var vel = dir.multiplyScalar(2.6 + Math.random() * 4.2);
        vel.y += 3.0 + Math.random() * 3.0;
        if (style === 'decapitate' && part.kind === 'head') {
          vel.y += 4.0; vel.multiplyScalar(1.35);       // 斩首：头颅飞得更远
        }
        PIECE.falling.push({
          mesh: m, actor: actor, vel: vel,
          spin: new T.Vector3(rnd(-4.5, 4.5), rnd(-4.5, 4.5), rnd(-4.5, 4.5)),
          t: 0, restT: 0, bounce: 0, landed: false, state: 'fly',
          r: part.pieces[j].r, rest: part.pieces[j].rest, groundY: 0
        });
        n++;
      }
    }
    if (n) logEvent(actor.name + '：中心身体与头部的 ' + n + ' 块碎块脱体，受重力各自散落', 'hi');
    return n;
  },

  /* 复活：碎块回到身上（原件重新隐藏、持有组重新显示），清掉地上的残块 */
  restore: function (actor) {
    var b = PIECE.bodyOf(actor);
    if (!b) return;
    b.detached = false;
    PIECE.initHP(b);                            /* 耐久回满、碎掉的块重新长回来 */
    for (var i = 0; i < b.parts.length; i++) {
      b.parts[i].holder.visible = true;
      b.parts[i].src.visible = false;
    }
    for (var j = PIECE.falling.length - 1; j >= 0; j--) {
      if (PIECE.falling[j].actor !== actor) continue;
      var m = PIECE.falling[j].mesh;
      if (m.parent) m.parent.remove(m);
      PIECE.falling.splice(j, 1);
    }
  },

  /* 部件被整片砍落时，对应的碎块一起消失，不留一个悬空的身子 */
  onChop: function (mesh) {
    var h = mesh && PIECE.holderOf[mesh.uuid];
    if (h) h.visible = false;
  },

  /* 自检：每个角色切成几块、每块各有几个邻居（调试用） */
  stats: function () {
    var out = [];
    for (var i = 0; i < PIECE.bodies.length; i++) {
      var b = PIECE.bodies[i], rec = { name: b.actor && b.actor.name, parts: {} };
      for (var j = 0; j < b.parts.length; j++) {
        var part = b.parts[j];
        var nb = [];
        for (var k = 0; k < part.pieces.length; k++) nb.push(part.pieces[k].neighbors.length);
        rec.parts[part.kind] = part.pieces.length;
        rec[part.kind] = { links: (part.links || []).length, neighbors: nb };
      }
      out.push(rec);
    }
    return out;
  }
};

/* 过滤掉「已被碎块系统接管」的中身 / 头：它们的几何已经由 PIECE 切成十几块，
   再拿整块原件克隆一份碎屑落在地上，看上去就像"原建模没藏住"。
   其余部件（腿 / 肩 / 翼 / 棱环…）照常当碎屑来源。
   （82 的 spawnShards、89 的 spawnVideoPlates 用） */
function dropPieceParts(list) {
  if (!list || !list.length) return list;
  if (typeof PIECE === 'undefined' || !PIECE.holderOf) return list;
  var keep = [];
  for (var i = 0; i < list.length; i++) {
    var m = list[i];
    if (!m || !m.uuid || PIECE.holderOf[m.uuid]) continue;
    keep.push(m);
  }
  return keep.length ? keep : list;   /* 全被接管时留一份兜底，总得有碎屑 */
}
