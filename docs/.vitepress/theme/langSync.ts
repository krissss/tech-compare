type Lang = 'PHP' | 'Go' | 'Rust'

const STORAGE_KEY = 'laravel-compare-lang'
const LANGS: Lang[] = ['PHP', 'Go', 'Rust']

let current: Lang = 'PHP'

try {
  const saved = localStorage.getItem(STORAGE_KEY) as Lang | null
  if (saved && LANGS.includes(saved)) current = saved
} catch {
  // 隐私模式下读取失败，用默认值
}

export function getLang(): Lang {
  return current
}

function persist(): void {
  try {
    localStorage.setItem(STORAGE_KEY, current)
  } catch {
    // 隐私模式下写入失败不影响使用
  }
}

function syncOne(group: Element): void {
  const labels = group.querySelectorAll<HTMLElement>('.tabs label')
  const inputs = group.querySelectorAll<HTMLInputElement>('.tabs input')
  const blocks = group.querySelector('.blocks')?.children
  if (!blocks || labels.length === 0) return

  let target = -1
  labels.forEach((label, i) => {
    if ((label.dataset.title ?? label.textContent ?? '').trim() === current) target = i
  })

  if (target < 0) {
    const checked = Array.from(inputs).findIndex((el) => el.checked)
    target = checked >= 0 ? checked : 0
  }

  inputs.forEach((input, i) => {
    input.checked = i === target
  })
  Array.from(blocks).forEach((block, i) => {
    block.classList.toggle('active', i === target)
  })
}

export function syncAll(): void {
  document.querySelectorAll('.vp-code-group').forEach(syncOne)
}

export function handleTabClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  const label = target?.closest?.('.vp-code-group .tabs label')
  if (!label) return

  const lang = (label.dataset.title ?? label.textContent ?? '').trim() as Lang
  if (!LANGS.includes(lang) || lang === current) return

  current = lang
  persist()
  syncAll()
}
