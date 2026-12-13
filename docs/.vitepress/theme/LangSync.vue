<script setup lang="ts">
import { onMounted, onUnmounted, nextTick } from 'vue'
import { onContentUpdated } from 'vitepress'
import { syncAll, handleTabClick } from './langSync'

onContentUpdated(async () => {
  await nextTick()
  syncAll()
})

onMounted(() => {
  document.addEventListener('click', handleTabClick, true)
  syncAll()
})

onUnmounted(() => {
  document.removeEventListener('click', handleTabClick, true)
})
</script>

<template>
  <span class="lang-sync-mount"></span>
</template>
