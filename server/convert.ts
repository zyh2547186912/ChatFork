import { randomUUID } from 'node:crypto';

/**
 * Convert a Claude Code JSONL session to Codex rollout format.
 *
 * Claude: { uuid, parentUuid, sessionId, cwd, type, message: { role, content }, timestamp }
 * Codex:  { timestamp, type, payload: { type, ... } }
 *
 * Required Codex event sequence:
 *   session_meta → task_started → message.developer → [turn] → task_complete
 *
 * Turn structure:
 *   turn_context → response_item.message (user, input_text) → event_msg.user_message
 *   → response_item.reasoning → event_msg.agent_message → response_item.message (assistant, output_text)
 *   → response_item.function_call [...] → response_item.function_call_output [...]
 */
export function convertClaudeToCodex(claudeJsonl: string, newSessionId: string): string {
  const lines = claudeJsonl.split('\n').filter(Boolean);
  const output: string[] = [];

  let cwd = '';
  let firstTimestamp = '';

  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      if (obj.cwd && !cwd) { cwd = obj.cwd; }
      if (obj.timestamp && !firstTimestamp) { firstTimestamp = obj.timestamp; }
      if (cwd && firstTimestamp) break;
    } catch {}
  }

  const firstTs = firstTimestamp || new Date().toISOString();
  const firstUnix = Math.floor(new Date(firstTs).getTime() / 1000);

  // 1. session_meta
  output.push(JSON.stringify({
    timestamp: firstTs,
    type: 'session_meta',
    payload: {
      id: newSessionId,
      timestamp: firstTs,
      cwd: cwd || '',
      originator: 'chatfork-convert',
      cli_version: '0.133.0',
      source: 'cli',
      model_provider: 'openai',
      base_instructions: {
        text: 'You are a helpful coding assistant. This session was converted from Claude Code.',
      },
    },
  }));

  // 2. task_started
  const turnId0 = randomUUID();
  output.push(JSON.stringify({
    timestamp: firstTs,
    type: 'event_msg',
    payload: {
      type: 'task_started',
      turn_id: turnId0,
      started_at: firstUnix,
      model_context_window: 200000,
      collaboration_mode_kind: 'default',
    },
  }));

  // 3. developer message (required by Codex parser)
  output.push(JSON.stringify({
    timestamp: firstTs,
    type: 'response_item',
    payload: {
      type: 'message',
      role: 'developer',
      content: [{ type: 'input_text', text: 'You are a helpful coding assistant. This session was converted from Claude Code.' }],
    },
  }));

  let callIdCounter = 0;
  // Map: claude tool_use id → codex call_id
  const callIdMap = new Map<string, string>();

  function makeTurnContext(ts: string, extraCwd?: string) {
    return JSON.stringify({
      timestamp: ts,
      type: 'turn_context',
      payload: {
        turn_id: randomUUID(),
        cwd: extraCwd || cwd || '',
        current_date: ts.slice(0, 10),
        timezone: 'Asia/Shanghai',
        approval_policy: 'never',
        sandbox_policy: { type: 'danger-full-access' },
        permission_profile: { type: 'disabled' },
        model: 'gpt-5',
        personality: 'friendly',
        collaboration_mode: { mode: 'default', settings: {} },
        realtime_active: false,
        effort: 'medium',
        summary: '',
      },
    });
  }

  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      if (!obj.message?.role) continue;

      const role = obj.message.role;
      const ts = obj.timestamp || new Date().toISOString();
      const content = obj.message.content;

      // --- User / Human message ---
      if (role === 'human' || role === 'user') {
        // Check if this is a tool_result message (tool results come as user messages in Claude)
        if (Array.isArray(content) && content.length > 0 && content.every((b: any) => b.type === 'tool_result')) {
          for (const block of content) {
            if (block.type !== 'tool_result') continue;
            const claudeToolId = block.tool_use_id || '';
            const callId = claudeToolId ? callIdMap.get(claudeToolId) : null;
            const resultText = typeof block.content === 'string'
              ? block.content.slice(0, 2000)
              : JSON.stringify(block.content || '').slice(0, 2000);
            output.push(JSON.stringify({
              timestamp: ts,
              type: 'response_item',
              payload: {
                type: 'function_call_output',
                call_id: callId || `cf_${callIdCounter++}`,
                output: resultText,
              },
            }));
          }
          continue;
        }

        // Regular text user message
        const text = flattenContent(content);
        if (!text) continue;

        // turn_context first
        output.push(makeTurnContext(ts, obj.cwd));

        // response_item.message (user, input_text)
        output.push(JSON.stringify({
          timestamp: ts,
          type: 'response_item',
          payload: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_text', text }],
          },
        }));

        // event_msg.user_message
        output.push(JSON.stringify({
          timestamp: ts,
          type: 'event_msg',
          payload: { type: 'user_message', message: text },
        }));

        continue;
      }

      // --- Assistant message ---
      if (role === 'assistant') {
        const blocks = normalizeBlocks(content);

        for (const block of blocks) {
          // Skip Claude thinking: Codex reasoning needs an un-fakeable encrypted_content blob.
          if (block.type === 'text' && block.text) {
            // agent_message + assistant response_item
            output.push(JSON.stringify({
              timestamp: ts,
              type: 'event_msg',
              payload: { type: 'agent_message', message: block.text },
            }));
            output.push(JSON.stringify({
              timestamp: ts,
              type: 'response_item',
              payload: {
                type: 'message',
                role: 'assistant',
                content: [{ type: 'output_text', text: block.text }],
              },
            }));
          } else if (block.type === 'tool_use' && block.name) {
            const callId = `cf_${callIdCounter++}`;
            // Map claude tool_use id to codex call_id for matching tool_results
            if (block.id) callIdMap.set(block.id, callId);
            output.push(JSON.stringify({
              timestamp: ts,
              type: 'response_item',
              payload: {
                type: 'function_call',
                name: block.name,
                arguments: JSON.stringify(block.input || {}),
                call_id: callId,
              },
            }));
          }
        }
      }
    } catch {}
  }

  return output.join('\n') + '\n';
}

