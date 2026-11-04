import { Command } from 'commander';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { runNativeWrite } from '../lib/native-write.js';

export function createMcpCommand(): Command {
  const cmd = new Command('mcp')
    .description('Run OmniFocus MCP server')
    .option('--database-server <path>', 'Run the database MCP launch script at this path');

  cmd.command('native-write', { hidden: true }).action(async () => {
    try { await runNativeWrite(); } catch (error) { console.error(String(error)); process.exitCode = 1; }
  });

  cmd.action(async (options: { databaseServer?: string }) => {
    const candidates = ['../../omnifocus-sync-mcp-fork/scripts/run.sh', '../../../omnifocus-sync-mcp-fork/scripts/run.sh'].map(p => fileURLToPath(new URL(p, import.meta.url)));
    const launcher = options.databaseServer || process.env.OMNIFOCUS_MCP_LAUNCHER || candidates.find(p => existsSync(p));
    if (!launcher) throw new Error('Unified MCP not found; set OMNIFOCUS_MCP_LAUNCHER to its scripts/run.sh');
    await new Promise<void>((resolve, reject) => {
      const child = spawn('/bin/bash', [launcher], { stdio: 'inherit' });
      child.once('error', reject);
      child.once('exit', (code, signal) => {
        if (code !== 0) process.exitCode = code ?? (signal ? 1 : 0);
        resolve();
      });
    });
  });

  return cmd;
}
