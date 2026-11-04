import { describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('database MCP launcher', () => {
  it('passes a script path with spaces and preserves its stdio', () => {
    const dir = mkdtempSync(join(tmpdir(), 'of mcp '));
    try {
      const script = join(dir, 'server script.sh');
      writeFileSync(script, 'read -r line\nprintf "reply:%s\\n" "$line"\n');
      const output = execFileSync(process.execPath, [join(process.cwd(), 'dist/cli.js'), 'mcp', '--database-server', script], { input: 'request\n', encoding: 'utf8' });
      expect(output).toBe('reply:request\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('propagates a missing launcher failure', () => {
    const result = spawnSync(process.execPath, [join(process.cwd(), 'dist/cli.js'), 'mcp', '--database-server', '/not/a/launcher.sh'], { encoding: 'utf8' });
    expect(result.status).not.toBe(0);
  });
});
