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

export interface TokenSummary {
  output: number;
  cacheCreation: number;
  peakContext: number;
  lastContext: number;
}

export interface ConversationTree {
  nodes: Record<string, TreeNode>;
  rootIds: string[];
  tokenSummary: TokenSummary;
  messageCount: number;
}

export interface Project {
  id: string;
  path: string;
  sessionCount: number;
  source?: 'claude' | 'codex';
}

export interface Session {
  id: string;
  file: string;
  size: number;
  lastModified: string;
  threadName?: string;
  source?: 'claude' | 'codex';
  title?: string;
  messageCount?: number;
  cwd?: string;
  forkOf?: { sessionId: string; nodeId: string };
  isFork?: boolean;
}
