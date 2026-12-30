/* ====================================================================
   主循环 / 性能统计 / 启动装载
   文件：js/70-main-loop.js    载入顺序：13 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 13 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ======================= 主循环 ======================= */
var clock = new T.Clock(), stat = document.getElementById('stat');
var statT = 0, loadingDone = false, perfT = 0, perfFrames = 0;
var frameCount = 0;
/* 首屏只需中心 3x3=9 块就能看到完整近景；其余 72 块在雾里后台补。
   反射隔帧算：肉眼几乎无差，但每帧省下一整遍场景渲染，是打不开的主因之一。 */
var CORE_CHUNKS = 9;
var REFLECT_EVERY = 2;
function readyChunks() { return chunks.size; }
var worldTime = 0;                 // 受 hitstop 影响的世界时间：顿帧时草浪、云、角色一起停
function animate() {
  requestAnimationFrame(animate);
  var raw = Math.min(clock.getDelta(), 0.05);
  IMPACT.begin(raw);              // 冲击特效按真实时间演进，画面动作按下行 dt 冻结
  var wheelSlow = (typeof COMBAT !== 'undefined' && COMBAT.wheelOpen()) ? 0.16 : 1;
  var dt = raw * IMPACT.scale * wheelSlow;
  var time = (worldTime += dt);
  U.uTime.value = time;

  moveCamera(time, dt);
  IMPACT.shakeCamera();
  updateIsles(time, dt);
  updateInteraction(dt, time);
  updateHero(time, heroMoving);
  COMBAT.step(dt, time);
  updateClouds(time);
  U.uCam.value.set(camera.position.x, camera.position.z);
  U.uCam3.value.copy(camera.position);
  refreshChunks();
  updateShards();
  for (var q = 0; q < 4 && queue.length; q++) {
    var key = queue.shift();
    if (!needSet.has(key)) continue;
    var kp = key.split(','); buildChunk(+kp[0], +kp[1]);
  }

  sky.position.copy(camera.position);
  sunGroup.position.set(
    camera.position.x + SUN_DIR.x * 2500,
    SUN_DIR.y * 2500,
    camera.position.z + SUN_DIR.z * 2500
  );
  sunGroup.quaternion.copy(camera.quaternion);
  for (var d = 0; d < DUST; d++) {
    dustPos[d * 3 + 1] += dt * (0.30 + (d % 7) * 0.05);
    dustPos[d * 3] += Math.sin(time * 0.3 + dustSeed[d]) * dt * 0.14;
    if (dustPos[d * 3 + 1] > 44) dustPos[d * 3 + 1] = -2;
  }
  dust.position.set(camera.position.x, 0, camera.position.z);
  dustGeo.attributes.position.needsUpdate = true;

  if (REFLECT_EVERY <= 1 || (frameCount % REFLECT_EVERY) === 0) updateReflection();
  if (composer) composer.render(); else renderer.render(scene, camera);
  frameCount++;

  /* 遮罩只等"中心可见区"建好就撤，不等全部 81 块：
     远处区块在雾里，后台边走边补，玩家不会对着 loading 干等 */
  if (!loadingDone && (readyChunks() >= CORE_CHUNKS || queue.length === 0)) {
    loadingDone = true; loading.classList.add('hide');
    setTimeout(function () { loading.style.display = 'none'; }, 900);
  }
  // 自适应像素比：掉帧时自动降分辨率，不再卡顿
  perfFrames++; perfT += raw;   // 用真实时间算帧率，顿帧不能骗过自适应分辨率
  if (perfT > 2.2) {
    var avg = perfT / perfFrames;
    if (avg > 0.030 && pixelRatio > 0.75) { pixelRatio = Math.max(0.75, pixelRatio - 0.12); renderer.setPixelRatio(pixelRatio); if (composer) composer.setSize(window.innerWidth, window.innerHeight); }
    else if (avg < 0.019 && pixelRatio < 1.25) { pixelRatio = Math.min(1.25, pixelRatio + 0.06); renderer.setPixelRatio(pixelRatio); if (composer) composer.setSize(window.innerWidth, window.innerHeight); }
    perfT = 0; perfFrames = 0;
  }
  if (time - statT > 0.6) {
    statT = time;
    stat.textContent = '角色 X ' + heroPos.x.toFixed(0) + '  Z ' + heroPos.z.toFixed(0) +
      '    区块 ' + chunks.size + '    碰撞体 ' + allColliders.length +
      '    镜头 ' + camDist.toFixed(0) + '    ' + (flyMode ? '自由飞行' : '第三人称') +
      '    ' + (heroSubmerge > 0.35 ? '涉水·下潜 ' + heroSubmerge.toFixed(1) + (keys['c'] ? '（C 深潜）' : '')
                                   : (U.uHeroPress.value > 0.15 ? '踩草·倒伏' : '陆地'));
    var cdEl = document.getElementById('cd');
    if (cdEl) cdEl.textContent = camDist.toFixed(0);
  }
}

heroPos.set(0, groundAt(0, 0) + 0.35, 0);
camera.position.set(0, groundAt(0, 0) + 9.2, 26);
camera.lookAt(0, heroPos.y + 6.6, 0);
updateHero(0, false);
updateClouds(0);
refreshChunks();
/* 启动时只同步建中心 3x3=9 块（几百毫秒），立刻放行；剩余块分帧补，
   避免首帧同步堆满 81 块把主线程卡住导致"打不开" */
for (var w0 = 0; w0 < CORE_CHUNKS && queue.length; w0++) { var kk = queue.shift().split(','); buildChunk(+kk[0], +kk[1]); }
if (bloom) { bloom.strength = 0.16; bloom.enabled = true; }
/* ---- 战斗系统：与上面的世界共用同一套 scene / camera / renderer / 玩家角色 ---- */
