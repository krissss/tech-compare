export const siteTitle = '开发技术对照'

export type SidebarLink = [text: string, path: string]
export type SidebarGroup = { text: string; items: SidebarLink[] }
export type CompareSet = {
  name: string
  text: string
  summary: string
  participants: string[]
  groups: SidebarGroup[]
}

// 新增集合：加一项，name 与 docs/ 下的目录名一致。
export const sets: CompareSet[] = [
  {
    name: 'laravel-php-go-rust',
    text: 'Laravel 三方对照',
    summary: '同一个框架概念的三种实现，按核心组件逐篇并排对照。',
    participants: ['PHP', 'Go', 'Rust'],
    groups: [
      {
        text: '入门（Getting Started）',
        items: [
          ['总览（Overview）', ''],
          ['目录结构（Project Structure）', 'getting-started/structure'],
          ['配置（Configuration）', 'getting-started/configuration'],
          ['生命周期（Lifecycle）', 'getting-started/lifecycle'],
        ],
      },
      {
        text: '架构概念（Architecture Concepts）',
        items: [
          ['容器（Container）', 'architecture/container'],
          ['服务提供者（Service Provider）', 'architecture/service-provider'],
        ],
      },
      {
        text: '基础（The Basics）',
        items: [
          ['路由（Routing）', 'basics/routing'],
          ['控制器（Controllers）', 'basics/controllers'],
          ['中间件（Middleware）', 'basics/middleware'],
          ['请求（Requests）', 'basics/requests'],
          ['验证（Validation）', 'basics/validation'],
          ['响应（Responses）', 'basics/responses'],
          ['Session', 'basics/session'],
          ['Cookies', 'basics/cookies'],
          ['错误处理（Error Handling）', 'basics/error-handling'],
          ['日志（Logging）', 'basics/logging'],
          ['可观测性（Observability）', 'basics/observability'],
        ],
      },
      {
        text: '数据库（Database）',
        items: [
          ['数据库入门（Getting Started）', 'database/getting-started'],
          ['查询（Queries）', 'database/queries'],
          ['迁移（Migrations）', 'database/migrations'],
          ['模型（Models）', 'database/models'],
          ['Redis', 'database/redis'],
        ],
      },
      {
        text: '前端（Frontend）',
        items: [
          ['Inertia', 'frontend/inertia'],
          ['视图（Views）', 'frontend/views'],
          ['模板（Templates）', 'frontend/templates'],
        ],
      },
      {
        text: '深入（Digging Deeper）',
        items: [
          ['广播（Broadcasting）', 'digging-deeper/broadcasting'],
          ['缓存（Cache）', 'digging-deeper/cache'],
          ['并发（Concurrency）', 'digging-deeper/concurrency'],
          ['命令行（Console）', 'digging-deeper/console'],
          ['事件（Events）', 'digging-deeper/events'],
          ['文件存储（Filesystem）', 'digging-deeper/filesystem'],
          ['HTTP 客户端（HTTP Client）', 'digging-deeper/http-client'],
          ['外部插件开发（Packages）', 'digging-deeper/packages'],
          ['队列（Queues）', 'digging-deeper/queues'],
          ['限流（Rate Limiting）', 'digging-deeper/rate-limiting'],
          ['定时任务（Scheduling）', 'digging-deeper/scheduling'],
          ['工作流（Workflows）', 'digging-deeper/workflows'],
          ['通知（Notifications）', 'digging-deeper/notifications'],
          ['辅助函数与小工具（Helpers）', 'digging-deeper/helpers'],
          ['本地化（Localization）', 'digging-deeper/localization'],
        ],
      },
      {
        text: '安全（Security）',
        items: [
          ['认证（Authentication）', 'security/authentication'],
          ['授权（Authorization）', 'security/authorization'],
          ['安全（Security）', 'security/security'],
          ['社交登录（Social Login）', 'security/social-login'],
        ],
      },
      {
        text: '测试（Testing）',
        items: [
          ['测试（Testing）', 'testing/testing'],
        ],
      },
    ],
  },
]
