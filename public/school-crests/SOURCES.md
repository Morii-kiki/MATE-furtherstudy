# MATE-20261009-032 学校校徽来源登记

核实日期：2026-10-09；本地候选，尚未部署。

## 采集与使用边界

- 当前招生数据有 53 所院校，本登记收录 45 所已核对的官方身份图像。没有核实的学校返回 undefined，界面明确显示“校徽待补”；不能使用母校徽、部门徽、学生社团徽替代独立学院身份。
- 所有图片均取自对应学校官网或官网标识下载页面；运行时使用 /school-crests/ 本地同源资源，无图片热链、用户上传图片或额外网络请求。资源只依目标院校加载，不批量加载所有学校。
- 正式源图未重绘、改色或伪造。组合校名/VI说明图通过 src/data/schoolCrests.ts 的 normalized crop 选取完整徽志，未显示的文字/比例说明仍保存在原始源文件。白色版使用 background 字段提供深色展示底，不改变徽志像素/颜色。浙江科技大学官方阶梯校标保持原始矩形，不强制圆化。
- 浙江音乐学院的 PNG 是官网 ICO 的原像素无损格式展开；其它正式图片保留下载格式。小尺寸官方资源不做 AI 放大，可能保留原始清晰度限制。
- 中国计量大学通过实际浏览器获取官网已自然加载的 524×524 JPEG 原始字节，以 data:image/jpeg;base64 嵌入同尺寸 SVG 容器。此方式仅解决资源获取/同源打包，未经过 canvas 截图、重绘或图像变形；容器无脚本、无外部资源引用。其正式文件与官网原JPEG格式不同，视觉像素保持不变。
- 校徽、校名及视觉标识权益归各学校所有。本轮只核实图源与身份，没有获得校方的发布/商业使用授权，也不代表网站得到任何校方背书；上线前维护方应核对各校标识使用规范及适用的使用许可。
- 未采用的官网探查图、普通favicon、母校徽、组合预览及含学生照片海报仅归档在 design/target-ui-032/sources/，不随 public 发布。
- 嘉兴大学采用官网首页白色完整圆徽 PNG（709×203），不发布 4085×2888 的大幅 VI 图；相同真实徽志以官网白色版+深色展示底呈现，避免大图解码约 47 MB 的负担。

## 已注册资源

