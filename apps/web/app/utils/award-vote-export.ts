import writeExcelFile, { type Cell, type Row } from 'write-excel-file/browser'
import type { AwardAdminBallot, AwardCampaign, AwardNomination, AwardResult } from '~/types/awards'
import {
  awardVotingMode,
  ballotRules,
  isAwardRecommendationValid,
  loveChoices,
  phaseNames,
} from '~/utils/awards'
import { toAwardTimeInput } from '~/utils/award-time'

export interface AwardVoteReport {
  campaign: AwardCampaign
  nominations: AwardNomination[]
  results: AwardResult[]
  ballots: AwardAdminBallot[]
  ballotCount: number
}

const roundNames = {
  standard: '首轮投票',
  supplementary: '二次投票',
  'tie-break': '同票加赛',
}

function timeCell(value: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? toAwardTimeInput(value).replace('T', ' ') : ''
}

function worksheet(sheet: string, columns: [label: string, width: number][], rows: Row[]) {
  return {
    sheet,
    columns: columns.map(([, width]) => ({ width })),
    stickyRowsCount: 1,
    data: [
      columns.map<Cell>(([value]) => ({
        value,
        fontWeight: 'bold',
        textColor: '#FFFFFF',
        backgroundColor: '#414B38',
        height: 26,
        alignVertical: 'center',
      })),
      ...rows,
    ],
  }
}

export async function downloadAwardVoteReport(report: AwardVoteReport) {
  const { campaign, nominations, results, ballotCount } = report
  const exportedAt = timeCell(new Date().toISOString())
  const weighted = campaign.votingRule === 'weighted-v1'
  const rules = ballotRules(campaign)
  const ballots = [...report.ballots].sort(
    (a, b) => a.round - b.round || b.updatedAt.localeCompare(a.updatedAt),
  )
  const titles = new Map([
    ...nominations.map((item) => [item.candidateId, item.title] as const),
    ...results.map((item) => [item.id, item.title] as const),
  ])
  const workTitle = (id: string) => titles.get(id) || id
  const listTitles = (ids: string[]) => ids.map(workTitle).join('、')

  const overview = worksheet(
    '活动概况',
    [
      ['项目', 25],
      ['内容', 90],
    ],
    [
      ['活动名称', campaign.title],
      ['届次', campaign.edition],
      ['阶段', phaseNames[campaign.phase]],
      ['当前轮次', campaign.votingRound || 1],
      ['当前投票方式', roundNames[awardVotingMode(campaign)]],
      ['已提交选票（各轮合计）', ballotCount],
      ['已撤回选票记录', ballots.filter((ballot) => !ballot.candidateIds.length).length],
      ['有效得分作品', results.filter((item) => item.votes > 0).length],
      ['计划入选作品', campaign.winnerCount],
      ['计分规则', weighted ? '加权投票' : '每部作品一票'],
      ['真爱票分值（每张）', weighted ? rules.lovePoints : null],
      ['喜爱票分值（每张）', weighted ? rules.likePoints : null],
      ['有效推荐词分值（每份）', weighted ? rules.recommendationPoints : null],
      ['导出时间（北京时间）', exportedAt],
      [
        '计分口径',
        { value: '已锁定轮次和已公布结果按结算时的分数展示。推荐词审核表记录导出时的状态。', wrap: true },
      ],
    ],
  )
  const ranking = worksheet(
    '作品排名',
    [
      ['名次', 10],
      ['作品', 44],
      ['制作组', 26],
      [weighted ? '总分' : '总票数', 12],
      ['真爱票张数', 15],
      ['喜爱票张数', 15],
      ['推荐词计分份数', 18],
      ['入选轮次', 13],
      ['各轮加赛票数', 30],
    ],
    results.map((item) => [
      item.rank,
      item.title,
      item.studio,
      item.votes,
      item.loveVotes ?? null,
      item.likeVotes ?? null,
      item.recommendationCount ?? null,
      item.qualifiedRound ?? null,
      item.tieBreakScores?.map(({ round, votes }) => `第 ${round} 轮 ${votes} 票`).join('、') || '',
    ]),
  )
  const ballotDetails = worksheet(
    '选票明细',
    [
      ['轮次', 9],
      ['轮次类型', 16],
      ['投票人', 24],
      ['选票编号', 39],
      ['提交状态', 12],
      ['投票作品', 50],
      ['真爱票作品', 36],
      ['喜爱票作品', 44],
      ['提交时间（北京时间）', 24],
    ],
    ballots.map((ballot) => {
      const mode = ballot.mode || (ballot.round === 1 ? 'standard' : 'supplementary')
      const usesWeights = weighted && mode !== 'tie-break'
      return [
        ballot.round,
        roundNames[mode],
        ballot.accountName,
        ballot.id,
        ballot.candidateIds.length ? '已提交' : '已撤回',
        { value: listTitles(ballot.candidateIds), wrap: true },
        usesWeights
          ? {
              value: listTitles(loveChoices({ loveId: ballot.loveId ?? null, loveIds: ballot.loveIds })),
              wrap: true,
            }
          : null,
        usesWeights ? { value: listTitles(ballot.likeIds || []), wrap: true } : null,
        timeCell(ballot.updatedAt),
      ]
    }),
  )
  const recommendations = worksheet(
    '推荐词审核',
    [
      ['轮次', 9],
      ['作者', 24],
      ['作品', 42],
      ['审核状态', 17],
      ['推荐词', 88],
      ['选票编号', 39],
    ],
    ballots.flatMap((ballot) =>
      (ballot.recommendations || []).map<Row>((item) => [
        ballot.round,
        ballot.accountName,
        workTitle(item.candidateId),
        isAwardRecommendationValid(ballot, item.candidateId) ? '有效' : '已标记无效',
        { value: item.text, wrap: true, alignVertical: 'top' },
        ballot.id,
      ]),
    ),
  )

  await writeExcelFile([overview, ranking, ballotDetails, recommendations]).toFile(
    `十二橙器第${campaign.edition}届-投票统计-${exportedAt.slice(0, 10)}.xlsx`,
  )
}
