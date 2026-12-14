import { defineConfig } from 'vitepress'

export default defineConfig({
  base: '/',
  title: 'Laravel 三方对照',
  description: 'Laravel PHP / Go / Rust 核心概念对照',
  lastUpdated: true,

  themeConfig: {
    sidebar: [
      {
        text: '基础',
        items: [
          { text: '总览（Overview）', link: '/' },
          { text: '配置（Configuration）', link: '/configuration' },
          { text: '多语言（Translation）', link: '/translation' },
        ],
      },
      {
        text: '请求',
        items: [
          { text: '路由（Routing）', link: '/routing' },
          { text: '请求与响应（Request & Response）', link: '/request-response' },
          { text: '中间件（Middleware）', link: '/middleware' },
          { text: '验证（Validation）', link: '/validation' },
          { text: 'Sessions & Cookies', link: '/session-cookie' },
          { text: '限流（Rate Limiting）', link: '/rate-limiting' },
        ],
      },
      {
        text: '数据',
        items: [
          { text: '模型与查询（Models）', link: '/models' },
          { text: '迁移（Migrations）', link: '/migrations' },
          { text: '缓存（Cache）', link: '/cache' },
          { text: '文件存储（Filesystem）', link: '/filesystem' },
        ],
      },
      {
        text: '用户与安全',
        items: [
          { text: '认证（Authentication）', link: '/authentication' },
          { text: '授权（Authorization）', link: '/authorization' },
          { text: '社交登录（Social Login）', link: '/social-login' },
          { text: '安全（Security）', link: '/security' },
        ],
      },
      {
        text: '页面',
        items: [
          { text: 'Inertia', link: '/inertia' },
          { text: '视图模板（Views）', link: '/views' },
        ],
      },
      {
        text: '后台任务',
        items: [
          { text: '事件（Events）', link: '/events' },
          { text: '队列（Queues）', link: '/queues' },
          { text: '定时任务（Scheduling）', link: '/scheduling' },
          { text: '并发（Concurrency）', link: '/concurrency' },
          { text: '工作流（Workflows）', link: '/workflows' },
          { text: '广播（Broadcasting）', link: '/broadcasting' },
          { text: '通知（Notifications）', link: '/notifications' },
        ],
      },
      {
        text: '扩展',
        items: [
          { text: '服务提供者（Service Provider）', link: '/service-provider' },
          { text: '外部插件开发（Packages）', link: '/packages' },
        ],
      },
      {
        text: '工具与诊断',
        items: [
          { text: '命令行（Console）', link: '/console' },
          { text: '测试（Testing）', link: '/testing' },
          { text: 'HTTP 客户端（HTTP Client）', link: '/http-client' },
          { text: '辅助函数与小工具（Helpers）', link: '/helpers' },
          { text: '错误处理（Error Handling）', link: '/error-handling' },
          { text: '可观测性（Observability）', link: '/observability' },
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
})
