import type { ConversationTree } from '../types';

interface Props {
  tree: ConversationTree;
  currentPath: string[];
  onNodeClick: (nodeId: string) => void;
}

export default function TreeMinimap({ tree, currentPath, onNodeClick }: Props) {
  const currentPathSet = new Set(currentPath);

  // Build a flat list with indentation by DFS
  const items: { id: string; depth: number; role: string; preview: string; isOnPath: boolean; isBranch: boolean }[] = [];

  function dfs(nodeId: string, depth: number) {
    const node = tree.nodes[nodeId];
    if (!node) return;

    const preview = node.content
      ? node.content.replace(/\n/g, ' ').slice(0, 30)
      : node.toolUse?.length
        ? `[${node.toolUse[0].name}]`
        : '';

    items.push({
      id: nodeId,
      depth,
      role: node.role,
      preview,
      isOnPath: currentPathSet.has(nodeId),
      isBranch: node.children.length > 1,
    });

    for (const childId of node.children) {
      dfs(childId, depth + 1);
    }
  }

  for (const rootId of tree.rootIds) {
    dfs(rootId, 0);
  }

  return (
    <div className="py-3 px-2">
      <h3 className="text-[11px] text-white/30 px-2 mb-2 font-medium">树结构</h3>
      <div className="space-y-px">
        {items.map(item => (
          <button
            key={item.id}
            onClick={() => onNodeClick(item.id)}
            className={`w-full text-left px-2 py-1 rounded text-[11px] truncate transition-colors ${
              item.isOnPath
                ? 'bg-violet-500/10 text-white/70'
                : 'text-white/30 hover:bg-white/[0.03] hover:text-white/50'
            }`}
            style={{ paddingLeft: `${item.depth * 12 + 8}px` }}
          >
            <span className={
              item.role === 'user' ? 'text-blue-400' :
              item.role === 'assistant' ? 'text-emerald-400' : 'text-gray-400'
            }>
              {item.role === 'user' ? '●' : item.role === 'assistant' ? '●' : '○'}
            </span>
            {item.isBranch && <span className="text-amber-400 mx-1">⑂</span>}
            <span className="ml-1">{item.preview || '...'}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
