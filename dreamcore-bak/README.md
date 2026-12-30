# 无边界 · 梦核光影世界 —— 重构版源码

从 `dreamcore-world.html`（11,299 行 / 1.13 MB 单文件）拆出来的可维护版本。
**原始文件没有改动**，这里是一份独立副本。

```
dreamcore-src/
  index.html          156 行  只剩 HTML 骨架 + 资源引用（末尾带 test.js 的存在性加载器）
  css/main.css         61 行  全部界面样式
  vendor/               9 个   three.js r128 与后处理（原为内联）
  js/                  35 个   游戏逻辑，按载入顺序编号
  js/test.js                   调试文件：存在才加载，删掉即退出调试模式
```

## 怎么跑

双击 `index.html` 即可，不需要本地服务器。

用的是普通 `<script src>`（不是 `type="module"`），所以 `file://` 下不会被 CORS 拦住。代价是所有文件共享同一个全局作用域，不能 `import/export`。

## 载入顺序

`index.html` 里 36 个 `<script>` 的先后顺序就是执行顺序，**不能打乱**：后面的文件可以调用前面的函数，前面的文件不能在「载入那一刻」就去用后面的东西（函数体内运行时调用没关系，那时候全都加载完了）。

| # | 文件 | 行数 | 职责 |
|---|---|---|---|
| 01 | 00-config.js | 93 | 全局常量、配色表、数学工具 |
| 02 | 10-world-data.js | 235 | 山脉高度场、湖泊形状 |
| 03 | 20-scene.js | 94 | 渲染器、场景、相机、光照、天空 |
| 04 | 25-postfx.js | 307 | 打击感：卡刀、震屏、冲击环、泛光 |
| 05 | 30-reflection.js | 307 | 实时平面反射、湖面倒影贴图 |
| 06 | 35-materials.js | 215 | 世界材质与着色器注入 |
| 07 | 40-grass.js | 274 | 草几何、草浪、碎块 |
| 08 | 45-chunks.js | 406 | 碰撞体集合、区块生成与刷新 |
| 09 | 50-collision.js | 58 | 地面 / 山 / 树 / 湖 的碰撞查询 |
| 10 | 55-hero-isles.js | 245 | 微尘、手绘玩家本体、浮岛与登岛 |
| 11 | 60-interaction.js | 184 | 踩草倒伏、涉水下潜 |
| 12 | 65-input.js | 300 | 键鼠输入、第三人称相机、界面开关 |
| 13 | 70-main-loop.js | 100 | 主循环、性能统计、启动装载 |
| 14 | 75-combat-core.js | 119 | 战斗基础常量、资源上限、招式表 |
| 15 | 78-combat-pieces.js | 427 | **碎块系统**：把中心身体 / 头部切成十几块，常驻跟随，死亡脱离 |
| 16 | 80-combat-actor.js | 753 | 环境贴图、PBR 材质、武器几何、Actor 构造 |
| 17 | 81-combat-moves.js | 818 | 招式 MOVES、Actor 原型（出招 / 武器 / 命中） |
| 18 | 82-combat-resources.js | 865 | 势能与破绽、三层进攻、三流派、危攻击、裂痕 |
| 19 | 83-combat-shatter.js | 727 | 碎裂、核心破碎、复活、残灵、格挡 |
| 20 | 84-combat-hud.js | 405 | HUD 渲染、武器轮盘、战斗面板交互 |
| 21 | 85-combat-step.js | 85 | 每帧流水线 `step()` |
| 22 | 86-combat-duel.js | 380 | 贴身刀砍、砍落部件、群殴战术、事件驱动复活 |
| 23 | 87-combat-trees.js | 164 | 可砍巨树 |
| 24 | 88-combat-parts.js | 125 | 部位切割、核心死亡判定 |
| 25 | 89-combat-guard.js | 328 | 分层格挡、完美弹开、识破、RESPAWN 复活体系 |
| 26 | 90-combat-trail.js | 500 | 武器运动轨迹 |
| 27 | 91-combat-v17.js | 190 | V17 分层格挡、旋剑水幕、分色 |
| 28 | 92-combat-ai.js | 219 | V20 环形包围、V21 跃起攻防 |
| 29 | 93-combat-v22.js | 244 | V22 八方位战术、V22FEEL 打击时序、V22FX 属性特效 |
| 30 | 94-combat-v24.js | 225 | V24 石膏式碎裂 |
| 31 | 95-combat-v25.js | 278 | V25 程序化裂纹遮罩与法线 |
| 32 | 96-combat-water.js | 148 | V24B 按裂痕切块、水吞噬、水中重组 |
| 33 | 97-char-skins.js | 97 | V24C 角色几何造型 |
| 34 | 98-combat-v27.js | 508 | V27 碎片拼合式碎裂（**现已让位给 78，默认不生成**） |
| 35 | 99-boot.js | 122 | V28 战场规则、公开 API `COMBAT`、启动 `animate()` |
| 36 | test.js | 105 | **调试文件**：Tab 生成不可操控的镜像实体（index.html 里探测存在才加载） |

