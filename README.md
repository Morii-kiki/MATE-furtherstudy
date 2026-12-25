# MATE · 浙江专升本学习平台

**⟡ NAPLEO · MATE** · [项目主页](https://matelec.me) · [原创与第三方署名边界](NOTICE.md)

面向浙江专升本的高等数学、英语学习平台。含自编课程与中文配音、词表和默写、路径与日常任务、练习和错题复测、电脑考试、AI 辅导及运营后台。账号存档和考试记录在服务器；浏览器只作隔离缓存和离线暂存。自动阅卷、AI 服务和题库发布需要管理员另行配置，不随克隆启用。

学习中心体验入口：/study（高数极限与连续、英语句子与阅读）；原计划页 /learning-path 保留。构建后可用 npm run test:study 和 npm run test:study-ui（Windows Edge）验收。

## 本机启动

使用 Node.js 24 与 npm，在空的开发环境运行：

```sh
npm ci
npm run build
npm run server
```

打开 <http://127.0.0.1:8787>。进行前端开发时，在后端运行的同时另开终端执行 `npm run dev`。本地首次启动会新建测试数据；不要指向生产 `DATA_DIR`。测试站的账号与真实账号不互通。

## 这个仓库能交付什么

- 当前源码候选 **MATE-20261212-053 / r1 / Schema 7**，继续使用 051 署名媒体。Git 提交不等于上线；线上版本以服务器工程师实际验收为准。
- 源码、配置示例、锁文件、基础题库种子、带许可的词库、原创课程与署名视频在仓库内。课程署名写在成片像素里，不是外置播放器贴纸。
- 整卷 PDF、已审题裁图和院校标识图片按授权渠道另行交付；缺少它们仍能构建和测试源码，但不构成完整上线包。先在项目目录按原路径挂载，再运行 `npm run verify:materials`，最后重新构建。已发布题库、用户数据和密钥不在仓库里。
- 常用检查：`npm run lint`、`npm run build`、`npm run test:quality`、`npm run test:authorship`、`npm run test:version`、`npm run test:sync`。有 Edge 时构建后可运行 `npm run test:quality-ui`。完整资源及浏览器验收见 [服务器交接](SERVER_OPERATIONS.md)。

[更新记录](PROJECT_CHANGELOG.md) · [项目状态与风险](PROJECT_AUDIT.md) · [服务器交接](SERVER_OPERATIONS.md)。本机迁移前的长篇 README 原样保留为同目录的 `README.internal.md`，不进入代码仓库。
