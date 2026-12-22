# 《地牢萌弹》（Poko Pinball Dungeon）总纲与架构计划

> **文档分工**：本文件为项目**总纲（已定决策、里程碑路线图、核心工程不变式、21 宠名录与发布验证）**，保持精简易读；当前活跃里程碑的详尽数值表、双层几何参数、回退预案与验收闸门见 **[docs/M2.5-spec.md](docs/M2.5-spec.md)**。

---

## 1. 目标概述与已定决策

在 `lishiyi/pinball` 构建面向 **iPhone 主屏幕模式（Standalone PWA，iOS 16.4+）**、托管于 GitHub Pages（`https://lishiyi.github.io/pinball/`）的可爱奇幻地牢弹珠台探险游戏——**《地牢萌弹》（*Poko Pinball Dungeon*）**。

1. **命名与隔离前缀**：`pokopinball:`（存储）、`pokopinball-`（SW 缓存）、`PKP1.`（deflate-raw + CRC32 存档码）。
2. **宏观玩法（一层 = 一张长关大台）**：取消多步小房间分支地图，依次攻略 **3 张大型主题弹珠台**（台 1 荧光蘑菇林窟 → 台 2 糖果水晶矿洞 → 台 3 星光古堡遗迹），单台 **6–8 分钟**（3 台全通 **18–24 分钟**）；原地图页升级为 **3 台探险巡礼图（`ExpeditionView`）**。
3. **FC 式双层主舞台（先验风险，带回退预案）**：优先验证 `360×1280` 物理连通双层舞台（上/下层各一对挡板同侧联动、切屏相机 + 迷你楼层条、上层漏球安全跌回下层不扣血）。**在 M2.5a 设硬闸门与 Plan B（连续跟随镜头）/ Plan C（单屏自适应长台）回退预案**，避免沉没成本。
4. **太空军校生式单台成长（去重叠、低打断）**：
   - 每台按 **3 阶段主线任务链**推进（探索清怪 → 精英与宝箱 4 目标攻略 → 上层 Boss 决战；顶部 3 道 `★` 全亮为高价值奖励不卡关）。
   - **低打断休整**：篝火三选一并入阶段 1/2 达成时的**整合休整弹窗**（单台仅暂停 2 次）；下层侧翼设 **🔥 暖心营地即时弹射洞**（零暂停即时回 `+12 HP` + `+20` 能量）。
   - **`Rank Lv.1→5` 与 `ComboMult` 严格分工**：`ComboMult`（上限 `1.45×`，仅最后 1 球漏底清零）管短期技巧连击；`Rank 1→5`（掉球不清零，跨台重置为 1）主打**可见台面机制进化**（尾迹、黄金超级机关、双外道救球柱、满阶 `+15%` 攻与星辉双球、以及 `+5%/级` 星币加成）。
   - **图鉴解锁与局内入队/羁绊正交结算**：① **局外**：首次获得必解锁 `meta.unlockedCreatures` 图鉴，已解锁重复获得才转糖果（捕获 `+3` / 孵蛋 `+4`）；② **局内**：小队 `< 3` 只且队内无同 ID 时直接进底栏出战亮技能，已满编或队内已有同 ID 则叠 `+1` 层**本台** `+8%` 羁绊增伤（上限 `+24%`）；唯一捕获环固定位于**上层中上区**，可捕获怪集中于上层，保留未解锁防误杀保底（Mercy Break）。
   - **跨台继承**：小队、遗物、技能等级与 HP（跨台 `+40%`）跨台保留；台面 Rank、机关升阶与本台满编羁绊在新大台重置。
5. **萌宠与美术规模**：**21 只可收集萌宠**（7 条 2 段进化线 = 14 + 4 稀有单形态 + 3 Boss 幼体）+ 3 Boss 成体 + 3 召唤怪 = **27 张绘本贴纸风 WebP 精灵**（总计 < 450 KB）。
6. **存档与热更新**：`saveVersion: 2`（升级时丢弃未发布前的旧 `activeRun`，100% 无损保留 `meta` 图鉴/糖果/星币并一次性预置 `tutorialSeen`、零值 `campLevels` 与 `creatureStars: {}` 以免 M3 升 v3；`activeRun` 采用**阶段级断点落盘**并预留 `rankLevel / rankEnergy / tableBondStacks`）；双路径增量 PWA SW 热更新 + 延迟 `PRUNE`。

