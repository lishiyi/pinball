# 《地牢萌弹》（Poko Pinball Dungeon）总纲与架构计划

> **文档分工**：本文件为项目**总纲（已定决策、里程碑路线图、实测平衡基线、核心工程不变式、21 宠名录与真机验收清单）**，保持精简易读；双层几何参数、回退预案与验收闸门详见 **[docs/M2.5-spec.md](docs/M2.5-spec.md)**。

---

## 1. 目标概述与已定决策

在 `lishiyi/pinball` 构建面向 **iPhone 主屏幕模式（Standalone PWA，iOS 16.4+）**、托管于 GitHub Pages（`https://lishiyi.github.io/pinball/`）的可爱奇幻地牢弹珠台探险游戏——**《地牢萌弹》（*Poko Pinball Dungeon*）**。

1. **命名与隔离前缀**：`pokopinball:`（存储）、`pokopinball-`（SW 缓存）、`PKP1.`（`deflate-raw` + CRC32 存档码）。
2. **宏观玩法（单台 3 波无缝连战 + 跨台双选休整）**：
   - 依次攻略 **3 张大型主题弹珠台**（台 1 荧光蘑菇林窟 → 台 2 糖果水晶矿洞 → 台 3 星光古堡遗迹），3 台全通约 **16–20 分钟**；原地图页升级为 **3 台探险巡礼图（`ExpeditionView`）**。
   - **单台 3 波无缝连战**：台内第 1 波（探索清怪）→ 第 2 波（精英与宝箱怪）→ 第 3 波（上层 Boss 决战）连续刷出，**清波零弹窗即时回 `+10 HP`（`1❤`）**；仅在整台通关后弹出**跨台双选休整**（遗物三选一 + 营地补给：回血/孵蛋/升技能）。
   - 下层侧翼设 **🔥 暖心营地即时弹射洞**（零暂停即时回 `+10 HP` + 首次 `+20` / 重复 `+5` 能量）。
3. **FC 式双层主舞台与同层交战规则**：
   - `360×1280` 物理连通双层舞台（上/下层各一对挡板同侧联动、防抖切屏相机 + 迷你楼层条、上层漏球安全跌回下层不扣心）。
   - **严格同层交战（Strict Same-Deck）**：球、队长必杀、助战被动与台面机关伤害均**严禁跨层攻击**；球位于下层时，上层怪物暂停蓄力，不造成跨屏偷袭。
   - **5-HP 离散爱心制**：全游戏所有扣血、回血、护盾减免均经 `roundToHalfHeart` 严格对齐 **5 HP（`0.5❤`）原子粒度**（`1❤ = 10 HP`，漏底 `-10 HP`）。
   - **零直线激光**：所有折射、追击与反制效果均以弹珠弧线/能量弹/共鸣脉冲呈现，不使用全屏直线激光。
4. **纯手动队长必杀 + 2 助战被动 + Rank 成长**：
   - **纯手动队长必杀**：仅 1 号位队长持有主动必杀（无自动释放），能量上限 **`180–220`**、释放后 **`14s` 硬冷却** + **`3s` 充能锁**，仅当本层存在有效目标时可点按释放；对 Boss 蓄力红条削减设有 **`55%` 上限**（`BOSS_STAGGER_CAP`）。
   - **2 助战被动（6 类全覆盖）**：2/3 号位按 6 类原型自动协同（`combo_bolt` 连击追弹 `12/11/10/9` 阈值与 `0.55–0.75×` 倍率、`ult_charge_boost` 充能加速、`break_power` 撞击破防、`mech_synergy` 机关共鸣 `1.1s` 冷却、`heart_sustain` 离散半心续航、`coin_rank_boost` 星币与满 Rank 球伤转换），全图鉴 21 宠及 T1/T2 野生捕获池均无断档。
   - **`Rank Lv.1→5` 与 `ComboMult` 分工**：`ComboMult`（上限 `1.45×`，仅最后 1 球漏底清零）管短期技巧连击；`Rank 1→5`（掉球不清零，跨台重置为 1）驱动可见台面进化（尾迹、黄金超级机关、双外道救球柱、满阶 `+15%` 攻与星辉双球、以及 `+5%/级` 星币加成）。
   - **图鉴解锁与局内入队/羁绊正交结算**：首次获得必解锁 `meta.unlockedCreatures`，重复获得转糖果（捕获 `+3` / 孵蛋 `+4`）；局内小队 `< 3` 且无同 ID 直接入队激活助战被动，满编或重复叠本台 `+8%` 羁绊增伤（上限 `+24%`）；唯一粉色捕获环位于上层，保留未解锁防误杀保底（Mercy Break）。
   - **跨台继承**：小队、遗物、技能等级与 HP（跨台 `+40%`）跨台保留；台面 Rank、机关升阶与本台满编羁绊在新大台重置。
