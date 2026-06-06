import type { RawMessage, ContentBlock } from './jsonl.js';

export interface NodeTokens {
  input: number;
  output: number;
  cacheCreation: number;
  cacheRead: number;
}

export interface ToolResult {
  text: string;
  isError?: boolean;
}

export interface TreeNode {
  id: string;
  parentId: string | null;
  children: string[];
  role: string;
  type: string;
  content: string;
  thinking?: string;
  toolUse?: { name: string; input: unknown }[];
  toolResults?: ToolResult[];
  images?: number;
  model?: string;
  tokens?: NodeTokens;
  timestamp: string;
  isSidechain: boolean;
}

/**
 * Token usage with prompt caching is NOT a simple sum: each assistant turn's
 * `cache_read` re-counts the entire prior context, so summing per-turn input
 * massively double-counts. Only `output` and `cache_creation` are additive;
 * context size is the per-turn (input + cache_creation + cache_read).
 */
export interface TokenSummary {
  output: number;          // Σ output_tokens (additive)
  cacheCreation: number;   // Σ cache_creation_input_tokens (new cache writes)
  peakContext: number;     // max per-turn (input + cache_creation + cache_read)
  lastContext: number;     // last assistant turn's context size
}

export interface ConversationTree {
  nodes: Record<string, TreeNode>;
  rootIds: string[];
  tokenSummary: TokenSummary;
  messageCount: number;
}

type Usage = NonNullable<NonNullable<RawMessage['message']>['usage']>;

/** Normalize a raw usage object into the 4 token figures we track. */
export function extractTokens(usage: Usage | undefined): NodeTokens | undefined {
  if (!usage) return undefined;
  return {
    input: usage.input_tokens || 0,
    output: usage.output_tokens || 0,
    cacheCreation: usage.cache_creation_input_tokens || 0,
    cacheRead: usage.cache_read_input_tokens || 0,
  };
}

/** Aggregate token figures across all assistant turns in a node set. */
export function computeTokenSummary(nodes: Record<string, TreeNode>): TokenSummary {
  let output = 0;
  let cacheCreation = 0;
  let peakContext = 0;
  let lastContext = 0;
  let lastTs = '';

  for (const node of Object.values(nodes)) {
    const t = node.tokens;
    if (!t) continue;
    output += t.output;
    cacheCreation += t.cacheCreation;
    const ctx = t.input + t.cacheCreation + t.cacheRead;
    if (ctx > peakContext) peakContext = ctx;
    if (node.timestamp >= lastTs) {
      lastTs = node.timestamp;
      lastContext = ctx;
    }
  }

  return { output, cacheCreation, peakContext, lastContext };
}

/** tool_result.content is a string OR an array of blocks; keep all text. */
function flattenToolResult(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((b: any) => (typeof b === 'string' ? b : b?.type === 'text' ? b.text || '' : ''))
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

function countImages(content: unknown): number {
  if (Array.isArray(content)) return content.filter((b: any) => b?.type === 'image').length;
  return 0;
}

export interface ExtractedContent {
  content: string;
  thinking?: string;
  toolUse?: { name: string; input: unknown }[];
  toolResults?: ToolResult[];
  images?: number;
}

/** Extract readable content from a message WITHOUT losing tool output or images. */
export function extractContent(message: RawMessage['message']): ExtractedContent {
  if (!message) return { content: '' };

  if (typeof message.content === 'string') {
    return { content: message.content };
  }

  if (Array.isArray(message.content)) {
    const blocks = message.content as ContentBlock[];
    let text = '';
    let thinking: string | undefined;
    const toolUse: { name: string; input: unknown }[] = [];
    const toolResults: ToolResult[] = [];
    let images = 0;

    for (const block of blocks) {
      if (block.type === 'text' && block.text) {
        text += block.text;
      } else if (block.type === 'thinking' && block.thinking) {
        thinking = (thinking || '') + block.thinking;
      } else if (block.type === 'tool_use' && block.name) {
        toolUse.push({ name: block.name, input: block.input });
      } else if (block.type === 'tool_result') {
        // Keep the FULL tool output (string or array form); don't truncate.
        toolResults.push({ text: flattenToolResult(block.content), isError: block.is_error });
        images += countImages(block.content);
      } else if (block.type === 'image') {
        images += 1;
      }
    }

    return {
      content: text,
      thinking,
      toolUse: toolUse.length > 0 ? toolUse : undefined,
      toolResults: toolResults.length > 0 ? toolResults : undefined,
      images: images > 0 ? images : undefined,
    };
  }

  return { content: '' };
}

/**
 * Resolve the actual parent for a node.
 * If the direct parent was filtered out, walk up the allParents chain
 * until we find a node that exists in our kept set.
 */
function resolveParent(
  parentUuid: string | null,
  keptNodes: Set<string>,
  allParents: Map<string, string | null>
): string | null {
  let current = parentUuid;
  const visited = new Set<string>();

  while (current) {
    if (keptNodes.has(current)) return current;
    if (visited.has(current)) return null; // cycle protection
    visited.add(current);
    current = allParents.get(current) || null;
  }

  return null;
}

/** Build a tree structure from raw JSONL messages */
export function buildTree(messages: RawMessage[], allParents: Map<string, string | null>): ConversationTree {
  const nodes: Record<string, TreeNode> = {};
  const rootIds: string[] = [];

  // Collect all kept UUIDs first
  const keptUuids = new Set<string>();
  for (const msg of messages) {
    if (msg.uuid) keptUuids.add(msg.uuid);
  }

  // First pass: create all nodes with resolved parents
  for (const msg of messages) {
    if (!msg.uuid) continue;

    const { content, thinking, toolUse, toolResults, images } = extractContent(msg.message);
    const tokens = extractTokens(msg.message?.usage);

    // Resolve parent: if direct parent was filtered, walk up to find a kept ancestor
    const resolvedParent = resolveParent(msg.parentUuid, keptUuids, allParents);

    nodes[msg.uuid] = {
      id: msg.uuid,
      parentId: resolvedParent,
      children: [],
      role: msg.message?.role || msg.type,
      type: msg.type,
      content,
      thinking,
      toolUse,
      toolResults,
      images,
      model: msg.message?.model,
      tokens,
      timestamp: msg.timestamp,
      isSidechain: msg.isSidechain || false,
    };
  }

  // Second pass: build parent-child relationships
  for (const node of Object.values(nodes)) {
    if (node.parentId && nodes[node.parentId]) {
      nodes[node.parentId].children.push(node.id);
    } else {
      // No parent or parent not found → this is a root
      rootIds.push(node.id);
    }
  }

  return {
    nodes,
    rootIds,
    tokenSummary: computeTokenSummary(nodes),
    messageCount: Object.keys(nodes).length,
  };
}
