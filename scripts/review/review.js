const $ = (id) => document.getElementById(id)
const { branches, commits, current, generated } = JSON.parse($('snapshot').textContent)
const labels = new Map([
  ['codex/edgeone-deployment', 'EdgeOne'],
  ['codex/local-development', '开发'],
])
const format = (value) =>
  new Date(value).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short', hour12: false })
const short = (id) => (id.startsWith('work-') ? '工作区' : id.slice(0, 8))
let activeBranch = branches[0]
let entry, fileIndex, reviewed
function el(tag, text = '', className = '') {
  const node = document.createElement(tag)
  node.textContent = text
  node.className = className
  return node
}
function item(selected, click) {
  const btn = el('button')
  btn.setAttribute('aria-pressed', String(selected))
  btn.onclick = click
  return btn
}
function renderBranches() {
  $('branches').replaceChildren(
    ...branches.map((b) => {
      const btn = item(b === activeBranch, () => {
        activeBranch = b
        $('filter').value = ''
        renderBranches()
        show(b.hashes[0])
      })
      btn.title = b.name + ' · ' + b.head + (b.name === current ? ' · 当前分支' : '')
      btn.append(
        el('strong', labels.get(b.name) || b.name),
        el('code', short(b.head)),
        el(
          'small',
          !b.remote ? '无记录' : b.remote === b.head ? '一致' : '有差异',
          b.remote === b.head ? 'plus' : '',
        ),
      )
      return btn
    }),
  )
  $('sync').textContent = '与本机上次获取的 origin 记录对比'
}
function historyList() {
  const term = $('filter').value.trim().toLowerCase()
  const matches = activeBranch.hashes
    .map((id) => commits[id])
    .filter((c) =>
      [c.title, c.author, c.id, ...c.files.map((f) => f.path)].some((s) => s.toLowerCase().includes(term)),
    )
  $('total').textContent = matches.length
  $('history').replaceChildren(
    ...matches.map((c) => {
      const btn = item(c === entry, () => show(c.id))
      btn.append(el('span', c.title), el('small', short(c.id) + '  ·  ' + format(c.date)))
      return btn
    }),
  )
  if (!matches.length) $('history').append(el('p', '没有匹配的提交'))
  return matches
}
function show(id) {
  entry = commits[id]
  historyList()
  $('title').textContent = entry.title
  $('author').textContent = entry.author
  $('date').textContent = format(entry.date)
  $('copy').hidden = id.startsWith('work-')
  $('copy').textContent = short(id) + '  ⧉'
  $('notice').textContent = id.startsWith('work-')
    ? '仅显示已跟踪文件相对 HEAD 的差异'
    : '审查标记仅保存在此浏览器'
  $('count').textContent = entry.error ? '差异过大' : entry.files.length + ' 个文件'
  const sum = (key) => entry.files.reduce((n, f) => n + f[key], 0)
  $('added').textContent = '+' + sum('add')
  $('deleted').textContent = '−' + sum('del')
  reviewed = new Set()
  try {
    reviewed = new Set(JSON.parse(localStorage.getItem('galweb.review.' + id) || '[]'))
  } catch {
    $('notice').textContent = '当前环境无法保存审查进度'
  }
  $('files').scrollTop = 0
  const term = $('filter').value.trim().toLowerCase()
  selectFile(
    Math.max(
      0,
      entry.files.findIndex((file) => file.path.toLowerCase().includes(term)),
    ),
  )
  const selected = $('files').querySelector('[aria-pressed=true]')
  if (selected) {
    $('files').scrollTop = selected.offsetTop
    $('files').scrollLeft = selected.offsetLeft
  }
}
function renderFiles() {
  $('done').textContent = '已审查 ' + reviewed.size + ' / ' + entry.files.length
  $('progress').max = entry.files.length || 1
  $('progress').value = reviewed.size
  $('files').replaceChildren(
    ...entry.files.map((file, i) => {
      const btn = item(i === fileIndex, () => selectFile(i))
      btn.title = file.path
      const cut = file.path.lastIndexOf('/') + 1
      const label = el('div')
      label.append(el('strong', file.path.slice(cut)), el('small', file.path.slice(0, cut) || '根目录'))
      const status = reviewed.has(file.path) ? '✓' : file.status
      const stats = el('div', '', 'delta')
      stats.append(el('span', '+' + file.add, 'plus'), el('span', '−' + file.del, 'minus'))
      btn.append(
        el('code', status, status === '✓' || status === 'A' ? 'plus' : status === 'D' ? 'minus' : ''),
        label,
        stats,
      )
      return btn
    }),
  )
  const file = entry.files[fileIndex]
  $('mark').disabled = !file
  $('mark').textContent = file && reviewed.has(file.path) ? '✓ 已审查' : '标记已审查'
  $('mark').setAttribute('aria-pressed', String(!!file && reviewed.has(file.path)))
}
function selectFile(index) {
  fileIndex = index
  renderFiles()
  const file = entry.files[index]
  $('path').textContent = file?.path || ''
  const patch = $('patch')
  patch.replaceChildren()
  patch.scrollTop = patch.scrollLeft = 0
  if (!file) {
    patch.textContent = entry.error || '此提交没有文件差异'
    return
  }
  if (!file.patch.startsWith('@@')) {
    patch.textContent = file.patch
    return
  }
  const body = document.createDocumentFragment()
  let oldLine = 0,
    newLine = 0
  for (const line of file.patch.split('\n')) {
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
    if (hunk) {
      oldLine = Number(hunk[1])
      newLine = Number(hunk[2])
      body.append(el('div', line, 'hunk'))
      continue
    }
    if (!line) continue
    const kind = line[0]
    const row = el(
      'div',
      '',
      kind === '+' ? 'row add' : kind === '-' ? 'row del' : kind === ' ' ? 'row context' : 'row',
    )
    row.append(
      el('i', '- '.includes(kind) ? oldLine++ : ''),
      el('i', '+ '.includes(kind) ? newLine++ : ''),
      el('code', line),
    )
    body.append(row)
  }
  patch.append(body)
}
$('mark').onclick = () => {
  const { path } = entry.files[fileIndex]
  if (reviewed.has(path)) reviewed.delete(path)
  else reviewed.add(path)
  try {
    localStorage.setItem('galweb.review.' + entry.id, JSON.stringify([...reviewed]))
  } catch {
    $('notice').textContent = '本次标记仅在当前页面有效'
  }
  renderFiles()
}
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(entry.id)
    $('notice').textContent = '已复制完整提交哈希'
  } catch {
    $('notice').textContent = entry.id
  }
}
$('filter').oninput = () => {
  const [first] = historyList()
  if (first) show(first.id)
}
$('only').onchange = () => $('patch').classList.toggle('compact', $('only').checked)
$('wrap').onchange = () => $('patch').classList.toggle('wrap', $('wrap').checked)
$('time').textContent = '生成于 ' + format(generated)
renderBranches()
show(activeBranch.hashes[0])
