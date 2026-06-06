# ChatFork

将 Claude Code 和 OpenAI Codex 的对话历史可视化为交互式树结构。支持嵌套 fork 分支、精确 Token 统计、完整消息保留、Git 代码对齐、会话血缘管理等功能。

## 功能

### 对话树可视化
- Git 风格泳道布局：主干占 lane 0，fork 分支独立 lane，工具 sidechain 虚线弱化
- 嵌套 fork 完整呈现：支持 A→B→C 多级 fork 链，所有分支以独立连线展示
- 分支起点显示 fork 来源标签（amber chip `⑂ session-id`）
- 三类边样式区分：trunk（紫色）、fork（琥珀色）、sidechain（灰色虚线）

### Token 统计（精确）
- 四维度统计：input / output / cache_creation / cache_read
- 聚合指标：上下文峰值、输出总量、缓存写入总量、当前上下文大小
- 不再简单累加每轮 input（避免重复计算缓存读取），改用语义正确的聚合方式
- 单条消息详情展示完整四项 token 消耗

### 消息完整保留
- tool_result 完整保留（不再截断为 100 字），支持字符串和数组两种格式
- 图片消息标记计数（不再丢弃为空消息）
- 工具调用折叠展示，可点击展开查看完整内容

### Fork 对话 + Git 代码对齐
- 从任意节点创建新分支，生成 `claude --resume <id>` 命令
- 不再自动执行 git 操作，改为提供可复制的 git 命令：
  ```
  git stash push -u -m "wip before chatfork branch"
  git checkout -b chatfork/<id> <commit>
  ```
- 每个有 commit 的节点显示 `git checkout <hash>` 复制按钮
- Commit 沿父链向上回溯：节点本身无 commit 时使用最近祖先的 commit

### 会话管理
- 真实标题：从首条用户消息自动提取，取代裸 UUID 显示
- 消息数统计：列表中直接可见每个会话的消息条数
- Fork 血缘可见：fork 会话嵌套于源会话之下，显示 `⑂ fork of XXXX` 徽标
- 排序：按时间 / 大小 / 消息数
- 筛选：全部 / 仅主线 / 仅 Fork
- 删除：支持删除 Claude Code 会话文件

### 跨平台搜索
- 全文搜索所有 Claude Code 和 Codex 对话内容
- 搜索结果包含上下文片段，点击可直接跳转到对应节点
- 按项目过滤搜索范围

### 双平台支持
- Claude Code：`~/.claude/projects/`，支持 fork 树结构
- OpenAI Codex：`~/.codex/sessions/`，线性会话带标题提取

## 安装

### 方式一：下载 exe（推荐，解压即用）

从 [Releases](https://github.com/zyh2547186912/ChatFork/releases) 下载对应平台的压缩包，解压后直接运行：

```
chatfork/
  chatfork.exe      # Windows 可执行文件（或 Linux 下的 chatfork）
  web/              # 前端静态资源
```

双击 `chatfork.exe`，浏览器自动打开 `http://localhost:3388`。

### 方式二：源码运行（适合开发或 Linux 服务器）

```bash
git clone https://github.com/zyh2547186912/ChatFork.git
cd ChatFork
npm install
cd web && npm install && cd ..
```

## 使用

```bash
# 开发模式（前后端热重载）
npm run dev

# 生产构建
cd web && npm run build && cd ..
npm start

# 构建可执行文件（需要 Node.js 20+）
npm run build:exe
# 输出到 release/ 目录
```

浏览器打开 `http://localhost:3399`（开发模式）或 `http://localhost:3388`（生产模式）。

## 技术栈

- **后端** — Express + TypeScript + chokidar（文件变更监听自动 commit）
- **前端** — React 18 + Vite + Tailwind CSS
- **数据源** — 直接读取本地 JSONL 会话文件，无需额外配置

## 架构

```
server/
  parser/          # JSONL 解析 + 对话树构建
  routes/          # API 路由 (projects, sessions, tree, fork, search, export, convert)
  fork-family.ts   # 嵌套 fork 家族收集（BFS 递归解析多级 fork 链）
  commit-map.ts    # Git commit 映射与祖先回溯
  codex.ts         # Codex 会话索引与元数据提取
  watcher.ts       # 文件变更监听 + 自动 git commit

web/src/
  components/      # React 组件
  utils/layout.ts  # Git-graph 泳道布局算法
  types.ts         # 共享类型定义
```

## License

MIT