---

## 2. 分期里程碑路线图（风险前置）

```mermaid
flowchart LR
    M0["M0 脚手架+PWA+CI\n(✅ 已完成)"]
    M1["M1 480Hz物理切片\n(✅ 已完成)"]
    M2["M2 基础1层闭环\n(✅ 已完成)"]
    M25A["M2.5a 双层与镜头\n(✅ 工程完成·待真机验)"]
    M25B["M2.5b 阶段链+引导+HUD\n(✅ 工程完成·待盲测)"]
    M25C["M2.5c Rank+双球+入队\n(✅ 工程完成·待真机验)"]
    M3["M3 美术+3台+养成弹窗\n(✅ 工程与自动化完成)"]
    M4["M4 视听打磨与发布\n(✅ 工程完成·待真机终验)"]

    M0 --> M1 --> M2 --> M25A --> M25B --> M25C --> M3 --> M4
```

| 里程碑 | 核心交付 | 客观验收闸门与当前状态 |
| :--- | :--- | :--- |
| **M0–M2** | PWA 骨架、CI/Pages、480Hz 物理引擎、3 选 1 初始宠、捕获基础闭环、无头模拟脚本 | ✅ 已交付并真机验证 `360×640` 视口基础手感 |
| **M2.5a** | `360×1280` 双层台（发射槽助推与升空换灯触控解绑）、双对挡板、单向防抖切屏相机与迷你楼层条、矮屏零盲区视口、无脱困模糊防卡球测试、性能埋点与 `PauseModal` 只读性能/镜头浮层 | ✅ 自动化通过（20 种子 × 45s 模糊测试 `0` 卡死）；⏳ **待真机实测记录**：iPhone Standalone 单球 `frameWorkP95Ms ≤ 8ms` & `frameDeltaP95Ms ≤ 18ms` |
| **M2.5b** | 第 1 台 3 阶段任务链、整合休整弹窗 + 🔥 零暂停营地洞、M2 遗物每阶段化、三层新手引导、HUD 分流与跨层蓄力边缘预警、`ExpeditionView` 3 台巡礼、`saveVersion: 2` 与阶段级断点 | ✅ 工程与 CI/E2E 全绿；⏳ **待人工实测记录**：2–3 名零口头提示新手盲测 4 题 |
| **M2.5c** | `Rank 1→5` 机制进化、宝箱/星辉双球 `Multiball`（硬上限 `2` 球、副球漏底不重生/不耗免伤/不清 `Combo`）、图鉴与入队/羁绊正交结算、`sim:balance` 100 局复验 | ✅ 100 局模拟台 1 中位 `7.05m`（normal）/ `4.96m`（skilled），每台脱困均 `≤ 1.00 次/台`（normal `0.63`/台、skilled `0.64`/台，门禁自动校验），Rank 满级均值 `2.14m`（normal）/ `1.91m`（skilled）；⏳ **待真机实测记录**：双球 `frameWorkP95Ms ≤ 11ms` & `frameDeltaP95Ms ≤ 22ms` |
| **M3** | 27 张绘本 WebP（~354 KB `< 450 KB`）、21 宠全可达（含起始宠捕获/孵蛋/糖果进化与 1–5★ 升星）、18 遗物、**第 2 台（水晶折射弹板/10s 晶石护柱）与第 3 台（旋转星轮/双符文门/星光传送涡流）**、营地 5 项星币升级、**3 个养成 `React.lazy` 弹窗** | ✅ 工程与自动化完成：3 台 × 20 种子 × 45s 无脱困模糊测试全绿、21 宠可达性单测全绿、100 局全 3 台平衡模拟全通（脱困门禁 `≤ 1.00 次/台` 通过：normal `0.63`/台、skilled `0.64`/台）、CI 部署依赖 E2E |
| **M4** | 离屏光晕环/星芒与果冻弹性动效、3 套地牢程序化 BGM、`SettingsModal`（`React.lazy` `5.50 KB` `< 15 KB` gzip）与 `PKP1.`（`deflate-raw` + CRC32 + `base64url`）存档码导入导出、多视口终验 | ✅ 工程与自动化完成：首屏静态入口 `~42.5 KB` gzip（不含 `vendor-react`，`PinballCanvas` + 物理渲染引擎懒加载，由 `scripts/generate-version.mjs` 自动门禁 `< 45 KB`）、零 `shadowBlur`/`ctx.filter` 静态护栏、全量单测与多视口 E2E 全绿；⏳ **发布前真机闸门仍待关闭**（见 M2.5a/b/c 真机帧时间与新手盲测） |