5. **萌宠与美术规模**：**21 只可收集萌宠**（7 条 2 段进化线 = 14 + 4 稀有单形态 + 3 Boss 幼体）+ 3 Boss 成体 + 3 召唤怪 = **27 张绘本贴纸风 WebP 精灵**（总计 ~354 KB `< 450 KB`）。
6. **存档与热更新**：`saveVersion: 2`（`meta` 图鉴/糖果/星币/营地/升星持久化 + `activeRun` 跨台断点落盘）；双路径增量 PWA SW 热更新 + 延迟 `PRUNE`。

---

## 2. 分期里程碑路线图与最新平衡基线

```mermaid
flowchart LR
    M0["M0 脚手架+PWA+CI\n(✅ 已完成)"]
    M1["M1 480Hz物理切片\n(✅ 已完成)"]
    M2["M2 基础1层闭环\n(✅ 已完成)"]
    M25A["M2.5a 双层与镜头\n(✅ 工程完成·待真机验)"]
    M25B["M2.5b 3波连战+引导+HUD\n(✅ 工程完成·待盲测)"]
    M25C["M2.5c Rank+双球+入队\n(✅ 工程完成·待真机验)"]
    M3["M3 美术+3台+养成弹窗\n(✅ 工程与自动化完成)"]
    M4["M4 视听打磨与发布\n(✅ 工程完成·待真机终验)"]

    M0 --> M1 --> M2 --> M25A --> M25B --> M25C --> M3 --> M4
```

| 里程碑 | 核心交付 | 客观验收闸门与当前状态 |
| :--- | :--- | :--- |
| **M0–M2** | PWA 骨架、CI/Pages、480Hz 物理引擎、3 选 1 初始宠、捕获基础闭环、无头模拟脚本 | ✅ 已交付并真机验证 `360×640` 视口基础手感 |
| **M2.5a** | `360×1280` 双层台（发射槽助推与升空换灯触控解绑）、双对挡板、单向防抖切屏相机与迷你楼层条、矮屏零盲区视口、无脱困模糊防卡球测试、性能埋点与 `PauseModal` 只读浮层 | ✅ 自动化通过（3 台 × 20 种子 × 45s 模糊测试 `0` 卡死）；⏳ 待 iPhone 真机实测帧时间 |
| **M2.5b** | 单台 3 波无缝连战 + 跨台双选休整 + 🔥 零暂停营地洞、纯手动队长必杀与 2 助战被动重构、三层新手引导、HUD 分流、`ExpeditionView` 3 台巡礼、`saveVersion: 2` | ✅ 工程与 CI/E2E 全绿；⏳ 待真人盲测与手感复核 |
| **M2.5c** | `Rank 1→5` 机制进化、宝箱/星辉双球 `Multiball`（硬上限 `2` 球）、图鉴与入队/羁绊正交结算、全 3 台无头平衡模拟 | ✅ 见下方最新 `SIM_RUNS=20 SIM_CAMP=1` 实测基线（脱困 `0.00–0.03 次/台`，熟练/营地档单台严格 `T1 < T2 < T3`，`petTotal ≤ 35%`）；⏳ 待真机双球帧时间确认 |
| **M3** | 27 张绘本 WebP（~354 KB `< 450 KB`）、21 宠全可达（含 T1/T2 野生 `combo_bolt` 补齐）、18 遗物、台 2 折射弹板/护盾靶牌与台 3 星轮/双符文门/传送涡流、营地 5 项升级、3 个养成 `React.lazy` 弹窗 | ✅ 工程与自动化全绿（156 单测 + 15 E2E 全通） |
| **M4** | 离屏光晕环/星芒与果冻弹性动效、3 套地牢程序化 BGM（`bgmSynth.ts` 懒加载）、`SettingsModal`（`5.45 KB` `< 15 KB` gzip）与 `PKP1.` 存档码、入口包瘦身与多视口终验 | ✅ 工程与自动化完成：入口 `index` gzip **`39.17 KiB`（Vite `40.11 kB`）** `< 42 KB` 推荐线（硬门禁 `< 45 KB`，不含 `vendor-react`，战斗舞台 `BattleStageView + PinballCanvas` 与遭遇表 `encounters.ts` 均按需懒加载）、零 `shadowBlur`/`ctx.filter`/静态 `setLineDash`；⏳ 待完成下方 **iPhone Standalone 真机验收 6 项清单** |

