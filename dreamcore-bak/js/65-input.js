/* ====================================================================
   键鼠输入 / 第三人称相机 / 界面开关
   文件：js/65-input.js    载入顺序：12 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 12 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ======================= 交互 ======================= */
var keys = {}, yaw = 0, pitch = 0.14, speed = 16, eye = 12, lastInput = -1e9, autoRoam = false;
/* 第三人称：角色世界坐标 / 朝向 / 镜头距离与高度 */
var heroPos = new T.Vector3(0, 0, 0), heroYaw = 0, heroMoving = false;
var camDist = 26, camHeight = 5.5;
/* 视线遮挡：机位到「旋转中心」这条线上有树 / 山坡 / 石头时把镜头拉近（见 cameraReach） */
var CAM_OCCLUDE = true;      // 总开关
var CAM_MIN_FACTOR = 0.06;   // 最近能拉到原距离的 6%（再近就贴脸，靠 CAM_HIDE_DIST 隐身）
var CAM_HIDE_DIST = 2.6;     // 机位离「旋转中心」近于这个距离时暂时隐藏玩家本体，避免看到模型内壁
var camNear = 1;             // 当前收缩系数：1 = 原距离，越小越近
var dragging = false, lastPX = 0, lastPY = 0, pointerLocked = false, camDrag = false;
var el = renderer.domElement;
el.style.touchAction = 'none';
document.addEventListener('pointerlockchange', function () {
  pointerLocked = (document.pointerLockElement === el);
});
el.addEventListener('pointerdown', function (e) {
  dragging = true; lastPX = e.clientX; lastPY = e.clientY; lastInput = performance.now();
  /* v11：按住左键拖动＝绕角色整圈转镜头；单击不拖动仍然只出一招。 */
  if (e.button === 0) camDrag = true;
  try { el.setPointerCapture(e.pointerId); } catch (err) {}
});
el.addEventListener('pointerup', function () { dragging = false; camDrag = false; });
el.addEventListener('pointercancel', function () { dragging = false; camDrag = false; });
el.addEventListener('pointermove', function (e) {
  if (camDrag && !(typeof COMBAT !== 'undefined' && COMBAT.wheelOpen())) {
    var mdx = e.clientX - lastPX, mdy = e.clientY - lastPY;
    yaw -= mdx * 0.0052;
    pitch = clamp(pitch - mdy * 0.0034, -0.38, 0.86);
  }
  lastPX = e.clientX; lastPY = e.clientY; lastInput = performance.now();
});
el.addEventListener('wheel', function (e) {
  if (flyMode) speed = clamp(speed + (e.deltaY > 0 ? -2 : 2), 4, 70);
  else camDist = clamp(camDist + (e.deltaY > 0 ? 2 : -2), 11, 66);
  lastInput = performance.now();
}, { passive: true });
window.addEventListener('keydown', function (e) {
  var k = e.key.toLowerCase(); keys[k] = true; lastInput = performance.now();
  if (k === 'r') {
    heroPos.set(0, groundAt(0, 0) + 0.35, 0); heroYaw = 0; onIsle = -1; jumpOff = 0; jumpV = 0; jumpCd = 0; landLag = 0; heroKnock.set(0, 0, 0);
    if (typeof ARENA !== 'undefined') { ARENA.active = false; if (ARENA.ring) ARENA.ring.material.opacity = 0; }
    yaw = 0; pitch = flyMode ? -0.10 : 0.14; eye = 12; camHeight = 5.5; camDist = 26; camNear = 1;
    if (flyMode) camera.position.set(0, groundAt(0, 0) + 12, 0);
    else camera.position.set(0, groundAt(0, 0) + 9.2, 26);
  }
  if (k === 'f') { if (flyMode) exitFly(); autoRoam = !autoRoam; syncRoam(); }
  if (k === 'g') toggleFly();
  if (k === 't') teleportToIsle();
  /* v23：空格专职起跳。以前的双 keydown（这里 + COMBAT 侧闪）互相打架，导致按空格像侧跳而不是原地起跳 */
  if (k === ' ' && !e.repeat && jumpOff <= 0.001 && jumpCd <= 0 && landLag <= 0 && !flyMode) {
    jumpV = 15.2;
    if (typeof logEvent === 'function') logEvent('起跳', 'cy');
  }
  if (k === ' ') e.preventDefault();
  if (k === 'h') { var u = document.getElementById('ui'); u.style.display = u.style.display === 'none' ? '' : 'none'; }
});
window.addEventListener('keyup', function (e) {
  keys[e.key.toLowerCase()] = false;
  if (e.key.toLowerCase() === 'alt' && typeof COMBAT !== 'undefined') COMBAT.closeWheel();
});
function syncRoam() { document.getElementById('roam').textContent = autoRoam ? '开启' : '关闭'; }
function syncFly() { document.getElementById('fly').textContent = flyMode ? '开启 G' : '关闭 G'; }
function exitFly() {
  flyMode = false;
  pitch = 0.14;
  eye = clamp(camera.position.y - groundAt(camera.position.x, camera.position.z), MIN_EYE, MAX_EYE);
  syncFly();
}
function toggleFly() {
  if (flyMode) { exitFly(); return; }
  flyMode = true; autoRoam = false; pitch = -0.10; syncRoam(); syncFly();
}
document.getElementById('roam').addEventListener('click', function () { if (flyMode) exitFly(); autoRoam = !autoRoam; syncRoam(); });
document.getElementById('fly').addEventListener('click', toggleFly);
document.getElementById('hideui').addEventListener('click', function () { var u = document.getElementById('ui'); u.style.display = u.style.display === 'none' ? '' : 'none'; });
document.getElementById('bloom').addEventListener('input', function (e) {
  var v = parseFloat(e.target.value);
  document.getElementById('bv').textContent = v.toFixed(2);
  if (bloom) { bloom.strength = v; bloom.enabled = v > 0.001; }
});
document.getElementById('density').addEventListener('input', function (e) {
  density = parseFloat(e.target.value);
  document.getElementById('dv').textContent = Math.round(density * 100) + '%';
  chunks.forEach(function (c) { applyDensity(c.group); });
});
document.getElementById('wind').addEventListener('input', function (e) {
  var v = parseFloat(e.target.value);
  U.uWindAmp.value = v;
  document.getElementById('wv').textContent = Math.round(v * 100) + '%';
});
document.getElementById('expo').addEventListener('input', function (e) {
  var v = parseFloat(e.target.value);
  renderer.toneMappingExposure = v;
  document.getElementById('ev').textContent = v.toFixed(2);
});
window.addEventListener('resize', function () {
  var w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  if (REFL.rt) { var rs = reflSize(); REFL.rt.setSize(rs[0], rs[1]); }
  if (composer) composer.setSize(w, h);
});

