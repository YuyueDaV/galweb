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
