# 正方教务（jwglxt）导入验证报告

验证对象：福州外语外贸学院 `http://jw.fzfu.edu.cn/jwglxt/`，2026–2027 学年第一学期，第 15 教学周（2026-12-07 起）。
分支：`feat/zf-import`，基于上游 `3d5f4e3`。
验证日期：2026-12-07。
真机状态：**本次无 Android 设备，所有真机项标 Unverified**；下文“Pass”仅代表本地代码、单测、H5 或真实登录态浏览器验证，不代表 Android 安装包验收。

---

## 1. M0 协议侦察

### 1.1 入口与登录

| 项 | 实测 |
|---|---|
| PC 课表入口 | `http://jw.fzfu.edu.cn/jwglxt/kbcx/xskbcx_cxXskbcxIndex.html?gnmkdm=N253508&layout=default` |
| PC 入口跳转 | `302` → `http://portal.fzfu.edu.cn/cas/login?service=...` |
| 本地登录页 | `http://jw.fzfu.edu.cn/jwglxt/xtgl/login_slogin.html` |
| 表单字段 | `csrftoken`、`yhm`、`mm`、`dlsfbxyzm=0`（无验证码）、`mmsfjm=1`（密码加密） |
| 公钥接口 | `GET /jwglxt/xtgl/login_getPublicKey.html?time=...` → `{ modulus, exponent }` |
| 移动端入口 | `http://jw.fzfu.edu.cn/jwglxt/kbcx/xskbcxMobile_cxTimeTableIndex.html?gnmkdm=Y253511&layout=default`，未登录时 302 到本地登录页 |

登录由用户在独立 Chrome 中手动完成；Agent 未接触密码，未保存 Cookie。登录态只用于本次 CDP 探针与页面注入验证。

### 1.2 课表接口

| 项 | 实测 |
|---|---|
| PC 整学期接口 | `POST /jwglxt/kbcx/xskbcx_cxXsgrkb.html?gnmkdm=N253508&layout=default` |
| PC 请求体 | `xnm=2026&xqm=3&kzlx=ck` |
| PC 返回 | `kbList` 23 条，10 门课 |
| 移动端周接口 | `POST /jwglxt/kbcx/xskbcxMobile_cxXsgrkb.html?gnmkdm=Y253511&layout=default` |
| 移动端请求体 | `doType=app&xnm=2026&xqm=3&zs=15` |
| 移动端返回 | 当周 8 条 |
| 学期隐藏域 | `xnm_hide=2026`、`xqm_hide=3`、`zs_hide=15`、`zccd=20`、`dqzc_hide=15` |
| 当前周文本 | `第15周 2026-12-07/2026-12-13` |
| 第一教学周周一 | `2026-08-31`（由第 15 周与 2026-12-07 反推，单测锁定） |
| 校区 | 长乐校区 |

`kbList` 字段：`kcmc` 课程名、`kch` 课程代码、`xm` 教师、`cdmc` 地点、`xqj` 星期数字、`xqjmc` 星期中文、`jcs` 节次、`zcd` 周次、`xqmc` 校区。`zcmc` 是“无/教授”等标记，不是周次，未使用。

真实 `zcd` 形态已覆盖：`1-16周`、`2-16周(双)`、`3周,7-11周(单),17周`、`第13周`、`第15周`、`2周,6-12周(双)`、`8-9周`、`5-9周`、`10-15周`、`2-4周(双),16周`。`jcs` 覆盖 `1-2`、`3-4`、`5-6`、`7-8`、`1-8`。

### 1.3 作息

移动端课表截图左侧节次时间与任务书 11 节逐条一致：

| 节 | 时间 |
|---|---|
| 1 | 08:25–09:10 |
| 2 | 09:15–10:00 |
| 3 | 10:15–11:00 |
| 4 | 11:05–11:50 |
| 5 | 13:55–14:40 |
| 6 | 14:45–15:30 |
| 7 | 15:45–16:30 |
| 8 | 16:35–17:20 |
| 9 | 18:30–19:15 |
| 10 | 19:20–20:05 |
| 11 | 20:10–20:55 |

### 1.4 证据文件

以下文件在 `.tmp-zf/`，被 `.gitignore` 的 `/.tmp*` 忽略，**不可提交**：

