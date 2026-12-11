# 三版源码同步

后续功能、修复和配置变更须在同一轮同步到这三个源码工程。路径相对于主工程根目录。

| 版本 | 源码目录 |
| --- | --- |
| 主版 | `.` |
| ViewPager2 版 | `dist/release/native-week-pagers/projects/Lakeside-ViewPager2` |
| 湖畔上课版 | `dist/release/native-week-pagers/projects/Lakeside-HorizontalPager` |

修改前先查看三个版本中的对应实现。共用改动逐份同步，涉及周课表原生分页时，分别在两个版本的 ViewPager2 和 HorizontalPager 实现中适配相同行为。保留各工程已有的版本专属实现和配置，避免整目录覆盖。

两个 `dist/` 下的工程是需要维护的源码。清理或重新生成构建产物时应保留这两个目录。

交付前逐一检查三个工程中本次改动的落点，按改动范围验证对应功能，并报告三版的同步与验证状态。
