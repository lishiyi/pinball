# 《地牢萌弹》（Poko Pinball Dungeon）实施计划

## 目标概述

在 `lishiyi/pinball` 仓库构建一款面向 **iPhone 主屏幕模式（Standalone PWA，iOS 16.4+）**、托管于 **GitHub Pages**（`https://lishiyi.github.io/pinball/`）的可爱奇幻画风地牢迷宫弹珠台探险游戏——**《地牢萌弹》（*Poko Pinball Dungeon*）**。

- **核心玩法**：分支迷宫地图（3 层 × 5 步，单局 12–16 分钟）+ 单屏实时物理弹珠台战斗/机关房。
- **收集与养成**：21 种原创软萌奇幻萌宠（4 大属性 + 7 条 2 段进化线 + 3 只出战小队技能）+ 18 种局内遗物构筑 + 局外图鉴/升星进化与轻度营地永久养成 + `PKP1.` 压缩校验存档码。
- **美术与手感**：软萌绘本贴纸风（27 张统一风格 WebP 精灵 + 离屏光晕缓存 + Retina Canvas 2D 果冻动效）+ 帧率无关 480Hz 子步进物理引擎 + 左右独立/单手同步双操控 + Web Audio 可爱合成音效。
- **工程与分期**：按 **M0 → M4 五阶段里程碑**推进，以 **M1 物理垂直切片真机手感**为关键闸门；内置存档迁移、修饰器管线、事件总线、可插拔机关、分流 PRNG、纯异步存储适配器与双路径增量 PWA 热更新体系。

---

## 已拍板决策

> [!IMPORTANT]
> 以下关键决策均已确认，后续会话可直接按本计划从 **M0** 开始推进：
> 1. **游戏命名与标识**：中文名 **《地牢萌弹》**，英文副标题 ***Poko Pinball Dungeon***，存储与缓存前缀 `pokopinball:` / `pokopinball-`，存档码前缀 `PKP1.`。
> 2. **萌宠规模**：共 **21 只**（7 条 2 段进化线 = 14 只 + 4 只稀有单形态 + 3 只 Boss 幼体），配合 3 只 Boss 成体与 3 只召唤怪共 27 张精灵。
> 3. **HP 经济平衡**：采用 **三合一组合**（① 全场共享单怪行动队列 + ② 怪物低伤 5–14 HP / 掉球 8 HP + ③ 战后回复 8–10 HP & 跨层回复 25% HP），并在 M2 用自动挡板机器人跑无头模拟校验通关率。
> 4. **SW 更新机制**：采用 **双路径收敛**（路径 A：日常发版走 `buildId` → `SYNC_DELTA` → `SYNC_COMPLETE` 弹更新条；路径 B：`sw.js` 变更走 `waiting` → `SKIP_WAITING` → `controllerchange`），且旧 chunk 推迟到新页面启动后再安全 `PRUNE`。
> 5. **单局长度与分期**：**3 层 × 5 步**（单局 12–16 分钟）；按 **M0 → M1（真机手感闸门）→ M2 → M3 → M4** 渐进交付。

---

## 分期实施里程碑（先验手感，再铺内容）

```mermaid
flowchart LR
    M0["M0 脚手架+PWA+CI\n(iPhone 安全区/竖屏/音频实测)"]
    M1["M1 物理垂直切片 [关键闸门]\n(480Hz物理/高度540-620实测/托球/?debug=1)"]
    M2["M2 核心玩法闭环\n(初始3选1/6遗物/1层5步+Boss/捕获/平衡模拟)"]
    M3["M3 内容铺满\n(27张WebP精灵/21宠+进化升星/18遗物/3层/营地)"]
    M4["M4 视听打磨与发布\n(离屏光晕/3套BGM/完整图鉴/PKP1存档码/验收)"]

    M0 --> M1 --> M2 --> M3 --> M4
```