| 文件 | 内容 | 敏感性 |
|---|---|---|
| `.tmp-zf/jwglxt-timetable.png` | 移动端“学生课表查询(新)”，第 15 周 | 含课程块，无学生姓名 |
| `.tmp-zf/jwglxt-pc-timetable.png` | PC 整学期课表 | 含学生姓名/学号，PII，禁止提交 |
| `.tmp-zf/zf-kb-sample.raw.json` | PC 接口原始 23 条 | 含 PII，禁止提交 |
| `.tmp-zf/zf-extraction-verified.json` | 真实页面注入脚本的 3 个回传包 | 含教师名，无学生 PII，禁止提交 |
| `.tmp-zf/zf-extraction-verified.png` | 注入脚本后的页面截图 | 同上 |

提交到仓库的只有 `tests/fixtures/zf-sample.sanitized.json`：23 行、10 门课，教师名替换为教师 A–J，移除 `xsxx` 等学生信息。

---

## 2. M1 映射层

实现：`src/import/zf.ts`；测试：`tests/zf-import.test.ts`（15 用例）。

覆盖：

- 星期：`1..7`、`星期一..日`；
- 节次：`1-2`、`3-4`、`01-02`、`1-2,5-6`；
- 周次：`1-16周`、`1-16周(单)`、`2-16周(双)`、`3周,7-11周(单),17周`、`第13周`、`2-4周(双),16周`；
- 同一课程多段上课合并；缺教师/缺地点降级为“待确认”；重复行去重；
- 非本来源 kind、progress 包、缺学期参数、空 `rows` 拒绝；
- 2026/3 → `2026-2027 第一学期`；第 15 周 + 2026-12-07 → `2026-08-31`；
- 教学周数不足时抛“请先把教学周数调整为足够的数值”；
- 第 12 节：保留 meeting、`unknownSectionsFor()` 返回 `[12]`、`meetingTimeLabel()` 返回“时间待确认”、widget snapshot 不抛错；
- `buildScheduleFromZfImport` 的 `origin:'zf'`、ID 前缀、颜色、`isSchedule()` 通过。

真实 fixture 构建结果：10 门课、23 个 meeting；`isSchedule(schedule) === true`。

---

## 3. M2 作息

实现：`src/data/periods.ts`、`src/services/period-settings.ts`、`src/stores/schedule.ts`、`src/components/PeriodSettings.vue`、`src/components/SettingsDashboard.vue`；测试：`tests/period-settings.test.ts`（10 用例）。

单测覆盖：

- `FZFU_PERIODS` 11 节逐条等于任务书；
- 拒绝不连续、重复、倒置、`8:00`、`24:00`、空数组；
- 往返存储按节次排序；
- 损坏存储按“无自定义”处理；
- 导入正方课表后保留 11 节，不再被国科大 13 节覆盖；
- 保存自定义作息同时写课表和 `lakeside:periods:v1`，重开 Pinia 后仍是 `08:00`；
- 恢复本校预设清键并回到 `08:25`，重开后仍是预设；
- 非法作息不写入任何键；
- 作息键写入失败回滚课表并报 `alert`；
- `importPeriods('zf')` 返回 11 节、`importPeriods('ucas')` 返回 13 节，自定义优先。

H5 实测（无头 Chrome，430×932，`http://127.0.0.1:5173/`）：

1. 注入脱敏 fixture 构建的课表到 `localStorage['lakeside:schedule:v1']`，刷新后周课表显示：
   - 学期 `2026-2027 第一学期`、第 15 周、`12.07 — 12.13`；
   - 11 节时间 `08:25–09:10 … 20:10–20:55`；
   - 10 门课程、教师 A–J、地点。
2. 设置 → 学期与导入 → 作息时间：显示“11 节课 · 第 1 节 08:25”“本校预设，可自行修改”，逐节时间正确。
3. 点“调整”，把第 1 节开始时间改为 `08:20`，保存：
   - 页面提示“作息已保存”；
   - `localStorage['lakeside:periods:v1']` 写入 `{"version":1,"customized":true,"periods":[...第1节 08:20...]}`；
   - 摘要变为“第 1 节 08:20”“已按你的作息调整”。