## 第二轮改动（碎块系统 / 调试文件 / 关闭裂纹）

### 1. 调试文件 `js/test.js`：存在才加载

`index.html` 末尾有一段十几行的加载器，用 `createElement('script')` 去加载 `js/test.js`：

- 文件存在 → 顶部中间弹一条「调试模式 · 已加载 js/test.js」的提示条，同时在战斗日志里写一行；
- 文件不存在 → `onerror` 静默吞掉，不报 404、不影响游戏。

想退出调试模式：把 `js/test.js` 删掉（或改名）即可，不用改任何代码。用 `<script src onerror>` 而不是 `fetch` / XHR，是因为 `file://` 下 `fetch` 会被浏览器拦，只有脚本标签这条路在双击打开时也稳。

### 2. Tab 生成镜像实体（软复制）

`test.js` 里 `DBG.spawn()`：按 Tab 在**玩家脚下原地**生成一个和玩家一模一样的实体。

- 躯体不是重新写一遍建模代码，而是 `heroBody.clone(true)` 深克隆玩家已经建好的那一副，几何、材质、碎块全部共用；
- 再 `new Actor({root, shell, …})` 接管（`external: true` 这条路本来就是给"接管现成躯体"准备的），所以它有真实受击部位、会走命中链，但不接键盘输入、不跑 AI，`pos` 也不会被主循环推动；
- 不进 `enemies` 数组，所以**不影响波次清空判定**；`side: 'dummy'`，被打也不会改玩家/敌人的击杀统计；
- **可以被真的砍死**：它不是玩家也不是首领，死亡阈值按普通小怪走——核心（头 / 胸）累计 3 次命中、且身体崩到阈值（`checkDeath` 的渐进死亡）就会碎裂解体。死亡调的是原型上的 `shatter`，斩首 / 腰斩 / 贯穿演出、碎块脱离、板片、水全走真实流程；`DBG.attachDeath` 只把「它不该沾的东西」撤销：不算波次 / meta 击杀（否则会提前清波）、不占真实尸体的「残灵重组」名额、死后不挂浮空核心、尸体立刻退出受击目标表。
- <kbd>Y</kbd> = 让最后一个活着的镜像立刻死亡（`DBG.kill` → 走同一套死亡流程）。只想看碎块脱离、不进死亡流程时，控制台调 `DBG.dropLast()`。
- **死亡演出会自己跑完、不留东西**：镜像不在 player / enemies 任何一条更新链里，`Actor.update` 没人调它，所以碎块、板片、水柱原本会停在第 0 帧，一直悬在那儿。`DBG.addCorpse` 把尸体登记进 `DBG.corpses`，再把推进挂到 `PIECE.update`（主循环每帧都调它）上：`updateShards` 让板片/碎块落地、被水吸下去、到期自删，水柱 3.6s 后淡出，全部清干净后 `DBG.reap` 把整副 `root` 从场景摘掉（连 `WaterFx` 那根挂在 `scene` 上的水柱一起）。共享几何/材质一律不动，只删自己克隆出来的板片与材质。
- 机器慢、懒得等可以控制台 `DBG.fastForward(24)` 直接跑完 24 秒演出。
- 上限 4 个**活着的**镜像，防止连按把内存刷爆；死掉的不占名额，按 B 重置战场时 `DBG.clear()` 一并清掉（含地上还没沉完的碎块）。

### 3. 受击裂纹全部关掉

`js/78-combat-pieces.js` 顶部有开关 `PIECE.crackVisuals = false`，命中即生效：