| 里程碑 | 交付内容 | 验收闸门 |
| :--- | :--- | :--- |
| **M0** | Vite + React + TS + Tailwind 脚手架、GitHub Actions CI（typecheck → test → build → deploy）、iPhone Standalone PWA 骨架（安全区、横屏遮罩、3 层 SW 双路径、`version.json`）、Web Audio 音频解锁测试页 | 推送 `main` 后可在 iPhone 主屏幕全屏打开，安全区/横屏提示/首次触摸发声正常 |
| **M1** | **先写 `physics.test.ts`（TDD 先行：30/60/120fps 一致性 + `1650 u/s` 防穿模）再实现引擎**；可配置高度（`540 / 600 / 620`）弹珠台、真实 `dt` 480Hz 累加器物理（`MAX_BALL_SPEED = 1650`）、旋转挡板托球与尖端抽射调参、发射槽/右挡板切换、Canvas 矢量占位怪与蘑菇、`?debug=1`（线框/FPS/高度切换/种子/自动挡板机器人） | 30/60/120fps 轨迹一致与 `1650 u/s` 防穿模单测先红后绿；iPhone 主屏幕真机实测手感并锁定最终台面高度 |
| **M2** | 新手「初始三选一」、3 只初始萌宠技能（Canvas 矢量可爱占位）、6 种遗物、第 1 层 5 步分支地图（含篝火房/宝箱房/大菇王 Boss）、统一爱心捕获环（含未解锁防误杀）、断点续玩与 100 局无头平衡模拟脚本 | 能从开局完整打通第 1 层并捕获萌宠；无头平衡脚本确认普通/高手单房掉血达标 |
| **M3** | 生成并切割 27 张绘本 WebP 精灵（24 张 3×3 网格 + 3 张单图高清 Boss）、补齐 21 只萌宠与进化升星、18 种遗物、3 大地牢群落与 3 位 Boss、营地 5 项星币升级与迁移单测 | 全 3 层可通关，浏览器自动化校验 27 张 WebP 零裂图，增量更新仅拉变更文件 |
| **M4** | 离屏光晕缓存与果冻动效、3 套地牢程序化 BGM、完整懒加载弹窗（图鉴/编队/营地/设置）、`PKP1.` deflate+CRC32 存档码、全量单测与多视口浏览器验收 | CI 全绿、iPhone SE (375×667) 与 iPhone 15/16 Pro 视口零裁切零报错 |

---

## 系统与核心玩法设计

### 1. 完整状态机与页面流转

```mermaid
flowchart TD
    Boot["启动检测\n(加载存档 / 版本迁移 / PRUNE旧缓存)"] -->|首次游玩| Starter["初始萌宠三选一\n(小火狐 / 泡泡獭 / 嫩叶刺猬)"]
    Boot -->|已有存档| Home["营地首页\n(继续探险 / 新探险 / 编队 / 图鉴 / 营地强化 / 设置)"]
    Starter --> Home

    Home -->|存在断点| Map["地牢迷宫分支地图\n(3层 × 5步分支路线)"]
    Home -->|新开一局| Map
    Home --> Squad["出战小队编成 (1~3只)"]
    Home --> Dex["萌宠图鉴 & 进化升星 & 遗物图鉴"]
    Home --> CampUp["营地星币强化"]
    Home --> Settings["设置 / 操控模式 / PKP1存档码"]

    Map --> Room["弹珠台房间\n(普通怪 / 精英捕获 / 宝箱 / Boss)"]
    Map --> Bonfire["篝火休憩房\n(回血 / 当场孵蛋 / 技能升级)"]
    Bonfire --> Map

    Room <-->|手动暂停 / visibilitychange 切后台| Pause["暂停弹窗\n(继续 / 音效 / 放弃本局)"]
    Pause -->|放弃本局| Result["探险结算\n(新图鉴 / 星币 / 通关徽章)"]

    Room -->|普通/精英/宝箱通关| Reward["战利品结算\n(战后回血 / 遗物三选一 / 星币 / 糖果)"]
    Reward --> Map
    Room -->|第 1、2 层 Boss 通关| BossReward["层底 Boss 结算\n(首通赠幼体 / +25%跨层回血)"]
    BossReward -->|进入下一层| Map
    Room -->|第 3 层 Boss 通关 / 小队 HP 归零| Result
    Result --> Home
```

### 2. 新手开局与小队编成（1–3 只）
- **初始三选一**：首次启动进入温馨领养界面，从 **🔥 小火狐 / 💧 泡泡獭 / 🌿 嫩叶刺猬** 中选择初始队长，附赠 **50 星星币**。
- **不满 3 只小队处理**：编队允许 **1–3 只**出战；空槽位显示虚线贴纸卡，战斗底栏仅渲染已上阵萌宠并自动居中对齐。第 1 层前 2 战保底最终捕获率 `≥ 85%`，引导玩家迅速凑齐 3 宠小队。

### 3. 战斗、HP 经济与成长数值规格

- **单局与单房节奏**：
  - 全程 **3 层 × 5 步**（约 9 个常规/精英/宝箱房 × 45–60s + 3 个篝火房 × 15s + 3 个 Boss 房 × 90s ≈ **12–16 分钟**），每房之间自动保存断点。
- **队长弹珠与属性克制**：
  - 第 1 槽（队长）决定主弹珠外观与撞击属性；队员主动技能按各自属性结算。
  - **克制循环**：🔥火苗 → 🌿嫩叶 → 💧泡泡 → 🔥火苗（克制 **`1.35×`**，被克制 **`0.85×`**）。
  - **✨ 星光系**：攻击与受击对所有属性（含星光）均为 **`1.0×`**；独特优势为 **全队能量充能效率 `+20%`**。
