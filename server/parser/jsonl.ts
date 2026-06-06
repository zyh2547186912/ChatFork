import { readFile } from 'node:fs/promises';

export interface RawMessage {
  uuid: string;
  parentUuid: string | null;
  isSidechain: boolean;
  type: string;
  subtype?: string;
  message?: {
    role: string;
    content: string | ContentBlock[];
    model?: string;
    usage?: {
      input_tokens: number;
      output_tokens: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
    };
  };
  timestamp: string;
  sessionId: string;
  cwd?: string;
  gitBranch?: string;
  version?: string;
  promptId?: string;
}

export interface ContentBlock {
  type: string;
  text?: string;
  thinking?: string;
  name?: string;
  input?: unknown;
  content?: unknown;
  is_error?: boolean;
}

const SKIP_TYPES = new Set(['file-history-snapshot', 'progress', 'queue-operation', 'last-prompt']);

/**
 * Parse a JSONL file into an array of raw messages.
 * Also returns a parentMap for ALL messages (including filtered ones)
 * so we can reconnect orphaned nodes.
 */
export async function parseJsonl(filePath: string): Promise<{
  messages: RawMessage[];
  allParents: Map<string, string | null>;
  rawByUuid: Map<string, string>;
}> {
  const content = await readFile(filePath, 'utf-8');
  const lines = content.split('\n').filter(Boolean);
  const messages: RawMessage[] = [];
  const allParents = new Map<string, string | null>();
  const rawByUuid = new Map<string, string>();

  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      if (!obj.uuid) continue;

      // Record parent relationship for ALL nodes (even filtered ones)
      allParents.set(obj.uuid, obj.parentUuid || null);

      // Skip non-conversation entries
      if (SKIP_TYPES.has(obj.type)) continue;

      // Keep the original line so conversion can replay full fidelity
      // (tool_use ids, tool_result content, usage) that TreeNode drops.
      rawByUuid.set(obj.uuid, line);
      messages.push(obj as RawMessage);
    } catch {
      // Skip malformed lines
    }
  }

  return { messages, allParents, rawByUuid };
}
