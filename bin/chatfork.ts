#!/usr/bin/env node

import { PORT } from '../server/index.js';

console.log(`\n  chatfork - Conversation Tree Visualizer`);
console.log(`  Server running at http://localhost:${PORT}\n`);

// Open browser
import('open').then(({ default: open }) => {
  open(`http://localhost:${PORT}`);
}).catch(() => {
  // open is optional
});
