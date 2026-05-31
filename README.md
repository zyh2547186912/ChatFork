# ChatFork

将 Claude Code 和 OpenAI Codex 的对话历史可视化为交互式树结构。支持对话分支、跨会话搜索、Token 统计等功能。

## 功能

- **对话树可视化** — 以 Git 风格的分支图展示对话结构，清晰看到分支点和侧链
- **Fork 对话** — 从任意节点创建新分支，生成 `claude --resume` 命令继续对话
- **双平台支持** — 同时支持 Claude Code (`~/.claude/projects/`) 和 OpenAI Codex (`~/.codex/sessions/`)
- **跨会话搜索** — 全文搜索所有对话内容
- **Token 统计** — 查看每轮对话的 token 消耗
- **会话管理** — 删除不需要的会话文件
- **Git 自动集成** — 可选的 auto-commit，Fork 时自动 checkout 到对应状态

## 安装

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

# 或者直接启动
npm start
```

浏览器打开 `http://localhost:3399`（开发模式）或 `http://localhost:3388`（生产模式）。

## 技术栈

- **后端** — Express + TypeScript + chokidar
- **前端** — React 18 + Vite + Tailwind CSS
- **数据源** — 直接读取本地 JSONL 会话文件，无需额外配置

## 截图

左侧选择项目和会话，右侧查看对话内容或分支图。支持 Claude Code / Codex 切换。

## License

MIT