- **伤害公式**：
  $$\text{Damage} = \max\Big(1,\ \text{round}\big(\text{BaseAtk} \times \text{SpeedFactor} \times \text{ElementMult} \times \text{ComboMult} \times \text{BreakMult} \times \text{ModifierMult}\big)\Big)$$
  - `BaseAtk`：上阵小队加权攻击（3 只：50%/25%/25%；2 只：65%/35%；1 只：100%）× 营地打蜡加成。
  - `SpeedFactor`：`clamp(impactSpeed / 700, 0.70, 1.85)`（配合 `1650 u/s` 限速，让尖端大力抽射显著高于根部轻挑）。
  - `ComboMult`：`1 + min(combo, 30) × 0.03`（上限 `1.9×`）；`BreakMult`：敌人破防眩晕时 `1.5×`。
- **HP 经济与共享行动队列（经数值验算）**：
  - 全队共享一条总 HP（初始 `100` + 营地「暖心帐篷」每级 `+10`）。
  - **共享敌人行动队列**：同一时间场上**最多只有 1 只**敌人处于蓄力倒计时（头顶高亮蓄力环，其余怪待机）；该怪出手或被破防后，蓄力焦点自动轮转至下一只存活怪。倒计时周期：普通怪 `9–11s`、精英 `8–9s`、Boss `10–12s`。
  - **伤害与掉球数值**：
    - 敌人攻击伤害：普通怪 **5 / 6 / 8 HP**（1/2/3 层），精英 **8 / 9 / 11 HP**，Boss **10 / 12 / 14 HP**。
    - 掉球惩罚（无泡泡护盾/救球遗物时）：扣除 **8 HP**、清空连击，0.6s 后自动送回右侧发射槽（发球附带 1.5s 底部泡泡保护）。
  - **战后与跨层回复**：
    - 战斗房通关回复 **`+8 HP`**（精英房 **`+10 HP`**）；
    - 跨层进入下一地牢时**继承当前 HP 并自动回复 `+25% 最大 HP`**（不超过上限）。
  - *平衡验算*：第 1 层 60s 普通房约 5–6 次单怪蓄力；普通玩家打断 50% 受击 ~14 HP + 掉球 1 次 8 HP − 通关回血 8 HP ≈ **净掉血 14 HP/房**（高手净掉血 4–10 HP/房），配合篝火 `+40%` 完整支撑 3 层节奏；M2 使用自动挡板机器人跑 100 局脚本自动校验。
- **技能充能、局内升级与图鉴进化/升星**：
  - **技能充能**：撞击怪物 `+12`、弹跳机关 `+6`、符文 `+10`（星光系 `×1.2`），上限 `80–120`。满能点头像 / 上滑 / 自动放技立即释放（0.12s 闪光不打断球路）。
  - **篝火房「本局技能 +1 级」**：每只萌宠局内技能初始 `Lv.1`，上限 **`Lv.4`**；每升 1 级技能倍率/持续时间 **`+20%`** 且所需充能 **`-8%`**。
  - **局外进化与升星**：
    - **进化**：未进化萌宠消耗 **`5` 颗对应糖果**一键进化为二段形态（解锁新立绘、基础攻击 `+25%`、技能特效强化）。
    - **升星**：终阶形态（进化后 / 单形态稀有 / Boss 幼体）支持 **`1★ → 5★`**，各星消耗 **`5 / 8 / 12 / 16` 颗糖果**，每星基础攻击 **`+8%`**、技能效果 **`+6%`**。
- **星星币经济与 5 项营地永久升级（上限 5 级）**：
  - **收入**：普通房 `+12~16`、精英房 `+24~30`、宝箱房 `+20`、Boss 房 `+40 / 60 / 90`（1/2/3 层），打通一局约获 **280–360 星币**。
  - **升级价格表**：
    | 营地设施 | 每级效果 | Lv.1→5 价格（星币） |
    | :--- | :--- | :--- |
    | 暖心帐篷 | 初始最大 HP `+10` | `40 / 80 / 140 / 220 / 320` |
    | 弹珠打蜡 | 全队基础撞击攻击 `+5%` | `50 / 100 / 170 / 260 / 380` |
    | 爱心饼干 | 基础捕获率 `+4%` | `45 / 90 / 150 / 230 / 340` |
    | 星尘口袋 | 1级开局带1件普通遗物，2–5级提升开局遗物稀有度/刷新次数 | `80 / 150 / 240 / 350 / 480` |
    | 幸运孵蛋窝 | 篝火孵蛋出现稀有萌宠概率 `+6%` | `60 / 120 / 200 / 300 / 420` |