/**
 * Convert a Codex rollout JSONL session to Claude Code format.
 */
export function convertCodexToClaude(codexJsonl: string, newSessionId: string): { jsonl: string; cwd: string } {
  const lines = codexJsonl.split('\n').filter(Boolean);
  const output: string[] = [];

  let cwd = '';
  let firstTimestamp = '';

  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      if (obj.type === 'session_meta') {
        cwd = obj.payload.cwd || '';
        firstTimestamp = obj.timestamp || '';
        break;
      }
    } catch {}
  }

  let prevUuid: string | null = null;
  const callMap = new Map<string, string>(); // codex call_id → claude tool_uuid

  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      if (obj.type === 'session_meta') continue;
      if (obj.type === 'turn_context') continue;
      if (obj.type === 'token_count') continue;
      if (obj.type === 'event_msg' && obj.payload?.type === 'task_started') continue;
      if (obj.type === 'event_msg' && obj.payload?.type === 'task_complete') continue;
      if (obj.type === 'event_msg' && obj.payload?.type === 'agent_message') continue;

      const ts = obj.timestamp || new Date().toISOString();

      // User message
      if (obj.type === 'event_msg' && obj.payload?.type === 'user_message') {
        const uuid = randomUUID();
        output.push(JSON.stringify({
          uuid,
          parentUuid: prevUuid,
          sessionId: newSessionId,
          cwd,
          isSidechain: false,
          type: 'message',
          message: { role: 'human', content: obj.payload.message || '' },
          timestamp: ts,
        }));
        prevUuid = uuid;
        continue;
      }

      // Assistant/user message (response_item)
      if (obj.type === 'response_item' && obj.payload?.type === 'message') {
        const role = obj.payload.role;
        if (role === 'developer') continue;

        const uuid = randomUUID();
        const blocks: any[] = [];
        if (Array.isArray(obj.payload.content)) {
          for (const b of obj.payload.content) {
            if (b.type === 'output_text') {
              blocks.push({ type: 'text', text: b.text || '' });
            }
          }
        }

        output.push(JSON.stringify({
          uuid,
          parentUuid: prevUuid,
          sessionId: newSessionId,
          cwd,
          isSidechain: false,
          type: 'message',
          message: {
            role: role === 'user' ? 'human' : role,
            content: blocks.length > 0 ? blocks : '',
          },
          timestamp: ts,
        }));
        prevUuid = uuid;
        continue;
      }

      // Function call → tool_use
      if (obj.type === 'response_item' && obj.payload?.type === 'function_call') {
        const uuid = randomUUID();
        const callId = obj.payload.call_id || '';
        if (callId) callMap.set(callId, uuid);

        let input: unknown = {};
        try { input = JSON.parse(obj.payload.arguments || '{}'); } catch {}

        output.push(JSON.stringify({
          uuid,
          parentUuid: prevUuid,
          sessionId: newSessionId,
          cwd,
          isSidechain: false,
          type: 'message',
          message: {
            role: 'assistant',
            content: [{ type: 'tool_use', name: obj.payload.name || 'unknown', input }],
          },
          timestamp: ts,
        }));
        prevUuid = uuid;
        continue;
      }

      // Function call output → tool_result
      if (obj.type === 'response_item' && obj.payload?.type === 'function_call_output') {
        const uuid = randomUUID();
        const outputText = typeof obj.payload.output === 'string'
          ? obj.payload.output.slice(0, 2000)
          : '';

        output.push(JSON.stringify({
          uuid,
          parentUuid: prevUuid,
          sessionId: newSessionId,
          cwd,
          isSidechain: false,
          type: 'message',
          message: {
            role: 'tool',
            content: [{ type: 'tool_result', content: outputText }],
          },
          timestamp: ts,
        }));
        prevUuid = uuid;
        continue;
      }
    } catch {}
  }

  return { jsonl: output.join('\n') + '\n', cwd };
}

// --- Helpers ---

function flattenContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .filter((b: any) => b.type === 'text' && b.text)
      .map((b: any) => b.text)
      .join('\n');
  }
  return '';
}

function normalizeBlocks(content: unknown): any[] {
  if (typeof content === 'string') return [{ type: 'text', text: content }];
  if (Array.isArray(content)) return content;
  return [];
}