| 学校 | 本地资源 | 官方来源页 | 官方图片URL | 字节 | SHA-256 |
| --- | --- | --- | --- | ---: | --- |
| 杭州电子科技大学 | /school-crests/hdu-v1.svg | [来源](https://www.hdu.edu.cn/666/list.htm) | [原图](https://www.hdu.edu.cn/_upload/tpl/02/12/530/template530/images/logo_main.svg) | 74737 | 7a998e6a79703995012100f3d28feb4fa30f198ed0dd4c1bc5496dab583e046c |
| 浙江财经大学 | /school-crests/zufe-v1.jpg | [来源](https://www.zufe.edu.cn/zcgk/xxbs.htm) | [原图](https://www.zufe.edu.cn/__local/2/12/EF/A6E22B48CBC3AC95B48F33619E7_D73D9095_11FD4.jpg) | 73684 | 5453d85eb916fcbbbfde240e8ef41f52f368670d0788649eacd46a2c4320b769 |
| 浙江工商大学 | /school-crests/zjgsu-source-v1.png | [来源](https://www.zjgsu.edu.cn/49/) | [原图](https://www.zjgsu.edu.cn/upload/image/20220906/20220906192752095209.png) | 75991 | 81b58477459865d61640b39da1d7a7abd0deafed482f911450e6ec1f78595cd1 |
| 浙江万里学院 | /school-crests/zwu-v1.png | [来源](https://www.zwu.edu.cn/xxwxhwxg/list.htm) | [原图](https://www.zwu.edu.cn/_upload/article/images/4d/f1/62888d59441285d7020ad710129a/fcad0679-c5be-4247-9cad-35bcdc3282aa.png) | 69220 | e2ab5651810dbcd2d5834912629a86bab01e305f9f8691f6f5fcc35e41f28d52 |
| 浙江外国语学院 | /school-crests/zisu-v1.jpg | [来源](https://www.zisu.edu.cn/xqzl1/xxbs/xb.htm) | [原图](https://www.zisu.edu.cn/__local/F/66/4C/31E16BB208207803FCE364D859E_A3BAD86F_DA79.jpg) | 55929 | c488cbea5ee071d309dde0ae009ea580d255f81a63c39b5555a5b382fbd2b2c4 |
| 浙江科技大学 | /school-crests/zust-v1.jpg | [来源](https://www.zust.edu.cn/wh/xb.htm) | [原图](https://www.zust.edu.cn/__local/F/52/45/47B4E797906E68D788D3C8BE16E_D06DE3AA_573D.jpg?e=.jpg) | 22333 | a96d6bfe490e05c398ed8a16e47e5294c1f28b64812d3833f8d48193319ad583 |
| 浙江海洋大学 | /school-crests/zjou-v1.png | [来源](https://www.zjou.edu.cn/xxgl/xxbs.htm) | [原图](https://www.zjou.edu.cn/virtual_attach_file.vsb?afc=BnRCGsn7-sL8r2Mf8WRUlLYU8-aUlVk7MRNPLlQ7MmGanN70gihFp2hmCIa0nSyDU1hfMSy4M4Nsn7LsnRGiol-bnzC4L4v4Ul7ZLm-YLmMFLl74oRQVUzVFLmTVM8-Jv2bjo4OeosX/psl0qIbtpYyPLmLag4UbM4-JqdRnx&oid=1601756982&tid=1230&nid=4972&e=.png) | 171643 | 516b8e6f5050a9746d4a55e4c007209c3373f888c9ecf137a33c7dae6bba4392 |
| 嘉兴大学 | /school-crests/zjxu-header-v1.png | [来源](https://www.zjxu.edu.cn/) | [原图](https://www.zjxu.edu.cn/images/logo_2419.png) | 35790 | 59df6fcd7f8afd81f61d67241ca0a1482ef33c89673170299c6f7386ef2ef0b2 |
| 杭州师范大学 | /school-crests/hznu-v1.jpg | [来源](https://www.hznu.edu.cn/c/2014-05-15/357648.shtml) | [原图](https://www.hznu.edu.cn/upload/resources/image/2020/06/11/LFWKKRBXLE3DOPPFEQ5XOSBZKA5XO_500x500.jpg) | 49316 | 4b03c9efe38340930a4db45022613a82fb79c7a2df87f5bd4cf5a1c2a3630ea5 |
| 宁波工程学院 | /school-crests/nbut-v1.png | [来源](https://www.nbut.edu.cn/xywh1/xbxx.htm) | [原图](https://www.nbut.edu.cn/__local/3/3B/CE/1FABF1CC996982F1385D3DD1269_50CFD281_1B43E.png) | 111678 | 8e379bfb6faf09a5b5e4abd54dc8c39263145fa0166314b01f049fff097cd427 |
| 浙江理工大学 | /school-crests/zstu-header.png | [来源](https://www.zstu.edu.cn/) | [原图](https://www.zstu.edu.cn/images/t_logo.png) | 34646 | 39591b5ba8f676d7781e05f3f09c0474a6de4eec06582a21b4b35eebbff8069a |
| 丽水学院 | /school-crests/lsu-header.png | [来源](https://www.lsu.edu.cn/) | [原图](https://www.lsu.edu.cn/_upload/tpl/01/0d/269/template269/images/logo1.png) | 18853 | 7d856779c7a0567fa6c3042795cec4e8ed82cccb873b0fa31584d50f29d5e3cc |
| 台州学院 | /school-crests/tzc-header.png | [来源](https://www.tzc.edu.cn/) | [原图](https://www.tzc.edu.cn/images/logo.png) | 31927 | 4f5f7ad059714643beee62f9929bb075715cc8f09927e1bd31edea96e9882ad7 |
| 浙江农林大学 | /school-crests/zafu-header.png | [来源](https://www.zafu.edu.cn/) | [原图](https://www.zafu.edu.cn/images/logo.png) | 26898 | e63dca6db38be58e82c5d74e340dda6206b794cf06cc714bab7942e7f5080169 |
| 浙江药科职业大学 | /school-crests/zjpu-header.png | [来源](https://www.zjpu.edu.cn/) | [原图](https://www.zjpu.edu.cn/images/logo.png) | 42679 | e2f0f9403238152abc8bbffd5da15ab01e29ef2f0b1c6508d5ce86f0636ffa85 |
| 浙江中医药大学 | /school-crests/zcmu-header.png | [来源](https://www.zcmu.edu.cn/) | [原图](https://www.zcmu.edu.cn/images/logo_0315.png) | 105923 | e6ae3cadac15003485a9951cdcb1b1db85d6d0606d9b23d98ed67a6a25989464 |
| 温州医科大学 | /school-crests/wmu-header.png | [来源](https://www.wmu.edu.cn/) | [原图](https://www.wmu.edu.cn/images/logo.png) | 12755 | 51baab829d8f2179653fc86f66a66d974da74b30e146be39fca1b985f6db4eb1 |
| 温州理工学院 | /school-crests/wzut-header.png | [来源](https://www.wzut.edu.cn/) | [原图](https://www.wzut.edu.cn/images/logo.png) | 10036 | 154a41187dfc0fae0ae483474609c31770894c4584070814cc8ec32dc98dd5ef |
| 杭州医学院 | /school-crests/hmc-header.png | [来源](https://www.hmc.edu.cn/) | [原图](https://www.hmc.edu.cn/material/images/logo.png) | 19465 | 9d22bd6101396018c7b7db1f75d7e2f3ff73cb6ca735f56aca66872ee0264b87 |
| 绍兴大学 | /school-crests/usx-header.png | [来源](https://www.usx.edu.cn/) | [原图](https://www.usx.edu.cn/image/logo.png) | 15566 | 614d581e0403be37591ee870e0684c3c217f7235b7312072850770a08b25bc1e |
| 绍兴理工学院 | /school-crests/zsit-header.png | [来源](https://www.zsit.edu.cn/) | [原图](https://www.zsit.edu.cn/imgs/logo.png) | 14505 | 4b1936be05882038a88fddbae4cfc9b54ca37ef91efc48734eb8708dc7af05b8 |
| 浙江树人学院 | /school-crests/zjsru-v1.png | [来源](https://www.zjsru.edu.cn/) | [原图](https://www.zjsru.edu.cn/images/logox.png) | 9186 | 23e994fb4de0c667d35c653ead9ceb89e8aad51fdef59b60e4305545f90089f9 |
| 湖州学院 | /school-crests/zjhzu-header.png | [来源](https://www.zjhzu.edu.cn/) | [原图](https://www.zjhzu.edu.cn/_upload/tpl/00/64/100/template100/images/logo.png) | 61544 | 9219d8d1b5af0d5f4e5c88e64440c996f8c3ad2b59ea9caf4e2a8775847f3f06 |
| 宁波职业技术大学 | /school-crests/nbpt-header.png | [来源](https://www.nbpu.edu.cn/) | [原图](https://www.nbpu.edu.cn/_upload/tpl/00/be/190/template190/images/logo.png) | 46901 | 92752c31a549ee02cec3c5b83d47cdf8f7e0a6c88b2bd51c4445ea0fa0e91a35 |
| 浙大宁波理工学院 | /school-crests/nbt-v1.png | [来源](https://www.nbt.edu.cn/) | [原图](https://www.nbt.edu.cn/images/favicon.png) | 3442 | e2146ca54499021d46eb99c0ec49a75684d701b5c00f5ba0b2d274ab3b6374af |
| 金华职业技术大学 | /school-crests/jhc-header.svg | [来源](https://www.jhc.edu.cn/) | [原图](https://www.jhc.edu.cn/_upload/tpl/01/fc/508/template508/images/logo.svg) | 105348 | 58c4ad3c0e99ae6bd340844a721f8525f19461bdd3fd943a469e5faa0147816b |
| 浙江音乐学院 | /school-crests/zjcm-v1.png | [来源](https://www.zjcm.edu.cn/) | [原图](https://www.zjcm.edu.cn/images/favicon.ico) | 1523 | df72c53af4a54433567b9f4bb1c0f9bbfe7c79306291bc5d662c146af2b82ad7 |
| 衢州学院 | /school-crests/qzc-header.png | [来源](https://www.qzc.edu.cn/) | [原图](https://www.qzc.edu.cn/_upload/tpl/01/37/311/template311/images/logo2.png) | 5468 | 0c631b8e1ba7d0ae2e848c9d5c61a88c77c371a48f74bc2729aa14bde7e567c8 |
| 浙江财经大学东方学院 | /school-crests/zufedfc-v1.png | [来源](https://yq.zufedfc.edu.cn/xygk/xybs1.htm) | [原图](https://yq.zufedfc.edu.cn/20images/biaoshi/bs_01.png) | 126165 | a5039eeabf56b7b0fd1a0c62f6d3f60447e484cdc48658c93d947b85d2634c0d |
| 同济大学浙江学院 | /school-crests/tjzj-v1.png | [来源](https://www.tjzj.edu.cn/) | [原图](https://www.tjzj.edu.cn/static/cn/img/144x144.png) | 6833 | 10e1b6dd52cbb5498c10c31683fddd736de2d768c462497b0148ce1642042058 |
| 宁波大学科学技术学院 | /school-crests/ndky-v1.ico | [来源](https://www.ndky.edu.cn/) | [原图](https://www.ndky.edu.cn/u/cms/static/favicon.ico) | 5594 | 96e5d1fbb58d7da9438a6543b995841aa57d76e7a8de65e174c15f76f68380f0 |
| 上海财经大学浙江学院 | /school-crests/shufe-zj-v1.jpg | [来源](https://www.shufe-zj.edu.cn/xqzl/xxbz.htm) | [原图](https://www.shufe-zj.edu.cn/virtual_attach_file.vsb?afc=JMm70DMNUYMRAVLamUZLR9aL7M7nRlP4MN7bnmLPLz94nmv0gihFp2hmCIa0okhfoShVLYyZUmvaozGPLlUYUmNDU4f7M8rkn7Uaoz7PUzQFMmGPnm74nmrFM7-aMmlJqjfjo4OeosMwCDXN_dX/_dN0qIbtpYyPLR74g4-YLz7JqdYnx&oid=1563431873&tid=1013&nid=2211&e=.jpg) | 307301 | 8461fcc588ed60afba8db0272346216791e288d355c7db8ed3ddd83f694df1ec |
| 浙江广厦建设职业技术大学 | /school-crests/zjgsdx-v1.jpg | [来源](https://www.zjgsdx.edu.cn/xb/xywh1/xhxxxg/content_67054) | [原图](https://www.zjgsdx.edu.cn/Upload/main/ContentManage/Node/image/756afe322aa4465ca49f29029d74ba16.jpg) | 77565 | d66177781ad54491415576cf280a63177e244e37c2b7f593a2637ed05217a79f |
| 浙江师范大学行知学院 | /school-crests/zjxz-v1.png | [来源](https://www.zjxz.edu.cn/xygk/list.htm) | [原图](https://www.zjxz.edu.cn/_upload/article/images/f7/c0/897f03ef4aa4b055302168b59062/c7e1a24d-9796-46d5-8418-53573156fe3a.png) | 35425 | 721176e9d67bfd2acd8c1f2a769cfd99c4a3e0990ea9c07d80c30cdc09474331 |
| 温州商学院 | /school-crests/wzbc-v1.png | [来源](https://www.wzbc.edu.cn/Col/Col14/Index.aspx) | [原图](https://www.wzbc.edu.cn/UploadFile/202206/202206241503319227.png) | 83165 | e21698689e40d49a303237dbea016b90e5ddd7b2a6d6527a82c72262c3c12bba |
| 温州医科大学仁济学院 | /school-crests/wmu-rj-v1.jpg | [来源](https://rjxy.wmu.edu.cn/xygk1/xyjs.htm) | [原图](https://rjxy.wmu.edu.cn/__local/4/3F/62/67E11C4C81854D6B8633C2EEEBE_64B73899_20ADD.jpg) | 133853 | f62726ce994e5d59d9b049b64254d45996c8b5084f1dbfed3be848afad7e16f9 |
| 宁波财经学院 | /school-crests/nbufe-v1.jpg | [来源](https://www.nbufe.edu.cn/nbufe/show.htm?id=40284) | [原图](https://www.nbufe.edu.cn/nbufe/images/xybs_05.jpg) | 55840 | 291d838b0f5040b3015e4834feb33ae366fbfc56d58f40d13c583df0ef447d5d |
| 嘉兴南湖学院 | /school-crests/jxnhu-source-v1.jpg | [来源](https://www.jxnhu.edu.cn/xqzl/xybsxt.htm) | [原图](https://www.jxnhu.edu.cn/__local/C/CD/3C/D2DDA9898DE62065921709D8E0C_9AD72C22_829E.jpg) | 33438 | 7e3c6cc1c519057742c5e005560f8df2d05902f74417a223c1b6cf9d369a8f30 |
| 温州大学 | /school-crests/wzu-v1.png | [来源](https://www.wzu.edu.cn/xywh/xxbs.htm) | [原图](https://www.wzu.edu.cn/__local/0/E8/06/4670119A4E453581250C1D4D924_0AFE2605_4FDA.png) | 20442 | 41ed07f9790b8ef802f7d79d38096f54fb9bf238bb28704071b9de658a398a18 |
| 浙江越秀外国语学院 | /school-crests/zyufl-header.png | [来源](https://www.zyufl.edu.cn/) | [原图](https://www.zyufl.edu.cn/_upload/tpl/00/b3/179/template179/images/logo.png) | 11600 | c95cc5b6ebbc60307e36c8cd142b9e5afffe1c5cb96e53709b035e641d864ace |
| 杭州职业技术大学 | /school-crests/hzpu-header.png | [来源](https://www.hzpu.edu.cn/) | [原图](https://www.hzpu.edu.cn/images/zhuzhanxialogo.png) | 63132 | bb229af7ab29cf5fd0fde0b1ae59608d65146ed72f7b7c3580d0ea415cf8a81a |
| 浙江工商大学杭州商学院 | /school-crests/zjhzcc-color-source-v1.png | [来源](https://www.zjhzcc.edu.cn/column/212.html) | [原图](https://www.zjhzcc.edu.cn/xinke/images/logo.png) | 40236 | 556fd84a4ae9a07829c66838176efc6608cff469030db7d85656e4d649361ddd |
| 浙江理工大学科技与艺术学院 | /school-crests/zstu-ky-header.png | [来源](https://ky.zstu.edu.cn/) | [原图](https://ky.zstu.edu.cn/images/logo0826122.png) | 57576 | ad178b5e3325dc6d7863ba83607fdefb6bda98032cd4625a19cdc8a48b7002e5 |
| 浙江工业大学之江学院 | /school-crests/zzjc-v1.ico | [来源](https://www.zzjc.edu.cn/) | [原图](https://www.zzjc.edu.cn/upload/20160625175915.ico) | 9662 | 69842016ce0267d1db9ccb7c8b11909ecc6affadd93a2de4391bb8d5f68675b1 |
| 中国计量大学 | /school-crests/cjlu-v1.svg | [来源](https://www.cjlu.edu.cn/info/1163/20128.htm) | [原图](https://www.cjlu.edu.cn/virtual_attach_file.vsb?afc=rL8CIiMzQ7UN7bn57-4UmTVnm7bU4nC2Umf2L7WVM4G8L490gihFp2hmCIa0MYyinSyiMSy8nmnfnRUaUNL4o774nN-DnllPL8CiM7UPnmTFnRWknmUZM4AFMNUYMSb/v2veo4Oe_t6/p2nZgDTJQty0Lz7DLYyYLR7Yokbw62Q8c&oid=1558477759&tid=1163&nid=20128&e=.jpg) | 37414 | 2c61dd406a774bb9365523e6e31196bde0291f5ba190a7d5a4092531f6081b2d |

## 未注册学校

- 湖州师范大学
- 浙江水利水电学院
- 杭州电子科技大学信息工程学院
- 浙江农林大学暨阳学院
- 中国计量大学现代科技学院
- 浙大城市学院
- 浙江机电职业技术大学
- 浙江传媒学院

未注册原因包括官网访问受限、TLS/HTTP错误、只有文字校名，或独立学院图片无法确认本院全名。缺失并不意味着学校没有校徽，只表示本轮未取得可核验的身份资产；不能凭搜索缩略图或母校标志补足。

## 核查线索

- src/data/schoolCrests.ts 是展示映射、正式源链接、crop/background 配置的唯一入口。
- design/target-ui-032/crest-gallery.png 为已注册源图视口的目视检查图；ICO 另行使用无损展开/浏览器显示核对。
- design/target-ui-032/sources/inspect-crests.mjs 为本机开发检查工具，依赖本机已有 Sharp，非运行时网站依赖。
- 任何补充或替换必须验证学校完整身份、同步来源与哈希、更新版本记录、重新测试图像失败回退与目标切换。
