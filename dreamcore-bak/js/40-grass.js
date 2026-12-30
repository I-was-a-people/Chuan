/* ====================================================================
   草几何 / 草浪 / 碎块
   文件：js/40-grass.js    载入顺序：07 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 7 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ======================= 草几何：细长方锥 ======================= */
/* 单位高度 1，底边 0.03（极小），上部细长；三节各由平面三角构成；底部节 aPart=0 永不动作 */
var GRASS_BASE = (function () {
  var pos = [], nor = [], col = [], part = [], facet = [];
  /* 纵向细分：仍全是平面三角，但采样点足够多，风弯才连续柔软；底部节依旧 aPart=0 永不动作 */
  var sections = [];
  function addSec(y0, y1, w0, w1, p, cnt) {
    for (var i = 0; i < cnt; i++) {
      var a = i / cnt, b = (i + 1) / cnt;
      sections.push({ y0: lerp(y0, y1, a), y1: lerp(y0, y1, b), w0: lerp(w0, w1, a), w1: lerp(w0, w1, b), p: p });
    }
  }
  addSec(0.00, GRASS_H0, 0.0780, 0.0720, 0, 2);
  addSec(GRASS_H0, GRASS_H1, 0.0720, 0.0430, 1, 2);
  addSec(GRASS_H1, 1.00, 0.0430, 0.0000, 2, 2);
  var corners = [[-0.94, -1.06], [1.08, -0.92], [0.93, 1.07], [-1.05, 0.95]];  // 非对称截面：仍是平面四棱锥，但不再规整
  var base = new T.Color(COL.grass);
  function pushTri(A, B, C, p, f, shade) {
    var ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
    var vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    var l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l;
    var V = [A, B, C];
    for (var i = 0; i < 3; i++) {
      pos.push(V[i][0], V[i][1], V[i][2]);
      nor.push(nx, ny, nz);
      var tint = 0.70 + 0.46 * V[i][1];
      col.push(base.r * shade * tint, base.g * shade * tint, base.b * shade * tint);
      part.push(p); facet.push(f);
    }
  }
  for (var s = 0; s < sections.length; s++) {
    var S = sections[s];
    for (var f = 0; f < 4; f++) {
      var c1 = corners[f], c2 = corners[(f + 1) % 4];
      var A = [c1[0] * S.w0, S.y0, c1[1] * S.w0];
      var B = [c2[0] * S.w0, S.y0, c2[1] * S.w0];
      var C = [c2[0] * S.w1, S.y1, c2[1] * S.w1];
      var D = [c1[0] * S.w1, S.y1, c1[1] * S.w1];
      // 明暗只按面区分、沿高度连续：细分后不会出现一节一节的色带接缝
      var shade = 0.80 + 0.20 * (f / 3);
      pushTri(A, B, C, S.p, f, shade);
      pushTri(A, C, D, S.p, f, shade * 0.94);
    }
  }
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.setAttribute('aPart', new T.Float32BufferAttribute(part, 1));
  g.setAttribute('aFacet', new T.Float32BufferAttribute(facet, 1));
  g.computeBoundingSphere();
  return g;
})();
var SHARD_BASE = new T.BoxGeometry(1, 1, 1);
var RIPPLE_BASE = (function () {
  // 一段细长、轻微折弯的水纹：4 个平面三角组成，不是曲面也不是规则菱形
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([
    -0.55,0,-0.03,  -0.05,0,-0.14,   0.02,0, 0.02,
    -0.55,0,-0.03,   0.02,0, 0.02,  -0.05,0, 0.13,
     0.02,0, 0.02,   0.48,0,-0.10,   0.52,0, 0.02,
     0.02,0, 0.02,   0.52,0, 0.02,   0.45,0, 0.12
  ], 3));
  var nr = [];
  for (var ri = 0; ri < 12; ri++) nr.push(0, 1, 0);
  g.setAttribute('normal', new T.Float32BufferAttribute(nr, 3));
  return g;
})();

var TRUNK_GEOS = [], CROWN_GEOS = [];
for (var gi = 0; gi < 3; gi++) {
  TRUNK_GEOS.push((function () {
    var g = toNon(new T.CylinderGeometry(0.11, 0.23, 1, 5, 1));
    var p = g.attributes.position;
    for (var i = 0; i < p.count; i++) {
      var yy = p.getY(i) + 0.5;
      p.setX(i, p.getX(i) + yy * yy * 0.13);
    }
    g.computeVertexNormals();
    return g;
  })());
  CROWN_GEOS.push(facetedBlob(gi * 3.7 + 1.3, 0.55));
}
var ROCK_GEOS = [];
for (var rk = 0; rk < 3; rk++) ROCK_GEOS.push(facetedBlob(rk * 5.1 + 7.7, 0.72));

/* 建筑几何生成：应用户要求已移除 */

