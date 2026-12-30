/* ====================================================================
   打击感核心：卡刀 / 震屏 / 冲击环 / 后处理
   文件：js/25-postfx.js    载入顺序：04 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 4 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ======================= 打击感：卡刀 / 震动 / 冲击特效 =======================
   命中瞬间把整幅画面的时间压到 6%（hitstop），镜头震 + 推近，角色被击退，
   命中点炸出冲击环与放射速度线，全屏做径向色差 / 模糊 / 闪白。 */
var ImpactShader = {
  uniforms: {
    tDiffuse: { value: null },
    uAmt:     { value: 0 },
    uFlash:   { value: 0 },
    uWarm:    { value: 1 },
    uTint:    { value: new T.Vector3(1.0, 0.80, 0.52) },
    uCenter:  { value: new T.Vector2(0.5, 0.5) }
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: [
    'uniform sampler2D tDiffuse;',
    'uniform float uAmt;',
    'uniform float uFlash;',
    'uniform float uWarm;',
    'uniform vec3 uTint;',
    'uniform vec2 uCenter;',
    'varying vec2 vUv;',
    'void main(){',
    '  vec2 dir = vUv - uCenter;',
    '  float d = length(dir);',
    '  vec2 off = dir * (0.017 * uAmt);',
    '  vec3 col;',
    '  col.r = texture2D(tDiffuse, vUv + off).r;',
    '  col.g = texture2D(tDiffuse, vUv).g;',
    '  col.b = texture2D(tDiffuse, vUv - off).b;',
    '  if (uAmt > 0.002) {',
    '    vec3 acc = vec3(0.0);',
    '    for (int i = 1; i <= 4; i++) {',
    '      float s = float(i) * 0.25;',
    '      acc += texture2D(tDiffuse, vUv - dir * (0.028 * uAmt * s)).rgb;',
    '    }',
    '    col = mix(col, acc * 0.25, uAmt * 0.52);',
    '  }',
    '  col *= 1.0 - uAmt * 0.52 * smoothstep(0.12, 0.88, d);',
    '  col += uTint * uFlash * (0.88 - 0.26 * d);',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n')
};

var IMPACT = {
  stop: 0, scale: 1, amt: 0, flash: 0, glow: 0, power: 0, warm: 1,
  slowT: 0, slowDur: 1.4,
  shakeT: 0, shakeDur: 0.44,
  center: new T.Vector2(0.5, 0.5),
  rings: [], lines: [], pass: null, debris: [],

  /* 致命一击：不是顿帧，是把整幅画面拖进慢动作再慢慢还给正常速度 */
  slow: function (dur) { this.slowDur = dur || 1.4; this.slowT = this.slowDur; },

  hit: function (attacker, target, power, wp, isBlock, color) {
    power = clamp(power, 0.18, 1);
    this.power = Math.min(1, Math.max(this.power, power));
    /* 卡刀：真打 0.06~0.13 秒，格挡只轻顿一下 */
    this.stop = Math.max(this.stop, isBlock ? 0.035 : 0.055 + power * 0.075);
    this.amt = Math.min(1, Math.max(this.amt, 0.32 + power * 0.68));
    this.flash = Math.min(1, Math.max(this.flash, isBlock ? 0.20 : 0.24 + power * 0.56));
    this.warm = isBlock ? 0 : 1;
    /* 每把武器自己的颜色决定全屏闪光的色调，冷武器闪蓝、火/岩武器闪橙 */
    var tint = color || (isBlock ? 0x9fe0ff : 0xffd29a);
    var tc = new T.Color(tint);
    var peak = Math.max(tc.r, tc.g, tc.b) || 1;
    if (this.pass) this.pass.uniforms.uTint.value.set(
      0.42 + 0.58 * tc.r / peak, 0.42 + 0.58 * tc.g / peak, 0.42 + 0.58 * tc.b / peak);
    this.shakeDur = 0.40 + power * 0.16;
    this.shakeT = this.shakeDur;
    this.glow = isBlock ? 0 : 1;

    camera.updateMatrixWorld();
    var q = wp.clone().project(camera);
    this.center.set(clamp(q.x * 0.5 + 0.5, 0.06, 0.94), clamp(-q.y * 0.5 + 0.5, 0.06, 0.94));

    /* 击退：实打推受击者，格挡反推攻击者（弹反把人震开） */
    var dir = new T.Vector3(target.pos.x - attacker.pos.x, 0, target.pos.z - attacker.pos.z);
    if (dir.lengthSq() < 1e-5) dir.set(0, 0, 1);
    dir.normalize();
    if (isBlock) dir.multiplyScalar(-1);
    var push = isBlock ? 0.6 + power * 1.1 : 1.0 + power * 2.7;
    var victim = isBlock ? attacker : target;
    if (victim.external) {
      heroKnock.x += dir.x * push * 7.5; heroKnock.z += dir.z * push * 7.5;
      collideHero(heroPos);          // 击退也不能把人推进山 / 树 / 湖里
    } else {
      victim.knock.x += dir.x * push * 7.5; victim.knock.z += dir.z * push * 7.5;
    }
    victim.impulse = Math.max(victim.impulse || 0, 0.55 + power * 0.70);

    /* 武器在命中点卡住一小会儿，不是穿过去就走 */
    if (attacker.move) attacker.move.freeze = isBlock ? 0.05 : 0.055 + power * 0.070;

    this.spawnFx(wp, power, isBlock, tint);
    var panel = document.getElementById('combat');
    if (panel) { panel.classList.remove('hit'); void panel.offsetWidth; panel.classList.add('hit'); }
  },

  spawnFx: function (p, power, isBlock, tint) {
    var color = tint || (isBlock ? 0x9fe0ff : 0xffd29a);
    for (var i = 0; i < 2; i++) {
      var m = new T.Mesh(new T.RingGeometry(0.86, 1.0, 56),
        new T.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.9,
          side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
      m.position.copy(p); m.quaternion.copy(camera.quaternion);
      m.frustumCulled = false; scene.add(m);
      this.rings.push({ m: m, t: 0, delay: i * 0.075, size: 2.2 + power * 3.8, ball: false });
    }
    var ball = new T.Mesh(new T.IcosahedronGeometry(1, 1),
      new T.MeshBasicMaterial({ color: color, wireframe: true, transparent: true, opacity: 0.7,
        depthWrite: false, blending: T.AdditiveBlending, fog: false }));
    ball.position.copy(p); ball.frustumCulled = false; scene.add(ball);
    this.rings.push({ m: ball, t: 0, delay: 0, size: 1.5 + power * 2.5, ball: true });

    var N = 14, dirs = [], arr = new Float32Array(N * 6);
    for (var j = 0; j < N; j++) {
      var a = j / N * Math.PI * 2 + (Math.random() - 0.5) * 0.24;
      dirs.push([Math.cos(a), Math.sin(a) * 0.70, Math.sin(a * 1.7) * 0.55]);
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(arr, 3));
    var ls = new T.LineSegments(g, new T.LineBasicMaterial({ color: color, transparent: true,
      opacity: 0.85, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
    ls.position.copy(p); ls.frustumCulled = false; scene.add(ls);
    this.lines.push({ o: ls, dirs: dirs, t: 0, size: 2.6 + power * 4.2 });
  },

  updateFx: function (raw) {
    for (var i = this.rings.length - 1; i >= 0; i--) {
      var o = this.rings[i]; o.t += raw;
      var u = (o.t - o.delay) / (o.life || 0.42);
      if (u < 0) { o.m.visible = false; continue; }
      o.m.visible = true;
      var e = 1 - Math.pow(1 - Math.min(1, u), 2);
      if (!o.ball) o.m.quaternion.copy(camera.quaternion);
      o.m.scale.setScalar(0.3 + o.size * e);
      o.m.material.opacity = Math.max(0, (1 - u) * 0.88);
      /* 环必须始终正对相机：改 rotation.z 会覆盖 quaternion，所以只有线框球转 */
      if (o.ball) o.m.rotation.z += raw * 1.6;
      if (u >= 1) {
        scene.remove(o.m); o.m.geometry.dispose(); o.m.material.dispose();
        this.rings.splice(i, 1);
      }
    }
    for (var j = this.lines.length - 1; j >= 0; j--) {
      var L = this.lines[j]; L.t += raw;
      var v = L.t / 0.34;
      var a = L.o.geometry.attributes.position;
      for (var k = 0; k < L.dirs.length; k++) {
        var d = L.dirs[k], r0 = L.size * (0.15 + v * 0.55), r1 = L.size * (0.42 + v * 1.25);
        a.setXYZ(k * 2, d[0] * r0, d[1] * r0, d[2] * r0);
        a.setXYZ(k * 2 + 1, d[0] * r1, d[1] * r1, d[2] * r1);
      }
      a.needsUpdate = true;
      L.o.material.opacity = Math.max(0, 0.85 * (1 - v));
      if (v >= 1) {
        scene.remove(L.o); L.o.geometry.dispose(); L.o.material.dispose();
        this.lines.splice(j, 1);
      }
    }
  },

  begin: function (raw) {
    this.stop = Math.max(0, this.stop - raw);
    if (this.slowT > 0) this.slowT = Math.max(0, this.slowT - raw);
    /* 顿帧优先；顿帧结束后若还在慢动作，从 0.20 倍速平滑回到 1 倍速 */
    var sm = this.slowT > 0 ? lerp(0.20, 1, Math.pow(1 - this.slowT / this.slowDur, 2)) : 1;
    this.scale = this.stop > 0 ? 0.06 : sm;
    this.amt = Math.max(0, this.amt - raw * 2.55);
    this.flash = Math.max(0, this.flash - raw * 5.2);
    this.shakeT = Math.max(0, this.shakeT - raw);
    if (this.shakeT <= 0) this.power = 0;   // 力度不残留到下一次轻击
    if (this.pass) {
      var u = this.pass.uniforms;
      u.uAmt.value = this.amt;
      u.uFlash.value = this.flash;
      u.uWarm.value = this.warm;
      u.uCenter.value.copy(this.center);
    }
    this.updateFx(raw);
    this.updateDebris(raw);
  },

  shakeCamera: function () {
    var k = this.shakeDur > 0 ? this.shakeT / this.shakeDur : 0;
    camera.rotation.z = 0;                 // 先清上一帧的 roll，避免飞行模式累积
    if (k > 0) {
      var amp = this.power * k * k * 1.7;
      camera.position.x += (Math.random() * 2 - 1) * amp;
      camera.position.y += (Math.random() * 2 - 1) * amp * 0.8;
      camera.position.z += (Math.random() * 2 - 1) * amp;
      camera.rotateZ((Math.random() * 2 - 1) * amp * 0.021);
      var fov = 66 - this.power * k * 2.8;
      if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    } else if (Math.abs(camera.fov - 66) > 0.01) {
      camera.fov = 66; camera.updateProjectionMatrix();
    }
  },

  /* 每把武器一种命中爆发：形状、颜色、运动方式都不同 */
  burst: function (kind, p, power, color) {
    var self = this, i, m;
    function ringGeo(a, b) { return new T.RingGeometry(a, b, 40); }
    function addRing(r0, r1, op, size, life) {
      var mm = new T.Mesh(ringGeo(r0, r1), new T.MeshBasicMaterial({ color: color,
        transparent: true, opacity: op, side: T.DoubleSide, depthWrite: false,
        blending: T.AdditiveBlending, fog: false }));
      mm.position.copy(p); mm.quaternion.copy(camera.quaternion);
      mm.frustumCulled = false; scene.add(mm);
      self.rings.push({ m: mm, t: 0, delay: 0, size: size, ball: false, life: life });
    }
    function shard(geo, n, spd) {
      for (var q = 0; q < n; q++) {
        var sm = new T.Mesh(geo, new T.MeshBasicMaterial({ color: color, transparent: true,
          opacity: 0.88, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
        sm.position.copy(p); sm.frustumCulled = false; scene.add(sm);
        self.debris.push({ m: sm, v: new T.Vector3(irand(-spd, spd), irand(0.4, spd), irand(-spd, spd)),
          t: 0, life: 0.55 + irand(0, 0.35), spin: irand(-6, 6) });
      }
    }
    switch (kind) {
      case 'ling':                                   /* 零灵：三层六边涟漪，向外缓扩 */
        for (i = 0; i < 3; i++) addRing(0.82, 0.94, 0.8, 3.0 + i * 1.8, 0.62);
        break;
      case 'light':                                  /* 光：十字光刃 + 强闪 */
        addRing(0.70, 1.0, 0.95, 4.6 + power * 3.0, 0.34);
        shard(new T.OctahedronGeometry(0.24, 0), 8, 9);
        this.flash = Math.min(1, this.flash + 0.32);
        break;
      case 'frost':                                  /* 霜：碎冰棱晶四散 */
        shard(new T.TetrahedronGeometry(0.30, 0), 12, 6.5);
        addRing(0.88, 1.0, 0.55, 2.4, 0.50);
        break;
      case 'volt':                                   /* 雷：折线电弧 */
        var pts = [], arr = new Float32Array(20 * 3);
        for (i = 0; i < 20; i++) {
          var a = i / 19 * Math.PI * 2;
          arr[i * 3] = Math.cos(a) * (1.2 + (i % 3) * 0.8);
          arr[i * 3 + 1] = ((i % 4) - 1.5) * 0.8;
          arr[i * 3 + 2] = Math.sin(a) * (1.2 + (i % 3) * 0.8);
        }
        var lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(arr, 3));
        var ll = new T.LineLoop(lg, new T.LineBasicMaterial({ color: color, transparent: true,
          opacity: 0.95, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
        ll.position.copy(p); ll.frustumCulled = false; scene.add(ll);
        this.debris.push({ m: ll, v: new T.Vector3(0, 1, 0), t: 0, life: 0.32, spin: 9 });
        break;
      case 'wood':                                   /* 木：低速叶状碎块 + 地面扩散环 */
        shard(new T.OctahedronGeometry(0.22, 0), 7, 3.4);
        addRing(0.9, 1.0, 0.45, 2.0, 0.50);
        break;
      case 'wedge': case 'tri':                     /* 楔 / 三角：尖锐放射 */
        shard(new T.ConeGeometry(0.20, 0.65, 3), 9, 8);
        break;
      case 'stone': case 'rock':                    /* 岩：厚重碎块 + 尘环 */
        shard(new T.IcosahedronGeometry(0.34, 0), 10, 4.5);
        addRing(0.86, 1.0, 0.6, 3.4, 0.55);
        break;
      default:                                      /* 环 / 缠 / 雾 …：双环收束 */
        addRing(0.84, 1.0, 0.72, 2.8, 0.42);
        addRing(0.90, 0.96, 0.42, 1.6, 0.55);
    }
  },

  updateDebris: function (raw) {
    for (var i = this.debris.length - 1; i >= 0; i--) {
      var o = this.debris[i]; o.t += raw;
      o.m.position.addScaledVector(o.v, raw);
      o.v.y -= 13 * raw;
      o.m.rotation.x += raw * o.spin; o.m.rotation.y += raw * o.spin * 0.7;
      if (o.m.material) o.m.material.opacity = Math.max(0, 0.9 * (1 - o.t / o.life));
      o.m.scale.setScalar(1 + o.t * 0.8);
      if (o.t >= o.life) {
        scene.remove(o.m);
        if (o.m.geometry) o.m.geometry.dispose();
        if (o.m.material) o.m.material.dispose();
        this.debris.splice(i, 1);
      }
    }
  },

  reset: function () {
    this.stop = 0; this.scale = 1; this.amt = 0; this.flash = 0;
    this.glow = 0; this.power = 0; this.shakeT = 0; this.slowT = 0;
    if (this.pass) { this.pass.uniforms.uAmt.value = 0; this.pass.uniforms.uFlash.value = 0; }
  }
};

var usePost = !!(T.EffectComposer && T.RenderPass && T.UnrealBloomPass && T.ShaderPass);
var composer = null, bloom = null;
if (usePost) {
  composer = new T.EffectComposer(renderer);
  composer.addPass(new T.RenderPass(scene, camera));
  bloom = new T.UnrealBloomPass(new T.Vector2(window.innerWidth, window.innerHeight), 0.16, 0.55, 0.95);
  composer.addPass(bloom);
  IMPACT.pass = new T.ShaderPass(ImpactShader);
  composer.addPass(IMPACT.pass);          // 最后一个 pass：命中时做色差 / 闪白 / 暗角
}
