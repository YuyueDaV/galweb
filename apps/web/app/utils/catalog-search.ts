import type { Work } from '~/types/forum'

export const SEARCH_QUERY_LIMIT = 100

export function readSearchQuery(value: unknown) {
  return typeof value === 'string' ? value.trim().slice(0, SEARCH_QUERY_LIMIT) : ''
}

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()

export function workMatchesQuery(work: Work, query: string) {
  const names = [
    work.title, work.subtitle, work.studio,
    work.bangumi?.title, work.bangumi?.originalTitle, work.bangumi?.studio,
    ...(work.bangumi?.tags || []),
  ]
  return normalize(names.join(' ')).includes(normalize(query))
}
