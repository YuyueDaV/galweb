import assert from 'node:assert/strict'
import test from 'node:test'
import { readSearchQuery, workMatchesQuery } from '../apps/web/app/utils/catalog-search.ts'

test('顶部搜索和书架使用相同的作品名称、会社、原名和标签匹配规则', () => {
  const work = {
    title: 'Little Busters!',
    subtitle: '小小克星',
    studio: 'Key',
    bangumi: { originalTitle: 'リトルバスターズ！', tags: ['校园'] },
  }
  for (const query of [' little   BUSTERS！', '小小克星', 'Ｋｅｙ', 'リトルバスターズ!', '校园']) {
    assert.ok(workMatchesQuery(work, query), query)
  }
  assert.equal(workMatchesQuery(work, '无关作品'), false)
  assert.ok(workMatchesQuery({ title: '手动收录' }, '手动'))
  assert.ok(workMatchesQuery(work, ''))
})

test('搜索链接忽略非字符串参数，关键字与帖子接口的长度限制一致', () => {
  assert.equal(readSearchQuery(null), '')
  assert.equal(readSearchQuery(['a', 'b']), '')
  assert.equal(readSearchQuery('  Little Busters!  '), 'Little Busters!')
  assert.equal(readSearchQuery('橙'.repeat(101)), '橙'.repeat(100))
})
