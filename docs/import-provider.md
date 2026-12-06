# 教务 Provider 接缝与第三方学校接入说明

本文说明「湖畔课表」为什么把教务导入拆成 provider，而不是在 `ImportDashboard.vue` 里继续写第二套 if/else；同时给出新增第三所学校（以强智教务为例）的最小改动清单、上游可合并性评估和本次改动量论证。

适用分支：`feat/zf-import`。本文的“正方”均指福州外语外贸学院 `jw.fzfu.edu.cn` 的 jwglxt 系统，不声称兼容其他学校的正方部署。

---

## 1. 三个现状问题的结论

### Q1 数据层是否与学校无关？`origin` 耦合在哪？

`Course / Meeting / Period / Semester / Schedule` 的字段形状是学校无关的：`day` 为 1–7，`sections` 与 `weeks` 为数字数组，`location` 是字符串。耦合集中在数据生命周期，而不是数据结构：

| 位置 | 耦合 | 本次处理 |
|---|---|---|
| `src/domain/schedule.ts` | `Course.origin` 只有 `demo / manual / ucas`，`isSchedule()` 白名单同步写死 | 增加 `'zf'`，白名单同步 |
| `src/import/ucas.ts` | `MAX_SECTIONS=13`、`ucas-` ID 前缀、`origin:'ucas'`、默认 `demoPeriods` | 保持默认行为；新增可选 `periods` 参数，UCAS 回归不变 |
| `src/stores/schedule.ts` | 每次读取存档都把 `periods` 强制替换为 `demoPeriods` | 删除强制覆盖，改读独立作息键 |
| `src/components/ImportDashboard.vue` | 登录 URL、URL 守卫、文案、保存分支默认 UCAS | 增加 `provider: 'zf' \| 'ucas'` 分派 |
| `src/import/ucas-webview.ts` | SEP 门户 preload、xkgo 登出拦截 | 保留；只把 `phase` 类型放宽为 `string \| null` |
| `src/data/demo.ts` | 示例课表与 `demoPeriods` 是国科大演示数据 | 仅把示例校区改为“示例校区”，不伪装成本校 |

结论：数据层可以复用，但必须先把“作息从 demo 常量变成学校/用户配置”这件事从 store 里拆出来，否则第二所学校一定会显示错误时间。

### Q2 `periods` 从哪来？

改造前 100% 是 `src/data/demo.ts` 的 `demoPeriods`（国科大 13 节、08:30 起），并且 `readStoredSchedule()` 每次启动都会覆盖存档。`buildScheduleFromUcasImport()` 也无条件写入 `demoPeriods`。小组件 `src/domain/widget.ts` 还用 `find(...)!` 取时间，遇到表外节次会抛错。

本次改为：

- `src/data/periods.ts`：`FZFU_PERIODS` 11 节，作为正方导入的默认值；`clonePeriods()` 防止引用共享。
- `src/services/period-settings.ts`：独立键 `lakeside:periods:v1`，结构 `{ version:1, customized:boolean, periods:Period[] }`；校验连续 1..N、`HH:MM`、`start < end`、最多 20 节。
- `src/stores/schedule.ts`：
  - 启动时不再用 `demoPeriods` 覆盖；
  - `importPeriods(origin)`：用户自定义优先，否则 `zf → FZFU_PERIODS`、`ucas → demoPeriods`；
  - `updatePeriods()` 先写课表再写作息键，失败回滚；
  - `resetPeriods()` 清键并回到本校预设。
- `src/domain/widget.ts`：缺失 period 的 occurrence 直接 `continue`，不生成假时间，也不崩溃。

### Q3 导入接缝是函数、接口，还是一整条链路？

改造前是一整条链路，没有 provider 接口：

```
ImportDashboard.vue
  → UcasWebviewManager（原生 WebView 生命周期）
  → UcasImportSession（三阶段状态机）
  → ucas-extraction.ts（页面内注入脚本，plus.storage 回传）
  → ucas.ts（校验 / 合并 / buildSchedule）
  → Pinia store
  → widget snapshot
```

本次没有重写 UCAS，而是在“采集 / 会话 / 映射 / 构建”四段上切出正方实现，UI 只增加一个 provider 选择器和一个保存分派。WebView 管理器复用 `UcasWebviewManager`，因为它的 SEP 专属守卫只在 UCAS 域名命中；正方域名下只承担通用的打开、加载、错误、显示模式切换。

---

## 2. Provider 契约

### 2.1 采集（collect）

实现：`src/static/zf-extraction.js`（页面内 IIFE），由 `src/import/zf-extraction.ts` 做占位符替换后注入。

输入：任意已登录的 `jw.fzfu.edu.cn/jwglxt/*` 页面。脚本不要求用户先导航到课表页。

步骤：

