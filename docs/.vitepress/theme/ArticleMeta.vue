<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { onContentUpdated, useData, useRoute } from 'vitepress'

const { page, frontmatter } = useData()
const route = useRoute()
const root = ref<HTMLElement | null>(null)

// 首页是集合索引，没有正文，不显示元信息。
const isHome = computed(() => route.path === '/' || route.path === '/index.html')

const wordCount = computed(() => {
  const count = frontmatter.value.wordCount
  return typeof count === 'number' ? count : null
})

const updated = computed(() => {
  const raw = page.value.lastUpdated
  if (!raw) return ''
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
})

// VitePress 没有「标题后」插槽。本组件挂在 doc-before，是 Content 的兄弟节点，
// 且首次挂载时 h1 还没渲染。用 MutationObserver 等 h1 出现后把本节点移到它后面。
// 幂等判断保证重复触发不会来回搬动。
function ensureUnderTitle(): void {
  const el = root.value
  if (isHome.value) return
  const title = document.querySelector<HTMLElement>('.vp-doc h1')
  if (!el || !title || title.nextElementSibling === el) return
  title.insertAdjacentElement('afterend', el)
}

let observer: MutationObserver | null = null

onMounted(() => {
  ensureUnderTitle()
  observer = new MutationObserver(ensureUnderTitle)
  observer.observe(document.body, { childList: true, subtree: true })
})

onContentUpdated(async () => {
  await nextTick()
  ensureUnderTitle()
})

onUnmounted(() => {
  observer?.disconnect()
  observer = null
})
</script>

<template>
  <div v-if="!isHome" ref="root" class="article-meta">
    <span v-if="updated" class="article-meta-item">更新于 {{ updated }}</span>
    <span v-if="wordCount !== null" class="article-meta-item">约 {{ wordCount }} 字</span>
  </div>
</template>
