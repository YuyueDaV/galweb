import type { Reply } from '~/types/forum'

export interface ReplyThread {
  id: string
  root?: Reply
  children: Reply[]
}

export type ReplyOrder = 'oldest' | 'newest' | 'most-replied'

export function groupReplyThreads(replies: Reply[], order: ReplyOrder = 'oldest') {
  const byId = new Map(replies.map((reply) => [reply.id, reply]))
  const threads = new Map<string, ReplyThread>()
  for (const reply of replies) {
    let rootId = reply.threadId
    if (!rootId) {
      // Older API responses still retain their direct parent relationships.
      let current = reply
      const seen = new Set([reply.id])
      while (current.parentId && !seen.has(current.parentId)) {
        rootId = current.parentId
        seen.add(rootId)
        const parent = byId.get(rootId)
        if (!parent) break
        current = parent
      }
      rootId ||= reply.id
    }
    if (!threads.has(rootId)) threads.set(rootId, { id: rootId, root: byId.get(rootId), children: [] })
    if (reply.id !== rootId) threads.get(rootId)!.children.push(reply)
  }
  // The API returns chronological rows. Reverse only roots, keeping conversations intact.
  const grouped = [...threads.values()]
  if (order === 'newest') return grouped.reverse()
  if (order === 'most-replied') grouped.sort((a, b) => b.children.length - a.children.length)
  return grouped
}