1. `GET /jwglxt/kbcx/xskbcxMobile_cxTimeTableIndex.html?gnmkdm=Y253511&layout=default`，解析隐藏域 `xnm_hide / xqm_hide / zs_hide / zccd`，并从“第 N 周 yyyy-mm-dd/yyyy-mm-dd”文本取当前周起止。
2. `POST /jwglxt/kbcx/xskbcx_cxXsgrkb.html?gnmkdm=N253508&layout=default`，body `xnm=&xqm=&kzlx=ck`，取整学期 `kbList`。
3. 整学期接口失败、非 JSON 或 `kbList` 为空时，按周调用移动端接口 `POST /jwglxt/kbcx/xskbcxMobile_cxXsgrkb.html?gnmkdm=Y253511&layout=default`，body `doType=app&xnm=&xqm=&zs=<week>`，4 周一批并发，最多 30 周。
4. 只白名单回传：

```ts
{
  name, code, teacher, day, weekdayName, sections, weeks, location, campus
}
```

不传 HTML、Cookie、密码、学号、姓名等学生身份字段。

回传包（`plus.storage` 独立键 `__lakeside_zf_import_v1__`）：

```ts
{
  kind: 'lakeside-zf-import',
  version: 1,
  status: 'progress' | 'complete' | 'error',
  message?: string,
  term?: { xnm, xqm, zs, totalWeeks, weekStart, weekEnd, campus },
  rows?: ZfRawRow[],
  failures?: string[],
  warnings?: string[],
  source?: 'pc' | 'mobile-weeks'
}
```

失败分类：未登录 / 学期参数缺失 / 教学周总数缺失 / 整学期接口不可用 / 单周返回异常 / 没有可保存课程 / 网络失败。`error` 包只带一条 180 字以内的可读消息，不带堆栈。

### 2.2 映射（map）

实现：`src/import/zf.ts`。

```ts
validateZfImportPayload(packet): { ok: true, value: ValidatedZfImport } | { ok: false, message }
buildScheduleFromZfImport(value, options): Schedule
```

职责：

- 校验 `kind/version/status`、学期字段、行数上限、字符串清洗、去重；
- `parseZfDay` 支持 `1..7` / `星期一..日`；
- `parseZfSections` 复用 `parseNumbers`，支持 `1-2`、`3-4`、`1-2,5-6`；
- `parseZfWeeks` 支持 `1-16周`、`1-16周(单)`、`2-16周(双)`、`3周,7-11周(单),17周`、`第13周`；
- 按“课程代码 + 课程名”优先合并，名称唯一才合并；同一门课多段上课合并 `meetings`；
- 缺教师补“教师待确认”，缺地点补“地点待确认”；
- `buildScheduleFromZfImport` 生成 `origin:'zf'`、`zf-course-*` / `zf-meeting-*` ID、颜色循环、`semester`、`periods`；
- 周次超出用户填写的教学周数时抛出可读错误，不静默截断。

### 2.3 会话（session）

实现：`src/import/zf-import-session.ts`。

```ts
interface ZfImportSessionHost {
  getWebview(): ZfImportWebview | null
  isZfPage(url: string): boolean
  setReading(reading: boolean): void
  setProgress(progress: UcasProgressOverlayState): void
  setStatus(status: string): void
  setError(message: string): void
  clearHandoff(): void
  readHandoff(): unknown
  handoffAvailable(): boolean
  onResult(result: ValidatedZfImport): void
}
```

生命周期：

```
start()
  ├─ handoff 不可用 → fail('原生读取桥尚未就绪…')
  ├─ 当前不是 jwglxt 页面 → fail('当前识别页面：<host>…请先登录…')
  ├─ 清 handoff、setReading(true)、setProgress(6)
  ├─ bindPolling() 每 280ms 读一次 handoff
  └─ inject(createZfExtractionScript())
       ├─ evalJS 抛错 → fail
       └─ refreshTimeout() 180s

progress 包 → setStatus + 进度递增 + 重新计时
error 包    → fail(message)
complete 包 → validateZfImportPayload
              ├─ 失败 → fail(validation.message)
              └─ 成功 → finish()：进度 100，700ms 后 setReading(false) + onResult
```

`cancel()` 会停表、清 handoff、恢复界面；`handleLoaded()` 在页面重新加载后对新 WebView 再次注入；`handleWebError()` 把 WebView 加载失败转成可读提示。

### 2.4 UI 分派

`src/components/ImportDashboard.vue`：