### 4. 统一捕获机制（防误杀 + 唯一爱心捕获环）
- **未解锁防误杀保护（Mercy Break）**：玩家图鉴中**尚未解锁**的野生怪首次受到致命伤害时，强制保留 **`1 HP`** 并立即进入 **Break 眩晕（可捕获状态）**，每只怪整场仅触发一次；若玩家继续击打则正常击杀。
- **唯一交互入口**：野生怪满足 `HP ≤ 35%` 或处于 `Break 眩晕` 时头顶冒粉色跳动爱心，同时台面中上区激活发光的 **爱心捕获环（Capture Ring）**。弹珠穿过或撞击捕获环即向锁定目标射出一颗爱心捕获球（冷却 1.2s）。
- **多目标锁定优先级**：**① 图鉴未解锁 > ② 血量比例最低 > ③ 距捕获环最近**（锁定目标显示金色准星）。
- **成功率与档位**：
  $$\text{CaptureRate} = \text{clamp}\big(\text{BaseRate} + (1 - \text{hpRatio}) \times 0.35 + (\text{isBroken} ? 0.20 : 0) + \text{RelicBonus} + \text{CampBonus},\ 0.25,\ 0.95\big)$$
  - `BaseRate`：**普通野生怪 `0.45`**、**精英/稀有单形态野生怪 `0.32`**（第 1 层前 2 战新手保底最终率 `≥ 0.85`）。
  - Boss 成体与 Boss 召唤怪不可战斗中捕获；**Boss 幼体**首次击败该层 Boss 必得，后续重复击败 Boss 掉落 `+3` 对应 Boss 幼体糖果。
- **结果反馈**：球命中目标原地晃动 2 下（0.8s，不冻结主弹珠）；**成功**直接收服离场（首次入图鉴，重复转 `+3` 糖果）；**失败**怪物挣脱进入 **4 秒捕获冷却**（不回血）。

### 5. 三大群落与 5 步地图节点生成规则

| 层数 | 群落主题 | 台面可插拔机关特色 | 层底 Boss（成体） | 首通赠送幼体 |
| :--- | :--- | :--- | :--- | :--- |
| 第 1 层 | **荧光蘑菇林窟** | 暖翠绿/粉高弹蘑菇弹跳器、藤蔓导轨、孢子连击圈 | **呆萌大菇王**（召唤小孢子怪） | 小菇宝（🌿 嫩叶） |
| 第 2 层 | **糖果水晶矿洞** | 淡紫/冰蓝折射棱镜弹板、单向水晶加速滑道 | **宝石甲壳龟**（召唤水晶棱柱兽） | 晶晶龟（💧 泡泡） |
| 第 3 层 | **星光古堡遗迹** | 暖金/夜蓝旋转星轮、双符文开关门、星光传送涡流 | **瞌睡星月龙**（召唤梦游星灵） | 眠眠龙（✨ 星光） |

**每层 5 步节点分布规则（全部写入 `mapGenerator.test.ts` 断言）**：
- **第 1 步（2 入口节点）**：固定全部为 **普通战斗房**。
- **第 2 步（2–3 节点）**：普通战斗房为主，至多 1 个宝箱房（**全层宝箱房总数 `≤ 1`**）。
- **第 3 步（2–3 节点）**：解锁 **精英捕获房**（精英房绝不早于第 3 步），搭配普通房或宝箱房。
- **第 4 步（2–3 节点）**：Boss 前必经步，保证**任意可达路径至少可进入 1 个「篝火休憩房」**（三选一：回 40% HP / 当场孵蛋转图鉴或 `+4` 糖果 / 队内技能 +1 级）。
- **第 5 步（1 汇聚节点）**：固定唯一 **层底 Boss 房**。

### 6. 21 只原创可爱萌宠名录 & 完整素材规格

| 属性 | 进化线 / 角色名录 | 数量 |
| :--- | :--- | :---: |
| 🔥 **火苗系** | 小火狐 → 焰尾狐；炭团龙 → 熔岩糯米龙；灯笼火灵（单形态稀有） | 5 |
| 💧 **泡泡系** | 泡泡獭 → 浪花獭；水滴史莱姆 → 珍珠海灵；雪团企鹅（单形态稀有）；**晶晶龟**（Boss 幼体） | 6 |
| 🌿 **嫩叶系** | 嫩叶刺猬 → 花冠刺猬；蘑菇小象 → 菌伞大象；三叶草猫（单形态稀有）；**小菇宝**（Boss 幼体） | 6 |
| ✨ **星光系** | 星尘仓鼠 → 银河仓鼠；棉花云羊（单形态稀有）；**眠眠龙**（Boss 幼体） | 4 |
| **合计** | **7 条 2 段进化线（14）+ 4 只单形态稀有 + 3 只 Boss 幼体** | **21** |

**分阶段美术与高清图集生产策略**：
- **M1–M2 阶段**：使用轻量 Canvas 2D 可爱矢量占位绘制（含表情、属性色环与果冻弹跳），零阻塞优先打磨手感与闭环。
- **M3 阶段（27 张统一绘本贴纸风 WebP，单张 10–18 KB，全套 < 450 KB）**：
  - **24 张常规精灵**（21 只可收集萌宠 + 3 只 Boss 召唤怪）：按 **3 张 `≥ 1536×1536` 高分辨率 3×3 网格图集**生成（每格 `≥ 512px`，纯色背景 + 粗暖白贴纸描边），Python Pillow 自动抠图居中缩放到 **256×256 WebP (q80)**，极其锐利。
  - **3 只层底 Boss 成体**（呆萌大菇王 / 宝石甲壳龟 / 瞌睡星月龙）：**各自单独生成高清单图（`≥ 1024×1024`）**，同提示词锁定统一绘本风，裁切导出 **320×320 WebP (q82)**，彻底杜绝 Boss 细节发糊。