---

## 3. 内容与经济总表

### 3.1 三大主题双层弹珠台
| 大台 | 主题 | 上层（秘境 / 捕获 / Boss） | 下层（防线 / 上行 / 补给） | 层底 Boss（首通赠幼体） |
| :---: | :--- | :--- | :--- | :--- |
| **台 1** | **荧光蘑菇林窟** | 顶部 3 孢子通道、藤蔓双环轨、3 蘑菇巢（Rank 3 进化黄金菇）、唯一捕获环 | 左右藤蔓上行轨、3 联木桩靶牌、🔥 营地弹射洞、内外双落道 + Kickback | 呆萌大菇王（🌿 小菇宝） |
| **台 2** | **糖果水晶矿洞** | 顶部 3 棱镜通道、水晶折射环轨、折射弹板阵列（折射反弹 + 棱镜射线）、唯一捕获环 | 单向水晶加速上行道、护盾靶牌（10s 晶石护柱）、🔥 营地弹射洞、内外双落道 + Kickback | 宝石甲壳龟（💧 晶晶龟） |
| **台 3** | **星光古堡遗迹** | 顶部 3 符文通道、旋转星轮分流器、双符文开关门（双亮共鸣）、唯一捕获环 | 星光传送涡流（2 充能直接传送上层）、双侧星轨上行道、星徽靶牌、🔥 营地弹射洞、双落道 + Kickback | 瞌睡星月龙（✨ 眠眠龙） |

### 3.2 21 只原创萌宠与 27 张 WebP 规格
| 属性 | 进化线 / 角色名录（克制：🔥→🌿→💧→🔥 `1.35×/0.85×`；✨ 恒 `1.0×` 且全队充能 `+20%`） | 数量 |
| :--- | :--- | :---: |
| 🔥 **火苗系** | 小火狐 → 焰尾狐；炭团龙 → 熔岩糯米龙；灯笼火灵（单形态稀有） | 5 |
| 💧 **泡泡系** | 泡泡獭 → 浪花獭；水滴史莱姆 → 珍珠海灵；雪团企鹅（单形态稀有）；**晶晶龟**（Boss 幼体） | 6 |
| 🌿 **嫩叶系** | 嫩叶刺猬 → 花冠刺猬；蘑菇小象 → 菌伞大象；三叶草猫（单形态稀有）；**小菇宝**（Boss 幼体） | 6 |
| ✨ **星光系** | 星尘仓鼠 → 银河仓鼠；棉花云羊（单形态稀有）；**眠眠龙**（Boss 幼体） | 4 |
| **合计** | **7 条 2 段进化线（14）+ 4 单形态稀有 + 3 Boss 幼体** | **21** |

- **素材生产策略**：M1–M2.5 阶段使用轻量 Canvas 2D 矢量占位；M3 阶段由 3 张 `≥1536×1536` 3×3 图集自动抠图导出 24 张 `256×256` WebP（21 宠 + 3 召唤怪），3 只层底 Boss 成体各自单独生成 `≥1024×1024` 导出 `320×320` WebP；零位图矢量元素包含 18 遗物图标、3 台主题徽章、阶段/机关图标、4 属性徽章及挡板拉杆。

