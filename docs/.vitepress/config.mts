import { defineConfig } from 'vitepress'
import { withMermaid } from 'vitepress-plugin-mermaid'

export default withMermaid(defineConfig({
  base: '/',
  title: 'Laravel 三方对照',
  description: 'Laravel PHP / Go / Rust 核心概念对照',
  lastUpdated: true,

  mermaid: {
    // 插件会按 body 上的 dark class 自动切换明暗主题，这里不锁 theme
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
    sidebar: [
      {
        text: '入门（Getting Started）',
        items: [
          { text: '总览（Overview）', link: '/' },
          { text: '目录结构（Project Structure）', link: '/getting-started/structure' },
          { text: '配置（Configuration）', link: '/getting-started/configuration' },
          { text: '生命周期（Lifecycle）', link: '/getting-started/lifecycle' },
        ],
      },
      {
        text: '架构概念（Architecture Concepts）',
        items: [
          { text: '容器（Container）', link: '/architecture/container' },
          { text: '服务提供者（Service Provider）', link: '/architecture/service-provider' },
        ],
      },
      {
        text: '基础（The Basics）',
        items: [
          { text: '路由（Routing）', link: '/basics/routing' },
          { text: '控制器（Controllers）', link: '/basics/controllers' },
          { text: '中间件（Middleware）', link: '/basics/middleware' },
          { text: '请求（Requests）', link: '/basics/requests' },
          { text: '验证（Validation）', link: '/basics/validation' },
          { text: '响应（Responses）', link: '/basics/responses' },
          { text: 'Session', link: '/basics/session' },
          { text: 'Cookies', link: '/basics/cookies' },
          { text: '错误处理（Error Handling）', link: '/basics/error-handling' },
          { text: '日志（Logging）', link: '/basics/logging' },
          { text: '可观测性（Observability）', link: '/basics/observability' },
        ],
      },
      {
        text: '数据库（Database）',
        items: [
          { text: '数据库入门（Getting Started）', link: '/database/getting-started' },
          { text: '查询（Queries）', link: '/database/queries' },
          { text: '迁移（Migrations）', link: '/database/migrations' },
          { text: '模型（Models）', link: '/database/models' },
          { text: 'Redis', link: '/database/redis' },
        ],
      },
      {
        text: '前端（Frontend）',
        items: [
          { text: 'Inertia', link: '/frontend/inertia' },
          { text: '视图（Views）', link: '/frontend/views' },
          { text: '模板（Templates）', link: '/frontend/templates' },
        ],
      },
      {
        text: '深入（Digging Deeper）',
        items: [
          { text: '广播（Broadcasting）', link: '/digging-deeper/broadcasting' },
          { text: '缓存（Cache）', link: '/digging-deeper/cache' },
          { text: '并发（Concurrency）', link: '/digging-deeper/concurrency' },
          { text: '命令行（Console）', link: '/digging-deeper/console' },
          { text: '事件（Events）', link: '/digging-deeper/events' },
          { text: '文件存储（Filesystem）', link: '/digging-deeper/filesystem' },
          { text: 'HTTP 客户端（HTTP Client）', link: '/digging-deeper/http-client' },
          { text: '外部插件开发（Packages）', link: '/digging-deeper/packages' },
          { text: '队列（Queues）', link: '/digging-deeper/queues' },
          { text: '限流（Rate Limiting）', link: '/digging-deeper/rate-limiting' },
          { text: '定时任务（Scheduling）', link: '/digging-deeper/scheduling' },
          { text: '工作流（Workflows）', link: '/digging-deeper/workflows' },
          { text: '通知（Notifications）', link: '/digging-deeper/notifications' },
          { text: '辅助函数与小工具（Helpers）', link: '/digging-deeper/helpers' },
          { text: '本地化（Localization）', link: '/digging-deeper/localization' },
        ],
      },
      {
        text: '安全（Security）',
        items: [
          { text: '认证（Authentication）', link: '/security/authentication' },
          { text: '授权（Authorization）', link: '/security/authorization' },
          { text: '安全（Security）', link: '/security/security' },
          { text: '社交登录（Social Login）', link: '/security/social-login' },
        ],
      },
      {
        text: '测试（Testing）',
        items: [
          { text: '测试（Testing）', link: '/testing/testing' },
        ],
      },
    ],

    outline: {
      level: [2, 3],
      label: '本页目录',
    },

    docFooter: {
      prev: '上一篇',
      next: '下一篇',
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/krissss/laravel-compare' },
    ],

    returnToTopLabel: '回到顶部',
    sidebarMenuLabel: '目录',
    darkModeSwitchLabel: '主题',
    lightModeSwitchTitle: '切换到浅色模式',
    darkModeSwitchTitle: '切换到深色模式',
  },
}))