var _fwd = new T.Vector3(), _right = new T.Vector3(), _vfwd = new T.Vector3(), _prev = new T.Vector3();
function moveCamera(time, dt) {
  var active = keys['w'] || keys['a'] || keys['s'] || keys['d'] || keys['q'] || keys['e'] || keys['shift'];
  var roaming = autoRoam && !active && (performance.now() - lastInput > 3500 || time < 3.2);
  var _v17spin = (typeof COMBAT !== 'undefined' && COMBAT.player && COMBAT.player.guard &&
                  COMBAT.player.guard.spin > 0) ? 1 : 0;
  var sp = speed * (keys['shift'] ? (flyMode ? 3.2 : 2.2) : 1) * dt * (flyMode ? 2.2 : 1) *
           (_v17spin ? 0.45 : 1) *   /* V17 旋剑格挡：移动减速 */
           ((typeof landLag !== 'undefined' && landLag > 0) ? 0.42 : 1);  /* V20 落地微硬直：移动迟滞 */

  if (flyMode) {
    /* 自由飞行：相机脱离角色，W/S 沿带俯仰的视线前进 */
    if (roaming) { yaw += Math.sin(time * 0.12) * dt * 0.05; pitch = lerp(pitch, -0.09 + Math.sin(time * 0.17) * 0.02, dt * 0.7); }
    camera.rotation.y = yaw; camera.rotation.x = pitch;
    _fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    _right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    var cp = Math.cos(pitch);
    _vfwd.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    if (roaming) keys['w'] = true;
    var f = _vfwd;
    for (var s = 0; s < 3; s++) {
      if (keys['w']) { camera.position.x += f.x * sp / 3; camera.position.z += f.z * sp / 3; camera.position.y += f.y * sp / 3; }
      if (keys['s']) { camera.position.x -= f.x * sp / 3; camera.position.z -= f.z * sp / 3; camera.position.y -= f.y * sp / 3; }
      if (keys['d']) { camera.position.x += _right.x * sp / 3; camera.position.z += _right.z * sp / 3; }
      if (keys['a']) { camera.position.x -= _right.x * sp / 3; camera.position.z -= _right.z * sp / 3; }
      if (keys['q']) camera.position.y -= sp * 0.9 / 3;
      if (keys['e']) camera.position.y += sp * 0.9 / 3;
      collide(camera.position);
    }
    if (roaming) keys['w'] = false;
    var gy = groundAt(camera.position.x, camera.position.z);
    camera.position.y = clamp(camera.position.y, gy + MIN_EYE, gy + FLY_CEIL);
    heroMoving = false;
    return;
  }

  /* 第三人称：WASD 相对镜头移动角色，角色朝移动方向转身，相机在后上方跟随 */
  if (roaming) { yaw += Math.sin(time * 0.12) * dt * 0.05; keys['w'] = true; }
  _fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  _right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  var mx = 0, mz = 0;
  if (keys['w']) { mx += _fwd.x; mz += _fwd.z; }
  if (keys['s']) { mx -= _fwd.x; mz -= _fwd.z; }
  if (keys['d']) { mx += _right.x; mz += _right.z; }
  if (keys['a']) { mx -= _right.x; mz -= _right.z; }
  if (keys['q']) camHeight = clamp(camHeight - dt * 9, 2, 30);
  if (keys['e']) camHeight = clamp(camHeight + dt * 9, 2, 30);
  var moving = (mx * mx + mz * mz) > 1e-6;
  /* 击退是速度积分 + 摩擦，不是瞬移；撞到树 / 山会被 collideHero 挡住 */
  heroPos.x += heroKnock.x * dt; heroPos.z += heroKnock.z * dt;
  var fric = Math.exp(-dt * 5.4);
  heroKnock.x *= fric; heroKnock.z *= fric;
  if (Math.abs(heroKnock.x) < 0.01) heroKnock.x = 0;
  if (Math.abs(heroKnock.z) < 0.01) heroKnock.z = 0;
  /* V17 侧跳：external 玩家此前只设了 dodge 速度却从不积分，等于原地侧闪。
     这里真正把速度作用到主世界 heroPos，随高度抬升形成「侧跳」，并每帧推进计时。 */
  if (typeof COMBAT !== 'undefined' && COMBAT.player && COMBAT.player.dodge.t > 0) {
    var _pd = COMBAT.player.dodge;
    heroPos.x += _pd.vx * dt; heroPos.z += _pd.vz * dt;
    var pdf = Math.exp(-dt * 3.0);
    _pd.vx *= pdf; _pd.vz *= pdf;
    _pd.t = Math.max(0, _pd.t - dt);
    collideHero(heroPos);
  }
  /* V17 跳跃：重力 26、硬限高 4.6，落地才允许再跳 */
  if (jumpV !== 0 || jumpOff > 0) {
    jumpV -= 26 * dt; jumpOff += jumpV * dt;
    if (jumpOff > JUMP_MAX) { jumpOff = JUMP_MAX; jumpV = Math.min(jumpV, 0); }
    if (jumpOff <= 0) {
      jumpOff = 0; jumpV = 0;
      jumpCd = 0.55; landLag = 0.16;   /* V20 落地：短暂不能再跳 + 微小行动硬直 */
    }
  }
  if (jumpCd > 0) jumpCd = Math.max(0, jumpCd - dt);
  if (landLag > 0) landLag = Math.max(0, landLag - dt);
  if (moving) {
    var L = Math.sqrt(mx * mx + mz * mz); mx /= L; mz /= L;
    for (var s2 = 0; s2 < 3; s2++) {
      heroPos.x += mx * sp / 3; heroPos.z += mz * sp / 3;
      heroPos.y = surfaceAt(heroPos.x, heroPos.z) + jumpOff;
      collideHero(heroPos);
    }
    var want = Math.atan2(-mx, -mz);   // 角色正面是 -Z
    var diff = want - heroYaw;
    while (diff > Math.PI) diff -= 6.2831853;
    while (diff < -Math.PI) diff += 6.2831853;
    heroYaw += diff * Math.min(1, dt * 7);
  } else {
    heroPos.y = lerp(heroPos.y, surfaceAt(heroPos.x, heroPos.z) + jumpOff, Math.min(1, dt * 6));
  }
  if (roaming) keys['w'] = false;
  heroMoving = moving;
  if (typeof ARENA !== 'undefined') arenaClamp(heroPos);   /* 首领场地：进圈后出不去 */

  /* v11：按住鼠标左键拖动自由旋转 yaw/pitch；角色仍朝移动方向转身，镜头只跟随位置。
     Q/E 调镜头高度，滚轮调距离。 */
  pitch = clamp(pitch, -0.38, 0.86);
  var cp2 = Math.cos(pitch);
  var tx = heroPos.x + Math.sin(yaw) * camDist * cp2;
  var tz = heroPos.z + Math.cos(yaw) * camDist * cp2;
  var ty = heroPos.y + camHeight + camDist * Math.sin(pitch);

  /* 视线遮挡：从「旋转中心」（角色的取景点）到目标机位这条线上，
     树干 / 山坡 / 山石挡住就往回缩，机位沿同一条线拉近，视角方向不变。
     只减不增（上限仍是 camDist）：拉近立刻生效（否则会穿模），推回慢慢来（不抖）。 */
  var shrink = false;
  var ox = heroPos.x, oy = heroPos.y + 6.6, oz = heroPos.z;
  if (CAM_OCCLUDE) {
    var vx = tx - ox, vy = ty - oy, vz = tz - oz;
    var len = Math.sqrt(vx * vx + vy * vy + vz * vz) || 0.001;
    var reach = cameraReach(ox, oy, oz, vx / len, vy / len, vz / len, len);
    var want = clamp(reach / len, CAM_MIN_FACTOR, 1);
    if (want < camNear) { camNear = want; shrink = true; }
    else camNear = lerp(camNear, want, Math.min(1, dt * 2.6));
    if (camNear < 0.999) {
      tx = ox + vx * camNear; ty = oy + vy * camNear; tz = oz + vz * camNear;
    }
  }
  var k2 = 1 - Math.exp(-dt * (shrink ? 20 : 7));
  camera.position.x += (tx - camera.position.x) * k2;
  camera.position.y += (ty - camera.position.y) * k2;
  camera.position.z += (tz - camera.position.z) * k2;
  /* 贴脸时玩家本体（含碎块）会露出内壁：机位太近就暂时藏起来，退开立刻还原。
     只在活着（state === 'shell'）时接管 visible，不干扰死亡/复活流程。 */
  if (typeof heroBody !== 'undefined' && heroBody &&
      typeof player !== 'undefined' && player && player.state === 'shell') {
    var dxe = camera.position.x - ox, dye = camera.position.y - oy, dze = camera.position.z - oz;
    var eyeDist = Math.sqrt(dxe * dxe + dye * dye + dze * dze);
    heroBody.visible = !(CAM_OCCLUDE && eyeDist < CAM_HIDE_DIST);
  }
  var floorY = groundAt(camera.position.x, camera.position.z) + 2.2;
  if (camera.position.y < floorY) camera.position.y = floorY;
  camera.rotation.set(0, 0, 0);
  camera.lookAt(heroPos.x, heroPos.y + 6.6, heroPos.z);
}

