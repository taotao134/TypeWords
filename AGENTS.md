# TypeWords

## 项目概述

- 项目形态：基于 Nuxt 4 / Vue 3 的离线英语打字练习 Web 应用，并通过 .NET 10 WinForms + WebView2 封装为 Windows x64 单文件桌面程序。
- 目标平台：Windows x64（单文件 `TypeWords.exe`，依赖 Microsoft Edge WebView2 Runtime）与现代桌面浏览器。
- 主要用途：提供单词跟写/默写/自测、文章逐句精听与练习、学习积累（复习本、生词本、熟词本、笔记本、免练词句、成长分析）及本地离线数据存储。

## 目录结构

- `app/pages`：页面路由（单词、文章、学习积累、设置、资料、帮助等；根路径 `index.vue` 自动重定向至 `/words`）。
- `app/components/word`：单词练习界面、前后单词吸顶导航（`PrevAndNextWord.vue`）、打字核心、释义与例句面板及底部工具栏（`Footer.vue`）。
- `app/components/article`：文章逐句练习、模式选择弹窗（`ArticleModePicker.vue`）、工具弹窗（`ArticlePracticeDialog.vue`）、句子目录及音频/跟读组件。
- `app/components/learning`：学习积累复习、笔记操作及成长分析组件。
- `app/base`：通用基础 UI 组件（如 `BasePage.vue`、`BaseButton`、`Dialog`、`Toast`、`Tooltip`）。
- `app/core`：Pinia 状态管理（`stores`）、组合式函数（`composables`）、业务 hooks、配置与工具函数。
- `app/layouts`：全局布局外壳（侧边栏、窄屏顶部导航及主题切换）。
- `app/assets/css`：全局样式与主题变量（`main.scss`）。
- `i18n/locales`：多语言文案 JSON（含 `zh.json`、`en.json`、`tw.json` 等）。
- `public/dicts`：内置词典、音标与课文数据文件及其许可证。
- `desktop`：.NET 10 WinForms + WebView2 桌面外壳（`TypeWords.Desktop.csproj`、`Program.cs`、`ArticleSpeech.cs`）。
- `scripts/package-windows.ps1`：将 `.output/public` 打入 `TypeWords.Web.zip` 并发布单文件 `TypeWords.exe` 的 PowerShell 脚本（需使用 `pwsh` 执行）。
- `docs`：多语言 README、贡献指南与版本更新记录（`CHANGELOG.md`）。

## 构建与验证

- 工具链：Node.js、pnpm、.NET 10 SDK、`pwsh`（PowerShell 7+，用于解析无 BOM UTF-8 中文脚本）、Microsoft Edge WebView2 Runtime。
- 运行目录：仓库根目录 `d:\typewords`。
- 生成静态站点：`pnpm generate`，输出目录为 `.output/public`（包含 `index.html` 与 `200.html`）。
- 打包桌面单文件：`pwsh -NoProfile -ExecutionPolicy Bypass -File .\scripts\package-windows.ps1 -OutputDirectory .\dist\简洁优化版`。
- 构建产物：`dist/<版本名>/TypeWords.exe`（`dist/` 已被 `.gitignore` 忽略，不纳入版本控制）。
- 验证方式：
  - 静态构建退出码检查（确认 `.output/public/index.html`、`200.html` 及 `_nuxt/builds/latest.json` 生成正常）。
  - 使用独立浏览器环境 / Playwright 在 `1440×900`、`820×560`、`720×500` 等尺寸下回归验证页面溢出、吸顶遮挡、弹窗 Esc 关闭及启动直达 `/words`。
  - 检查 `TypeWords.exe` 二进制中是否包含本次 `latest.json` 构建 ID 及桌面启动 URI `/words`。
- 当前 `package.json` 中 `test` 脚本为空，无默认单元测试套件。

## 编码约定

- 前端保持清晰分层：页面编排放在 `app/pages`，业务组件按领域置于 `app/components/*`，通用 UI 放 `app/base`，状态/逻辑/事件监听放 `app/core`。
- 桌面外壳 `desktop/` 仅负责本地 `localhost:5576` 静态站点托管、WebView2 宿主生命周期、单实例互斥锁与系统语音桥接，不混入前端业务逻辑。
- 布局与响应式约束：
  - 含有 `position: sticky` 吸顶栏的滚动祖先容器使用 `overflow-x: clip`，避免 `overflow-x: hidden` 破坏吸顶行为。
  - 桌面侧边栏宽度使用 `--desktop-aside-width` 控制，窄屏媒体查询覆盖 `--aside-width: 0px`，避免内联样式覆盖断点。
  - 练习区宽度与底栏统一基于容器自适应，避免使用易造成滚动条溢出的 `100vw` 硬编码。
- 键盘与弹窗约束：原生 `<dialog>` 弹窗统一添加 `data-native-keyboard` 隔离全局打字监听，并同时绑定 `@cancel.prevent`、`@keydown.esc.prevent` 与 `@close` 保持状态同步。
- 新增代码注释统一使用 UTF-8 中文，简洁说明业务意图。

## 文档同步

- 调整目录结构、构建打包命令或编码约定时 → `AGENTS.md`
- 变更发布版本或打正式版本 tag 时 → `docs/CHANGELOG.md`

## 红线

1. 禁止猜测引脚、寄存器地址、时序等硬件参数。未经核实的参数必须标注“待确认”。
2. 禁止把编译通过写成实机通过。实机结论必须写明硬件版本。
3. 烧录、擦除 Flash、量产等不可逆操作必须先取得用户的明确同意。
4. 禁止修改项目声明为原厂 SDK 或第三方的目录。
5. 禁止将 `dist/` 下的单文件安装包、`.output/` 或本地测试临时目录纳入 Git 跟踪。
6. 禁止覆盖或删除用户本地学习数据目录 `%LOCALAPPDATA%\TypeWords\WebView2`。

## Git 约定

- 版本标识：`desktop/TypeWords.Desktop.csproj` 中的 `<Version>`（当前尚未设置，发布前暂以 Git tag `vX.Y.Z` 标识）
- 提交标题与正文统一使用 UTF-8 中文，格式为 `模块: 修改目的` 搭配三段式正文（改动原因、关键取舍或影响范围、风险或验证）。
- 当前分支从原仓库 Fork 的 `master` 切出（`upstream` 指向 `zyronon/TypeWords`，`origin` 指向 `taotao134/TypeWords`），禁止使用 `--force` 推送或改写共享历史。
- 暂不打 tag，后续发布正式版时需同步在 `docs/CHANGELOG.md` 新增版本条目并创建同名 annotated tag。