### 3.3 局外成长与星币经济
- **进化与升星**：未进化宠耗 `5` 糖果进化（基础攻 `+25%`）；终阶形态支持 `1★ → 5★`（耗 `5 / 8 / 12 / 16` 糖果，每星攻 `+8%`、技能 `+6%`）；重复捕获转 `+3` 糖果，重复孵蛋转 `+4` 糖果（三只起始宠均纳入野生上层遭遇与孵蛋池，保障 21/21 全图鉴与糖果线可达）。
- **单局星币收入**：3 台基础收入 **`370–415`**（阶段 1 `+20×3` + 阶段 2 `+35~50×3` + Boss `+45/65/95`），叠加 Rank 小幅加成（`+5%/级`，满级 `+20%`）后完整通关约 **`410–480` 星币**。
- **营地 5 项永久升级（上限 5 级）**：

| 营地设施 | 每级效果 | Lv.1→5 价格（星币） |
| :--- | :--- | :--- |
| 暖心帐篷 | 初始最大 HP `+10` | `40 / 80 / 140 / 220 / 320` |
| 弹珠打蜡 | 全队基础撞击攻击 `+5%` | `50 / 100 / 170 / 260 / 380` |
| 爱心饼干 | 基础捕获率 `+4%` | `45 / 90 / 150 / 230 / 340` |
| 星尘口袋 | 1 级开局带 1 件普通遗物，2–5 级提升稀有度/刷新次数 | `80 / 150 / 240 / 350 / 480` |
| 幸运孵蛋窝 | 孵蛋出现稀有萌宠概率 `+6%` | `60 / 120 / 200 / 300 / 420` |

---

## 4. 核心工程不变式与架构钩子

1. **纯确定性 480Hz 物理引擎（`src/engine/physics.ts`）**：
   - 严禁访问 `window` / `localStorage` / 非种子 `Math.random()`；真实 `dt` + `EPSILON = 1e-9` 累加器，`MAX_FRAME_DT = 1/20`，`MAX_SUBSTEPS = 24` 防死亡螺旋；`MAX_BALL_SPEED = 1650 u/s` 防穿模；支持 `360×1280` 双层、发射槽中段单向助推/低重力导轨、双对扫掠挡板与 Multiball 多球碰撞。
2. **修饰器管线 + 无 GC 事件总线 + 可插拔机关**：
   - `combatPipeline.ts` 同步按优先级串行执行数值修饰器；`combatEvents.ts` 在 480Hz 子步内只写入预分配缓冲，每帧（60Hz）统一派发；`TableMechanic` 实现 `getColliders` / `update` / `onBallInteract` / `getVisualState` 及可选 `onRankChange?`。
3. **分流 PRNG + 纯异步存储 + 存档迁移**：
   - `deriveSeed(runSeed, tableNumber, stageId, streamKey)`（`tableNumber: 1 | 2 | 3`）按 `stage1 / stage2 / boss / loot / capture` 分流；`StorageAdapter` 纯异步 `Promise<T>`；`PKP1.` 使用原生 `CompressionStream('deflate-raw')` + CRC32 + `base64url`。
4. **iPhone Standalone PWA（iOS 16.4+）与 60fps 渲染红线**：
   - Canvas 严禁每帧 `shadowBlur` / `ctx.filter`（一律用 `offscreenCache.ts` 离屏预渲染）；DPR 上限 `2`；物理/渲染存 `useRef`，HUD 节流 `10Hz`；`touch-action: none` 仅绑 Canvas 触控层；横屏（`max-height: 520px`）自动暂停；Web Audio 自动处理 `suspended / interrupted` 与 `ambient` 会话。
5. **双路径增量 PWA 热更新（GitHub Pages 同源隔离）**：
   - `scope: '/pinball/'`，SW 仅操作 `pokopinball-*` 前缀；`version.json?t=now` 强制 `no-store`；所有媒体经 `resolveMediaUrl` 带 `?v=<8位hash>`；`SYNC_DELTA` 只增不删，新页启动后再 `PRUNE_CACHE`；战斗中静默暂存更新条；首屏入口（不含 `vendor-react`）`< 45 KB` gzip。