/* ---- 手绘角色几何工具：由顶点 + 三角面直接构造闭合实体 ---- */
function heroPoly(verts, faces) {
  var pos = [], nor = [];
  for (var f = 0; f < faces.length; f++) {
    var a = verts[faces[f][0]], b = verts[faces[f][1]], c = verts[faces[f][2]];
    var ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2];
    var vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
    var nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
    var L = Math.sqrt(nx*nx+ny*ny+nz*nz) || 1; nx/=L; ny/=L; nz/=L;
    pos.push(a[0],a[1],a[2], b[0],b[1],b[2], c[0],c[1],c[2]);
    for (var k = 0; k < 3; k++) nor.push(nx,ny,nz);
  }
  var g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal',   new T.Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  return g;
}
/* 2D 菱形 -> 3D 八面体（上下两个棱锥底对底），有前后厚度，不是圆饼也不是拉长的平面 */
function heroDiamond(w, h, d) {
  var V = [[0,h,0],[0,-h,0],[w,0,0],[0,0,d],[-w,0,0],[0,0,-d]], F = [];
  for (var i = 0; i < 4; i++) {
    var a = 2+i, b = 2+(i+1)%4;
    F.push([0,b,a]);   // 上半锥
    F.push([1,a,b]);   // 下半锥
  }
  return heroPoly(V, F);
}
/* 手绘图里的 V 字折线 -> 有厚度、有前后面的 3D 折带（上/下/前/后/两端都封口） */
function heroChevron(halfW, drop, thick, depth) {
  var ux = [-halfW, 0, halfW], uy = [drop*0.5, -drop*0.5, drop*0.5], V = [], F = [];
  for (var i = 0; i < 3; i++) {
    V.push([ux[i], uy[i],        -depth*0.5]);
    V.push([ux[i], uy[i]-thick, -depth*0.5]);
    V.push([ux[i], uy[i],         depth*0.5]);
    V.push([ux[i], uy[i]-thick,  depth*0.5]);
  }
  function quad(a,b,c,d){ F.push([a,b,c],[a,c,d]); }
  for (var s = 0; s < 2; s++) {
    var A = 4*s, B = 4*(s+1);
    quad(A+0,B+0,B+1,A+1);
    quad(A+2,A+3,B+3,B+2);
    quad(A+0,A+2,B+2,B+0);
    quad(A+1,B+1,B+3,A+3);
  }
  quad(0,1,3,2);
  quad(8,10,11,9);
  return heroPoly(V, F);
}
/* 下身末端的尖点：四棱锥 */
function heroSpike(r, h) {
  var V = [[-r,0,-r],[r,0,-r],[r,0,r],[-r,0,r],[0,h,0]];
  var F = [[4,1,0],[4,2,1],[4,3,2],[4,0,3],[0,1,2],[0,2,3]];
  return heroPoly(V, F);
}
/* 头 = 一颗球，球体正面挖掉一块圆形，里面是真空腔，腔里浮着小球。
   不是甜甜圈（TorusGeometry），也不是实心球贴圆片：
   外层球面 + 内层球面 + 洞口一圈洞壁，三者缝成一个有真实厚度、闭合的 3D 壳体。
   洞口朝角色正面 -Z；从侧面看仍是完整球形轮廓。 */