- `provider = ref<'zf' | 'ucas'>('zf')`；
- intro 显示两个选项：`正方教务 / 福州外语外贸学院`、`国科大教务 / SEP 选课系统`；
- `initializeServices()` 按 provider 创建 `ZfImportSession` 或 `UcasImportSession`；切换 provider 时释放旧 manager/session；
- `isBrowserUrl / isPersonalUrl / isEntryUrl / isDetailUrl / isPortalUrl` 按 provider 分派；
- `savePreview()` 按 provider 调 `buildScheduleFromZfImport(..., { periods: store.importPeriods('zf') })` 或 `buildScheduleFromUcasImport(..., { periods: store.importPeriods('ucas') })`。

保存入口仍然只有 `store.replaceSchedule(schedule)` 一处，provider 不碰 store 的持久化流程。

---

## 3. 新增第三所学校（强智）的最小改动

以下为伪代码级清单。强智的接口/字段与正方不同，但接缝形状相同。

### 3.1 文件

| 文件 | 作用 | 预估 |
|---|---|---|
| `src/import/qiangzhi.ts` | 常量、`QzRawRow`、`validateQzImportPayload()`、`buildScheduleFromQzImport()` | 220–280 行 |
| `src/static/qiangzhi-extraction.js` | 页面内同源 fetch + 白名单回传 | 120–180 行 |
| `src/import/qiangzhi-extraction.ts` | 占位符替换、handoff 读写 | 30–40 行 |
| `src/import/qiangzhi-import-session.ts` | 若强智是一次性请求，可直接复用 `ZfImportSession` 的轮询/超时逻辑；只有多步采集才复制 | 0–150 行 |
| `tests/qiangzhi-import.test.ts` | 映射层边界 | 150–220 行 |
| `tests/fixtures/qiangzhi-sample.sanitized.json` | 脱敏 fixture | 80–150 行 |

### 3.2 接入点

1. `src/domain/schedule.ts`：`origin` 增加 `'qiangzhi'`，`isSchedule` 白名单同步。
2. `src/import/ucas.ts` 或 `zf.ts` 的类型不需要改；新学校自己定义 `QzRawRow`。
3. `src/components/ImportDashboard.vue`：
   - `type ImportProvider = 'zf' | 'ucas' | 'qiangzhi'`；
   - `provider` 选项增加第三项；
   - `initializeServices()` 增加分支；
   - `isBrowserUrl` 等五个 URL 判定增加分支；
   - `savePreview()` 增加 `buildScheduleFromQiangzhiImport` 分支；
   - `onImportResult()` 增加学期默认值分支。
4. `src/data/periods.ts`：增加 `QZ_PERIODS`（若学校作息不同）；`store.importPeriods('qiangzhi')` 增加分支。
5. `src/import/qiangzhi-extraction.ts`：handoff key 用独立命名，例如 `__lakeside_qz_import_v1__`，不要复用 zf/ucas 键。

### 3.3 伪代码

```ts
// src/import/qiangzhi.ts
export const QZ_IMPORT_KIND = 'lakeside-qz-import'
export const QZ_IMPORT_VERSION = 1
export const QZ_IMPORT_HANDOFF_KEY = '__lakeside_qz_import_v1__'

export interface QzRawRow {
  name: string
  code?: string
  teacher?: string
  day: string
  sections: string
  weeks: string
  location?: string
}

export function validateQzImportPayload(packet: unknown): QzValidation {
  // 1. kind/version/status 校验
  // 2. term 校验
  // 3. rows 逐条清洗、去重、失败清单
  // 4. 返回 { ok: true, value } 或 { ok: false, message }
}

export function buildScheduleFromQzImport(value: QzValidated, options: BuildQzOptions): Schedule {
  // meetings: day/sections/weeks/location
  // origin: 'qiangzhi'
  // periods: options.periods ?? QZ_PERIODS
}
```

```ts
// ImportDashboard.vue
const provider = ref<'zf' | 'ucas' | 'qiangzhi'>('zf')
const isZf = computed(() => provider.value === 'zf')
const isQz = computed(() => provider.value === 'qiangzhi')

if (provider.value === 'qiangzhi') {
  importSession = createQiangzhiImportSession({ ... })
} else if (provider.value === 'zf') {
  importSession = createZfImportSession({ ... })
} else {
  importSession = createUcasImportSession({ ... })
}
```

### 3.4 不要做什么

- 不要把新学校字段塞进 `ZfRawRow` 或 `UcasRawCourse`，否则校验层会出现“可选字段爆炸”。
- 不要复用 `__lakeside_zf_import_v1__`；handoff 键必须按 provider 隔离，避免旧包串读。
- 不要把“学校作息”写进 `buildScheduleFromXxxImport` 的默认常量后再让 store 覆盖；正确顺序是 `store.importPeriods(origin)` 传给 build。
- 不要让新 provider 走 UCAS 的 SEP preload / xkgo 守卫；这些是 UCAS 专属行为。

---

## 4. 上游可合并性评估

上游：`https://github.com/Dango-F/UCAS_Course_Schedule`。本分支基于 `3d5f4e3`。