4. 点“恢复本校预设”：
   - `lakeside:periods:v1` 被删除（`null`）；
   - 摘要回到 `08:25` / “本校预设”。

截图：`.tmp-zf/h5-zf-home-final.png`、`h5-semester.png`、`h5-period-edit.png`、`h5-period-saved.png`。H5 使用脱敏 fixture，不是真实教师姓名；真实页面提取证据见 M3。

说明：H5 的 `localStorage` 写入是真实浏览器行为；“杀进程重开”由 `period-settings.test.ts` 的 Pinia 重建模拟，Android 真机重开未验证。

---

## 4. M3 导入链路

实现：`src/static/zf-extraction.js`、`src/import/zf-extraction.ts`、`src/import/zf-import-session.ts`、`src/components/ImportDashboard.vue`。

### 4.1 会话单测

`tests/zf-import-session.test.ts`（8 用例）：

- 登录页拒绝，不注入脚本，提示“请先登录”；
- `start()` 注入脚本、进度 6、状态“正在读取学期参数…”；
- complete 包校验后 700ms 回调 10 门课；
- progress 包透传状态；error 包恢复界面并显示消息；
- 忽略其他来源（UCAS）的 handoff 包；
- 页面重新加载后对新 WebView 再注入；`cancel()` 后不再响应；
- 180 秒无完整包时超时，提示“正方课表读取超时…”并 `setReading(false)`。

### 4.2 页面内脚本真实执行

`tests/zf-extraction-runtime.test.ts`（3 用例，Node `vm` + 假 `window.plus` + 假 `fetch`）：

- PC 整学期接口成功：`source='pc'`、2 行、term 正确，只请求一次整学期接口；
- PC 接口 500：自动逐周回退，20 周各请求一次，`source='mobile-weeks'`、20 行、无 failures、warning 含“逐周读取”；
- 移动端 index 返回登录表单：`status='error'`，消息含“登录已失效”。

这条回退路径没有在真实网络故障下强制触发；真实页面已验证 PC 主路径。

### 4.3 真实登录态页面注入

脚本：`.tmp-zf/verify-zf-extraction.mjs`；连接已登录 Chrome 的 PC 课表标签页（`9222`），stub `window.plus.storage.setItem`，注入真实 `src/static/zf-extraction.js`。

结果（`.tmp-zf/zf-extraction-verified.json`）：

- 3 个包：progress、progress、complete；
- `complete.source = 'pc'`；
- `rows = 23`，10 门课；
- `term = { xnm:'2026', xqm:'3', zs:'15', totalWeeks:'20', weekStart:'2026-12-07', weekEnd:'2026-12-13', campus:'长乐校区' }`；
- `failures = []`，`warnings = []`；
- 样例课程：`计算机视觉 / 教师名已脱敏 / 1-2 / 2-16周(双) / 教4301`。

截图：`.tmp-zf/zf-extraction-verified.png`。该 JSON 含教师名，不含学生 PII，仍按 `.tmp-zf` 规则不提交。

### 4.4 UCAS 回归

- `src/import/ucas.ts` 的 `BuildScheduleOptions` 只增加可选 `periods?`，默认仍 `demoPeriods`；
- `origin:'ucas'`、UCAS 三阶段链路、SEP preload 未改；
- 全量测试中既有 UCAS 用例全绿（见第 7 节）。

---

## 5. M4 体验与配置

- `ImportDashboard.vue` intro 增加数据源选择：正方（默认）/ 国科大；文案、步骤、登录 URL、预览字段随 provider 切换；切换时取消读取并清空结果。
- 正方预览：课程行显示课程代码与时段数；学期名称/周一/周数/校区预填，可编辑；失败项与补查说明分块展示。
- 保存：正方走 `buildScheduleFromZfImport(..., { periods: store.importPeriods('zf') })`，UCAS 走原构建函数。
- 设置页“学期与导入”挂载 `PeriodSettings`；未知节次在设置页显示补录警告，导入预览有“补查说明”。
- 空态文案从“从国科大教务导入课表”改为“从教务导入课表…”。
- `manifest.json` description 改为“轻盈的本地课表。支持正方与国科大教务导入，非官方应用。”
- `pages/index/index.vue` 页脚 `UCAS · LAKESIDE` → `LAKESIDE · 本地课表`。
- `LaunchScreen.vue` 移除 UCAS 校徽图片，改为“非官方课表应用 · 数据留在本机”；避免在福州外贸场景继续展示国科大校徽。
- `manifest.json` 增加 Android 明文 HTTP 配置：