- **PWA 图标**：单独生成高精主图标，导出 `apple-touch-icon-180.png`、`icon-192.png`、`icon-512.png`。
- **零位图矢量元素（SVG / Canvas 2D）**：18 个遗物图标、5 种地图节点图标、4 大属性徽章、机关/挡板/拉杆。

---

## 核心工程与扩展性架构设计

### 1. 帧率无关 480Hz 物理引擎 (`src/engine/physics.ts`)
- **真实 `dt` + 容差累加器 + 防死亡螺旋清零**：
  ```ts
  const SUB_DT = 1 / 480;
  const EPSILON = 1e-9;
  const MAX_FRAME_DT = 1 / 20;
  const MAX_SUBSTEPS = 24;
  accumulator += Math.min(rawFrameDt, MAX_FRAME_DT);
  let steps = 0;
  while (accumulator + EPSILON >= SUB_DT && steps < MAX_SUBSTEPS) {
    stepPhysics(world, SUB_DT, tickIndex++);
    accumulator = Math.max(0, accumulator - SUB_DT);
    steps++;
  }
  if (steps === MAX_SUBSTEPS) accumulator = 0; // 丢弃余量防止慢设备死亡螺旋
  ```
- **限速与尖端抽射联合调参（M1）**：
  - 弹珠上限速度设为 **`MAX_BALL_SPEED = 1650 u/s`**（单子步最大位移 `3.44 u ≪ 球半径 11 u`），挡板接触点切向冲量范围标定在 `750 – 1550 u/s`，在防穿模的前提下保留「根部停球瞄准 / 中段稳推 / 尖端大力抽射」的鲜明手感层次。
  - 挡板在每子步内增量更新角度并支持按住保持托球（Cradle）；防卡球 2.5s 自动触发「微风吹拂」脱困。

### 2. 四项长期扩展架构钩子
1. **存档版本迁移 + `PKP1.` 压缩校验码（目标 iOS 16.4+）**：
   - 统一 `saveVersion: 1` 经 `src/game/saveMigrations.ts` 链式升级。
   - 存档码统一采用原生 `CompressionStream('deflate-raw')` + 4 字节 CRC32 + `base64url`，格式 `PKP1.<payload>`（要求 iOS 16.4+，无明文回退分支）。
2. **修饰器管线 + 无 GC 帧汇总事件总线**：
   - `src/engine/combatPipeline.ts`：同步按优先级串行执行数值修饰器（`modifyDamage`、`modifyCaptureRate`、`modifyEnergyGain`、`modifyDrainDamage`、`modifyFlipperWidth`）。
   - `src/engine/combatEvents.ts`：480Hz 子步内只写入预分配环形/帧缓冲结构（零 `new` 分配），每动画帧结束（60Hz）统一汇总派发给副作用监听器与音频/粒子系统。
3. **可插拔台面机关接口（含碰撞体契约）**：
   - `TableMechanic` 强制实现 `getColliders(): readonly PhysicsCollider[]`、`update`、`onBallInteract`、`render`；敌人实体复用同一碰撞体契约。
4. **分流 PRNG + 纯异步 `StorageAdapter` + 文案字典**：
   - `deriveSeed(runSeed, floor, nodeId, streamKey)` 按 `map / enemies / loot / capture` 分流，保证战斗操作绝不扰动地图（未来每日挑战保证地图、怪物与遗物池一致，不要求物理跨端复现）。
   - `StorageAdapter` 纯异步接口（`Promise<T>`），默认实现 `LocalStorageAdapter`（所有键强加 `pokopinball:` 前缀）。
   - 文案集中于 `src/locales/zh-CN.ts`。

### 3. iPhone 主屏幕 PWA、自适应等比缩放与触控设计

- **精确自适应等比内接缩放（兼容 iPhone SE 375×667 至 iPhone 16 Pro Max）**：
  - 逻辑台面宽度 `360`，高度在 M1 作为可配置项（**`540 / 600 / 620`**，默认 `600` 起测），真机手感闸门后定稿。
  - 外层 Flex 布局扣除顶部安全区 + 精简顶栏（44px）+ 底部小队技能栏（76px + 底部安全区）后得到可用矩形 `(availW, availH)`，Canvas 严格按：
    $$\text{scale} = \min\left(\frac{\text{availW}}{\text{tableW}},\ \frac{\text{availH}}{\text{tableH}}\right)$$
    等比内接居中渲染，余量由温馨地牢石砖底纹自然延展，**在 iPhone SE 375×667（含 20px 状态栏安全区）上绝不溢出裁切**。
- **细粒度 `touch-action`**：
  - `touch-action: none` **仅绑定在弹珠台 Canvas 及其触控层**；地图与弹窗滚动列表使用 `touch-action: pan-y`。