### 4.1 会冲突的文件

| 文件 | 冲突概率 | 原因 | 策略 |
|---|---|---|---|
| `src/components/ImportDashboard.vue` | 高 | 上游任何导入 UI 改动都会撞上 provider 分派 | 把 provider 分派拆成独立 PR；冲突时保留上游模板结构，只重放 `provider` / `initializeServices` / `savePreview` 三处 |
| `src/stores/schedule.ts` | 中 | 上游若继续调整存档迁移，会与“去掉 demoPeriods 覆盖”冲突 | 单独 PR：先合“作息独立键 + 迁移”，再合 zf |
| `src/domain/schedule.ts` | 低 | 只加一个 origin 值 | 手动重放，通常一行 |
| `src/domain/widget.ts` | 低 | 只把 `!` 改成 `continue` | 手动重放 |
| `src/import/ucas.ts` | 低 | 只加可选 `periods` 参数 | 保持默认参数，冲突时取上游 + 重加参数 |
| `src/components/LaunchScreen.vue` | 低 | 去掉 UCAS 校徽，改通用文案 | 上游若保留校徽，fork 可保留本改动；不建议向上游提 |
| `src/manifest.json` | 低 | 增加 Android 明文配置 | 上游若拒绝 HTTP 支持，fork 单独保留 |
| `src/pages/index/index.vue` | 低 | 页脚文案 | 手动重放 |

### 4.2 建议的 PR 拆分

1. **PR 1：作息与小组件硬化**（可独立评审）
   - `src/data/periods.ts`
   - `src/services/period-settings.ts`
   - `src/stores/schedule.ts`
   - `src/domain/widget.ts`
   - `src/components/PeriodSettings.vue`
   - `src/components/SettingsDashboard.vue`
   - `tests/period-settings.test.ts`
2. **PR 2：provider 接缝 + 正方**
   - `src/import/zf*.ts`
   - `src/static/zf-extraction.js`
   - `src/components/ImportDashboard.vue`
   - `src/domain/schedule.ts`（origin）
   - `src/import/ucas.ts`（可选 periods）
   - `src/import/ucas-webview.ts`（phase 类型）
   - `tests/zf-*`
3. **PR 3：品牌与文档**
   - `src/components/LaunchScreen.vue`
   - `src/pages/index/index.vue`
   - `src/data/demo.ts`
   - `src/manifest.json`
   - `docs/import-provider.md`
   - `docs/zf-import-verification.md`

PR 1 不依赖正方，先合可以降低 PR 2 的冲突面。PR 2 的 `ImportDashboard.vue` 是唯一大冲突点，建议在上游空闲窗口提交，或在 PR 描述中明确“只接受 rebase，不接受 squash 到旧模板”。

### 4.3 改动量论证

任务书要求 >600 行需论证。实际统计（`Get-Content | Measure-Object -Line`，不含空行差异）：

| 类别 | 行数 |
|---|---:|
| 新增生产代码 | ~1,165 |
| 修改上游生产代码 | +281 / -89 |
| 新增测试 | ~646（4 个测试文件） |
| 脱敏 fixture | 266 |
| M0 探针 | 164 |
| 文档 | 2 份（~648 行） |

无法压到 600 行以内的原因：

- 正方采集不是“一个 fetch”：要处理移动端 index 的隐藏域、PC 整学期接口、逐周回退、登录失效、字段白名单、`plus.storage` 桥、重复注入保护，229 行已是可读下限；
- 映射层要处理单双周、跳周、合并周次、节次区间、课程合并、缺字段、超周、去重，380 行中包含大量边界分支和清洗；
- 作息不是“一个常量”：独立存储、校验、回滚、设置 UI、未知节次降级，是任务书硬约束 8 的必需项；
- 会话状态机要覆盖启动、注入、轮询、超时、错误、取消、页面重载，176 行；
- 测试 646 行对应 40+ 个边界，没有测试就无法证明“不猜字段、不伪造时间”。

如果只追求行数少，可以把采集/映射/会话塞进 `ImportDashboard.vue`，但这样第三所学校只能复制整条 UCAS 链路，违背 M5 的可扩展性目标。

---

## 5. 已知限制

- 本文只覆盖福州外语外贸学院的 jwglxt 部署；其他学校的正方接口路径、字段、登录方式可能不同，不能直接复用 `ZF_ORIGIN`。
- 正方接口没有公开契约，学期升级后字段可能变化；采集层只做“字段存在性 + 类型”校验，缺失时进入失败清单，不猜。
- Android 真机未验证（见 `docs/zf-import-verification.md`）；`manifest.json` 的明文配置需要在云打包后解包确认。
- 逐周回退路径只在 Node VM 中模拟验证，未在真实网络故障下强制触发；真实页面已验证 `source=pc` 主路径。
