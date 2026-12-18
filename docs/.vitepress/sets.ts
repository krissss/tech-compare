export const siteTitle = '开发技术对照'

// 侧栏菜单文字由 VitePress 以 v-html 渲染，可直接写 <span>。
// 中文主标题 + sidebar-en 英文副标题（另起一行、小字淡色），避免窄栏换行。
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
    name: 'php-java-go-rust',
    text: '语言对照',
    summary: 'PHP、Python、Java、Go、Rust 在同一件事上的写法差异，按常用能力逐篇并排对照。',
    participants: ['PHP', 'Python', 'Java', 'Go', 'Rust'],
    groups: [
      {
        text: '入门<span class="sidebar-en">Getting Started</span>',
        items: [
          ['总览<span class="sidebar-en">Overview</span>', ''],
          ['环境与工具链<span class="sidebar-en">Toolchain</span>', 'getting-started/toolchain'],
          ['程序入口<span class="sidebar-en">Entry Point</span>', 'getting-started/entry-point'],
        ],
      },
      {
        text: '语言基础<span class="sidebar-en">Language Basics</span>',
        items: [
          ['变量与常量<span class="sidebar-en">Variables &amp; Constants</span>', 'language/variables'],
          ['类型系统<span class="sidebar-en">Type System</span>', 'language/types'],
          ['字符串<span class="sidebar-en">Strings</span>', 'language/strings'],
          ['控制流<span class="sidebar-en">Control Flow</span>', 'language/control-flow'],
          ['函数与闭包<span class="sidebar-en">Functions &amp; Closures</span>', 'language/functions'],
          ['集合<span class="sidebar-en">Collections</span>', 'language/collections'],
          ['结构体与类<span class="sidebar-en">Structs &amp; Classes</span>', 'language/structs'],
          ['泛型<span class="sidebar-en">Generics</span>', 'language/generics'],
          ['错误处理<span class="sidebar-en">Error Handling</span>', 'language/error-handling'],
          ['枚举与模式匹配<span class="sidebar-en">Enums &amp; Patterns</span>', 'language/enums'],
        ],
      },
      {
        text: '运行时<span class="sidebar-en">Runtime</span>',
        items: [
          ['并发模型<span class="sidebar-en">Concurrency</span>', 'concurrency/concurrency'],
          ['内存与所有权<span class="sidebar-en">Memory &amp; Ownership</span>', 'concurrency/memory'],
        ],
      },
      {
        text: '工程<span class="sidebar-en">Engineering</span>',
        items: [
          ['模块化<span class="sidebar-en">Modules</span>', 'engineering/modules'],
          ['测试<span class="sidebar-en">Testing</span>', 'engineering/testing'],
          ['Web 与 JSON<span class="sidebar-en">Web &amp; JSON</span>', 'engineering/web-json'],
          ['日期与时间<span class="sidebar-en">Date &amp; Time</span>', 'engineering/date-time'],
          ['文件与 I/O<span class="sidebar-en">Files &amp; I/O</span>', 'engineering/file-io'],
          ['日志<span class="sidebar-en">Logging</span>', 'engineering/logging'],
          ['数据库访问<span class="sidebar-en">Database Access</span>', 'engineering/database'],
          ['HTTP 客户端<span class="sidebar-en">HTTP Client</span>', 'engineering/http-client'],
          ['反射与元编程<span class="sidebar-en">Reflection</span>', 'engineering/reflection'],
          ['命令行应用<span class="sidebar-en">Command Line</span>', 'engineering/command-line'],
          ['构建与部署<span class="sidebar-en">Build &amp; Deploy</span>', 'engineering/build-deploy'],
        ],
      },
    ],
  },
  {
    name: 'laravel-php-go-rust',
    text: 'Laravel 三方对照',
    summary: '同一个框架概念的三种实现，按核心组件逐篇并排对照。',
    participants: ['PHP', 'Go', 'Rust'],
    groups: [
      {
        text: '入门<span class="sidebar-en">Getting Started</span>',
        items: [
          ['总览<span class="sidebar-en">Overview</span>', ''],
          ['目录结构<span class="sidebar-en">Project Structure</span>', 'getting-started/structure'],
          ['配置<span class="sidebar-en">Configuration</span>', 'getting-started/configuration'],
          ['生命周期<span class="sidebar-en">Lifecycle</span>', 'getting-started/lifecycle'],
        ],
      },
      {
        text: '架构概念<span class="sidebar-en">Architecture Concepts</span>',
        items: [
          ['容器<span class="sidebar-en">Container</span>', 'architecture/container'],
          ['服务提供者<span class="sidebar-en">Service Provider</span>', 'architecture/service-provider'],
        ],
      },
      {
        text: '基础<span class="sidebar-en">The Basics</span>',
        items: [
          ['路由<span class="sidebar-en">Routing</span>', 'basics/routing'],
          ['控制器<span class="sidebar-en">Controllers</span>', 'basics/controllers'],
          ['中间件<span class="sidebar-en">Middleware</span>', 'basics/middleware'],
          ['请求<span class="sidebar-en">Requests</span>', 'basics/requests'],
          ['验证<span class="sidebar-en">Validation</span>', 'basics/validation'],
          ['响应<span class="sidebar-en">Responses</span>', 'basics/responses'],
          ['Session', 'basics/session'],
          ['Cookies', 'basics/cookies'],
          ['错误处理<span class="sidebar-en">Error Handling</span>', 'basics/error-handling'],
          ['日志<span class="sidebar-en">Logging</span>', 'basics/logging'],
          ['可观测性<span class="sidebar-en">Observability</span>', 'basics/observability'],
        ],
      },
      {
        text: '数据库<span class="sidebar-en">Database</span>',
        items: [
          ['数据库入门<span class="sidebar-en">Getting Started</span>', 'database/getting-started'],
          ['查询<span class="sidebar-en">Queries</span>', 'database/queries'],
          ['迁移<span class="sidebar-en">Migrations</span>', 'database/migrations'],
          ['模型<span class="sidebar-en">Models</span>', 'database/models'],
          ['Redis', 'database/redis'],
        ],
      },
      {
        text: '前端<span class="sidebar-en">Frontend</span>',
        items: [
          ['Inertia', 'frontend/inertia'],
          ['视图<span class="sidebar-en">Views</span>', 'frontend/views'],
          ['模板<span class="sidebar-en">Templates</span>', 'frontend/templates'],
        ],
      },
      {
        text: '深入<span class="sidebar-en">Digging Deeper</span>',
        items: [
          ['广播<span class="sidebar-en">Broadcasting</span>', 'digging-deeper/broadcasting'],
          ['缓存<span class="sidebar-en">Cache</span>', 'digging-deeper/cache'],
          ['并发<span class="sidebar-en">Concurrency</span>', 'digging-deeper/concurrency'],
          ['命令行<span class="sidebar-en">Console</span>', 'digging-deeper/console'],
          ['事件<span class="sidebar-en">Events</span>', 'digging-deeper/events'],
          ['文件存储<span class="sidebar-en">Filesystem</span>', 'digging-deeper/filesystem'],
          ['HTTP 客户端<span class="sidebar-en">HTTP Client</span>', 'digging-deeper/http-client'],
          ['外部插件开发<span class="sidebar-en">Packages</span>', 'digging-deeper/packages'],
          ['队列<span class="sidebar-en">Queues</span>', 'digging-deeper/queues'],
          ['限流<span class="sidebar-en">Rate Limiting</span>', 'digging-deeper/rate-limiting'],
          ['定时任务<span class="sidebar-en">Scheduling</span>', 'digging-deeper/scheduling'],
          ['工作流<span class="sidebar-en">Workflows</span>', 'digging-deeper/workflows'],
          ['通知<span class="sidebar-en">Notifications</span>', 'digging-deeper/notifications'],
          ['辅助函数与小工具<span class="sidebar-en">Helpers</span>', 'digging-deeper/helpers'],
          ['本地化<span class="sidebar-en">Localization</span>', 'digging-deeper/localization'],
        ],
      },
      {
        text: '安全<span class="sidebar-en">Security</span>',
        items: [
          ['认证<span class="sidebar-en">Authentication</span>', 'security/authentication'],
          ['授权<span class="sidebar-en">Authorization</span>', 'security/authorization'],
          ['安全<span class="sidebar-en">Security</span>', 'security/security'],
          ['社交登录<span class="sidebar-en">Social Login</span>', 'security/social-login'],
        ],
      },
      {
        text: '测试<span class="sidebar-en">Testing</span>',
        items: [
          ['测试<span class="sidebar-en">Testing</span>', 'testing/testing'],
        ],
      },
    ],
  },
  {
    name: 'laravel-webman',
    text: 'Laravel 与 webman 对照',
    summary: '同为 PHP 框架，一边是全栈全家桶，一边是常驻内存最小内核。',
    participants: ['Laravel', 'webman'],
    groups: [
      {
        text: '入门<span class="sidebar-en">Getting Started</span>',
        items: [
          ['总览<span class="sidebar-en">Overview</span>', ''],
          ['安装与目录<span class="sidebar-en">Installation &amp; Structure</span>', 'getting-started/installation'],
          ['配置与生命周期<span class="sidebar-en">Configuration &amp; Lifecycle</span>', 'getting-started/lifecycle'],
        ],
      },
      {
        text: '基础<span class="sidebar-en">The Basics</span>',
        items: [
          ['HTTP 入口<span class="sidebar-en">HTTP Entry</span>', 'basics/http-entry'],
          ['中间件与会话<span class="sidebar-en">Middleware &amp; Session</span>', 'basics/middleware-session'],
          ['共用组件速览<span class="sidebar-en">Shared Components</span>', 'basics/shared-components'],
        ],
      },
      {
        text: '运行时<span class="sidebar-en">Runtime</span>',
        items: [
          ['异步与进程<span class="sidebar-en">Async &amp; Processes</span>', 'runtime/async-process'],
          ['部署<span class="sidebar-en">Deployment</span>', 'runtime/deployment'],
        ],
      },
    ],
  },
]
