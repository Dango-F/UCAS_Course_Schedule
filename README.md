# 湖畔课表

面向中国科学院大学研究生的非官方课表应用。用校内教务课表安排一周，也可以添加补课、临时课程、会议和活动。正式 APK 使用湖畔 WakeUp 版的 Android ViewPager2 原生周分页，支持桌面小组件和原生液态玻璃导航。

目前仅适配 Android 手机，暂未适配 iOS。H5 用于界面预览，不接入学校登录与原生小组件。项目未使用 uniCloud。

## 下载与升级

- [GitHub Releases 下载正式 APK](https://github.com/Dango-F/UCAS_Course_Schedule/releases/latest)。Android 最低支持 6.0（API 23），原生玻璃需要 Android 13 或更新版本。
- 从旧正式包升级时可以直接覆盖安装，保留已保存的课表。并行测试 APK 使用独立包名，课表数据各自保存。
- 在「设置 → 关于湖畔课表」手动检查更新。应用也会在每天首次联网打开或回到前台时检查 GitHub，提示后可查看更新内容、前往下载、明天提醒或跳过该版本。访问 GitHub 较慢时，可使用代理。

## 界面预览

以课表为主界面，让玻璃导航悬浮在课程内容之上。通透度与交互效果可在设置中直接预览。

<p align="center">
  <img src="docs/preview/timetable-liquid-glass.png" width="300" alt="周课表与悬浮液态玻璃导航" />
  <img src="docs/preview/appearance-liquid-glass.png" width="300" alt="外观与交互设置：玻璃通透度及交互预览" />
</p>

以上是 H5 示例课表和 CSS 玻璃预览，Android 原生玻璃以手机上的效果为准。

## 液态玻璃

底部导航默认开启原生 **LiquidGlassView**，折射正在显示的课表，保留边缘高光和选中滑块。可在「设置 → 外观与交互」分别调节模糊量和染色强度，默认 **1%** 和 **7%**，两项均可单独恢复默认。

| 静止状态 | 按压状态 |
| --- | --- |
| <img src="docs/preview/liquid-glass-idle.png" width="420" alt="液态玻璃导航静止状态：透明胶囊与课程背景" /> | <img src="docs/preview/liquid-glass-pressed.png" width="420" alt="液态玻璃导航按压状态：滑块形变与高光" /> |

也可改用 CSS 实现，玻璃通透度默认 75%。CSS 方案支持流动、跃动、跃动峰值抬升、滑块光影和 Q 弹动画，默认流动，滑块光影和 Q 弹关闭。旧 Android 设备可使用 CSS 玻璃。可关闭液态玻璃以使用普通导航栏，也可开启「减少动画」。

<p align="center">
  <img src="docs/preview/liquid-glass-preview.png" width="500" alt="液态玻璃在蓝、绿、紫课程背景上的折射与透色效果" />
</p>

这些截图展示 CSS 玻璃在不同背景和按压状态下的效果。实现说明见 [液态玻璃导航](docs/liquid-glass-navigation.md)，第三方来源与许可见文末。

## 桌面小组件预览

两种组件适合不同的查看方式：详细版展示当天课表，简洁版突出当前和接下来的课程。彩色课程区域、起止时间、地点、教师与状态灯帮助快速判断上课安排。

| 今日课表 · 详细版 | 当前课程 · 简洁版 |
| --- | --- |
| <img src="docs/preview/widget-detailed.png" width="350" alt="详细版小组件样式示意：今日课程、起止时间及课程状态" /> | <img src="docs/preview/widget-compact.png" width="350" alt="简洁版小组件一行样式示意：最多两堂课程" /><br /><br /><img src="docs/preview/widget-compact-expanded.png" width="350" alt="简洁版小组件两行样式示意：最多四堂课程" /> |

这些图片截取自 App 设置页中的样式示意，**不是 Android 桌面真机截图**。真实桌面组件由 Kotlin / RemoteViews 渲染，尺寸与可见内容随桌面和组件高度调整。简洁版的一行、两行指桌面占格高度。

<details>
  <summary>查看 App 内的小组件管理页面</summary>
  <p align="center">
    <img src="docs/preview/widget-settings.png" width="300" alt="桌面小组件设置页：添加详细版、简洁版和样式示意" />
  </p>
</details>

## 功能

- **周课表与排列视图**。左右滑动、点箭头或从周次菜单跳转；点周次旁的图标可切换网格和按天排列的课程列表。冲突卡片上下显示课程。常规课程按左侧节次阅读，临时安排和自定义时段在卡片内显示起止时间，空间不足时优先保留课名、地点和必要的时间。
- **今日课程**。查看当天课程、当前上课状态和下一节课。课程结束后显示当天已结束。
- **课程编辑**。点课程卡片查看周次、节次、时间、教室、教师和考核。可以编辑整门课或仅修改当前周，复制课名或完整信息，按本次、整组时段或整门课删除。
- **上课时段与自定义时间**。支持多个时段、复制时段、按单双周排课、独立设置地点和教师。新增时段预填当前地点，起止时间可通过滚轮选择。
- **新增与调整安排**。长按空白格添加补课、临时课程、会议或活动，拖动可连选多节。长按课程可移课、调整节次，保存前对照调整前后的时间和地点。
- **教务导入与离线课表**。在 App 内登录 SEP，从选修课程或个人课表读取。预览结果后保存或放弃重读，确认前保留现有课表。
- **学期与显示设置**。点「编辑」后可通过日历修改第一教学周周一，调整教学周总数。也可按需显示教师、考核方式和节次。
- **桌面小组件**。宽松版显示今日课表，紧凑版显示当前和接下来的课程。可配置教师、地点和背景不透明度，在上下课时间自动刷新，点课程可回到对应课表。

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
5. 发布 WakeUp 版时，在 HBuilderX 中导入 [`Lakeside-ViewPager2`](dist/release/native-week-pagers/projects/Lakeside-ViewPager2)，选择「发行 → 原生 App → 云打包」。使用 Android 正式包、安心打包和与旧版相同的 DCloud 云端证书，正式包名为 `ucas.course.schedule`。
6. GitHub 正式 Release 的标签使用 `v<versionName>`，上传正式 APK 和 `update.json`。配置中的 `versionCode`、`versionName`、`apk`、`sha256` 分别对应安装包内部版本码、版本名、资产文件名和 SHA-256。版本码须高于前一个正式版本。

`npm run build:app` 生成 App 资源。正式 APK 由 HBuilderX 生成，并应检查 ViewPager2、原生玻璃、小组件 Provider、签名和版本信息。历史正式包验证方法见 [Android 正式包说明](docs/android-widget-release.md)。

主工程位于仓库根目录。另两套可维护源码位于 [`Lakeside-ViewPager2`](dist/release/native-week-pagers/projects/Lakeside-ViewPager2) 和 [`Lakeside-HorizontalPager`](dist/release/native-week-pagers/projects/Lakeside-HorizontalPager)。应用图标和开屏资源分别保存在各工程的 `unpackage/res/icons`、`unpackage/res/splash`。

## 教务导入

在 Android App 的课表页点击右上角加号，进入 SEP 登录，在教务中打开“选修课程”或“个人课表”，然后点击“读取当前课表”。读取完成后核对课程及第一教学周周一、教学周数、校区，再确认保存。

当前代码支持两组教务域名：

| 页面 | 支持的来源 |
| --- | --- |
| SEP 登录与门户 | `https://sep.ucas.ac.cn` |
| 选课系统 | `https://xkgodj.ucas.ac.cn`、`https://xkgo.ucas.ac.cn:3000` |
| 课程详情 | `https://jwxk.ucas.ac.cn`、`https://xkcts.ucas.ac.cn:8443` |

选课系统支持 `/courseManage/main`、`/courseManage/selectedCourse` 和 `/course/personSchedule` 等现有路由。导入在当前登录会话中进行，缺失信息与失败课程会在结果预览中列出；确认保存前不会覆盖原有课表。

导入解析器不提取密码或 Cookie，也不将它们写入课表数据。课表与小组件快照保存在本机。学校登录本身需要联网，教务网页结构变化时可能需要更新解析逻辑。反馈问题时请删除日志中的账号、票据、token 和个人课程信息。

## Android 桌面小组件

小组件源码位于 `src/uni_modules/lakeside-widget`，使用 Kotlin、UTS、RemoteViews 和 Android AlarmManager。保存课表后同步本地快照，支持桌面添加、手动刷新及进入课表。

后台按已确认课表预约下一次上课或下课，紧凑版和宽松版一起更新。「设置 → 桌面小组件」可查看下次预约时间。Android 12 及以上未允许「闹钟和提醒」时仍会预约，系统可能延后送达。一键添加是否可用取决于桌面支持，也可从系统小组件列表手动添加。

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