- `Actor.prototype.addCrack` 在开关关闭时**只往 `cracks` 里压一条 `{ghost:true}` 虚记录就返回**，不建几何裂纹、不跑 V24 石膏飞屑、不画 V25 裂纹贴图、不喂 V26 格栅；
- 为什么还留着计数：`cracks.length` 同时被当成"伤害累积"和"死亡阈值"在用（`applyHitCore` 的 `>= MAX_CRACKS`、`checkDeath` 的 `partsGone >= MAX_CRACKS*0.34`），直接清空会让死亡永远不触发。所以**视觉去掉了，计数语义原样保留**；
- 连带把界面/日志里的「裂痕 N 道」改成「累积冲击 N 击」，因为身上已经没有裂纹可数了；
- `clearCracksBase` 加了 `typeof g.traverse === 'function'` 的判断，虚记录没有网格，跳过。

把 `PIECE.crackVisuals` 改回 `true` 就恢复原样。

### 4. 中心身体 + 头部切成十几块（`js/78-combat-pieces.js`）

只切两处：**中心身体**（胸口那个大菱形）和**头部**（开孔球壳）。其余部件（肩翼、V 形折带、收腰、下肢锥、颈下三角…）保持原样不动。

做法不是"用方块硬拼出一个人形"，而是**拿原网格的三角形去聚类**：

1. 把目标网格读成三角形列表（顶点按位置去重，法线按角点各自保留，球壳那种"逐面法线"才不会被切坏）；
2. 三角形太少就先细分（只拆面，顶点全落在原面上，外形一点不变——八面体只有 8 个面，不细分切不出 14 块）；
3. 用「最远点采样」挑 14（身体）/ 12（头）个种子三角形，再把每个三角形分给最近的种子（近似 Voronoi），块大小接近，不会一块占半个身子；
4. 每块把**外表面照抄原三角形**（顶点、法线完全一致），只在本块独有的边界边上朝"体内一点"收一个锥面封口，所以每块都是封闭的厚块，从任何角度看都没有破洞。

结果：碎块顶点就是原网格顶点，**拼起来的外观和整块建模逐像素一致**。原网格保留、只是 `visible = false`；碎块挂在一个和原网格同一位姿的 `pieceHolder` 组里，每帧同步位姿，所以角色摇头、起跳、被击退时碎块跟着走。

几个关键参数都在 `PIECE` 对象里：`CHEST_N` / `HEAD_N`（切几块）、`GRAVITY`、`SINK_DELAY`（落地后几秒开始下沉）、`SINK_SPEED`。

**旧的 V26 格栅碎裂已让位**：`PIECE.v26 = false` 时 `V26.ensure()` 直接返回 `null`，不再生成 3×3×2 的方格替身（两套都在画同一副身体会互相遮挡）。代码没删，把它改回 `true` 就能切回旧演出。

### 5. 死亡时碎块脱离（单独一个方法）

`PIECE.detach(actor, style)` 是**独立方法**，`shatterBody` 里只调它一行，以后要换死亡演出只改这一处：

- 每块用**共享几何 + 共享材质**造一个新网格（软克隆，不复制几何数据），从 `matrixWorld` 里解出世界位姿扔进场景；
- 初速度 = 从身体中心向外的径向 + 一点向上 + 随机，`style === 'decapitate'` 时头部碎块额外加速（配合斩首演出）；
- `PIECE.update(dt)` 里推进：`v.y -= GRAVITY*dt` → 落地检测（`groundAt` + 该块自己的"贴地半径"）→ 反弹两次以内 → 静止 → `SINK_DELAY` 后开始下沉、同时缩小，最后从场景移除；
- 复活（`respawn`）时 `PIECE.restore(actor)` 把碎块放回身上、清掉地上的残块。

每帧的落地/下沉只遍历还活着的碎块，全部沉完数组就空了，不占每帧开销。

## 第三轮改动（镜像可打 / 碎块相邻关系 / 掉落块碰撞）

### 1. 镜像实体现在打得到了（`81` / `test.js` / `90` / `85`）

两个原因叠加，都要修：

- **命中只针对锁定目标**：出招时只判 `player.other`（= `enemies[0]`），镜像不在候选里。现在 `81-combat-moves.js` 顶部有 `var EXTRA_TARGETS = []` 和 `hitCandidates(self, other)`，挥砍按「锁定对手 → 额外目标」的顺序依次试，谁在刀锋上打谁，一件武器一招只记一次。`M.sweep`（旋扫）、`90-combat-trail.js` 的环绕刮伤、`85-combat-step.js` 的环绕旋斩也一并认这张表。
- **镜像的 `pos.y` 是 0**：摄像机胶囊判定用 `other.pos.y + 1.0 ~ BODY_TOP`，而玩家实际站在 `y≈-10`，竖直方向完全错开。`test.js` 生成镜像后 `d.pos.copy(player.pos)` 并同步 `root.position`。
- 顺手放开一处边界：`tryHit` 的方向扇形判定在「水平距离 < 0.45m」时自动失效 —— 镜像就生成在脚下，方向向量没有意义，否则叠在一起的两个人永远互相砍不到。

