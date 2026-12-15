<script setup lang="ts">
import DefaultTheme from 'vitepress/theme'
import LangSync from './LangSync.vue'
import CollectionTitle from './CollectionTitle.vue'
import ArticleMeta from './ArticleMeta.vue'

const { Layout } = DefaultTheme
</script>

<template>
  <Layout>
    <template #nav-bar-title-after>
      <CollectionTitle />
    </template>
    <template #doc-before>
      <LangSync />
      <ArticleMeta />
    </template>
  </Layout>
</template>
