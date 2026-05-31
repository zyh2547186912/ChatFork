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
    usage?: { input_tokens: number; output_tokens: number };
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
}> {
  const content = await readFile(filePath, 'utf-8');
  const lines = content.split('\n').filter(Boolean);
  const messages: RawMessage[] = [];
  const allParents = new Map<string, string | null>();

  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      if (!obj.uuid) continue;

      // Record parent relationship for ALL nodes (even filtered ones)
      allParents.set(obj.uuid, obj.parentUuid || null);

      // Skip non-conversation entries
      if (SKIP_TYPES.has(obj.type)) continue;

      messages.push(obj as RawMessage);
    } catch {
      // Skip malformed lines
    }
  }

  return { messages, allParents };
}
