# 湖畔课表

面向中国科学院大学研究生的非官方课表应用。用校内教务课表安排一周，也可以添加补课、临时课程、会议和活动。正式 APK 采用 Android ViewPager2 原生周分页，支持桌面小组件和原生液态玻璃导航。

目前仅适配 Android 手机，暂未适配 iOS。H5 用于界面预览，不接入学校登录与原生小组件。项目未使用 uniCloud。

## 下载与升级

- [GitHub Releases 下载正式 APK](https://github.com/Dango-F/UCAS_Course_Schedule/releases/latest)。Android 最低支持 6.0（API 23），原生玻璃需要 Android 13 或更新版本。
- 从旧正式包升级时可以直接覆盖安装，保留已保存的课表。并行测试 APK 使用独立包名，课表数据各自保存。
- 在「设置 → 关于湖畔课表」手动检查更新。应用也会在每天首次联网打开或回到前台时检查正式版。从 2.0.2 起，检查更新和下载均优先使用 Gitee，失败时自动切换到 GitHub。旧版仍只从 GitHub 检查更新。详见 [2.0.3 更新说明](docs/release-notes-2.0.3.md)。

## 真机预览

正式版的周网格课表和按天排列视图均使用默认的 LiquidGlassView 导航。

<p align="center">
  <img src="docs/preview/viewpager2-native-timetable.jpg" width="300" alt="第 10 周网格课表与 LiquidGlassView 导航" />
  &emsp;
  <img src="docs/preview/viewpager2-native-list.jpg" width="300" alt="第 10 周按天排列课表与 LiquidGlassView 导航" />
</p>

## 主要功能

- **灵动岛与课程提醒**。在「设置 → 课程提醒」设置课前通知时间。支持实时显示的设备可单独设置倒计时、上课后和下课前的显示时长。通知栏可查看教室、教师和课程进度。详见 [2.0.1 更新说明](docs/release-notes-2.0.1.md)。
- **周课表与排列视图**。在网格中左右滑动、点箭头或用周次菜单翻周。点周次旁的图标可切换按天排列的课程列表。冲突课程在同一卡片中上下分区，短卡片优先显示课程名称和地点。网格卡片贴近格线，临时安排的顶部强调线沿圆角绘制。常规课按左侧节次阅读，补课、临时课程、会议、活动和自定义时段会显示起止时间。
- **今日课程**。按当天安排查看课程、上课状态和接下来的一节课。完成当天课程后显示结束状态。
- **课程详情与编辑**。查看周次、节次、起止时间、教室、教师和考核。可以复制课名或完整信息，编辑整门课或仅修改当前周，按本次、整组时段或整门课删除。
- **课程时段与调课**。支持多时段、单双周和自定义时间滚轮。复制时段或新增时段时可沿用已填教室。长按课程可移动本次课或调整节次，保存前可对照调整前后的信息。
- **临时安排**。长按课表空白格添加补课、临时课程、会议或活动，拖动可连选多节。补课会关联到原课程。
- **教务导入与离线课表**。在 App 内登录 SEP，进入选课系统首页，点「读取当前课表」即可自动读取本学期的已选课程。即使下学期已开放预选，也会核对当前学期。预览并确认后保存到本机，断网后仍可查看。
- **学期和课表显示**。在「学期与导入」中点编辑，可调整第一教学周的周一、教学周总数。在「课表显示」可控制卡片上的任课教师、考核方式和节次。
- **原生玻璃与动效**。默认开启 LiquidGlassView，可分开调模糊量、染色强度，也支持 CSS 模式和普通导航。底栏可固定显示或自动隐藏，设置中可开启减少动画。
- **桌面小组件**。今日课表宽松版可滚动查看当天课程，紧凑版突出当前和接下来的课程。可选择显示教师、地点及节次，并调整共享的背景不透明度。每天零点、上下课时以及每次打开应用或回到前台时自动刷新，点课程可打开对应日期。
- **应用内更新**。每天首次联网打开或回到前台时检查正式版本，也可手动检查，选择前往下载、明天提醒或跳过版本。

## 液态玻璃

底部导航默认开启原生 **LiquidGlassView**，折射正在显示的课表，保留边缘高光和选中滑块。可在「设置 → 外观与交互」分别调节模糊量和染色强度，默认 **1%** 和 **7%**，两项均可单独恢复默认。

也可改用 CSS 实现，玻璃通透度默认 75%。CSS 方案支持流动、跃动、跃动峰值抬升、滑块光影和 Q 弹动画，默认流动，滑块光影和 Q 弹关闭。旧 Android 设备可使用 CSS 玻璃。可关闭液态玻璃以使用普通导航栏，也可开启「减少动画」。

实现说明见 [液态玻璃导航](docs/liquid-glass-navigation.md)，第三方来源与许可见文末。

## 桌面小组件预览

在「设置 → 桌面小组件」可预览并添加两种组件。紧凑版的一行、两行分别最多容纳两堂、四堂课程，实际布局随桌面和组件尺寸调整。

<p align="center">
  <img src="docs/preview/viewpager2-native-widget-detailed.png" width="300" alt="应用内的今日课表宽松版组件预览" />
  <img src="docs/preview/viewpager2-native-widget-compact.png" width="300" alt="应用内的紧凑版一行与两行组件预览" />
</p>

首次启动使用示例课表，示例课程和学期的编辑仅在本次运行中生效。真实课表确认保存后存储在当前设备，关闭应用或断网后仍可查看。

## 开发环境

- Node.js 22 与 npm。
- HBuilderX 5.26 或与项目编译器兼容的版本，用于 App 真机运行与原生打包。
- Android 手机或模拟器；应用配置的最低版本为 Android 6.0（API 23）。
- 可选编辑器：VS Code，推荐 Vue - Official 扩展。

当前 DCloud 核心依赖固定为 `3.0.0-5020620260917001`，Vue 为 `3.4.21`，Vite 为 `5.2.8`。请保留 `package-lock.json` 并使用 `npm ci` 安装依赖。

## 本地运行

在项目根目录执行：

```sh
npm ci
npm run dev:h5
```

打开 <http://127.0.0.1:5173>。桌面端显示手机预览框，也可使用浏览器移动设备模式检查布局。

`npm run dev` 使用 <http://127.0.0.1:8080>。两者都是 uni-app 的 H5 开发服务，不能用 Live Server 或直接打开 `index.html` 替代。

| 命令 | 用途 |
| --- | --- |
| `npm run dev:h5` | H5 开发预览，端口 5173 |
| `npm run dev:app` | 持续编译 App 调试资源 |
| `npm run typecheck` | Vue / TypeScript 类型检查 |
| `npm test` | Vitest 自动化测试 |
| `npm run build:h5` | 构建 H5，输出到 `dist/build/h5` |
| `npm run build:app` | 构建 App 资源，输出到 `dist/build/app` |

`dev:app-plus`、`build:app-plus` 是对应 App 命令的兼容别名。`build:app` 会先运行小组件状态灯资源生成脚本。

## Android 运行与打包

1. 在 HBuilderX 中打开整个项目根目录，即包含 `package.json` 的目录，并执行 `npm ci`。
2. 检查 `src/manifest.json` 中的 DCloud AppID、版本及发行配置，使用自己的账号与签名设置。
3. 手机开启 USB 调试，连接电脑后选择“运行到手机或模拟器”。编译器与运行基座应保持兼容。
4. 调试 Android 小组件时，需要包含 `lakeside-widget` UTS 插件的自定义基座。更新 Kotlin、Manifest 或原生资源后，应重新构建原生基座或 APK。
5. 打包 ViewPager2 正式版时，在 HBuilderX 中导入 [`Lakeside-ViewPager2`](dist/release/native-week-pagers/projects/Lakeside-ViewPager2)，选择「发行 → 原生 App → 云打包」。使用 Android 正式包、安心打包和与旧版相同的 DCloud 云端证书，正式包名为 `ucas.course.schedule`。
6. 在 GitHub 创建标签为 `v<versionName>` 的 Release 草稿，上传 `LakesideSchedule-<versionName>.apk` 和 `update.json` 后发布正式版。清单中的 `versionCode`、`versionName`、`apk`、`size`、`sha256` 分别对应安装包内部版本码、版本名、资产文件名、字节数和 SHA-256。版本码须高于前一个正式版本。

### 同步到 Gitee

[GitHub Actions](https://github.com/Dango-F/UCAS_Course_Schedule/actions/workflows/gitee-release.yml) 在正式版发布、预发布转正式或修改正式版说明时，将标题、说明、正式 APK 和更新清单同步到 [Gitee](https://gitee.com/yukidangofan/ucas-course-schedule/releases)。草稿和 Pre-release 会跳过。仓库维护者需要在 GitHub Actions 的仓库密钥中配置具备镜像仓库写入权限的 `UCAS_COURSE_SCHEDULE_GITEE_RELEASE_TOKEN`。

只需在 GitHub 发布。首次同步会先在 Gitee 创建预发布，等正式 APK 和更新清单都能下载、内容校验一致后再转为正式版。上传中断时，脚本会先检查 Gitee 已收到的附件，仅补传缺失文件，每个附件最多尝试 3 次。同名文件内容不一致时会停止，保留原文件。

如仍失败，可在 Actions 中重跑原任务，或在 `main` 分支选择 Run workflow 同步最新正式版。勾选 `verify_only` 只核对公开内容。若将来改用 GitHub Actions 自带的 `GITHUB_TOKEN` 发布，需由发布流程显式触发同步。

`npm run build:app` 生成 App 资源。正式 APK 由 HBuilderX 生成，并应检查 ViewPager2、原生玻璃、小组件 Provider、签名和版本信息。历史正式包验证方法见 [Android 正式包说明](docs/android-widget-release.md)。

重新编译 LiquidGlassView 的 AAR 时，保持其打包清单的 `minSdkVersion` 为 23。应用通过 `NativeGlassHost.isSupported()` 只在 API 33 及以上创建玻璃视图，旧系统使用 CSS 玻璃。

主工程位于仓库根目录。另两套可维护源码位于 [`Lakeside-ViewPager2`](dist/release/native-week-pagers/projects/Lakeside-ViewPager2) 和 [`Lakeside-HorizontalPager`](dist/release/native-week-pagers/projects/Lakeside-HorizontalPager)。应用图标和开屏资源分别保存在各工程的 `unpackage/res/icons`、`unpackage/res/splash`。

## 教务导入

在 Android App 的课表页点击右上角加号，登录 SEP 并进入「选课系统」，点击「读取当前课表」。应用会自动打开「已选课程」，逐门读取本学期的上课时间、周次和教室。读取完成后，核对课程、第一教学周周一、教学周数和校区，再确认保存。

导入会使用以下学校页面。

| 页面 | 支持的来源 |
| --- | --- |
| SEP 登录与门户 | `https://sep.ucas.ac.cn` |
| 选课系统 | `https://xkgodj.ucas.ac.cn`、`https://xkgo.ucas.ac.cn:3000` |
| 已选课程 | [正式选课结果](https://jwxk.ucas.ac.cn/courseManage/selectedCourse) |
| 时间地点 | `https://jwxk.ucas.ac.cn`、`https://xkcts.ucas.ac.cn:8443` |
| 课程大纲 | `https://jwcg.ucas.ac.cn/public/courseOutlines` |

即使学校已提前开放下学期选课，应用也会优先按本机仍在进行的教学周匹配学期。没有有效校历时，1 月归入上一年的秋季学期。课程大纲暂时打不开时，已读到的上课安排仍会保留。未读到任何有效安排时会提示重试，确认保存前不会覆盖原有课表。

导入解析器不提取密码或 Cookie，也不将它们写入课表数据。课表与小组件快照保存在本机。学校登录本身需要联网，教务网页结构变化时可能需要更新解析逻辑。反馈问题时请删除日志中的账号、票据、token 和个人课程信息。

## Android 桌面小组件

小组件源码位于 `src/uni_modules/lakeside-widget`，使用 Kotlin、UTS、RemoteViews 和 Android AlarmManager。保存课表后同步本地快照，支持桌面添加、手动刷新及进入课表。

确认学期后，紧凑版和宽松版在每天北京时间零点及每堂课的开始、结束时一起更新。无课日也会在零点切换日期。「设置 → 桌面小组件」可查看下次预约时间。Android 12 及以上未允许「闹钟和提醒」时仍会预约，系统可能延后送达。一键添加是否可用取决于桌面支持，也可从系统小组件列表手动添加。

- [小组件架构、功能与调试](docs/android-widgets.md)
- [正式 APK 打包与检查](docs/android-widget-release.md)

部分原生验证脚本需要 PowerShell、JDK、Android SDK 或 HBuilderX。脚本中的本机工具路径需要按自己的环境调整。

## 项目结构

```text
src/
  pages/                         页面入口
  components/                    课表、今日、设置、导航与导入界面
  domain/                        课表计算、小组件模型及材质参数
  stores/                        Pinia 状态与本地课表保存
  services/                      原生小组件接入与同步
  import/                        UCAS 地址识别、页面提取与导入会话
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

`docs` 中部分文件保留了早期实现与本机排查记录；当前行为以源码为准。常用说明包括 [液态玻璃导航](docs/liquid-glass-navigation.md)、[读取模糊](docs/nav-return-flow-reading-blur.md) 和 [正式包资源裁剪](docs/APK_SIZE_FILTER.md)。

## 来源与许可

液态玻璃的部分折射计算参考并改编自 Kyant0 的 [AndroidLiquidGlass](https://github.com/Kyant0/AndroidLiquidGlass)，本项目将相关计算适配到 WebView / SVG。原始 Apache-2.0 许可和修改声明分别保存在 [LICENSE](src/static/licenses/AndroidLiquidGlass-LICENSE.txt) 与 [NOTICE](src/static/licenses/AndroidLiquidGlass-NOTICE.txt)。

原生玻璃基于 QWEA0 的 [Liquid Glass Android v2.0.11](https://github.com/QWEA0/Liquid-Glass-Android/tree/v2.0.11)，许可随源码和安装包提供。 [MIT LICENSE](src/static/licenses/LiquidGlassView-LICENSE.txt)

本项目是独立开发的非官方应用，与中国科学院大学及其教务系统无隶属关系。第三方代码和品牌素材遵循各自的授权范围；仓库目前未声明项目整体的开源许可证。