- **零冲突操控**：
  - 球在右侧发射槽时，右区自动切换为拉杆蓄力/轻点发球，离开单向门立即恢复右挡板。
  - 双手模式（默认）左右独立维护 `Set<pointerId>`，支持按住托球；单手模式（设置切换）按下零延迟抬双板，按压中上滑 `Δy < -48px` 额外释放满能顺位技能。
- **iOS 16.4+ 专项**：
  - `apple-mobile-web-app-capable: yes`、`apple-mobile-web-app-status-bar-style: black-translucent`、`viewport-fit=cover`。
  - 横屏遮罩（`@media (orientation: landscape) and (max-height: 520px)`）自动暂停战斗。
  - 启动调用 `navigator.storage?.persist?.()`，Safari 非 standalone 安装提示明确说明主屏幕存档独立、可用 `PKP1.` 存档码迁移。
  - Web Audio 在 `visibilitychange` 与下一次 `pointerdown` 自动 `resume()`（处理 `suspended / interrupted`），运行时特性检测设置 `navigator.audioSession.type = 'ambient'`。
  - Canvas **禁止每帧 `shadowBlur` / `ctx.filter`**（离屏预渲染光晕），DPR 上限 `2`；物理/渲染全存 `useRef`，HUD 以 10Hz 节流同步。

### 4. 双路径增量 PWA 热更新与 GitHub Pages 同源隔离（`incremental-pwa-updates`）

```mermaid
flowchart TD
    Check["启动/切回前台\nfetch('./version.json?t='+now, no-store)\n+ registration.update()"]
    Check -->|路径A: buildId变化| Sync["postMessage(SYNC_DELTA)\n预缓存新 index.html + 新 chunks + 变更 media?v=hash\n(只增不删旧 chunk)"]
    Sync --> Complete["SW 回传 SYNC_COMPLETE"]
    Check -->|路径B: sw.js 自身变化| Wait["新 SW 进入 waiting"]
    Complete --> Gate{"当前是否在战斗房?"}
    Wait --> Gate
    Gate -->|是| Hold["静默暂存就绪态，不打扰打球"]
    Gate -->|否| Banner["显示 UpdateBanner"]
    Banner -->|点击立即更新| Apply["落盘存档\n若路径B则发 SKIP_WAITING 并等 controllerchange (1.2s超时)\n否则直接 location.reload()"]
    Apply --> BootPrune["新版页面启动完成\n发 PRUNE_CACHE(当前 chunks & media?v=hash 白名单)\nSW 确认无旧 client 后清理过期旧文件"]
```

- **同源隔离**：`manifest.webmanifest` 的 `start_url` 与 `scope` 设为 `/pinball/`；SW scope 严格限定 `/pinball/`；SW 内所有路径经 `new URL(rel, self.registration.scope)` 解析；缓存名统一 `pokopinball-shell-v1` / `pokopinball-chunks-v1` / `pokopinball-media-v1` / `pokopinball-meta-v1`，清理时仅操作 `pokopinball-` 前缀。
- **穿透 GitHub Pages 10 分钟 CDN 缓存**：
  - `version.json` 请求强制带 `?t=Date.now()` + `cache: 'no-store'`。
  - 所有 WebP 精灵 URL 在 App 渲染与 SW 预缓存中统一由 `resolveMediaUrl(relPath)` 拼装为 **`<relPath>?v=<8位hash>`**，确保内容更新时 100% 绕过 CDN 旧缓存。
- **零 404 延迟清理**：`SYNC_DELTA` 阶段绝不删除运行中旧页面可能懒加载的旧 chunk；客户端同时监听 `vite:preloadError` 兜底刷新；待新版本启动后再发送 `PRUNE_CACHE` 白名单，由 SW 在确认无旧版本活跃窗口后清理过期 chunk 与旧 `?v=` 媒体。
- **拆包体积口径**：`vendor-react` 单独缓存（~55–60 KB gzip）；**应用首屏入口 chunk（不含 `vendor-react`）目标 `< 45 KB gzip`**；4 个 `React.lazy` 副弹窗各自 `< 15 KB gzip`。

---

## 拟建文件结构

