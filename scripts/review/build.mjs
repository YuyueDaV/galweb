import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('../../', import.meta.url))
const git = (...args) =>
  execFileSync('git', ['--no-optional-locks', '-c', 'core.safecrlf=false', ...args], {
    cwd: root,
    windowsHide: true,
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
  })
const asset = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')
const options = ['--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '--numstat', '-z', '-p']

// NUL-separated stats preserve non-ASCII paths, spaces and tabs. The patch follows
// in the same order. Never inject the path into a shell or parse it from a header.
function changes(...args) {
  const raw = git(...args, ...options, '--')
  if (!raw) return []
  const split = raw.indexOf('\0\0')
  const stats = raw.slice(0, split).split('\0')
  const patches = raw
    .slice(split + 2)
    .split(/^diff --git /m)
    .slice(1)
  if (split < 0 || stats.length !== patches.length) throw new Error('无法匹配文件和差异，请检查 Git 输出。')
  return stats.map((line, i) => {
    const [add, del, ...path] = line.split('\t')
    const patch = patches[i]
    const hunk = patch.search(/^@@ /m)
    const status = /^new file mode /m.test(patch) ? 'A' : /^deleted file mode /m.test(patch) ? 'D' : 'M'
    return {
      path: path.join('\t'),
      status,
      add: Number(add) || 0,
      del: Number(del) || 0,
      patch: add === '-' ? '二进制文件，无法预览。' : hunk < 0 ? patch : patch.slice(hunk),
    }
  })
}

const branches = []
const commits = {}
const refs = new Map(
  git('for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads', 'refs/remotes/origin')
    .trim()
    .split('\n')
    .map((line) => line.split(' ')),
)
const current = git('rev-parse', '--abbrev-ref', 'HEAD').trim()
for (const name of new Set(['main', 'codex/edgeone-deployment', 'codex/local-development', current])) {
  const head = name === 'HEAD' ? git('rev-parse', 'HEAD').trim() : refs.get('refs/heads/' + name)
  if (!head) continue
  const hashes = []
  const fields = git(
    'log',
    '-20',
    '--first-parent',
    '-z',
    '--format=%H%x00%P%x00%an%x00%aI%x00%s',
    head,
  ).split('\0')
  for (let i = 0; i + 4 < fields.length; i += 5) {
    const [id, parents, author, date, title] = fields.slice(i, i + 5)
    hashes.push(id)
    if (commits[id]) continue
    const parent = parents.split(' ')[0]
    const entry = { id, title, author, date, files: [] }
    try {
      entry.files = parent
        ? changes('diff', parent, id)
        : changes('diff-tree', '--root', '--no-commit-id', '-r', id)
    } catch (error) {
      if (error.code !== 'ENOBUFS') throw error
      entry.error = '此提交差异超过 8 MiB，请使用 git show 查看。'
    }
    commits[id] = entry
  }
  branches.push({ name, head, remote: refs.get('refs/remotes/origin/' + name), hashes })
}

const files = changes('diff', 'HEAD')
if (files.length) {
  const id = 'work-' + createHash('sha256').update(JSON.stringify(files)).digest('hex')
  commits[id] = { id, title: '工作区改动', author: current, date: new Date(), files }
  branches.find((b) => b.name === current).hashes.unshift(id)
}
const data = JSON.stringify({ branches, commits, current, generated: new Date() }).replaceAll('<', '\\u003c')
const html = asset('index.html')
  .replace('/*STYLE*/', () => asset('style.css'))
  .replace('/*SCRIPT*/', () => asset('review.js'))
  .replace('<!--DATA-->', () => data)
mkdirSync(join(root, '.data'), { recursive: true })
const output = join(root, '.data', 'commit-review.html')
writeFileSync(output, html)
console.log(output)
