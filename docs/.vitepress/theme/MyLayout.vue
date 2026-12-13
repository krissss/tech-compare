<script setup lang="ts">
import DefaultTheme from 'vitepress/theme'
import LangSync from './LangSync.vue'

const { Layout } = DefaultTheme
</script>

<template>
  <Layout>
    <template #doc-before>
      <LangSync />
    </template>
  </Layout>
</template>
