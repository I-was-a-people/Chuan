/* ====================================================================
   战斗：V24C 角色几何造型增强
   文件：js/97-char-skins.js    载入顺序：32 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 32 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ============ v24c：角色按参考图三款几何造型增强 ============
   参考图：①黑六边形头+白/灰双色长锥身 ②黑白双锥沙漏形 ③灰圆头+棕斗篷+白圆环。
   只往 shell 加装饰配件，不进 zones（不改碰撞/裂痕/包围盒断言）。 */
function v24cDecorate(actor) {
  var shape = actor.cfg && actor.cfg.mobShape;
  if (!shape) return;
  var shell = actor.shell;
  if (!shell) return;
  var white = new T.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.78, metalness: 0.05, side: T.DoubleSide });
  var dark  = new T.MeshStandardMaterial({ color: 0x1b1b1f, roughness: 0.72, metalness: 0.10, side: T.DoubleSide });
  var gray  = new T.MeshStandardMaterial({ color: 0x9a9a96, roughness: 0.80, metalness: 0.04, side: T.DoubleSide });
  var cloak = new T.MeshStandardMaterial({ color: 0x4a4226, roughness: 0.94, metalness: 0.0, side: T.DoubleSide });
  var ringW = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide });
  if (shape === 'tetra') {
    /* ①黑六边形头冠（头外侧）+ 白/灰双色长锥身披挂 */
    var hex = new T.Mesh(new T.CylinderGeometry(1.72, 1.72, 0.34, 6), dark);
    hex.position.set(0, 11.55, 0); shell.add(hex);
    var mantle = new T.Mesh(new T.ConeGeometry(2.35, 8.6, 4), white);
    mantle.position.set(0, 6.3, 0); mantle.rotation.y = Math.PI / 4; shell.add(mantle);
    var mantle2 = new T.Mesh(new T.ConeGeometry(1.70, 8.2, 4), gray);
    mantle2.position.set(0, 6.3, 0); mantle2.rotation.y = Math.PI / 4; shell.add(mantle2);
    var dots = new T.Group();
    for (var i = 0; i < 4; i++) {
      var d = new T.Mesh(new T.OctahedronGeometry(0.30, 0), white);
      var a = i * Math.PI / 2 + 0.6;
      d.position.set(Math.cos(a) * 2.6, 6.0 + (i % 2) * 1.6, Math.sin(a) * 1.4);
      d.rotation.set(0.4, a, 0.3); dots.add(d);
    }
    shell.add(dots); actor.v24Cloak = dots;
  } else if (shape === 'diamond') {
    /* ②黑白双锥沙漏：上黑倒锥 + 下灰正锥，腰间对顶 */
    var top = new T.Mesh(new T.ConeGeometry(2.0, 4.2, 4), dark);
    top.position.set(0, 10.0, 0); top.rotation.z = Math.PI; shell.add(top);
    var bottom = new T.Mesh(new T.ConeGeometry(2.0, 4.2, 4), gray);
    bottom.position.set(0, 5.2, 0); shell.add(bottom);
    var belt = new T.Mesh(new T.TorusGeometry(0.42, 0.10, 6, 20), ringW);
    belt.position.set(0, 7.9, 0); belt.rotation.x = Math.PI / 2; shell.add(belt);
    var tri = new T.Group();
    for (var t = 0; t < 4; t++) {
      var tm = new T.Mesh(new T.TetrahedronGeometry(0.34, 0), t % 2 ? white : dark);
      var ta = t * Math.PI / 2;
      tm.position.set(Math.cos(ta) * 2.5, 7.9 + (t % 2 ? 0.9 : -0.7), Math.sin(ta) * 1.2);
      tri.add(tm);
    }
    shell.add(tri); actor.v24Cloak = tri;
  } else if (shape === 'sphere') {
    /* ③灰圆头 + 棕斗篷 + 白圆环点 */
    var cape = new T.Mesh(new T.ConeGeometry(3.5, 7.4, 12, 1, true), cloak);
    cape.position.set(0, 5.4, 0); shell.add(cape);
    var dots2 = new T.Group();
    for (var q = 0; q < 5; q++) {
      var ring = new T.Mesh(new T.TorusGeometry(0.30, 0.07, 6, 16), ringW);
      var ang = q * Math.PI * 2 / 5 + 0.3;
      var rr = 3.2 + (q % 2) * 0.5;
      ring.position.set(Math.cos(ang) * rr, 4.2 + (q % 3) * 1.4, Math.sin(ang) * 1.6);
      ring.rotation.y = ang; dots2.add(ring);
    }
    shell.add(dots2); actor.v24Cloak = dots2;
  }
  actor.v24Decorated = true;
}

function V24C_FLOAT(dt, time) {
  for (var i = 0; i < enemies.length; i++) {
    var c = enemies[i].v24Cloak;
    if (c) { c.rotation.y = Math.sin(time * 0.7 + i) * 0.14; }
  }
}


  // V22 八方位战术包围/轮换进攻/根治卡抖/同伴变阵/小误伤/弓手归位
/* V17B_BEGIN */

logEvent('V13：武器换成剑 / 弓 / 锤——灵剑·圣剑·冰剑，雷弓·木弓，环锤·岩锤，材质各不相同', 'cy');
logEvent('V14：3柄环绕飞剑(2直剑+1重剑)自动护身刮伤 · 自下而上抬劈七招 · 银月归序聚合重生 · 角色互斥不堆叠', 'cy');
logEvent('水是万物之源……真的吗？碎片归水，核心自寻新躯。', 'hi');  // V15 世界观引言
logEvent('V15：单把超长光剑（抬劈/横斩/蓄力重劈 + 剑刃光刺）；核心漂流寻躯；水聚重构；BOSS 场地永久锁定', 'cy');
logEvent('玩家复活=水聚重构：碎片随水流浮现拼回机体、长剑归位，消耗一次核心备份', 'cy');
logEvent('地图=小怪战斗区 + 3 个独立封闭 BOSS 竞技场（进圈触发，击败永久封印）；场上遍布旋转刃与尖刺陷阱', 'cy');
logEvent('按住左键拖动转镜头 · 备用克隆 ×' + RESPAWN.clones +
         ' · 小怪波次刷新 · BOSS 一次性死亡', 'cy');

renderStatus(); syncAuto();
CB_LOG = logEvent;
logEvent('V12：武器拖尾就是挥砍轨迹，看清从哪儿挥来再走位；左键出招 · Alt 轮盘选武器', 'cy');  // V12_9
logEvent('V16：敌我一样——头/胸核心要累积砍才碎，四肢只断不致死；渐进断肢', 'cy');
logEvent('V19：短白色光条（身高的3/5内）；剑身对齐挥砍轨迹——横斩躺平、竖劈竖直、突刺向前；L横斩/Y竖劈/J蓄力', 'cy');
logEvent('V21：小怪会跃起劈砍／空中格挡；挥空只震地不碎地；彼此留距不堆叠、卡墙自动绕行', 'cy');
logEvent('V22：敌人按八方位缓慢旋转包抄，背后侧后优先；轮换上前进攻后撤回；同伴倒下变阵找突破口；弓手退回外圈射箭', 'cy');