`DBG.spawn()` 会把镜像推进 `EXTRA_TARGETS`，`DBG.clear()` 里同步移出。镜像不进 `enemies`（`stepWaveAndMoonrite` 用 `enemies[1..]` 统计存活，进去会被算成波次敌人）。

### 2. 碎块相邻关系（预处理，`PIECE.linkChunks`）

`buildChunk` 除了几何，还返回本块的 `seam`（切面边，块与块之间那条缝的线段，源网格局部坐标）。`linkChunks(chunks)` 按「同一条切面边被两块共用」判定相邻，产出 `[{a, b, edges, pts}]`：

- `a` / `b` 碎块下标，`edges` 共用边条数（接缝越长越大），`pts` 接缝线段坐标平铺。
- 结果挂到 `pieces[i].neighbors`（双向）与 `body.parts[i].links`。
- 玩家实测：头 12 块 / 31 条链接、胸 14 块 / 34 条链接，每块 4–6 个邻居。

以后做「裂缝从这条缝张开 / 张力沿邻居传递 / 先崩一块再连锁」直接取 `links` 的 `pts` 和 `neighbors` 就行，不用再算一遍。

### 3. 掉落的块 vs 还没掉的块（`PIECE.collideAttached`）

`PIECE.collideAttached = true`（默认开）：

- `collectSolid()` 收集还挂在身上的块（世界坐标 + 各自 `rest` 半径），缓冲在 `_solidPool` 里复用，不每帧 new；
- 每块下落的块对它做球-球分离（`pushOutOfSolid`），迎面撞上（`vn<0`）才反弹 1.45 倍并衰减自旋，避免被卡住；
- 只推掉落的块，挂着的身体视为不动的一方 —— 以后要让身体反向受力，在 `pushOutOfSolid` 里按质量比分配位移即可。

现状很难看出来（整副身体一起脱离）；按 `Y` 让镜像碎块脱离、或以后做「逐块解体」时就会体现。`PIECE.debugSolids` / `PIECE.debugPushes` 两个计数可用于确认这条路径真的跑了。

### 4. 砍落 / 碎屑不再克隆已被接管的中身与头

碎块系统接管头与胸身之后，`src` 原件只是 `visible = false`，几何还在。原来有两处会把它再克隆一份扔到地上：

- `chopPart`（`86`）每砍落一块部件就克隆整块原件、**按原尺寸**飞出（砍头就是一颗跟原建模一样大的头躺在草地上，缩 10 秒才消失）；
- `spawnShards` / `spawnVideoPlates`（`82` / `89`）也拿这些 mesh 当碎屑来源。

现在：

- `chopPart` 先查 `PIECE.holderOf[mesh.uuid]`，命中说明这块已被碎块系统接管 → **只隐藏持有组留缺口，不再克隆整块**；其余部件（腿 / 肩 / 翼 / 棱环）照旧飞出。
- 新增 `dropPieceParts(list)`（`78` 末尾）：从碎屑来源里滤掉被接管的 mesh，全被接管时保留原列表兜底。`spawnShards` 与 `spawnVideoPlates` 都过一遍。

于是死在地上只剩两样东西：PIECE 自己的 26 块真实碎块（落地 → 沉入地下），以及设计好的板片 / 碎屑（`≤1.45` 的方块、`1.7` 核心、`2.4` 方块头）。不再出现「原建模整块掉在地上」的残影。

**板片 / 碎屑已整体关掉**：`js/78-combat-pieces.js` 顶部有 `var DEATH_FX = { shards:false, plates:false }`，

- `shards` 管 `spawnShards`（死亡 30 块、核心碎裂 14 块克隆碎屑），
- `plates` 管 `spawnVideoPlates`（46~58 片方块板片 + 方块头 + 核心方块）。

`83-combat-shatter.js` 里三处调用都加了开关判断。默认全关后，死亡只留下 PIECE 的真实碎块；想恢复旧演出把对应项改 `true`。`chopPart` 的「断肢整片飞出」不属于这一套，仍然保留（那是命中反馈，不是碎屑）。

## 第八轮改动：镜头被挡就拉近

从「视角旋转中心」（角色的取景点 `heroPos.y + 6.6`）到机位这条线上有树 / 山坡 / 石头，就把机位沿**同一条线**拉近，直到看得见人。