### 2.1 最新无头平衡模拟基线（`SIM_RUNS=20 SIM_CAMP=1`，App 同源种子）

| 档位（局数） | 3 台通关率 | 总中位时长 | T1 / T2 / T3 通关中位时长 | 伤害占比（`ball / ult / assist(bolt,mech) / table / petTotal`） | 必杀均次/台（间隔） | 脱困/台 | Rank5 均耗 |
| :--- | :---: | :---: | :---: | :--- | :---: | :---: | :---: |
| `fresh:normal` (20) | `10.0%` | `12.83m` | `7.25m` / `9.06m` / `8.71m`* | `44.3%` / `23.3%` / `10.9% (4.7%, 6.2%)` / `21.4%` / `34.2%` | `16.00` (`28.2s`) | `0.03` | `2.20m` |
| `fresh:skilled` (20) | `55.0%` | `18.30m` | `5.55m` < `6.54m` < `7.48m` | `49.2%` / `24.5%` / `7.5% (2.4%, 5.1%)` / `18.9%` / `32.0%` | `13.84` (`30.2s`) | `0.02` | `1.88m` |
| `camp2/2★:skill` (20) | `70.0%` | `16.60m` | `4.78m` < `5.97m` < `6.30m` | `48.4%` / `25.6%` / `8.0% (2.7%, 5.3%)` / `18.0%` / `33.6%` | `12.38` (`29.1s`) | `0.00` | `1.73m` |
| `bolt+mech:skill` (12) | `91.7%` | `20.23m` | `5.37m` < `7.30m` < `8.28m` | `47.2%` / `19.2%` / `14.4% (6.7%, 7.7%)` / `19.2%` / `33.6%` | `14.86` (`27.9s`) | `0.00` | `1.76m` |

> *注：`fresh:normal` 仅 2/20 局进入并通关台 3，故 T3 中位为小样本幸存值；所有主力通关档（`fresh:skilled`、`camp2/2★:skill`、`bolt+mech:skill`）严格满足 **T1 < T2 < T3**，且常规存档靠野生捕获已自然触发 `combo_bolt`（`2.4%–4.7%`），全部档位满足 `petTotal ≤ 35%`、脱困 `≤ 0.03/台`（远低于 `1.00/台` 门禁）。

### 2.2 待实测：iPhone Standalone 真机验收 6 项清单

