<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vitepress'
import { sets, siteTitle } from '../sets'

const route = useRoute()
const router = useRouter()
const open = ref(false)
const root = ref<HTMLElement | null>(null)

const current = computed(() =>
  sets.find(set => route.path.startsWith(`/${set.name}/`)),
)
const title = computed(() => current.value?.text ?? siteTitle)

function toggle(event: MouseEvent) {
  event.preventDefault()
  event.stopPropagation()
  open.value = !open.value
}

function go(event: MouseEvent, name: string) {
  event.preventDefault()
  event.stopPropagation()
  open.value = false
  router.go(`/${name}/`)
}

function onDocumentClick(event: MouseEvent) {
  if (root.value && !root.value.contains(event.target as Node)) {
    open.value = false
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    open.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div ref="root" class="collection-title">
    <span class="collection-title-label">{{ title }}</span>
    <button
      class="collection-title-caret"
      type="button"
      aria-label="切换集合"
      :aria-expanded="open"
      aria-haspopup="menu"
      @click="toggle"
    >
      <span aria-hidden="true">▾</span>
    </button>
    <div v-if="open" class="collection-title-menu" role="menu">
      <button
        v-for="set in sets"
        :key="set.name"
        type="button"
        role="menuitem"
        :class="{ active: set.name === current?.name }"
        @click="go($event, set.name)"
      >
        {{ set.text }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.collection-title {
  position: relative;
  display: flex;
  align-items: center;
}

.collection-title-label {
  color: inherit;
}

.collection-title-caret {
  display: grid;
  place-items: center;
  width: 18px;
  height: 22px;
  padding: 0;
  font-size: 12px;
  color: var(--vp-c-text-3);
  background: transparent;
  border: 0;
  cursor: pointer;
}

.collection-title-caret:hover {
  color: var(--vp-c-text-1);
}

.collection-title-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  min-width: 180px;
  padding: 6px;
  background: var(--vp-c-bg-elv);
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  z-index: 20;
}

.collection-title-menu button {
  display: block;
  width: 100%;
  padding: 8px 10px;
  font-size: 13px;
  font-weight: 400;
  text-align: left;
  color: var(--vp-c-text-1);
  background: transparent;
  border: 0;
  border-radius: 6px;
  cursor: pointer;
}

.collection-title-menu button:hover {
  background: var(--vp-c-bg-soft);
}

.collection-title-menu button.active {
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
}
</style>