```text
.github/workflows/deploy.yml            # [NEW] CI (typecheck -> test -> build) + GitHub Pages 自动部署
scripts/
├── slice-sprites.py                    # [NEW] 高清 3×3 图集与单图 Boss 自动抠图裁切导出 WebP 与 PWA 图标
├── generate-version.mjs                # [NEW] 读取 dist/.vite/manifest.json 与 public/assets 生成 dist/version.json
└── simulate-balance.ts                 # [NEW] [M2] 基于自动挡板机器人的 100 局无头 HP 经济平衡模拟脚本
public/
├── manifest.webmanifest                # [NEW] start_url & scope: '/pinball/', display: standalone
├── sw.js                               # [NEW] pokopinball-* 3层隔离缓存 + 双路径热更新 + 延迟 PRUNE
└── assets/
    ├── icons/                          # [NEW] apple-touch-icon-180.png, icon-192.png, icon-512.png
    └── creatures/                      # [NEW] [M3] 27 张 WebP 精灵 (24张256px + 3张320px高清Boss)
index.html                              # [NEW] iOS 16.4+ PWA meta (viewport-fit=cover, black-translucent)
package.json                            # [NEW] scripts: dev, typecheck, test, build, preview, sim:balance
vite.config.ts                          # [NEW] base: '/pinball/', build.manifest: true, manualChunks
tsconfig.json                           # [NEW] 严格 TypeScript 配置
src/
├── main.tsx                            # [NEW] 入口、SW 注册、启动后 PRUNE、vite:preloadError、storage.persist()
├── App.tsx                             # [NEW] 顶层状态机、横屏遮罩、visibilitychange 自动暂停、React.lazy 路由
├── index.css                           # [NEW] 绘本贴纸风 Token、安全区布局、细粒度 touch-action
├── locales/zh-CN.ts                    # [NEW] 简体中文文案字典
├── data/
│   ├── creatures.ts                    # [NEW] 21 只萌宠属性、进化线、升星与技能配置
│   ├── relics.ts                       # [NEW] 18 种遗物修饰器与事件钩子配置
│   ├── biomes.ts                       # [NEW] 3 大群落配色、Boss 行为与台面机关模板
│   └── campUpgrades.ts                 # [NEW] 5 项营地星币永久升级与价格表
├── engine/
│   ├── vector.ts                       # [NEW] 2D 向量工具
│   ├── physics.ts                      # [NEW] 真实 dt + epsilon 480Hz 物理、1650限速、防死亡螺旋、扫掠挡板
│   ├── combatPipeline.ts               # [NEW] 伤害公式与同步优先级修饰器管线
│   ├── combatEvents.ts                 # [NEW] 预分配帧缓冲汇总与 CombatEventBus
│   ├── captureSystem.ts                # [NEW] 唯一爱心捕获环、未解锁 1HP 防误杀破防与锁定优先级
│   ├── mechanics/
│   │   ├── types.ts                    # [NEW] TableMechanic (含 getColliders) 与 MechanicRegistry
│   │   └── builtInMechanics.ts         # [NEW] 蘑菇、棱镜、加速道、星轮、符文开关、涡流、捕获环
│   ├── tableBuilder.ts                 # [NEW] 支持可配置台面高度 (540/600/620) 的房间装配器
│   ├── roomSimulation.ts               # [NEW] 共享敌人行动队列、自动挡板调试机器人、10Hz HUD 快照
│   └── renderer/
│       ├── offscreenCache.ts           # [NEW] 离屏光晕/蘑菇发光精灵预渲染缓存 (零每帧 shadowBlur)
│       ├── entityRenderer.ts           # [NEW] M1-M2 矢量占位萌宠 / M3 WebP 精灵 (?v=hash)、果冻形变与拖尾
│       ├── hudEffectsRenderer.ts       # [NEW] 伤害跳字、粒子、破防顿帧与捕获晃动演出
│       └── canvasRenderer.ts           # [NEW] 渲染总编排 (DPR <= 2, 等比内接缩放)
├── platform/
│   └── audio.ts                        # [NEW] Web Audio 合成音效、3套BGM、interrupted恢复与 ambient 会话
├── game/
│   ├── prng.ts                         # [NEW] Mulberry32 与 deriveSeed 分流
│   ├── mapGenerator.ts                 # [NEW] 3层×5步分支迷宫生成器 (严格满足节点分布规则)
│   ├── storageAdapter.ts               # [NEW] 纯异步 StorageAdapter 接口与 pokopinball: LocalStorage 实现
│   ├── saveMigrations.ts               # [NEW] saveVersion 链式迁移 (migrateSave)
│   ├── saveCodec.ts                    # [NEW] PKP1. deflate-raw + CRC32 + base64url 存档码编解码
│   ├── saveManager.ts                  # [NEW] 异步存档管理与房间级断点续玩
│   ├── progression.ts                  # [NEW] 捕获转糖果、进化/1-5★升星、营地升级、初始三选一
│   ├── swDelta.ts                      # [NEW] 纯函数 diffAssetHashes 与 computeStaleChunks (供 SW 与单测共享)
│   └── updateManager.ts                # [NEW] 双路径热更新协调 + resolveMediaUrl(?v=hash) + 启动后 PRUNE
├── components/
│   ├── PinballCanvas.tsx               # [NEW] 多点触控/单手模式、发射槽切换、10Hz HUD、?debug=1 面板
│   ├── StarterPickerView.tsx           # [NEW] 新手初始三选一领养界面
│   ├── HomeView.tsx                    # [NEW] 营地首页（继续探险/新探险 + iOS 独立存储安装引导）
│   ├── DungeonMapView.tsx              # [NEW] 竖屏 pan-y 滚动 5步绘本分支地图
│   ├── BonfireView.tsx                 # [NEW] 篝火休憩房（回血 / 当场孵蛋 / 技能+1级）
│   ├── RewardModal.tsx                 # [NEW] 战利品三选一与 Boss 首通奖励
│   ├── PauseModal.tsx                  # [NEW] 暂停弹窗（继续 / 音量 / 放弃本局）
│   ├── UpdateBanner.tsx                # [NEW] 仅在非战斗界面展示的双路径更新提示条
│   └── lazy/
│       ├── PokedexModal.tsx            # [NEW] [Lazy] 21 宠图鉴/进化升星 + 18 遗物矢量图鉴
│       ├── SquadModal.tsx              # [NEW] [Lazy] 1–3 槽出战小队编成
│       ├── CampModal.tsx               # [NEW] [Lazy] 营地 5 项星币强化
│       └── SettingsModal.tsx           # [NEW] [Lazy] 单双手切换、自动放技、音效开关、PKP1 存档码导入导出
└── __tests__/
    ├── physics.test.ts                 # [NEW] [M1 TDD先行] 30/60/120fps 同子步输入/无输入轨迹一致、1650限速防穿模、旋转挡板冲量
    ├── mapGenerator.test.ts            # [NEW] 5步连通性、节点分布硬规则断言、分流 PRNG 互不干扰
    ├── combatPipeline.test.ts          # [NEW] 伤害公式、共享行动队列、修饰器优先级、未解锁防误杀 1HP 破防
    ├── progression.test.ts             # [NEW] 捕获/冷却、进化与1-5★升星、营地升级、saveVersion迁移、PKP1 CRC32校验
    └── swDelta.test.ts                 # [NEW] diffAssetHashes、延迟 chunk 清理算法、generate-version.mjs 产物结构校验
```