1. **60fps 帧率与机身发热**：iPhone Standalone 下开启 `PauseModal` 只读性能浮层，连续游玩 10–15 分钟确认单球 `frameWorkP95Ms ≤ 8ms` / `frameDeltaP95Ms ≤ 18ms`、双球 `≤ 11ms` / `≤ 22ms` 且机身无明显降频烫手。
2. **触控与底栏手势**：实测双手/单手挡板延迟、发射槽下拉与升空换灯解绑、底栏摇台/居中队长必杀防误触，以及底部安全区无误触发 iOS 切换应用手势。
3. **iOS 音频切后台与静音恢复**：验证 Safari 与主屏幕 Standalone 下首次触控解锁、切后台/锁屏返回后 `suspended / interrupted` 自动恢复，以及 3 套程序化 BGM 与 SFX 切歌无爆音。
4. **控制中心与生命周期暂停**：验证下拉控制中心、通知弹窗、切后台及横屏旋转时物理与 BGM 自动暂停，返回前台无时间步跳变或鬼影卡顿。
5. **真人节奏与手感闭环**：实测 ~13s 敌方蓄力红圈压迫感、手按队长必杀打断同层蓄力反馈、过波 `+10 HP`（`1❤`）回血节奏与跨台双选休整流畅度。
6. **漏球切镜延迟**：验证上层漏球安全跌回下层、经左右上行轨重返上层时的防抖切屏时机与视野衔接无眩晕或挡板盲区。

---

## 3. 内容与经济总表

### 3.1 三大主题双层弹珠台
| 大台 | 主题 | 上层（秘境 / 捕获 / Boss） | 下层（防线 / 上行 / 补给） | 层底 Boss（首通赠幼体） |
| :---: | :--- | :--- | :--- | :--- |
| **台 1** | **荧光蘑菇林窟** | 顶部 3 孢子通道、藤蔓双环轨、3 蘑菇巢（Rank 3 进化黄金菇）、唯一捕获环 | 左右藤蔓上行轨、3 联木桩靶牌、🔥 营地弹射洞、内外双落道 + Kickback | 呆萌大菇王（🌿 小菇宝） |
| **台 2** | **糖果水晶矿洞** | 顶部 3 棱镜通道、水晶折射环轨、折射弹板阵列（折射反弹 + 棱镜脉冲）、唯一捕获环 | 单向水晶加速上行道、护盾靶牌（10s 晶石护柱）、🔥 营地弹射洞、内外双落道 + Kickback | 宝石甲壳龟（💧 晶晶龟） |
| **台 3** | **星光古堡遗迹** | 顶部 3 符文通道、旋转星轮分流器、双符文开关门（双亮共鸣）、唯一捕获环 | 星光传送涡流（2 充能直接传送上层）、双侧星轨上行道、星徽靶牌、🔥 营地弹射洞、双落道 + Kickback | 瞌睡星月龙（✨ 眠眠龙） |

### 3.2 21 只原创萌宠与 27 张 WebP 规格
| 属性 | 进化线 / 角色名录（克制：🔥→🌿→💧→🔥 `1.35×/0.85×`；✨ 恒 `1.0×` 且全队充能 `+20%`） | 数量 |
| :--- | :--- | :---: |
| 🔥 **火苗系** | 小火狐 → 焰尾狐（`combo_bolt`）；炭团龙 → 熔岩糯米龙（`combo_bolt`）；灯笼火灵（单形态稀有，`combo_bolt`） | 5 |
| 💧 **泡泡系** | 泡泡獭 → 浪花獭（`heart_sustain`）；水滴史莱姆 → 珍珠海灵（`heart_sustain`）；雪团企鹅（单形态稀有，`break_power`）；**晶晶龟**（Boss 幼体，`mech_synergy`） | 6 |
| 🌿 **嫩叶系** | 嫩叶刺猬 → 花冠刺猬（`break_power`）；蘑菇小象 → 菌伞大象（`mech_synergy`）；三叶草猫（单形态稀有，`coin_rank_boost`）；**小菇宝**（Boss 幼体，`combo_bolt`） | 6 |
| ✨ **星光系** | 星尘仓鼠 → 银河仓鼠（`ult_charge_boost`）；棉花云羊（单形态稀有，`heart_sustain`）；**眠眠龙**（Boss 幼体，`coin_rank_boost`） | 4 |
| **合计** | **7 条 2 段进化线（14）+ 4 单形态稀有 + 3 Boss 幼体** | **21** |

