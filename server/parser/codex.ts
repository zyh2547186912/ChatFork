import { readFile } from 'node:fs/promises';
import type { RawMessage, ContentBlock } from './jsonl.js';

/**
 * Parse a Codex rollout JSONL file into the same RawMessage[] format
 * used by the Claude Code parser, so the tree-builder can handle both.
 *
 * Codex format:
 * - Each line: { timestamp, type, payload }
 * - type: session_meta, event_msg, response_item, turn_context
 * - We care about: response_item (messages), event_msg (user_message)
 */
export async function parseCodexJsonl(filePath: string): Promise<{
  messages: RawMessage[];
  allParents: Map<string, string | null>;
  meta: { id: string; cwd: string; model?: string } | null;
}> {
  const content = await readFile(filePath, 'utf-8');
  const lines = content.split('\n').filter(Boolean);
  const messages: RawMessage[] = [];
  const allParents = new Map<string, string | null>();

  let meta: { id: string; cwd: string; model?: string } | null = null;
  let prevUuid: string | null = null;
  let msgIndex = 0;

  for (const line of lines) {
    try {
      const obj = JSON.parse(line);

      // Extract session metadata
      if (obj.type === 'session_meta') {
        meta = {
          id: obj.payload.id,
          cwd: obj.payload.cwd,
          model: obj.payload.model_provider,
        };
        continue;
      }

      // Convert user_message events
      if (obj.type === 'event_msg' && obj.payload?.type === 'user_message') {
        const uuid = `codex-${meta?.id || 'unknown'}-${msgIndex++}`;
        allParents.set(uuid, prevUuid);

        messages.push({
          uuid,
          parentUuid: prevUuid,
          isSidechain: false,
          type: 'message',
          message: {
            role: 'human',
            content: obj.payload.message || '',
          },
          timestamp: obj.timestamp,
          sessionId: meta?.id || '',
          cwd: meta?.cwd,
        });

        prevUuid = uuid;
        continue;
      }

      // Convert assistant messages
      if (obj.type === 'response_item' && obj.payload?.type === 'message' && obj.payload?.role === 'assistant') {
        const uuid = `codex-${meta?.id || 'unknown'}-${msgIndex++}`;
        allParents.set(uuid, prevUuid);

        // Extract content from Codex format
        const contentBlocks: ContentBlock[] = [];
        if (Array.isArray(obj.payload.content)) {
          for (const block of obj.payload.content) {
            if (block.type === 'output_text' && block.text) {
              contentBlocks.push({ type: 'text', text: block.text });
            }
          }
        }

        messages.push({
          uuid,
          parentUuid: prevUuid,
          isSidechain: false,
          type: 'message',
          message: {
            role: 'assistant',
            content: contentBlocks.length > 0 ? contentBlocks : '',
          },
          timestamp: obj.timestamp,
          sessionId: meta?.id || '',
          cwd: meta?.cwd,
        });

        prevUuid = uuid;
        continue;
      }

      // Convert function calls (tool use)
      if (obj.type === 'response_item' && obj.payload?.type === 'function_call') {
        const uuid = `codex-${meta?.id || 'unknown'}-${msgIndex++}`;
        allParents.set(uuid, prevUuid);

        let args: unknown = {};
        try {
          args = JSON.parse(obj.payload.arguments || '{}');
        } catch {}

        messages.push({
          uuid,
          parentUuid: prevUuid,
          isSidechain: false,
          type: 'message',
          message: {
            role: 'assistant',
            content: [{
              type: 'tool_use',
              name: obj.payload.name || 'unknown_tool',
              input: args,
            }] as ContentBlock[],
          },
          timestamp: obj.timestamp,
          sessionId: meta?.id || '',
          cwd: meta?.cwd,
        });

        prevUuid = uuid;
        continue;
      }

      // Convert function call outputs (tool results)
      if (obj.type === 'response_item' && obj.payload?.type === 'function_call_output') {
        const uuid = `codex-${meta?.id || 'unknown'}-${msgIndex++}`;
        allParents.set(uuid, prevUuid);

        const output = typeof obj.payload.output === 'string'
          ? obj.payload.output.slice(0, 200)
          : '';

        messages.push({
          uuid,
          parentUuid: prevUuid,
          isSidechain: false,
          type: 'message',
          message: {
            role: 'tool',
            content: output,
          },
          timestamp: obj.timestamp,
          sessionId: meta?.id || '',
          cwd: meta?.cwd,
        });

        prevUuid = uuid;
        continue;
      }

    } catch {
      // Skip malformed lines
    }
  }

  return { messages, allParents, meta };
}