```json
"networkSecurityConfig": {
  "cleartextTraffic": true
}
```

这是目标校 `http://` 入口的运行必需项，也是安全权衡：只应保留在需要 HTTP 教务的 fork 中；若学校提供 HTTPS，应优先 HTTPS 并移除此配置。该配置是否被 DCloud 云打包写入最终 `AndroidManifest.xml`，本次无真机，**Unverified**。

H5 证据：`.tmp-zf/h5-import-intro.png` 显示数据源选择、正方步骤、隐私说明、网页预览限制；`.tmp-zf/h5-zf-home-final.png` 显示 11 节与 10 门课；`.tmp-zf/h5-semester.png` 显示作息卡片。

---

## 6. 隐私与安全核查

| 检查项 | 结果 |
|---|---|
| 采集脚本读取密码框 | 未读取；只在 `run()` 检查当前 URL 是否登录页 |
| 采集脚本读取 `document.cookie` | 未使用 |
| 回传 HTML / 完整页面 | 未回传；只回传 `name/code/teacher/day/weekdayName/sections/weeks/location/campus` |
| 回传学生姓名/学号 | 未回传；`ZfRawRow` 无学生字段 |
| 密码/ Cookie 入仓 | 无；登录由用户手动完成 |
| 真实 PII 入仓 | 无；fixture 已脱敏；`.tmp-zf/` 被 `.gitignore` 忽略 |
| handoff 键隔离 | `__lakeside_zf_import_v1__`，与 UCAS `__lakeside_ucas_import_v1__` 分离 |
| 读取后清理 | `clearHandoff()` 在 start、complete、error、cancel 均调用 |
| 代码中的硬编码凭据 | 无；只有公开入口 URL 与字段名 |

注意：明文 HTTP 本身会暴露传输内容给网络中间人；本项目只传课程字段，不传密码。真机应尽量在可信网络使用，并在学校支持 HTTPS 后切回 HTTPS。

---

## 7. 验收矩阵

最终全量结果以本节为准；命令与结果见第 8 节。

| 验收项 | 证据 | 状态 |
|---|---|---|
| `npm ci` + 基线测试 | 556 包；基线 40 文件 / 386 用例 | Pass |
| `npm test` 全绿 | 44 文件 / 422 用例 | Pass |
| `npm run typecheck` | vue-tsc 无错误 | Pass |
| `npm run build:h5` | Vite 构建成功 | Pass |
| 真实账号 → 页面读取 | 已登录 PC 课表页注入，23 条 / 10 门课 / `source=pc` | Pass（浏览器，非 App） |
| Android 真机登录 → 读取 → 预览 → 保存 | 本次无设备 | **Unverified** |
| Android 断网/重启后查看 | 本次无设备 | **Unverified** |
| 时间正确性：任取 3 节 = 教务 | 11 节表逐条比对 + 单测 + H5 | Pass（H5/单测）；真机 Unverified |
| 作息默认 = 本校 11 节 | `period-settings.test.ts` + H5 | Pass |
| 作息可改并同步 | H5 改 08:20 保存 + 单测 | Pass（H5/单测）；真机 Unverified |
| 作息持久化：重开仍在 | Pinia 重建单测；H5 localStorage 写入 | Pass（模拟/浏览器）；真机 Unverified |
| 未知第 12 节：提示、不生成假时间 | `zf-import.test.ts` + widget 跳过 | Pass（单测） |
| 单双周正确显示/隐藏 | `zf-import.test.ts` + 既有周次测试 | Pass（单测） |
| 失败路径：未登录 / 接口 500 / 超时 | 会话 8 用例 + 提取脚本 3 用例 | Pass（模拟） |
| UCAS 回归 | 全量测试；默认 periods 未变 | Pass |
| 隐私：无密码/Cookie/完整 HTML | 代码审计 + `.tmp-zf` 忽略 | Pass（代码层） |
| 文档 | `docs/import-provider.md` + 本文件 | Pass |