- **素材生产策略**：3 张 `≥1536×1536` 3×3 图集自动抠图导出 24 张 `256×256` WebP（21 宠 + 3 召唤怪），3 只层底 Boss 成体各自单独生成导出 `320×320` WebP；18 遗物与台面徽章全矢量渲染。

### 3.3 局外成长与星币经济
- **进化与升星**：未进化宠耗 `5` 糖果进化（基础攻 `+25%`）；终阶形态支持 `1★ → 5★`（耗 `5 / 8 / 12 / 16` 糖果，每星攻 `+8%`、技能 `+6%`）；重复捕获转 `+3` 糖果，重复孵蛋转 `+4` 糖果。
- **单局星币收入**：3 台基础收入 **`370–415`**，叠加 Rank 加成（`+5%/级`，满级 `+20%`）与助战加成后完整通关约 **`410–480` 星币**。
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
   - 严禁访问 `window` / `localStorage` / 非种子 `Math.random()`；真实 `dt` + `EPSILON = 1e-9` 累加器，`MAX_FRAME_DT = 1/20`，`MAX_SUBSTEPS = 24` 防死亡螺旋；**`MAX_BALL_SPEED = 1300 u/s`**（`GRAVITY = 740`）防穿模；支持 `360×1280` 双层、发射槽助推、双对扫掠挡板与 Multiball 多球碰撞。
2. **修饰器管线 + 无 GC 事件总线 + 可插拔机关**：
   - `combatPipeline.ts` 仅由战斗懒加载 chunk 引入，同步按优先级串行执行数值修饰器；`combatEvents.ts` 在 480Hz 子步内写入预分配缓冲，60Hz 统一派发；`TableMechanic` 实现 `getColliders` / `update` / `onBallInteract` / `getVisualState` 及可选 `onRankChange?`。
3. **分流 PRNG + 纯异步存储 + 存档迁移**：
   - `deriveSeed(runSeed, tableNumber, stageId, streamKey)` 按 `stage1 / stage2 / boss / loot / capture` 分流；`StorageAdapter` 纯异步 `Promise<T>`；`PKP1.` 使用原生 `CompressionStream('deflate-raw')` + CRC32 + `base64url`。
4. **iPhone Standalone PWA（iOS 16.4+）与 60fps 渲染红线**：
   - Canvas 严禁每帧 `shadowBlur` / `ctx.filter` / 静态 `setLineDash`（一律用 `offscreenCache.ts` 离屏预渲染）；DPR 上限 `2`；物理/渲染存 `useRef`，HUD 节流 `10Hz`；`touch-action: none` 仅绑 Canvas 触控层；横屏（`max-height: 520px`）自动暂停；Web Audio 自动处理 `suspended / interrupted` 与 `ambient` 会话。
5. **双路径增量 PWA 热更新（GitHub Pages 同源隔离）**：
   - `scope: '/pinball/'`，SW 仅操作 `pokopinball-*` 前缀；`version.json?t=now` 强制 `no-store`；所有媒体经 `resolveMediaUrl` 带 `?v=<8位hash>`；`SYNC_DELTA` 只增不删，新页启动后再 `PRUNE_CACHE`；战斗中静默暂存更新条；首屏入口（不含 `vendor-react`）硬门禁 `< 45 KB` gzip（推荐维持 `≤ 42 KB` 余量，当前 **`39.17 KiB` / `40.11 kB`**）。

---

## 5. 核心文件结构索引