---

## 验证计划

### 自动化测试与 CI 门禁
每次提交均运行 `npm run verify`（`tsc --noEmit` + Biome + `vitest run` + `vite build` + `generate-version.mjs`）：
1. **物理与帧率无关性（`physics.test.ts`，M1 开工时 TDD 先行，先写测试再写 `physics.ts`）**：
   - 无输入及子步边界对齐输入下，分别以 `30fps`、`60fps`、`120fps` 模拟 3 秒，最终坐标与速度偏差 `< 0.01`。
   - `1650 u/s` 最高速弹珠撞击边界与高速旋转挡板尖端，零穿模且根部与尖端出射速度具备明显梯度。
2. **核心系统与增量 SW 单测**：
   - `mapGenerator.test.ts`：验证第 1 步纯普通房、精英不早于第 3 步、宝箱 `≤ 1`、第 4 步必可达篝火房、第 5 步唯一 Boss、同种子确定性。
   - `combatPipeline.test.ts`：共享行动队列轮转、星光系 `1.0×` 与 `+20%` 充能、未解锁怪首次致命伤保 1 HP 破防。
   - `progression.test.ts`：进化与 1–5★ 升星消耗、营地价格表、`migrateSave`、`PKP1.` 编解码与篡改 CRC32 拒绝。
   - `swDelta.test.ts`：`diffAssetHashes` 增删改计算、延迟 `PRUNE` 白名单计算、`generate-version.mjs` 输出校验。
3. **无头平衡模拟（M2 `npm run sim:balance`）**：
   - 用自动挡板机器人跑 100 局统计单房净掉血、第 1 层通关率与单局时长，确保落在设计目标区间。
4. **构建与增量 PWA 核查**：
   - 应用首屏入口（不含 `vendor-react`）`< 45 KB gzip`，零超大 chunk 警告。
   - `dist/version.json` 含 `buildId`、`entry`、`chunks` 及全量媒体 `assetHashes`；媒体请求均带 `?v=<hash>`；SW 严格使用 `pokopinball-` 前缀与 `self.registration.scope`。

### 浏览器自动化 & iPhone 真机里程碑验证
1. **浏览器子代理验证**：
   - **M1 / M2**：在 **iPhone SE（375×667）** 与 **iPhone 15（390×844）** 竖屏视口下打开 `?debug=1`，校验等比内接缩放零裁切、自动挡板跑通战斗、横屏遮罩触发与零控制台错误（使用矢量占位美术）。
   - **M3 / M4**：在同样双视口下验证 **27 张 WebP（带 `?v=` 参数）零裂图**、全 3 层流程、懒加载弹窗与 `PKP1.` 存档码导入导出。
2. **iPhone 主屏幕真机闸门验证**：
   - **M0**：验证 `https://lishiyi.github.io/pinball/` 添加到主屏幕后的全屏无地址栏、安全区、横屏遮罩与首次触摸音频解锁。
   - **M1（核心手感闸门）**：在真机 `?debug=1` 下切换 `540 / 600 / 620` 台面高度，实测双拇指托球、尖端抽射、发射槽切换与单手模式手感，**拍板最终高度与物理参数后再推进 M2–M4**。