function heroRingHead(R, holeRatio) {
  var hole = R * holeRatio;
  var ri = R * 0.68;                                  // 内腔半径 -> 壳厚 0.32R
  var alpha = Math.asin(clamp(hole / R, 0.12, 0.86)); // 洞口半张角
  var NU = 26, NV = 15;
  var V = [], F = [];
  function sph(r, th, ph) {                          // 极轴 +Y，之后再整体转向 -Z
    return [r * Math.sin(th) * Math.cos(ph), r * Math.cos(th), r * Math.sin(th) * Math.sin(ph)];
  }
  var base = [0, 0];
  for (var layer = 0; layer < 2; layer++) {
    base[layer] = V.length;
    var r = layer === 0 ? R : ri;
    for (var i = 0; i <= NV; i++) {
      var th = alpha + (Math.PI - alpha) * i / NV;
      for (var j = 0; j <= NU; j++) V.push(sph(r, th, Math.PI * 2 * j / NU));
    }
  }
  var row = NU + 1;
  for (var L2 = 0; L2 < 2; L2++) {
    var b = base[L2];
    for (var i2 = 0; i2 < NV; i2++) {
      for (var j2 = 0; j2 < NU; j2++) {
        var a = b + i2 * row + j2, c = a + 1, d = a + row, e = d + 1;
        if (L2 === 0) { F.push([a, c, e], [a, e, d]); }       // 外球面朝外
        else          { F.push([a, e, c], [a, d, e]); }       // 内球面朝内
      }
    }
  }
  /* 洞口环：外缘缝内缘，让壳体闭合 */
  for (var q = 0; q < NU; q++) {
    var o0 = base[0] + q, o1 = o0 + 1, n0 = base[1] + q, n1 = n0 + 1;
    F.push([o0, n0, n1], [o0, n1, o1]);
  }
  var g = heroPoly(V, F);
  g.rotateX(-Math.PI / 2);        // +Y 极轴转到 -Z：洞口朝角色正面
  g.userData.holeSphere = true;
  g.userData.holeRadius = hole;
  g.userData.outerR = R;
  g.userData.innerR = ri;
  return g;
}
/* 3D 细棱杆：给菱形胸甲补上手绘图里的内部三角折线，前后各一组，都有厚度 */
function heroRod(ax, ay, az, bx, by, bz, r) {
  var a = new T.Vector3(ax, ay, az), b = new T.Vector3(bx, by, bz);
  var d = new T.Vector3().subVectors(b, a), len = d.length() || 0.0001;
  var g = new T.CylinderGeometry(r, r, len, 4, 1);
  var m = new T.Matrix4().compose(
    new T.Vector3((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5),
    new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()),
    new T.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}
/* 有曲度的 V 形折带：手绘图「第一节身体」，中段是弧线不是硬折角，且是真 3D 封闭带 */
function heroCurveV(halfW, drop, thick, depth, n) {
  var V = [], F = [];
  for (var i = 0; i <= n; i++) {
    var t = -1 + 2 * i / n, u = Math.abs(t);
    var x = halfW * t;
    var y = -drop * 0.5 + drop * (0.80 * u + 0.20 * u * u);
    V.push([x, y, -depth * 0.5], [x, y - thick, -depth * 0.5],
           [x, y,  depth * 0.5], [x, y - thick,  depth * 0.5]);
  }
  function quad(a, b, c, d) { F.push([a, b, c], [a, c, d]); }
  for (var s = 0; s < n; s++) {
    var A = 4 * s, B = 4 * (s + 1);
    quad(A + 0, B + 0, B + 1, A + 1);
    quad(A + 2, A + 3, B + 3, B + 2);
    quad(A + 0, A + 2, B + 2, B + 0);
    quad(A + 1, B + 1, B + 3, A + 3);
  }
  quad(0, 1, 3, 2);
  quad(4 * n, 4 * n + 2, 4 * n + 3, 4 * n + 1);
  return heroPoly(V, F);
}
function mat4e(x,y,z,sx,sy,sz,rx,ry,rz) {
  var m = new T.Matrix4();
  m.compose(new T.Vector3(x,y,z),
    new T.Quaternion().setFromEuler(new T.Euler(rx||0, ry||0, rz||0)),
    new T.Vector3(sx,sy,sz));
  return m;
}

/* 野花：细棱柱茎 + 中心小球 + 5 片有厚度的菱形花瓣（全部平面三角） */
var FLOWER_GEO = combine([
  { geo: new T.CylinderGeometry(0.026, 0.038, 0.72, 4), matrix: mat4e(0,0.36,0,1,1,1,0,0,0) },
  { geo: new T.IcosahedronGeometry(0.115, 0),          matrix: mat4e(0,0.75,0,1,0.72,1,0,0,0) },
  { geo: heroDiamond(0.15,0.34,0.052), matrix: mat4e(0,    0.98, -0.26, 1,1,1, 0.55, 0,       0) },
  { geo: heroDiamond(0.15,0.34,0.052), matrix: mat4e(0.25, 0.94, -0.08, 1,1,1, 0.42, 1.256,  -0.30) },
  { geo: heroDiamond(0.15,0.34,0.052), matrix: mat4e(0.16, 0.92,  0.21, 1,1,1, 0.38, 2.513,   0.30) },
  { geo: heroDiamond(0.15,0.34,0.052), matrix: mat4e(-0.16,0.92,  0.21, 1,1,1, 0.38,-2.513,  -0.30) },
  { geo: heroDiamond(0.15,0.34,0.052), matrix: mat4e(-0.25,0.94, -0.08, 1,1,1, 0.42,-1.256,   0.30) }
]);
var BUSH_GEO = combine([
  { geo: facetedBlob(3.3, 0.55), matrix: mat4e(0,0.46,0, 0.92,0.62,0.92, 0,0,0) },
  { geo: facetedBlob(6.1, 0.62), matrix: mat4e(0.52,0.34,0.18, 0.62,0.46,0.62, 0,0.7,0) },
  { geo: facetedBlob(8.7, 0.58), matrix: mat4e(-0.46,0.30,-0.22, 0.58,0.42,0.58, 0,1.3,0) }
]);
/* 塞尔达式块状云：几团棱面块拼成一朵，扁平但有体积 */
var CLOUD_GEO = combine([
  { geo: facetedBlob(1.7, 0.34), matrix: mat4e(0,    0,    0,   1.00,0.52,0.78, 0,0,0) },
  { geo: facetedBlob(4.2, 0.38), matrix: mat4e(-0.82,0.06, 0.12,0.72,0.42,0.62, 0,0.4,0) },
  { geo: facetedBlob(6.9, 0.36), matrix: mat4e(0.86, 0.02,-0.10,0.78,0.44,0.64, 0,0.8,0) },
  { geo: facetedBlob(9.4, 0.32), matrix: mat4e(0.18, 0.16, 0.30,0.66,0.40,0.56, 0,1.1,0) }
]);

function clonedGeo(base, instAttrs) {
  var g = base.clone();
  for (var k in instAttrs) {
    if (instAttrs.hasOwnProperty(k)) {
      var arr = instAttrs[k];
      var item = arr.itemSize || 1;
      g.setAttribute(k, new T.InstancedBufferAttribute(new Float32Array(arr.data), item));
    }
  }
  return g;
}