/* 每帧把镜像场景渲到一张半分辨率 RT；反射平面取离相机最近的湖的水位。
   镜像位置只取决于水位 p：(cx, 2p-cy, cz)，与湖的 x/z 无关，
   所以所有湖共用一套投影矩阵，用各自的世界坐标采样即可正确对齐。 */
function updateReflection() {
  camera.updateMatrixWorld();
  var px = camera.position.x, pz = camera.position.z, best = null, bd = 1e9, bs = 1e9;
  var fwd = new T.Vector3(); camera.getWorldDirection(fwd);
  lakeObjects.forEach(function (o) {
    var c = o.collider, dx = c.x - px, dz = c.z - pz;
    var d = Math.sqrt(dx * dx + dz * dz) - c.r;
    // 优先用视野前方的湖面作反射平面：背对相机的湖加惩罚，避免选到身后的水位
    var score = d + (dx * fwd.x + dz * fwd.z < 0 ? 260 : 0);
    if (score < bs) { bs = score; bd = d; best = c; }
  });
  if (!best || bd > FOG_FAR * 0.8 || !REFL.rt) { U.uReflValid.value = 0; return; }
  U.uReflValid.value = 1;

  var p = best.y;
  REFL.planePos.set(0, p, 0);
  REFL.camPos.setFromMatrixPosition(camera.matrixWorld);
  REFL.rot.extractRotation(camera.matrixWorld);

  // 镜像相机位置 / 注视点 / up：关于水平面 y=p 反射（官方 Reflector 的水平面特化）
  REFL.view.set(REFL.camPos.x, 2 * p - REFL.camPos.y, REFL.camPos.z);
  REFL.look.set(0, 0, -1).applyMatrix4(REFL.rot).add(REFL.camPos);
  REFL.target.set(REFL.look.x, 2 * p - REFL.look.y, REFL.look.z);
  REFL.up.set(0, 1, 0).applyMatrix4(REFL.rot);
  REFL.up.y = -REFL.up.y;

  REFL.cam.position.copy(REFL.view);
  REFL.cam.up.copy(REFL.up);
  REFL.cam.lookAt(REFL.target);
  REFL.cam.far = camera.far;
  REFL.cam.updateMatrixWorld();
  REFL.cam.projectionMatrix.copy(camera.projectionMatrix);

  // 采样矩阵用未裁剪的投影：bias * P * V（vWPos 已是世界坐标，不再乘物体矩阵）
  REFL.mat.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  REFL.mat.multiply(REFL.cam.projectionMatrix);
  REFL.mat.multiply(REFL.cam.matrixWorldInverse);
  U.uReflMat.value.copy(REFL.mat);

  // 斜近裁剪面：把水面以下的地形裁掉，倒影里才不会混进湖底
  REFL.plane.setFromNormalAndCoplanarPoint(REFL.normal, REFL.planePos);
  REFL.plane.applyMatrix4(REFL.cam.matrixWorldInverse);
  REFL.clip.set(REFL.plane.normal.x, REFL.plane.normal.y, REFL.plane.normal.z, REFL.plane.constant);
  var pm = REFL.cam.projectionMatrix;
  REFL.q.x = (Math.sign(REFL.clip.x) + pm.elements[8]) / pm.elements[0];
  REFL.q.y = (Math.sign(REFL.clip.y) + pm.elements[9]) / pm.elements[5];
  REFL.q.z = -1.0;
  REFL.q.w = (1.0 + pm.elements[10]) / pm.elements[14];
  var den = REFL.clip.dot(REFL.q);
  if (isFinite(den) && Math.abs(den) > 1e-8) {
    REFL.clip.multiplyScalar(2.0 / den);
    pm.elements[2] = REFL.clip.x;
    pm.elements[6] = REFL.clip.y;
    pm.elements[10] = REFL.clip.z + 1.0 - 0.003;
    pm.elements[14] = REFL.clip.w;
  }

  // 隐藏草、碎块、湖面自身、水纹、薄雾、微尘：既避免自反射，也省掉十几万株草的顶点开销
  REFL.hidden.length = 0;
  scene.traverse(function (o) {
    if (o.userData && o.userData.noRef && o.visible) { o.visible = false; REFL.hidden.push(o); }
  });
  var sunQ = sunGroup.quaternion.clone();
  var prev = renderer.getRenderTarget();
  try {
    sunGroup.quaternion.copy(REFL.cam.quaternion);
    renderer.setRenderTarget(REFL.rt);
    renderer.clear();
    renderer.render(scene, REFL.cam);
    REFL.ready = true;
  } catch (err) {
    U.uReflValid.value = 0;      // 反射失败就退回静态倒影，绝不黑屏
  } finally {
    // 无论成功失败都必须恢复可见性，否则湖面 / 草 / 水纹会永久消失
    renderer.setRenderTarget(prev);
    sunGroup.quaternion.copy(sunQ);
    for (var hi = 0; hi < REFL.hidden.length; hi++) REFL.hidden[hi].visible = true;
  }
}
