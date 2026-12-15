import { sets, type CompareSet } from '../sets'

const LEGACY_KEY = 'laravel-compare-lang'
const selections = new Map<string, string>()

function currentSet(): CompareSet | undefined {
  if (typeof location === 'undefined') return undefined
  return sets.find(set => location.pathname.startsWith(`/${set.name}/`))
}

function storageKey(set: CompareSet): string {
  return set.name === 'laravel-php-go-rust'
    ? LEGACY_KEY
    : `tech-compare-tab:${set.name}`
}

function currentLabel(set: CompareSet): string {
  const cached = selections.get(set.name)
  if (cached) return cached

  let label = set.participants[0]
  try {
    const saved = localStorage.getItem(storageKey(set))
    if (saved && set.participants.includes(saved)) label = saved
  } catch {
    // 隐私模式下读取失败，用默认值
  }
  selections.set(set.name, label)
  return label
}

function persist(set: CompareSet, label: string): void {
  selections.set(set.name, label)
  try {
    localStorage.setItem(storageKey(set), label)
  } catch {
    // 隐私模式下写入失败不影响使用
  }
}

function syncOne(group: Element, label: string): void {
  const labels = group.querySelectorAll<HTMLElement>('.tabs label')
  const inputs = group.querySelectorAll<HTMLInputElement>('.tabs input')
  const blocks = group.querySelector('.blocks')?.children
  if (!blocks || labels.length === 0) return

  let target = -1
  labels.forEach((el, i) => {
    if ((el.dataset.title ?? el.textContent ?? '').trim() === label) target = i
  })

  if (target < 0) {
    const checked = Array.from(inputs).findIndex(el => el.checked)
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
  const set = currentSet()
  if (!set) return
  const label = currentLabel(set)
  document.querySelectorAll('.vp-code-group').forEach(group => syncOne(group, label))
}

export function handleTabClick(event: MouseEvent): void {
  const target = event.target as HTMLElement | null
  const label = target?.closest?.('.vp-code-group .tabs label')
  if (!label) return

  const set = currentSet()
  if (!set) return

  const name = (label.dataset.title ?? label.textContent ?? '').trim()
  if (!set.participants.includes(name)) return
  if (name === currentLabel(set)) return

  persist(set, name)
  syncAll()
}
