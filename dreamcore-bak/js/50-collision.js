/* ====================================================================
   地面 / 山 / 树 / 湖 的碰撞查询
   文件：js/50-collision.js    载入顺序：09 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 9 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ======================= 碰撞：地面 / 山 / 树 / 草 / 湖，一律不可穿 ======================= */
function collide(pos) {
  // 地面与山：高度场即碰撞面，山不存在独立网格 -> 绝不会穿山
  var floor = groundAt(pos.x, pos.z) + MIN_EYE;
  if (pos.y < floor) pos.y = floor;

  for (var i = 0; i < allColliders.length; i++) {
    var c = allColliders[i];
    var dx = pos.x - c.x, dz = pos.z - c.z;
    var far = dx > 90 || dx < -90 || dz > 90 || dz < -90;
    // 超大湖半径远大于 90，湖面碰撞不受近距剔除限制；其余碰撞体远处不参与
    if (far && c.type !== 'lake') continue;
    if (c.type === 'meadow') {
      if (dx * dx + dz * dz < c.r * c.r && pos.y < c.y1) pos.y = c.y1;
      continue;
    }
    if (c.type === 'lake') {
      if (lakeNorm(c.L, dx, dz) < 0.94) {
        if (pos.y < c.y + 0.45) pos.y = c.y + 0.45;
      }
      continue;
    }
    if (c.type === 'cyl') {
      if (pos.y < c.y0 - CAM_R || pos.y > c.y1 + CAM_R) continue;
      var rr = c.r + CAM_R;
      var d2 = dx * dx + dz * dz;
      if (d2 < rr * rr) {
        var d = Math.sqrt(d2) || 0.0001;
        pos.x = c.x + dx / d * rr;
        pos.z = c.z + dz / d * rr;
      }
      continue;
    }
    // sphere
    var dy = pos.y - c.y;
    var rs = c.r + CAM_R;
    var dd = dx * dx + dy * dy + dz * dz;
    if (dd < rs * rs) {
      var dl = Math.sqrt(dd) || 0.0001;
      pos.x = c.x + dx / dl * rs;
      pos.y = c.y + dy / dl * rs;
      pos.z = c.z + dz / dl * rs;
    }
  }
  // 推出后重新贴地
  var floor2 = groundAt(pos.x, pos.z) + MIN_EYE;
  if (pos.y < floor2) pos.y = floor2;
  var ceil = groundAt(pos.x, pos.z) + (flyMode ? FLY_CEIL : MAX_EYE);
  if (pos.y > ceil) pos.y = ceil;
}

/* 视线遮挡：从 (ox,oy,oz) 沿单位方向 (ux,uy,uz) 最多走 maxLen，
   返回「视线不被挡住的最远距离」，给第三人称镜头拉近用。
   只认真正会糊住画面的东西：地形（高度场）、圆柱（树干 / 石柱）、球形（山石）。
   湖面、草地不算。地形 8 次采样 + 5 次二分，障碍用解析求交，
   比对着整棵场景做 raycast 便宜几百倍（这个游戏有上千个碰撞体）。 */
function cameraReach(ox, oy, oz, ux, uy, uz, maxLen) {
  var best = maxLen, i, c;

  /* 1) 地形：先粗采样找出第一段被地面切到的区间，再二分细化 */
  var N = 8, prevT = 0, hitT = -1;
  for (i = 1; i <= N; i++) {
    var t = maxLen * i / N;
    if (oy + uy * t < groundAt(ox + ux * t, oz + uz * t) + 0.75) { hitT = t; break; }
    prevT = t;
  }
  if (hitT > 0) {
    var lo = prevT, hi = hitT;
    for (i = 0; i < 5; i++) {
      var mid = (lo + hi) * 0.5;
      if (oy + uy * mid < groundAt(ox + ux * mid, oz + uz * mid) + 0.75) hi = mid; else lo = mid;
    }
    if (lo < best) best = lo;
  }

  /* 2) 立体障碍：解析求交（圆柱按 2D 圆 + 高度区间，球按 3D 球） */
  var a2 = ux * ux + uz * uz, reach = best + 10;
  for (i = 0; i < allColliders.length; i++) {
    c = allColliders[i];
    if (c.type !== 'cyl' && c.type !== 'sphere') continue;      /* 草地 / 湖面不挡视线 */
    var dx = c.x - ox, dz = c.z - oz;
    if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
    var b, cc, disc, tt;
    if (c.type === 'cyl') {
      if (a2 < 1e-6) continue;                                  /* 视线接近垂直，不判 */
      var rr = c.r + CAM_R * 0.6;
      b = 2 * (ux * (ox - c.x) + uz * (oz - c.z));
      cc = (ox - c.x) * (ox - c.x) + (oz - c.z) * (oz - c.z) - rr * rr;
      disc = b * b - 4 * a2 * cc;
      if (disc < 0) continue;
      tt = (-b - Math.sqrt(disc)) / (2 * a2);
      if (tt <= 0.2 || tt >= best) continue;
      var hy = oy + uy * tt;
      if (hy < c.y0 - 0.6 || hy > c.y1 + 0.6) continue;         /* 从树冠上方 / 下方掠过不算挡 */
      best = tt - 0.22;
    } else {
      var rs = c.r + CAM_R * 0.6;
      b = 2 * (ux * (ox - c.x) + uy * (oy - c.y) + uz * (oz - c.z));
      cc = (ox - c.x) * (ox - c.x) + (oy - c.y) * (oy - c.y) + (oz - c.z) * (oz - c.z) - rs * rs;
      disc = b * b - 4 * cc;                                    /* 单位方向 -> a = 1 */
      if (disc < 0) continue;
      tt = (-b - Math.sqrt(disc)) * 0.5;
      if (tt <= 0.2 || tt >= best) continue;
      best = tt - 0.22;
    }
  }
  return best < 0.6 ? 0.6 : best;
}