- `js/50-collision.js` 末尾新增 `cameraReach(ox, oy, oz, ux, uy, uz, maxLen)`：
  - 地形：沿射线粗采样 8 次 + 二分 5 次，射线低于 `groundAt + 0.75` 算被挡；
  - 碰撞体：`cyl` 解 2D 圆方程，再用 `[y0 - 0.6, y1 + 0.6]` 判高度（从树冠上方掠过不算挡）；`sphere` 解 3D 球；`meadow` / `lake` 跳过；
  - 命中后回退 `0.22m` 防贴面，先用 `|dx| / |dz| <= best + 10` 粗剔，返回最近距离（下限 `0.6`）。
- `js/65-input.js`：`CAM_OCCLUDE` 总开关、`CAM_MIN_FACTOR = 0.06`、`CAM_HIDE_DIST = 4.5`、`camNear`（1 = 原距离）。
  - 只减不增：被挡立刻吸附（`k2` 用 20 收敛），视线通了按 `2.6/s` 缓推回，避免来回抖；
  - 机位按 `O + V * camNear` 重算，`lookAt` 不变，所以只是远近变化，方向不跳；
  - 机位离旋转中心近于 `4.5m` 时把 `heroBody.visible = false`（贴脸会看到模型内壁），退开自动还原；只在 `player.state === 'shell'` 时接管，不干扰死亡 / 复活；
  - 自由飞行（G）分支不受影响，`R` 重置会一并把 `camNear` 复位。

## 相对原文件改了什么

1. **残留清理**：删掉网页编辑器的导出痕迹（`data-page-node-id`、`<!--pnid:-->` 注释、`/page/page_comm/inject.js` 引用），那是控制台里唯一一条 404 的来源。
2. **CSS 分离**：原 `<style>` 整块搬到 `css/main.css`。
3. **vendor 外置**：9 个内联依赖搬到 `vendor/`，合计约 616 KB，`file://` 照常可用。
4. **去补丁化**：原来同一个函数被 V11…V28 反复包了 9 层、7 层、4 层（`_orig` / `_v` 包装叠了 44 处），全部摊平成单一函数；顺手删掉一份永远跑不到的死代码和 34 个 `window.__V*_OK` 调试标记。
5. **JS 拆模块**：从 9,860 行单脚本拆成 34 个文件；原来那个包住全部战斗代码的 `(function(){…})()` 也去掉了，战斗部分现在把对外接口集中在末尾的 `var COMBAT = {...}` 里。
6. **第二轮**：新增 `js/78-combat-pieces.js`（碎块）与 `js/test.js`（调试镜像），关闭受击裂纹，V26 格栅碎裂让位。
7. **第三轮**：修好「镜像实体打不到」（`EXTRA_TARGETS` + `hitCandidates` + 同步 `pos`），碎块相邻关系预处理（`linkChunks`），掉落块与挂身碎块的碰撞（`collideAttached`）。
8. **第八轮**：镜头遮挡拉近（`cameraReach` + `camNear` + 贴脸隐身），板片 / 碎屑由 `DEATH_FX` 整体关掉。

## 改代码时注意

- **新增的顶层变量都会变成 `window` 上的全局变量**（目前 376 个）。别用 `top` `name` `status` `length` `self` `location` 这类浏览器只读属性当变量名，严格模式下会直接报错。
- 改界面样式 → `css/main.css`；改战斗数值 → `js/75-combat-core.js` 的 `RES` / `MOVES`；改出招手感 → `js/81-combat-moves.js`。
- 碎块相关全在 `js/78-combat-pieces.js` 顶部的 `PIECE` 对象里：`CHEST_N` / `HEAD_N` 切几块、`GRAVITY` 重力、`SINK_DELAY` 落地后多久下沉、`crackVisuals` 裂纹开关、`v26` 旧格栅开关、`collideAttached` 掉落块与挂身碎块碰撞开关。
- 想让某个部件也变成碎块：给它的 mesh 打一个 `userData.piece = 'chest'`（或 `'head'`）就行，`Actor` 构造时会自动切（见 `js/55-hero-isles.js`、`js/80-combat-actor.js` 里的标记）。

## 还没修的（等你说）

- 刷怪 / 复活规则本身的三套冲突（你说了先不管）。
- 1280×720 等矮屏下 `#combat` 底部 4 个按钮被裁、`#help` 和 `#combat` 重叠、日志区可视高度只有 87px（最新一条常常看不见）。
- 界面上写「七连招」，实际只有 4 招。