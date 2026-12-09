#!/usr/bin/env node
// Cross-platform dev runner: starts the API and the web app together.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const children = [];
function run(name, cwd, args) {
  const child = spawn(npm, args, { cwd: path.join(root, cwd), stdio: 'inherit', env: process.env });
  child.on('exit', (code) => {
    if (code && code !== 0) console.error(`[${name}] exited with code ${code}`);
  });
  children.push(child);
  return child;
}

function shutdown(signal = 'SIGTERM') {
  for (const child of children) {
    if (child.exitCode == null) {
      try { child.kill(signal); } catch { /* already gone */ }
    }
  }
}

process.on('SIGINT', () => { shutdown('SIGINT'); process.exit(0); });
process.on('SIGTERM', () => { shutdown('SIGTERM'); process.exit(0); });

console.log('Perfor-MAX dev: API http://localhost:8787 · Web http://localhost:5173');
run('server', 'server', ['run', 'dev']);
run('web', 'web', ['run', 'dev']);
