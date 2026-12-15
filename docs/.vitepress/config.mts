import { defineConfig } from 'vitepress'
import { withMermaid } from 'vitepress-plugin-mermaid'
import { withWordCountAndReadingTime } from 'vitepress-plugin-word-count'
import { sets, siteTitle } from './sets'

const sidebar = Object.fromEntries(
  sets.map(set => [
    `/${set.name}/`,
    set.groups.map(group => ({
      text: group.text,
      collapsed: false,
      items: group.items.map(([text, path]) => ({
        text,
        link: `/${set.name}/${path}`,
      })),
    })),
  ]),
)

export default withMermaid(defineConfig({
  base: '/',
  title: siteTitle,
  description: '不同语言、框架与工具的核心概念对照',
  lastUpdated: true,

  mermaid: {
    // 插件会按 body 上的 dark class 自动切换明暗主题，这里不锁 theme
  },

  markdown: {
    // 字数统计在渲染期注入 frontmatter（wordCount / readingTime），
    // 标题下方的元信息组件直接读这两个字段。
    config(md) {
      md.render = withWordCountAndReadingTime(md.render)
    },
  },

  vite: {
    // 插件自带的 optimizeDeps 列表漏了 mermaid 本身。
    // dev 下不预构建会加载 mermaid 原始 ESM，其内联的 fastdom 子路径
    // 报 "does not provide an export named 'default'"，导致白屏。
    // 把 mermaid 纳入预构建后，其内联的 fastdom 会被一并转换。
    optimizeDeps: {
      include: ['mermaid'],
    },
  },

  themeConfig: {
    // 标题由 CollectionTitle.vue 按当前集合渲染，这里关掉默认站点标题。
    siteTitle: false,

    // 按路径前缀取侧栏：首页无侧栏，集合页只显示文章结构。
    sidebar,

    outline: {
      level: [2, 3],
      label: '本页目录',
    },

    docFooter: {
      prev: '上一篇',
      next: '下一篇',
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/krissss/tech-compare' },
    ],

    returnToTopLabel: '回到顶部',
    sidebarMenuLabel: '目录',
    darkModeSwitchLabel: '主题',
    lightModeSwitchTitle: '切换到浅色模式',
    darkModeSwitchTitle: '切换到深色模式',
  },
}))
