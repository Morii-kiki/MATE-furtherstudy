export interface SchoolCrest {
  school: string
  src: string
  source: string
  imageSource: string
  verifiedAt: string
  crop?: { x: number; y: number; width: number; height: number }
  background?: string
}

function crest(school: string, filename: string, source: string, imageSource: string, crop?: SchoolCrest['crop'], background?: string): SchoolCrest {
  return { school, src: `/school-crests/${filename}`, source, imageSource, verifiedAt: '2026-10-09', ...(crop ? { crop } : {}), ...(background ? { background } : {}) }
}

function region(x: number, y: number, width: number, height: number, sourceWidth: number, sourceHeight: number): NonNullable<SchoolCrest['crop']> {
  return { x: x / sourceWidth, y: y / sourceHeight, width: width / sourceWidth, height: height / sourceHeight }
}

// Only identity assets verified on the corresponding institution's official website.
// An independent college must have its own entry; unknown names never inherit a parent's crest.
export const SCHOOL_CRESTS: readonly SchoolCrest[] = [
  crest('杭州电子科技大学', 'hdu-v1.svg', 'https://www.hdu.edu.cn/666/list.htm', 'https://www.hdu.edu.cn/_upload/tpl/02/12/530/template530/images/logo_main.svg', region(0, 0, 70, 70, 314.419, 70)),
  crest('浙江财经大学', 'zufe-v1.jpg', 'https://www.zufe.edu.cn/zcgk/xxbs.htm', 'https://www.zufe.edu.cn/__local/2/12/EF/A6E22B48CBC3AC95B48F33619E7_D73D9095_11FD4.jpg'),
  crest('浙江工商大学', 'zjgsu-source-v1.png', 'https://www.zjgsu.edu.cn/49/', 'https://www.zjgsu.edu.cn/upload/image/20220906/20220906192752095209.png'),
  crest('浙江万里学院', 'zwu-v1.png', 'https://www.zwu.edu.cn/xxwxhwxg/list.htm', 'https://www.zwu.edu.cn/_upload/article/images/4d/f1/62888d59441285d7020ad710129a/fcad0679-c5be-4247-9cad-35bcdc3282aa.png'),
  crest('浙江外国语学院', 'zisu-v1.jpg', 'https://www.zisu.edu.cn/xqzl1/xxbs/xb.htm', 'https://www.zisu.edu.cn/__local/F/66/4C/31E16BB208207803FCE364D859E_A3BAD86F_DA79.jpg'),
  crest('浙江科技大学', 'zust-v1.jpg', 'https://www.zust.edu.cn/wh/xb.htm', 'https://www.zust.edu.cn/__local/F/52/45/47B4E797906E68D788D3C8BE16E_D06DE3AA_573D.jpg?e=.jpg'),
  crest('浙江海洋大学', 'zjou-v1.png', 'https://www.zjou.edu.cn/xxgl/xxbs.htm', 'https://www.zjou.edu.cn/virtual_attach_file.vsb?afc=BnRCGsn7-sL8r2Mf8WRUlLYU8-aUlVk7MRNPLlQ7MmGanN70gihFp2hmCIa0nSyDU1hfMSy4M4Nsn7LsnRGiol-bnzC4L4v4Ul7ZLm-YLmMFLl74oRQVUzVFLmTVM8-Jv2bjo4OeosX/psl0qIbtpYyPLmLag4UbM4-JqdRnx&oid=1601756982&tid=1230&nid=4972&e=.png'),
  crest('嘉兴大学', 'zjxu-header-v1.png', 'https://www.zjxu.edu.cn/', 'https://www.zjxu.edu.cn/images/logo_2419.png', region(0, 0, 203, 203, 709, 203), '#8f1027'),
  crest('杭州师范大学', 'hznu-v1.jpg', 'https://www.hznu.edu.cn/c/2014-05-15/357648.shtml', 'https://www.hznu.edu.cn/upload/resources/image/2020/06/11/LFWKKRBXLE3DOPPFEQ5XOSBZKA5XO_500x500.jpg'),
  crest('宁波工程学院', 'nbut-v1.png', 'https://www.nbut.edu.cn/xywh1/xbxx.htm', 'https://www.nbut.edu.cn/__local/3/3B/CE/1FABF1CC996982F1385D3DD1269_50CFD281_1B43E.png'),
  crest('浙江理工大学', 'zstu-header.png', 'https://www.zstu.edu.cn/', 'https://www.zstu.edu.cn/images/t_logo.png', region(38, 0, 90, 90, 176, 135)),
  crest('丽水学院', 'lsu-header.png', 'https://www.lsu.edu.cn/', 'https://www.lsu.edu.cn/_upload/tpl/01/0d/269/template269/images/logo1.png', region(0, 0, 92, 90, 312, 90)),
  crest('台州学院', 'tzc-header.png', 'https://www.tzc.edu.cn/', 'https://www.tzc.edu.cn/images/logo.png', region(0, 0, 84, 83, 275, 83)),
  crest('浙江农林大学', 'zafu-header.png', 'https://www.zafu.edu.cn/', 'https://www.zafu.edu.cn/images/logo.png', region(0, 0, 84, 84, 370, 84)),
  crest('浙江药科职业大学', 'zjpu-header.png', 'https://www.zjpu.edu.cn/', 'https://www.zjpu.edu.cn/images/logo.png', region(0, 0, 85, 85, 403, 85)),
  crest('浙江中医药大学', 'zcmu-header.png', 'https://www.zcmu.edu.cn/', 'https://www.zcmu.edu.cn/images/logo_0315.png', region(0, 0, 365, 361, 1581, 361)),
  crest('温州医科大学', 'wmu-header.png', 'https://www.wmu.edu.cn/', 'https://www.wmu.edu.cn/images/logo.png', region(0, 0, 64, 63, 252, 63)),
  crest('温州理工学院', 'wzut-header.png', 'https://www.wzut.edu.cn/', 'https://www.wzut.edu.cn/images/logo.png', region(0, 0, 89, 88, 383, 88), '#183c75'),
  crest('杭州医学院', 'hmc-header.png', 'https://www.hmc.edu.cn/', 'https://www.hmc.edu.cn/material/images/logo.png', region(0, 0, 150, 150, 640, 150), '#406f4a'),
  crest('绍兴大学', 'usx-header.png', 'https://www.usx.edu.cn/', 'https://www.usx.edu.cn/image/logo.png', region(0, 0, 91, 90, 318, 90), '#183c75'),
  crest('绍兴理工学院', 'zsit-header.png', 'https://www.zsit.edu.cn/', 'https://www.zsit.edu.cn/imgs/logo.png', region(0, 0, 82, 82, 406, 82), '#183c75'),
  crest('浙江树人学院', 'zjsru-v1.png', 'https://www.zjsru.edu.cn/', 'https://www.zjsru.edu.cn/images/logox.png', region(0, 0, 67, 66, 248, 66), '#183c75'),
  crest('湖州学院', 'zjhzu-header.png', 'https://www.zjhzu.edu.cn/', 'https://www.zjhzu.edu.cn/_upload/tpl/00/64/100/template100/images/logo.png', region(0, 0, 178, 178, 580, 178), '#183c75'),
  crest('宁波职业技术大学', 'nbpt-header.png', 'https://www.nbpu.edu.cn/', 'https://www.nbpu.edu.cn/_upload/tpl/00/be/190/template190/images/logo.png', region(0, 0, 156, 156, 778, 156), '#183c75'),
  crest('浙大宁波理工学院', 'nbt-v1.png', 'https://www.nbt.edu.cn/', 'https://www.nbt.edu.cn/images/favicon.png'),
  crest('金华职业技术大学', 'jhc-header.svg', 'https://www.jhc.edu.cn/', 'https://www.jhc.edu.cn/_upload/tpl/01/fc/508/template508/images/logo.svg', region(0, 0, 80, 79.659, 464.827, 79.659)),
  crest('浙江音乐学院', 'zjcm-v1.png', 'https://www.zjcm.edu.cn/', 'https://www.zjcm.edu.cn/images/favicon.ico'),
  crest('衢州学院', 'qzc-header.png', 'https://www.qzc.edu.cn/', 'https://www.qzc.edu.cn/_upload/tpl/01/37/311/template311/images/logo2.png', region(0, 0, 34, 34, 134, 34), '#183c75'),
  crest('浙江财经大学东方学院', 'zufedfc-v1.png', 'https://yq.zufedfc.edu.cn/xygk/xybs1.htm', 'https://yq.zufedfc.edu.cn/20images/biaoshi/bs_01.png'),
  crest('同济大学浙江学院', 'tjzj-v1.png', 'https://www.tjzj.edu.cn/', 'https://www.tjzj.edu.cn/static/cn/img/144x144.png'),
  crest('宁波大学科学技术学院', 'ndky-v1.ico', 'https://www.ndky.edu.cn/', 'https://www.ndky.edu.cn/u/cms/static/favicon.ico'),
  crest('上海财经大学浙江学院', 'shufe-zj-v1.jpg', 'https://www.shufe-zj.edu.cn/xqzl/xxbz.htm', 'https://www.shufe-zj.edu.cn/virtual_attach_file.vsb?afc=JMm70DMNUYMRAVLamUZLR9aL7M7nRlP4MN7bnmLPLz94nmv0gihFp2hmCIa0okhfoShVLYyZUmvaozGPLlUYUmNDU4f7M8rkn7Uaoz7PUzQFMmGPnm74nmrFM7-aMmlJqjfjo4OeosMwCDXN_dX/_dN0qIbtpYyPLR74g4-YLz7JqdYnx&oid=1563431873&tid=1013&nid=2211&e=.jpg'),
  crest('浙江广厦建设职业技术大学', 'zjgsdx-v1.jpg', 'https://www.zjgsdx.edu.cn/xb/xywh1/xhxxxg/content_67054', 'https://www.zjgsdx.edu.cn/Upload/main/ContentManage/Node/image/756afe322aa4465ca49f29029d74ba16.jpg'),
  crest('浙江师范大学行知学院', 'zjxz-v1.png', 'https://www.zjxz.edu.cn/xygk/list.htm', 'https://www.zjxz.edu.cn/_upload/article/images/f7/c0/897f03ef4aa4b055302168b59062/c7e1a24d-9796-46d5-8418-53573156fe3a.png', region(148, 9, 242, 242, 558, 257)),
  crest('温州商学院', 'wzbc-v1.png', 'https://www.wzbc.edu.cn/Col/Col14/Index.aspx', 'https://www.wzbc.edu.cn/UploadFile/202206/202206241503319227.png'),
  crest('温州医科大学仁济学院', 'wmu-rj-v1.jpg', 'https://rjxy.wmu.edu.cn/xygk1/xyjs.htm', 'https://rjxy.wmu.edu.cn/__local/4/3F/62/67E11C4C81854D6B8633C2EEEBE_64B73899_20ADD.jpg'),
  crest('宁波财经学院', 'nbufe-v1.jpg', 'https://www.nbufe.edu.cn/nbufe/show.htm?id=40284', 'https://www.nbufe.edu.cn/nbufe/images/xybs_05.jpg'),
  crest('嘉兴南湖学院', 'jxnhu-source-v1.jpg', 'https://www.jxnhu.edu.cn/xqzl/xybsxt.htm', 'https://www.jxnhu.edu.cn/__local/C/CD/3C/D2DDA9898DE62065921709D8E0C_9AD72C22_829E.jpg', region(450, 116, 126, 126, 1024, 724), '#aa161b'),
  crest('温州大学', 'wzu-v1.png', 'https://www.wzu.edu.cn/xywh/xxbs.htm', 'https://www.wzu.edu.cn/__local/0/E8/06/4670119A4E453581250C1D4D924_0AFE2605_4FDA.png', region(228, 63, 274, 274, 728, 601)),
  crest('浙江越秀外国语学院', 'zyufl-header.png', 'https://www.zyufl.edu.cn/', 'https://www.zyufl.edu.cn/_upload/tpl/00/b3/179/template179/images/logo.png', region(0, 0, 64, 64, 332, 64), '#183c75'),
  crest('杭州职业技术大学', 'hzpu-header.png', 'https://www.hzpu.edu.cn/', 'https://www.hzpu.edu.cn/images/zhuzhanxialogo.png', region(0, 0, 170, 170, 1048, 170), '#183c75'),
  crest('浙江工商大学杭州商学院', 'zjhzcc-color-source-v1.png', 'https://www.zjhzcc.edu.cn/column/212.html', 'https://www.zjhzcc.edu.cn/xinke/images/logo.png', region(2, 1, 61, 61, 365, 63)),
  crest('浙江理工大学科技与艺术学院', 'zstu-ky-header.png', 'https://ky.zstu.edu.cn/', 'https://ky.zstu.edu.cn/images/logo0826122.png', region(0, 32, 148, 148, 877, 210)),
  crest('浙江工业大学之江学院', 'zzjc-v1.ico', 'https://www.zzjc.edu.cn/', 'https://www.zzjc.edu.cn/upload/20160625175915.ico'),
  crest('中国计量大学', 'cjlu-v1.svg', 'https://www.cjlu.edu.cn/info/1163/20128.htm', 'https://www.cjlu.edu.cn/virtual_attach_file.vsb?afc=rL8CIiMzQ7UN7bn57-4UmTVnm7bU4nC2Umf2L7WVM4G8L490gihFp2hmCIa0MYyinSyiMSy8nmnfnRUaUNL4o774nN-DnllPL8CiM7UPnmTFnRWknmUZM4AFMNUYMSb/v2veo4Oe_t6/p2nZgDTJQty0Lz7DLYyYLR7Yokbw62Q8c&oid=1558477759&tid=1163&nid=20128&e=.jpg'),
]

const crestsByName = new Map(SCHOOL_CRESTS.map(crest => [crest.school, crest]))
const aliases: Readonly<Record<string, string>> = {
  杭电: '杭州电子科技大学',
  浙财: '浙江财经大学',
  杭师大: '杭州师范大学',
  嘉兴学院: '嘉兴大学',
  绍兴文理学院: '绍兴大学',
  浙江科技学院: '浙江科技大学',
}

export function getSchoolCrest(school: string): SchoolCrest | undefined {
  const normalized = school.trim()
  return crestsByName.get(aliases[normalized] ?? normalized)
}
