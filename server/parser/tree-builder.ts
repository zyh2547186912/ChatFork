import type { RawMessage, ContentBlock } from './jsonl.js';

export interface TreeNode {
  id: string;
  parentId: string | null;
  children: string[];
  role: string;
  type: string;
  content: string;
  thinking?: string;
  toolUse?: { name: string; input: unknown }[];
  model?: string;
  tokens?: { input: number; output: number };
  timestamp: string;
  isSidechain: boolean;
}

export interface ConversationTree {
  nodes: Record<string, TreeNode>;
  rootIds: string[];
  totalTokens: { input: number; output: number };
  messageCount: number;
}

/** Extract readable text content from message */
function extractContent(message: RawMessage['message']): { content: string; thinking?: string; toolUse?: { name: string; input: unknown }[] } {
  if (!message) return { content: '' };

  if (typeof message.content === 'string') {
    return { content: message.content };
  }

  if (Array.isArray(message.content)) {
    const blocks = message.content as ContentBlock[];
    let text = '';
    let thinking: string | undefined;
    const toolUse: { name: string; input: unknown }[] = [];

    for (const block of blocks) {
      if (block.type === 'text' && block.text) {
        text += block.text;
      } else if (block.type === 'thinking' && block.thinking) {
        thinking = block.thinking;
      } else if (block.type === 'tool_use' && block.name) {
        toolUse.push({ name: block.name, input: block.input });
      } else if (block.type === 'tool_result') {
        // Don't dump raw tool_result into content — it's noise
        // Just note that there was a result
        if (typeof block.content === 'string' && block.content.length > 0) {
          text += block.content.slice(0, 100);
        }
      }
    }

    return { content: text, thinking, toolUse: toolUse.length > 0 ? toolUse : undefined };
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
  let totalInput = 0;
  let totalOutput = 0;

  // Collect all kept UUIDs first
  const keptUuids = new Set<string>();
  for (const msg of messages) {
    if (msg.uuid) keptUuids.add(msg.uuid);
  }

  // First pass: create all nodes with resolved parents
  for (const msg of messages) {
    if (!msg.uuid) continue;

    const { content, thinking, toolUse } = extractContent(msg.message);
    const tokens = msg.message?.usage
      ? { input: msg.message.usage.input_tokens, output: msg.message.usage.output_tokens }
      : undefined;

    if (tokens) {
      totalInput += tokens.input;
      totalOutput += tokens.output;
    }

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
    totalTokens: { input: totalInput, output: totalOutput },
    messageCount: Object.keys(nodes).length,
  };
}