```text
docs/M2.5-spec.md                # 双层几何、数值平衡基线、回退预案与实测验收闸门文档
scripts/
├── generate-version.mjs         # 生成 dist/version.json (SHA-256 增量清单 + 45 KB 入口 gzip 门禁)
├── simulate-balance.ts          # 全 3 台无头平衡 + 营地/bolt+mech 对照 + 脱困门禁(≤1.0/台) + Rank Lv.5 耗时
└── slice-sprites.py             # [M3] 3×3 图集与 Boss 单图自动抠图导出 WebP
public/
├── manifest.webmanifest         # start_url & scope: '/pinball/', standalone
├── sw.js                        # pokopinball-* 3 层隔离缓存 + 双路径更新 + 延迟 PRUNE
└── assets/{icons,creatures}/    # PWA 图标与 [M3] 27 张 WebP 精灵
src/
├── App.tsx, main.tsx, index.css # PWA 壳、状态机、顶栏、横屏遮罩、React.lazy 路由
├── locales/zh-CN.ts             # 全量简体中文文案字典
├── data/                        # creatures.ts, relics.ts, biomes.ts, encounters.ts(战斗懒加载遭遇表), campUpgrades.ts
├── engine/
│   ├── physics.ts, vector.ts    # 480Hz 物理(MAX_BALL_SPEED=1300)、发射槽助推、双层双对挡板、Multiball
│   ├── tablePresets.ts          # 3 大主题双层大台几何预设（窄通道 28–32u，上层漏口 40–52u）
│   ├── tableBuilder.ts          # 双层台面装配器
│   ├── tableSimulation.ts       # 3 波连战、Rank 1→5、纯手动必杀+2 助战被动、双层相机、10Hz HUD
│   ├── combatPipeline.ts, combatEvents.ts, captureSystem.ts, rankSystem.ts
│   ├── mechanics/{types.ts, builtInMechanics.ts} # 含台 2 折射弹板与台 3 星轮/双符文门/传送涡流
│   └── renderer/{canvasRenderer.ts, entityRenderer.ts, dungeonGimmickRenderer.ts, hudEffectsRenderer.ts, tableBackdropCache.ts, offscreenCache.ts, jellyMotion.ts}
├── platform/                    # audio.ts + 懒加载 bgmSynth.ts / bgmTracks.ts + spriteCache.ts
├── game/                        # prng.ts, expeditionPlan.ts, storageAdapter.ts, saveMigrations.ts, saveCodec.ts, saveManager.ts, progression.ts, swDelta.ts, updateManager.ts, debugProbe.ts
├── components/                  # BattleStageView(懒加载封装 PinballCanvas+底栏), HomeView, StarterPickerView(lazy), SaveRecoveryBanner(lazy), BattleGuideModal(lazy), ExpeditionView(lazy), RewardModal(lazy), RunResultView(lazy), PauseModal(lazy), LandscapeGuard, UpdateBanner
├── components/lazy/             # [React.lazy <15KB gzip] PokedexModal, SquadModal, CampModal, SettingsModal
└── __tests__/                   # physics, tableBuilder(3台×20种子无脱困模糊测试), tableSimulation, creatures, ultimateRework, combatPipeline, progression, saveCodec, swDelta, architecture, debugProbe, audio, tableBackdropCache
```

---

## 6. 持续验证与 CI 门禁

- **每次提交**：`npm run verify`（`tsc --noEmit` + Biome + `vitest run --reporter=dot` + `vite build` + `generate-version.mjs`），核心测试覆盖 30/60/120fps 一致性、`1300 u/s` 防穿模、关闭脱困的模糊防卡球测试、3 台探险分流、T1/T2 野生池 6 类被动覆盖、捕获/Rank/保存迁移与增量 SW 差量算法。
- **UI / Canvas / 里程碑交付**：Playwright 多视口 E2E（iPhone SE `375×667`、iPhone 15 `390×844`、横屏遮罩、`window.__PINBALL_DEBUG__` 断言）+ iPhone Standalone 真机验收 6 项清单 + 线上 `https://lishiyi.github.io/pinball/version.json` `buildId` 校验。