---

## 5. 核心文件结构索引

```text
docs/M2.5-spec.md                # 双层几何、数值平衡基线、回退预案与实测验收闸门文档
scripts/
├── generate-version.mjs         # 生成 dist/version.json (SHA-256 增量清单)
├── simulate-balance.ts          # 100 局全 3 台分台无头平衡 + 营地对照 + 脱困门禁(≤1.0/台) + Rank Lv.5 耗时统计
└── slice-sprites.py             # [M3] 3×3 图集与 Boss 单图自动抠图导出 WebP
public/
├── manifest.webmanifest         # start_url & scope: '/pinball/', standalone
├── sw.js                        # pokopinball-* 3 层隔离缓存 + 双路径更新 + 延迟 PRUNE
└── assets/{icons,creatures}/    # PWA 图标与 [M3] 27 张 WebP 精灵
src/
├── App.tsx, main.tsx, index.css # PWA 壳、状态机、顶栏/底栏、横屏遮罩、React.lazy 路由
├── locales/zh-CN.ts             # 全量简体中文文案字典
├── data/                        # creatures.ts, relics.ts, biomes.ts, campUpgrades.ts
├── engine/
│   ├── physics.ts, vector.ts    # 480Hz 物理、发射槽助推、双层双对挡板、Multiball 多球
│   ├── tablePresets.ts          # 3 大主题双层大台几何预设（窄通道 28–32u，上层漏口 40–52u）
│   ├── tableBuilder.ts          # 双层台面装配器
│   ├── tableSimulation.ts       # 3 阶段任务链、Rank 1→5、双层相机、共享队列、10Hz HUD
│   ├── combatPipeline.ts, combatEvents.ts, captureSystem.ts
│   ├── mechanics/{types.ts, builtInMechanics.ts} # 含台 2 折射弹板与台 3 星轮/双符文门/传送涡流
│   └── renderer/{canvasRenderer.ts, entityRenderer.ts, hudEffectsRenderer.ts, offscreenCache.ts, jellyMotion.ts}
├── platform/audio.ts            # Web Audio 合成音效、3 套地牢程序化 BGM 与 iOS 音频恢复
├── game/                        # prng.ts, expeditionPlan.ts, storageAdapter.ts, saveMigrations.ts, saveCodec.ts, saveManager.ts, progression.ts, swDelta.ts, updateManager.ts, debugProbe.ts
├── components/                  # PinballCanvas, BattleGuideModal, ExpeditionView, StarterPickerView, HomeView, RewardModal, RunResultView, PauseModal, LandscapeGuard, UpdateBanner
├── components/lazy/             # [React.lazy <15KB gzip] PokedexModal, SquadModal, CampModal, SettingsModal
└── __tests__/                   # physics, tableBuilder(3台×20种子无脱困模糊测试), tableSimulation, combatPipeline, progression(含21宠可达性), saveCodec, swDelta, architecture(含零shadowBlur护栏), debugProbe
```

---

## 6. 持续验证与 CI 门禁

- **每次提交**：`npm run verify`（`tsc --noEmit` + Biome + `vitest run` + `vite build` + `generate-version.mjs`），核心测试覆盖 30/60/120fps 一致性、`1650 u/s` 防穿模、关闭脱困的模糊防卡球测试、3 台探险分流、捕获/Rank/保存迁移与增量 SW 差量算法。
- **UI / Canvas / 里程碑交付**：Playwright 多视口 E2E（iPhone SE `375×667`、iPhone 15 `390×844`、横屏遮罩、`window.__PINBALL_DEBUG__` 断言）+ iPhone 真机性能/盲测闸门（详见 [docs/M2.5-spec.md](docs/M2.5-spec.md) §6）+ 线上 `https://lishiyi.github.io/pinball/version.json` `buildId` 校验。
