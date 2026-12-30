/* ====================================================================
   渲染器 / 场景 / 相机 / 光照 / 天空
   文件：js/20-scene.js    载入顺序：03 / 34
   说明：这是从单文件 dreamcore-world.html 拆出来的第 3 段，
         按上表顺序用普通 <script> 引入，彼此共享全局作用域。
   ==================================================================== */
'use strict';

/* ======================= 渲染器 / 场景 ======================= */
var renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
var pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputEncoding = T.sRGBEncoding;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = EXPOSURE;
renderer.setClearColor(0xb9b3a7, 1);
document.body.appendChild(renderer.domElement);

var scene = new T.Scene();
scene.fog = new T.Fog(FOG_COLOR, FOG_NEAR, FOG_FAR);
var camera = new T.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.1, 4200);
camera.rotation.order = 'YXZ';
camera.position.set(0, 20, 0);

scene.add(new T.AmbientLight(0xd8d2c4, 0.16));
scene.add(new T.HemisphereLight(0xe0dccf, 0x6b7880, 0.44));
var sunLight = new T.DirectionalLight(0xf4d2a2, 0.86);   // 暖色主光：把山的受光面照亮
sunLight.position.set(-420, 340, -560);
scene.add(sunLight);
var rimLight = new T.DirectionalLight(0xa8c2d8, 0.32);   // 冷色补光：背光面有层次，山不再是透明的一片
rimLight.position.set(520, 260, 480);
scene.add(rimLight);

var SUN_DIR = new T.Vector3(-0.46, 0.36, -0.81).normalize();

/* 暖白午后黄昏天空：地平线蜜色，天顶暖白，太阳方向大片亮斑 */
var sky = new T.Mesh(
  new T.SphereGeometry(2400, 40, 24),
  new T.ShaderMaterial({
    uniforms: { uSun: { value: SUN_DIR } },
    side: T.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: [
      'varying vec3 vD; uniform vec3 uSun;',
      'void main(){',
      '  float h=clamp(vD.y*0.5+0.5,0.0,1.0);',
      '  vec3 c=mix(vec3(0.83,0.765,0.665),vec3(0.545,0.585,0.635),smoothstep(0.26,0.96,h));',
      '  float sd=max(dot(vD,uSun),0.0);',
      '  c+=vec3(0.115,0.078,0.036)*pow(sd,9.0);',
      '  c+=vec3(0.075,0.052,0.024)*pow(sd,90.0);',
      '  c+=vec3(0.018)*exp(-pow((h-0.50)*6.0,2.0));',
      '  gl_FragColor=vec4(c,1.0);',
      '}'
    ].join('\n')
  })
);
sky.renderOrder = -1000; sky.frustumCulled = false;
scene.add(sky);

function radialTexture(stops) {
  var c = document.createElement('canvas'); c.width = c.height = 256;
  var ctx = c.getContext('2d');
  var g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  return new T.CanvasTexture(c);
}
var GLOW_TEX = radialTexture([
  [0, 'rgba(255,250,232,1.0)'], [0.20, 'rgba(255,238,205,0.72)'],
  [0.48, 'rgba(255,228,190,0.20)'], [1, 'rgba(255,225,190,0)']
]);
var DOT_TEX = radialTexture([
  [0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,250,238,0.8)'],
  [0.65, 'rgba(255,244,225,0.22)'], [1, 'rgba(255,240,220,0)']
]);

/* 一个比较大的太阳：圆盘 + 双层光晕，永远朝向相机 */
var sunGroup = new T.Group();
var sunDisc = new T.Mesh(
  new T.CircleGeometry(150, 64),
  new T.MeshBasicMaterial({ color: COL.sun, fog: false, transparent: true, opacity: 0.72, side: T.DoubleSide, depthWrite: false })
);
sunGroup.add(sunDisc);
var sunRing = new T.Mesh(
  new T.RingGeometry(150, 174, 64),
  new T.MeshBasicMaterial({ color: COL.sunEdge, fog: false, transparent: true, opacity: 0.26, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })
);
sunGroup.add(sunRing);
var sunGlow = new T.Sprite(new T.SpriteMaterial({ map: GLOW_TEX, color: 0xf0dcb4, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.30 }));
sunGlow.scale.set(810, 810, 1);
sunGroup.add(sunGlow);
sunGroup.renderOrder = -900;
scene.add(sunGroup);
