type ChangeKind = '新增' | '改进' | '修复'

type ChangelogEntry = {
  id: string
  date: string
  title: string
  summary: string
  changes: { kind: ChangeKind; text: string }[]
  version?: string
  releaseUrl?: string
}

// Keep the most recent public updates first. Use the actual release tag when one exists.
export const changelog: ChangelogEntry[] = [
  {
    id: '2026-12-19',
    date: '2026-12-19',
    title: '首页加载、站内切页与导航栏站名',
    summary: '切换页面时可以继续使用导航。作品书架和十二橙器会先显示页面内容，再补齐数据。',
    changes: [
      { kind: '改进', text: '导航栏的「澄之响」换用华康金文体 W3，分别调整电脑和手机上的笔画粗细与英文字号，让站名更清晰。' },
      { kind: '改进', text: '中文正文使用设备自带字体，减少首次打开时的下载量，标题保留原有字体。' },
      { kind: '改进', text: '手机优先加载小尺寸背景图，更换背景时等新图准备好再淡入。' },
      { kind: '改进', text: '全屏小橙子只在打开或刷新页面较慢时出现，站内切页改用顶部进度条或局部加载提示。' },
      { kind: '改进', text: '十二橙器先显示活动标题和流程，届次与详情一起加载，无需等待书库。' },
    ],
  },
  {
    id: '2026-12-14',
    date: '2026-12-14',
    title: '十二橙器加赛与并列名次',
    summary: '合池加赛先比本轮票数，同票再比原始得分。加赛票数和排名随结果一起公开。',
    changes: [
      { kind: '改进', text: '仅影响前三名或跨越入选线的并列需要加赛，其他作品可以保留并列名次。' },
      { kind: '改进', text: '加赛期间仅管理员可查看实时排名和票数，成员可以查看原始得分和自己的选票。' },
      { kind: '改进', text: '从新建的第三届起，每份有效推荐词默认加 1 分，第二届仍按原规则计分。' },
    ],
  },
  {
    id: '2026-12-11',
    date: '2026-12-11',
    title: '登录弹窗与作品收录人',
    summary: '登录入口随首屏加载，注册时可填写昵称，作品详情可直接访问收录人的个人空间。',
    changes: [
      { kind: '修复', text: '启用的 QQ 和 Discord 登录入口在首次打开弹窗时即可显示，加载失败时可以重试。' },
      { kind: '改进', text: '调整桌面和手机的登录弹窗布局，增加密码显示切换。' },
      { kind: '新增', text: '邮箱注册时可设置社区昵称，留空时使用用户名。' },
      { kind: '改进', text: '作品详情显示实际收录人的昵称，可点击进入其公开个人空间。' },
    ],
  },
  {
    id: '2026-12-02',
    date: '2026-12-02',
    title: '十二橙器合池加赛与投票管理',
    summary: '管理员可配置合池加赛、审核推荐词并导出投票统计。',
    changes: [
      { kind: '新增', text: '可选定同票分组组成加赛池，设置每人的可投票数，按加赛票数排序。' },
      { kind: '新增', text: '管理员和超级管理员可标记推荐词是否有效，并将投票统计导出为 Excel。' },
    ],
  },
  {
    id: '2026-11-27',
    date: '2026-11-27',
    title: '页面切换与首图加载',
    summary: '优化首页和活动页的加载过程，提升页面切换时的连贯性。',
    changes: [
      { kind: '改进', text: '优化路由切换、选项卡高亮和全屏加载提示。' },
      { kind: '改进', text: '调整首页首图和相册图片的加载顺序，缩短内容就绪后的等待。' },
    ],
  },
  {
    id: '2026-11-20',
    date: '2026-11-20',
    title: '页脚友情链接与手机交互',
    summary: '从站点页脚即可访问其他同好会与友站。',
    changes: [
      { kind: '新增', text: '页脚展示后台配置的友情链接，并显示站点域名。' },
      { kind: '改进', text: '统一全屏加载提示，改善手机端的按压反馈。' },
      { kind: '修复', text: '十二橙器的选项卡在窄屏下保持在框内。' },
    ],
  },
  {
    id: '2026-11-17-awards',
    date: '2026-11-17',
    title: '评选结果与提名补录修正',
    summary: '补齐结果页的署名推荐词，并修正候选作品资料的展示。',
    changes: [
      { kind: '新增', text: '第二届起，结果页和归档页展示推荐词全文及作者署名。' },
      { kind: '修复', text: '实时排名读取关联书库的公司或制作组资料。' },
      { kind: '修复', text: '超级管理员可在投票阶段补录有效提名，并修正误标为「已撤回」的记录。' },
    ],
  },
  {
    id: 'v0.2.0',
    date: '2026-11-17',
    version: 'v0.2.0',
    releaseUrl: 'https://github.com/YuyueDaV/galweb/releases/tag/v0.2.0',
    title: '账号互通与评选升级',
    summary: '加入 QQ 和 Discord 登录与绑定，完善十二橙器评选和作品管理。',
    changes: [
      { kind: '新增', text: '可用 QQ 或 Discord 授权登录，已有账号可以在用户中心绑定。' },
      { kind: '新增', text: '十二橙器支持实时排名、加权投票、补充投票和同票加赛。' },
      { kind: '改进', text: '提名支持 Bangumi 和书库选取，管理员可补录提名人、修正作品资料。' },
      { kind: '改进', text: '完善个人空间、通知定位、手机表单与弹窗。' },
    ],
  },
  {
    id: 'v0.1.0',
    date: '2026-11-08',
    version: 'v0.1.0',
    releaseUrl: 'https://github.com/YuyueDaV/galweb/releases/tag/v0.1.0',
    title: '澄之响首个公开版本',
    summary: '同好会社区、作品书库和十二橙器一起上线。',
    changes: [
      { kind: '新增', text: '开放讨论、回复、收藏、书单与个人资料。' },
      { kind: '新增', text: '上线 Bangumi 搜索、作品书库、个人 Tier 榜和共同投票统计。' },
      { kind: '新增', text: '支持十二橙器提名、审核、投票、结果公布与归档。' },
      { kind: '改进', text: '提供深色模式、手机布局与减少动态效果的支持。' },
    ],
  },
]
