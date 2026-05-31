import { Router } from 'express';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';

const router = Router();
const CLAUDE_DIR = join(homedir(), '.claude', 'projects');

/**
 * POST /api/export
 * Body: { projectId, sessionId, nodeIds, includeTools?, includeThinking? }
 *
 * Export a conversation path as clean markdown.
 */
router.post('/', async (req, res) => {
  try {
    const { projectId, sessionId, nodeIds, includeTools = false, includeThinking = false } = req.body;

    if (!projectId || !sessionId || !nodeIds || !Array.isArray(nodeIds)) {
      return res.status(400).json({ error: '缺少参数' });
    }

    const filePath = join(CLAUDE_DIR, projectId, `${sessionId}.jsonl`);
    if (!existsSync(filePath)) {
      return res.status(404).json({ error: '会话文件不存在' });
    }

    // Read and index messages
    const content = await readFile(filePath, 'utf-8');
    const lines = content.split('\n').filter(Boolean);
    const messagesByUuid = new Map<string, any>();

    for (const line of lines) {
      try {
        const obj = JSON.parse(line);
        if (obj.uuid) messagesByUuid.set(obj.uuid, obj);
      } catch {}
    }

    // Build markdown
    const mdParts: string[] = [];
    mdParts.push(`# 对话导出\n`);
    mdParts.push(`- 会话 ID: \`${sessionId}\``);
    mdParts.push(`- 导出时间: ${new Date().toLocaleString('zh-CN')}`);
    mdParts.push(`- 消息数: ${nodeIds.length}\n`);
    mdParts.push('---\n');

    for (const nodeId of nodeIds) {
      const msg = messagesByUuid.get(nodeId);
      if (!msg) continue;

      const role = msg.message?.role || msg.type;
      if (role === 'system') continue; // skip system messages in export

      // Extract content
      let text = '';
      let thinking = '';
      const tools: string[] = [];

      if (msg.message) {
        if (typeof msg.message.content === 'string') {
          text = msg.message.content;
        } else if (Array.isArray(msg.message.content)) {
          for (const block of msg.message.content) {
            if (block.type === 'text' && block.text) {
              text += block.text;
            } else if (block.type === 'thinking' && block.thinking) {
              thinking = block.thinking;
            } else if (block.type === 'tool_use' && block.name) {
              tools.push(block.name);
            }
          }
        }
      }

      // Skip empty messages
      if (!text && !tools.length && !thinking) continue;

      // Format
      const roleLabel = role === 'user' ? '👤 用户' : '🤖 助手';
      const time = msg.timestamp ? new Date(msg.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) : '';

      mdParts.push(`## ${roleLabel} ${time ? `(${time})` : ''}\n`);

      if (includeThinking && thinking) {
        mdParts.push(`<details><summary>💭 思考过程</summary>\n\n${thinking}\n\n</details>\n`);
      }

      if (includeTools && tools.length > 0) {
        mdParts.push(`> 🔧 工具调用: ${tools.join(', ')}\n`);
      }

      if (text) {
        mdParts.push(text + '\n');
      } else if (tools.length > 0 && !includeTools) {
        mdParts.push(`*[调用了 ${tools.length} 个工具: ${tools.join(', ')}]*\n`);
      }

      mdParts.push('');
    }

    const markdown = mdParts.join('\n');

    res.json({ markdown, messageCount: nodeIds.length });
  } catch (err) {
    console.error('Export error:', err);
    res.status(500).json({ error: '导出失败' });
  }
});

export default router;
