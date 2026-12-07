# 湖畔课表

基于 uni-app、Vue 3 和 TypeScript 的非官方课表应用，支持教务课表导入、离线查看、今日课程、液态玻璃导航和 Android 桌面小组件。仅适配 Android，暂不支持 iOS；H5 仅用于界面预览，不接入学校登录与原生小组件。

本仓库是上游 [Dango-F/UCAS_Course_Schedule](https://github.com/Dango-F/UCAS_Course_Schedule) 的 fork，新增福州外语外贸学院（正方教务 jwglxt）导入，原国科大导入保留，导入前在导入页选择教务来源。

## 界面预览

以课表为主界面，玻璃导航悬浮在课程内容之上，通透度与交互效果可在设置中直接预览。截图为最新源码的 H5 界面，使用示例课表。

<p align="center">
  <img src="docs/preview/timetable-liquid-glass.png" width="300" alt="周课表与悬浮液态玻璃导航" />
  <img src="docs/preview/appearance-liquid-glass.png" width="300" alt="外观与交互设置：玻璃通透度及交互预览" />
</p>

## 液态玻璃

底部导航为悬浮胶囊，透出背后课程色块并叠加边缘折射、高光与阴影；滑块切换时位移形变，支持“跃动”和“流动”，按压拖动时飘带高光随交互变化。通透度可 0–100 调节（默认 100，材质档位而非实际透光率），文字与图标保持独立清晰的前景层。材质由 WebView、CSS 与 SVG 位移滤镜实现，部分折射计算改编自 AndroidLiquidGlass。

| 静止状态 | 按压状态 |
| --- | --- |
| <img src="docs/preview/liquid-glass-idle.png" width="420" alt="液态玻璃导航静止状态：透明胶囊与课程背景" /> | <img src="docs/preview/liquid-glass-pressed.png" width="420" alt="液态玻璃导航按压状态：滑块形变与高光" /> |

<p align="center">
  <img src="docs/preview/liquid-glass-preview.png" width="500" alt="液态玻璃在蓝、绿、紫课程背景上的折射与透色效果" />
</p>

实现见 [液态玻璃导航](docs/liquid-glass-navigation.md)，来源与许可见文末。

## 桌面小组件

详细版展示当天课表，简洁版突出当前和接下来的课程；课程色块、起止时间、地点、教师与状态灯帮助快速判断上课安排。图片截取自 App 设置页的样式示意，非 Android 桌面真机截图——真实组件由 Kotlin / RemoteViews 渲染，尺寸随桌面和组件高度调整，简洁版一行、两行指桌面占格高度。

| 今日课表 · 详细版 | 当前课程 · 简洁版 |
| --- | --- |
| <img src="docs/preview/widget-detailed.png" width="350" alt="详细版小组件样式示意：今日课程、起止时间及课程状态" /> | <img src="docs/preview/widget-compact.png" width="350" alt="简洁版小组件一行样式示意：最多两堂课程" /><br /><br /><img src="docs/preview/widget-compact-expanded.png" width="350" alt="简洁版小组件两行样式示意：最多四堂课程" /> |

<details>
  <summary>查看 App 内的小组件管理页面</summary>
  <p align="center">
    <img src="docs/preview/widget-settings.png" width="300" alt="桌面小组件设置页：添加详细版、简洁版和样式示意" />
  </p>
</details>

## 功能

- **周课表**：教学周选择、手势切周、课程起止时间、多组上课安排及冲突展示。
- **今日课程**：当天课程与下一节课，今日上完后不提前显示明天的课程。
- **课程详情**：周次、节次、地点、教师和考试信息，可编辑保存。
- **教务导入**：选择教务来源（国科大 SEP 或福州外语外贸学院正方教务），登录后读取课表，核对学期设置后保存。
- **节次作息**：按学校作息默认适配（国科大 13 节、长乐校区 11 节），可在设置中自定义。
- **读取动画**：读取期间高斯模糊背景加清晰点阵动画，完成后显示对勾。
- **外观与交互**：玻璃通透度、导航动效及减少动画选项。
- **桌面小组件**：本地课表快照，可离线显示。

首次启动使用示例课表；真实课表确认保存后存储在本机，断网可查看。

## 开发环境

Node.js 22 与 npm；HBuilderX 5.26 或兼容版本（App 真机运行与原生打包）；Android 6.0（API 23）及以上设备或模拟器；可选 VS Code + Vue - Official 扩展。DCloud 核心依赖固定 `3.0.0-5020620260917001`，Vue `3.4.21`，Vite `5.2.8`；保留 `package-lock.json`，用 `npm ci` 安装依赖。

## 本地运行

```sh
npm ci
npm run dev:h5
```

打开 <http://127.0.0.1:5173>（`npm run dev` 用 8080 端口）。两者均为 uni-app H5 开发服务，不能用 Live Server 或直接打开 `index.html` 替代。

| 命令 | 用途 |
| --- | --- |
| `npm run dev:h5` | H5 开发预览，端口 5173 |
| `npm run dev:app` | 持续编译 App 调试资源 |
| `npm run typecheck` | Vue / TypeScript 类型检查 |
| `npm test` | Vitest 自动化测试 |
| `npm run build:h5` | 构建 H5，输出到 `dist/build/h5` |
| `npm run build:app` | 构建 App 资源，输出到 `dist/build/app` |

`dev:app-plus`、`build:app-plus` 是兼容别名。`build:app` 会先运行小组件状态灯资源生成脚本。

## Android 运行与打包

1. HBuilderX 中打开整个项目根目录（含 `package.json`），执行 `npm ci`。
2. 检查 `src/manifest.json` 中的 DCloud AppID、版本及发行配置，使用自己的账号与签名设置。
3. 手机开启 USB 调试，连接后选择“运行到手机或模拟器”，编译器与运行基座保持兼容。
4. 调试小组件需包含 `lakeside-widget` UTS 插件的自定义基座；更新 Kotlin、Manifest 或原生资源后须重新构建原生基座或 APK。
5. 发布时在主工程选择“发行 → 原生 App → 云打包”，选 Android 正式包并配置签名（当前使用快速安心打包，详见 [Android 正式包说明](docs/android-widget-release.md)）。

`npm run build:app` 生成的是应用资源，不是可安装的 APK。不要把 `src` 或 `dist/build/app` 当作新的主工程维护；最终 APK 必须包含小组件的原生类、Provider 和布局，仅前端热更新无法加入这些内容。图标与开屏资源在 `unpackage/res/icons`、`unpackage/res/splash`。

## 教务导入

课表页右上角加号进入导入页，先选择教务来源再按流程操作。

### 国科大（上游默认）

教务中打开“选修课程”或“个人课表”，点击“读取当前课表”，核对课程、第一教学周周一、教学周数、校区后保存。支持的域名：

| 页面 | 来源 |
| --- | --- |
| SEP 登录与门户 | `https://sep.ucas.ac.cn` |
| 选课系统 | `https://xkgodj.ucas.ac.cn`、`https://xkgo.ucas.ac.cn:3000` |
| 课程详情 | `https://jwxk.ucas.ac.cn`、`https://xkcts.ucas.ac.cn:8443` |

选课系统支持 `/courseManage/main`、`/courseManage/selectedCourse`、`/course/personSchedule` 等路由。导入在当前登录会话中进行，缺失信息与失败课程在结果预览列出，确认保存前不覆盖原有课表。

### 福州外语外贸学院（正方教务 jwglxt）

登录 `jw.fzfu.edu.cn`（跳转学校统一身份认证），登录后打开课表页，点击“读取当前课表”。脚本先读整学期课表，失败时按周回退；完成后核对课程、第一教学周周一、教学周数（默认长乐校区 11 节作息）与校区后保存。

| 页面 | 来源 |
| --- | --- |
| 登录与课表入口 | `http://jw.fzfu.edu.cn`（统一身份认证 `portal.fzfu.edu.cn`） |
| 课表接口 | PC 端与移动端 `xskbcx_cxXsgrkb`，整学期优先、按周回退 |

- 整学期接口失败、返回非 JSON 或课表为空时，自动按周并发读取（4 周一批，最多 30 周）。
- 节次作息可在「设置 → 节次作息」自定义，保存后按所选教务来源生效。
- 实现见 [教务 Provider 接缝](docs/import-provider.md)，真机验证见 [正方导入验证](docs/zf-import-verification.md)。

导入解析器不提取密码或 Cookie，课表与小组件快照保存在本机；教务网页结构变化时可能需要更新解析逻辑。反馈问题时请删除日志中的账号、票据、token 和个人课程信息。

## Android 桌面小组件

源码位于 `src/uni_modules/lakeside-widget`，使用 Kotlin、UTS、RemoteViews 和 Android AlarmManager。保存课表后同步本地快照，支持桌面添加、手动刷新及进入课表；后台按已确认课表预约下一次上课或下课，紧凑版和宽松版一起更新。「设置 → 桌面小组件」可查看下次预约时间。Android 12 及以上未允许「闹钟和提醒」时仍会预约，系统可能延后送达；一键添加取决于桌面支持，也可从系统小组件列表手动添加。

- [小组件架构、功能与调试](docs/android-widgets.md)
- [正式 APK 打包与检查](docs/android-widget-release.md)

部分原生验证脚本需要 PowerShell、JDK、Android SDK 或 HBuilderX，本机工具路径按自己的环境调整。

## 项目结构

```text
src/
  pages/                         页面入口
  components/                    课表、今日、设置、导航与导入界面
  domain/                        课表计算、小组件模型及材质参数
  stores/                        Pinia 状态与本地课表保存
  services/                      原生小组件接入与同步
  import/                        UCAS 与正方（zf）地址识别、页面提取与导入会话
  static/                        图标、开屏图、读取浮层与第三方许可
  styles/                        公共样式
  uni_modules/lakeside-widget/    Android UTS / Kotlin 插件及资源
  manifest.json                  App 配置
  pages.json                     页面配置
scripts/                         构建辅助、资源生成与验证脚本
tests/                           TypeScript 与原生模型测试
docs/                            实现说明、排查记录与预览图
design/                          设计源素材
unpackage/res/                   打包配置引用的图标与开屏资源
```

`docs` 部分文件保留早期实现与本机排查记录，当前行为以源码为准。常用说明：[液态玻璃导航](docs/liquid-glass-navigation.md)、[读取模糊](docs/nav-return-flow-reading-blur.md)、[正式包资源裁剪](docs/APK_SIZE_FILTER.md)、[教务 Provider 接缝](docs/import-provider.md)、[正方导入验证](docs/zf-import-verification.md)。

## 来源与许可

液态玻璃的部分折射计算参考并改编自 Kyant0 的 [AndroidLiquidGlass](https://github.com/Kyant0/AndroidLiquidGlass)，适配到 WebView / SVG。Apache-2.0 许可和修改声明见 [LICENSE](src/static/licenses/AndroidLiquidGlass-LICENSE.txt) 与 [NOTICE](src/static/licenses/AndroidLiquidGlass-NOTICE.txt)。

本项目为独立开发的非官方应用，与中国科学院大学及其教务系统无隶属关系；第三方代码和品牌素材遵循各自授权范围，仓库目前未声明项目整体的开源许可证。
