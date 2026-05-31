import { Router } from 'express';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { existsSync } from 'node:fs';

const router = Router();
const CLAUDE_DIR = join(homedir(), '.claude', 'projects');
const FILE_HISTORY_DIR = join(homedir(), '.claude', 'file-history');

interface TrackedFileBackup {
  backupFileName: string | null;
  version: number;
  backupTime: string;
}

interface FileHistorySnapshot {
  type: 'file-history-snapshot';
  messageId: string;
  snapshot: {
    messageId: string;
    trackedFileBackups: Record<string, TrackedFileBackup>;
    timestamp: string;
  };
  isSnapshotUpdate: boolean;
}

/**
 * POST /api/fork-revert
 * Body: { projectId, sessionId, nodeId }
 *
 * Reverts file modifications made after the specified node.
 * Uses file-history-snapshot entries and backup files from ~/.claude/file-history/
 */
router.post('/', async (req, res) => {
  try {
    const { projectId, sessionId, nodeId } = req.body;

    if (!projectId || !sessionId || !nodeId) {
      return res.status(400).json({ error: '缺少参数', reverted: [], errors: [] });
    }

    const filePath = join(CLAUDE_DIR, projectId, `${sessionId}.jsonl`);
    if (!existsSync(filePath)) {
      return res.status(404).json({ error: '会话文件不存在', reverted: [], errors: [] });
    }

    const content = await readFile(filePath, 'utf-8');
    const lines = content.split('\n').filter(Boolean);

    // Find the target node's line index to determine "after fork point"
    // We use line order (not timestamps) because timestamps can be equal
    let forkLineIndex = -1;
    const allSnapshots: { snapshot: FileHistorySnapshot; lineIndex: number }[] = [];

    for (let i = 0; i < lines.length; i++) {
      try {
        const obj = JSON.parse(lines[i]);
        if (obj.uuid === nodeId) {
          forkLineIndex = i;
        }
        if (obj.type === 'file-history-snapshot') {
          allSnapshots.push({ snapshot: obj as FileHistorySnapshot, lineIndex: i });
        }
      } catch {}
    }

    if (forkLineIndex === -1) {
      return res.status(404).json({ error: '目标节点不存在', reverted: [], errors: [] });
    }

    // The user wants to revert to the state BEFORE the fork point node.
    // So we find the last snapshot BEFORE the fork point as baseline,
    // and everything from the fork point onward (inclusive) as "changes to revert".
    let baselineSnapshot: FileHistorySnapshot | null = null;
    const afterForkSnapshots: FileHistorySnapshot[] = [];

    for (const { snapshot: snap, lineIndex } of allSnapshots) {
      if (lineIndex < forkLineIndex) {
        baselineSnapshot = snap;
      } else {
        afterForkSnapshots.push(snap);
      }
    }

    if (afterForkSnapshots.length === 0) {
      return res.json({ reverted: [], errors: ['fork 点之后没有文件修改记录'] });
    }

    // Get the final state: last snapshot's trackedFileBackups
    const finalSnapshot = afterForkSnapshots[afterForkSnapshots.length - 1];
    const finalFiles = finalSnapshot.snapshot.trackedFileBackups;

    // Get baseline state
    const baselineFiles = baselineSnapshot?.snapshot.trackedFileBackups || {};

    // Determine which files were modified after the fork point
    // A file needs revert if:
    // 1. It exists in finalFiles but not in baselineFiles (newly created after fork → delete)
    // 2. It exists in both but version increased (modified after fork → restore from baseline backup)
    const reverted: { path: string; action: string }[] = [];
    const errors: string[] = [];

    // Get the project's cwd from the session (first message usually has it)
    let cwd = '';
    for (const line of lines) {
      try {
        const obj = JSON.parse(line);
        if (obj.cwd) { cwd = obj.cwd; break; }
      } catch {}
    }

    if (!cwd) {
      return res.json({ reverted: [], errors: ['无法确定项目工作目录'] });
    }

    for (const [relativePath, finalBackup] of Object.entries(finalFiles)) {
      const baselineBackup = baselineFiles[relativePath];

      if (!baselineBackup) {
        // File was created after fork point → delete it
        const fullPath = join(cwd, relativePath.replace(/\\/g, '/'));
        try {
          if (existsSync(fullPath)) {
            await unlink(fullPath);
            reverted.push({ path: relativePath, action: 'deleted' });
          }
        } catch (err: any) {
          errors.push(`删除失败: ${relativePath} - ${err.message}`);
        }
      } else if (finalBackup.version > baselineBackup.version) {
        // File was modified after fork → restore from baseline backup
        const backupFileName = baselineBackup.backupFileName;
        if (!backupFileName) {
          // Baseline backup is null → file was newly created at baseline time
          // This means the file didn't exist before the baseline snapshot
          // So to revert, we should delete it
          const fullPath = join(cwd, relativePath.replace(/\\/g, '/'));
          try {
            if (existsSync(fullPath)) {
              await unlink(fullPath);
              reverted.push({ path: relativePath, action: 'deleted' });
            }
          } catch (err: any) {
            errors.push(`删除失败: ${relativePath} - ${err.message}`);
          }
          continue;
        }

        const backupPath = join(FILE_HISTORY_DIR, sessionId, backupFileName);
        const fullPath = join(cwd, relativePath.replace(/\\/g, '/'));

        try {
          if (existsSync(backupPath)) {
            const backupContent = await readFile(backupPath, 'utf-8');
            await writeFile(fullPath, backupContent, 'utf-8');
            reverted.push({ path: relativePath, action: 'restored' });
          } else {
            errors.push(`备份文件不存在: ${relativePath} (${backupFileName})`);
          }
        } catch (err: any) {
          errors.push(`恢复失败: ${relativePath} - ${err.message}`);
        }
      }
    }

    res.json({ reverted, errors });
  } catch (err: any) {
    console.error('Fork-revert error:', err);
    res.status(500).json({ error: '撤销失败', reverted: [], errors: [err.message] });
  }
});

export default router;
