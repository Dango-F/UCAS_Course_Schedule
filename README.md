# 湖畔课表

基于 uni-app、Vue 3 和 TypeScript 的非官方课表应用，支持教务课表导入、离线查看、今日课程、液态玻璃导航和 Android 桌面小组件。仅适配 Android，暂不支持 iOS；H5 仅用于界面预览。

本仓库是上游 [Dango-F/UCAS_Course_Schedule](https://github.com/Dango-F/UCAS_Course_Schedule) 的 fork，新增福州外语外贸学院（正方教务 jwglxt）导入，原国科大导入保留，导入前在导入页选择教务来源。

## 界面预览

以课表为主界面，玻璃导航悬浮在课程内容之上，通透度与交互效果可在设置中直接预览。

<p align="center">
  <img src="docs/preview/timetable-liquid-glass.png" width="300" alt="周课表与悬浮液态玻璃导航" />
  <img src="docs/preview/appearance-liquid-glass.png" width="300" alt="外观与交互设置：玻璃通透度及交互预览" />
</p>

## 液态玻璃

底部导航为悬浮胶囊，透出背后课程色块并叠加边缘折射、高光与阴影；滑块切换时位移形变，支持“跃动”和“流动”，按压拖动时飘带高光随交互变化。通透度可 0–100 调节（默认 100，材质档位而非实际透光率），文字与图标保持独立清晰的前景层。

| 静止状态 | 按压状态 |
| --- | --- |
| <img src="docs/preview/liquid-glass-idle.png" width="420" alt="液态玻璃导航静止状态：透明胶囊与课程背景" /> | <img src="docs/preview/liquid-glass-pressed.png" width="420" alt="液态玻璃导航按压状态：滑块形变与高光" /> |

<p align="center">
  <img src="docs/preview/liquid-glass-preview.png" width="500" alt="液态玻璃在蓝、绿、紫课程背景上的折射与透色效果" />
</p>

实现见 [液态玻璃导航](docs/liquid-glass-navigation.md)。

## 桌面小组件

详细版展示当天课表，简洁版突出当前和接下来的课程。图片为设置页样式示意，非真机截图——真实组件由 Kotlin / RemoteViews 渲染，简洁版一行、两行指桌面占格高度。

| 今日课表 · 详细版 | 当前课程 · 简洁版 |
| --- | --- |
| <img src="docs/preview/widget-detailed.png" width="350" alt="详细版小组件样式示意：今日课程、起止时间及课程状态" /> | <img src="docs/preview/widget-compact.png" width="350" alt="简洁版小组件一行样式示意：最多两堂课程" /><br /><br /><img src="docs/preview/widget-compact-expanded.png" width="350" alt="简洁版小组件两行样式示意：最多四堂课程" /> |

<details>
  <summary>查看 App 内的小组件管理页面</summary>
  <p align="center">
    <img src="docs/preview/widget-settings.png" width="300" alt="桌面小组件设置页：添加详细版、简洁版和样式示意" />
  </p>
</details>

## 教务导入

课表页右上角加号进入导入页，先选择教务来源再按流程操作。

**国科大（上游默认）**：教务中打开“选修课程”或“个人课表”，点击“读取当前课表”，核对课程、第一教学周周一、教学周数、校区后保存。支持 `sep.ucas.ac.cn`、`xkgodj.ucas.ac.cn`、`xkgo.ucas.ac.cn:3000`、`jwxk.ucas.ac.cn`、`xkcts.ucas.ac.cn:8443`。

**福州外语外贸学院（正方教务 jwglxt）**：登录 `jw.fzfu.edu.cn`（跳转统一身份认证），打开课表页后点击“读取当前课表”。脚本先读整学期课表，失败时按周并发回退（4 周一批，最多 30 周）；节次作息默认长乐校区 11 节（08:25 起），可在「设置 → 节次作息」自定义。实现见 [教务 Provider 接缝](docs/import-provider.md)，真机验证见 [正方导入验证](docs/zf-import-verification.md)。

导入解析器不提取密码或 Cookie，课表与小组件快照保存在本机；教务网页结构变化时可能需要更新解析逻辑。

## 本地运行

需 Node.js 22 与 HBuilderX 5.26 或兼容版本（App 打包用），Android 6.0 及以上设备。依赖固定 DCloud `3.0.0-5020620260917001`、Vue `3.4.21`、Vite `5.2.8`，用 `npm ci` 安装。

```sh
npm ci
npm run dev:h5   # H5 开发预览，http://127.0.0.1:5173
```

| 命令 | 用途 |
| --- | --- |
| `npm run dev:app` | 持续编译 App 调试资源 |
| `npm run typecheck` | Vue / TypeScript 类型检查 |
| `npm test` | Vitest 自动化测试 |
| `npm run build:h5` | 构建 H5，输出到 `dist/build/h5` |
| `npm run build:app` | 构建 App 资源（不是 APK），输出到 `dist/build/app` |

## Android 打包

HBuilderX 云打包生成正式 APK，须包含 `lakeside-widget` UTS 插件的原生类、Provider 和布局；`build:app` 只产出应用资源，不能当 APK 用。流程见 [Android 正式包说明](docs/android-widget-release.md)，小组件架构见 [小组件说明](docs/android-widgets.md)。

## 来源与许可

液态玻璃的部分折射计算参考并改编自 Kyant0 的 [AndroidLiquidGlass](https://github.com/Kyant0/AndroidLiquidGlass)，适配到 WebView / SVG。Apache-2.0 许可和修改声明见 [LICENSE](src/static/licenses/AndroidLiquidGlass-LICENSE.txt) 与 [NOTICE](src/static/licenses/AndroidLiquidGlass-NOTICE.txt)。

本项目为独立开发的非官方应用，与中国科学院大学及其教务系统无隶属关系；仓库目前未声明项目整体的开源许可证。