---

## 8. 复现命令

```powershell
cd C:\Users\22334\Desktop\kb_fork
npm ci
npm test
npm run typecheck
npm run build:h5
```

H5 视觉验证：

```powershell
npm run dev:h5
# 另开带调试端口的 Chrome（示例）
chrome --headless=new --remote-debugging-port=9223 --user-data-dir=.tmp-zf/h5-profile --window-size=430,932 http://127.0.0.1:5173/
# 用 .tmp-zf/h5-inject.mjs 注入脱敏课表；用 .tmp-zf/h5-cdp.mjs 截图
```

真实页面注入（需先手动登录，脚本不接触密码）：

```powershell
# 先启动带 9222 调试端口的 Chrome，手动登录 jw.fzfu.edu.cn
node .tmp-zf/verify-zf-extraction.mjs
```

M0 协议探针：

```powershell
node scripts/zf-browser-probe.mjs
```

---

## 9. Android 真机验收清单（Unverified）

以下步骤需要在 HBuilderX 云打包/自定义基座 + Android 9+ 设备上执行；本次未执行，不声称通过。

1. `npm run build:app` 或 HBuilderX“发行 → 原生 App-云打包”，确认 `networkSecurityConfig.cleartextTraffic` 已写入 APK；用 `aapt dump xmltree` 或 Android Studio 打开 `AndroidManifest.xml` 检查。
2. 安装 APK，首次启动应显示“非官方课表应用 · 数据留在本机”，不再出现国科大校徽。
3. 首页右上角 `+` → 选择“正方教务” → “打开学校登录页”。
4. 在 App 内 WebView 完成 CAS 登录；确认 HTTP 页面可加载（若被拦截，记录 `CleartextTrafficPermittedException`，改用域名级 network security config）。
5. 登录后打开 PC 或移动端课表页，点“读取当前课表”；确认状态依次为“正在读取学期参数…”→“正在读取整学期课表…”→“读取完成”。
6. 预览应显示 10 门课、23 个时段、学期 `2026-2027 第一学期`、周一 `2026-08-31`、20 周、长乐校区；核对至少 3 节课的时间/地点。
7. 保存后回到周课表，确认 11 节时间与教务一致；切换今日/周视图；添加桌面小组件，确认下一节课时间正确。
8. 设置 → 学期与导入 → 作息时间：改第 1 节为 `08:20`，保存；返回课表确认首节变化；杀进程重开，确认仍是 `08:20`；恢复本校预设，确认回到 `08:25`。
9. 构造第 12 节课程（或临时把某课 `jcs` 改为 `11-12`），确认预览提示补录、课表显示“时间待确认”、小组件不崩溃。
10. 断网/切飞行模式后重开 App，确认已保存课表仍可查看。
11. 测试未登录、登录过期、PC 接口 500、移动端 index 登录页四种失败态，确认提示可读且可返回重试。
12. 检查 App 存储：不应出现密码、Cookie、完整 HTML 或学生学号；只应有 `lakeside:schedule:v1`、`lakeside:periods:v1` 与临时 handoff（读取后应清除）。

---

## 10. 已知限制与剩余风险

- **真机未验证**：WebView 内 `plus.storage` 桥、HTTP 明文、Android 返回键、桌面小组件、杀进程持久化均未在设备上执行。
- **逐周回退未真实验证**：只有 Node VM 模拟；真实网络下 20 周并发/超时行为可能不同。
- **正方接口无契约**：学校升级 jwglxt 后字段/路径可能变化；采集层会报“未识别到学期参数/返回格式异常”，不会猜。
- **`networkSecurityConfig` 打包生效性**：需解包确认；DCloud 不同 HBuilderX 版本对 manifest 合并行为有差异。
- **H5 预览不是 App 验收**：H5 没有 `plus` 桥，导入页明确提示“网页预览不接入学校登录”；H5 截图不能替代 Android 真机。
- **教师姓名**：真实提取包含教师姓名，只存在 `.tmp-zf`；仓库 fixture 已替换为教师 A–J。
- **上游合并**：`ImportDashboard.vue` 是最大冲突点；建议按 `docs/import-provider.md` 的 PR 拆分提交。
