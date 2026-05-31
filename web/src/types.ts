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
}
