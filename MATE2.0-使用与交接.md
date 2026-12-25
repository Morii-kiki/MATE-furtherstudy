# MATE 2.0 · 远山书院

## 打开网页

双击本目录的 MATE2.0.cmd，在浏览器打开 http://127.0.0.1:8792/ 。网页、登录、原卷和 API 共用一个本地服务。直接双击 dist/index.html 无法运行这些功能。

已提供本机 Windows 环境的依赖和 dist。修改代码后先在根目录执行 `npm.cmd run build`，然后重启站点。测试环境为 Node.js 24。换电脑后可用 `npm.cmd ci` 重建依赖。

## 给下一位开发者

- 先阅读同目录的《MATE2.0-UI设计规范.pdf》。视觉基准是第 1 页，修改清单在第 7 页。
- 顶层框架在 `src/components/Layout.tsx`，路由在 `src/App.tsx`，学科解析在 `src/utils/courses.ts`。首页由 `src/pages/HomePortal.tsx` 渲染，主样式在 `src/styles/academy.css`。不要改旧的 homePortal.css 或直接编辑 dist。
- 首页“开始学习”的四字字形保存在 public/brand/academy-title.ttf。首页学科名用宋体。内页沿用原项目字体。
- 原有高数和英语的真题、视频与互动课沿用项目资料。语文为新增的文言文基础单元，含 6 步、复测及测验，尚未接入历年原卷。升本规划和整卷评分仍按现有资料范围提供。
- 英语单词表支持查词、英式和美式播放、听写。朗读优先使用原项目有道音源，失败时调用浏览器合成。离线朗读取决于本机英语语音包。
- 新站使用独立端口与本地数据目录。没有带入旧站的用户、登录会话、个人存档或密钥。学生可注册新账号，访客的试学数据只属于本浏览器的访客库。AI 老师、自动批改需要原项目支持的服务配置。保留原有 /admin 管理端，不要将 server/data 发布成静态目录。
- MATE 2.0 是此界面版本，底层兼容标识延续原工程 053。旧工程文档的界面图不再是视觉标准。

## 复查

```powershell
npm.cmd run build
node --test scripts/testStudyCenter053.mjs scripts/testVocabulary037.mjs scripts/testAdaptiveViewport042.mjs scripts/testTaskRecurrence.mjs
```

建议用新浏览器配置验证初次登录，在同一账号里测试三科进度、订正、任务、朗读和跨页返回，再到设置启用“减少动态效果”检查切页。
