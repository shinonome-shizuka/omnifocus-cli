import { expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';

// A child isolates both Bun's exit-code tracking and cross-file module mocks.
function runCommand(
  kind: string,
  method: string,
  args: string[],
  tasks: Record<string, unknown> = {}
) {
  const script = `
    import { OmniFocus } from './src/lib/omnifocus.ts';
    import { create${kind}Command } from './src/commands/${kind.toLowerCase()}.ts';
    const calls = [];
    const tasks = ${JSON.stringify(tasks)};
    OmniFocus.prototype[${JSON.stringify(method)}] = async function(id) {
      calls.push(id);
      if (id === 'bad') throw new Error('Not found');
      return ${method === 'deleteTask' ? '{success: true, id}' : '[]'};
    };
    ${
      method === 'deleteTask'
        ? `OmniFocus.prototype.getTask = async function(id) {
      if (!tasks[id]) throw new Error('Not found');
      return { id, name: id, children: [], ...tasks[id] };
    };`
        : ''
    }
    await create${kind}Command().parseAsync(['node', 'test', ...${JSON.stringify(args)}]);
    console.error(JSON.stringify(calls));
  `;
  const result = spawnSync('bun', ['--eval', script], {
    cwd: process.cwd(),
    encoding: 'utf8',
    timeout: 10000,
  });
  if (result.error) throw result.error;
  return {
    status: result.status,
    output: JSON.parse(result.stdout),
    calls: JSON.parse(result.stderr.trim()),
  };
}

it.each([
  ['Task', 'updateTask', ['update', 'good', 'bad', '--continue-on-error']],
  ['Task', 'updateTask', ['move', 'good', 'bad', '--to-root', '--continue-on-error']],
  ['Task', 'getTask', ['view', 'good', 'bad']],
  ['Project', 'updateProject', ['update', 'good', 'bad', '--continue-on-error']],
  ['Project', 'getProject', ['view', 'good', 'bad']],
  ['Project', 'addTagToProject', ['tag', 'good', 'bad', 'label', '--continue-on-error']],
  ['Project', 'listProjectTasks', ['clear', 'good', 'bad']],
  ['Project', 'deleteProject', ['delete', 'good', 'bad']],
  ['Tag', 'deleteTag', ['delete', 'good', 'bad']],
  ['Tag', 'updateTag', ['update', 'good', 'bad', '--continue-on-error']],
  ['Tag', 'getTag', ['view', 'good', 'bad']],
  ['Folder', 'getFolder', ['view', 'good', 'bad']],
])('reports partial failures from %s / %s', (kind, method, args) => {
  const result = runCommand(kind as string, method as string, args as string[]);
  expect(result.status).toBe(1);
  expect(result.calls).toEqual(['good', 'bad']);
  expect(result.output.failed).toEqual([{ id: 'bad', error: 'Not found' }]);
});

it('deduplicates recursive roots and deletes children first', () => {
  const result = runCommand('Task', 'deleteTask', ['delete', 'parent', 'child', '--recursive'], {
    parent: { children: [{ id: 'child' }] },
    child: {},
  });
  expect(result.status).toBe(0);
  expect(result.calls).toEqual(['child', 'parent']);
});

it('does not delete a partly collected subtree, but continues independent roots', () => {
  const result = runCommand('Task', 'deleteTask', ['delete', 'parent', 'valid', '--recursive'], {
    parent: { children: [{ id: 'child' }, { id: 'missing' }] },
    child: {},
    valid: {},
  });
  expect(result.status).toBe(1);
  expect(result.calls).toEqual(['valid']);
  expect(result.output.failed[0].id).toBe('parent');
});

it('performs no deletion when recursive fail-fast preflight fails', () => {
  const result = runCommand(
    'Task',
    'deleteTask',
    ['delete', 'valid', 'missing', '--recursive', '--no-continue-on-error'],
    { valid: {} }
  );
  expect(result.status).toBe(1);
  expect(result.calls).toEqual([]);
  expect(result.output.totalDeleted).toBe(0);
});

it('rejects a recursive cycle without deleting anything', () => {
  const result = runCommand('Task', 'deleteTask', ['delete', 'parent', '--recursive'], {
    parent: { children: [{ id: 'child' }] },
    child: { children: [{ id: 'parent' }] },
  });
  expect(result.status).toBe(1);
  expect(result.calls).toEqual([]);
  expect(result.output.failed[0].error).toContain('Cycle');
});

it.each([
  ['Task', 'updateTask', ['update', 'good', 'bad', 'later']],
  ['Project', 'updateProject', ['update', 'good', 'bad', 'later']],
  ['Tag', 'updateTag', ['update', 'good', 'bad', 'later']],
  ['Project', 'deleteProject', ['delete', 'good', 'bad', 'later', '--no-continue-on-error']],
  ['Tag', 'deleteTag', ['delete', 'good', 'bad', 'later', '--no-continue-on-error']],
])('preserves successful results and skipped IDs on fail-fast: %s %s', (kind, method, args) => {
  const result = runCommand(kind as string, method as string, args as string[]);
  expect(result.status).toBe(1);
  expect(result.calls).toEqual(['good', 'bad']);
  expect(result.output.failed).toEqual([{ id: 'bad', error: 'Not found' }]);
  expect(result.output.skipped).toEqual(['later']);
  expect(result.output.updated ?? result.output.deleted).toHaveLength(1);
});
