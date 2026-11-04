import { Command } from 'commander';
import { outputJson } from '../lib/output.js';
import { withErrorHandling } from '../lib/command-utils.js';
import { OmniFocus } from '../lib/omnifocus.js';
import { parseDateTime } from '../lib/dates.js';
import type { Task, TaskFilters, UpdateTaskOptions } from '../types.js';

export function createTaskCommand(): Command {
  const command = new Command('task');
  command.description('Manage OmniFocus tasks');

  command
    .command('list')
    .alias('ls')
    .description('List tasks')
    .option('-f, --flagged', 'Show only flagged tasks')
    .option('-p, --project <name>', 'Filter by project')
    .option('-t, --tag <name>', 'Filter by tag')
    .option('-c, --completed', 'Include completed tasks')
    .action(
      withErrorHandling(async (options) => {
        const of = new OmniFocus();
        const filters: TaskFilters = {
          includeCompleted: options.completed,
          ...(options.flagged && { flagged: true }),
          ...(options.project && { project: options.project }),
          ...(options.tag && { tag: options.tag }),
        };
        const tasks = await of.listTasks(filters);
        outputJson(tasks);
      })
    );

  command
    .command('create <name>')
    .description('Create a new task')
    .option('-p, --project <name>', 'Assign to project')
    .option('--parent <idOrName>', 'Nest under parent task')
    .option('--note <text>', 'Add note')
    .option('-t, --tag <tags...>', 'Add tags')
    .option('-d, --due <date>', 'Set due date')
    .option('-D, --defer <date>', 'Set defer date')
    .option('-f, --flagged', 'Flag the task')
    .option('-e, --estimate <minutes>', 'Estimated time in minutes', parseInt)
    .action(
      withErrorHandling(async (name, options) => {
        const of = new OmniFocus();
        const task = await of.createTask({
          name,
          note: options.note,
          project: options.project,
          parent: options.parent,
          tags: options.tag,
          due: options.due ? parseDateTime(options.due) : undefined,
          defer: options.defer ? parseDateTime(options.defer) : undefined,
          flagged: options.flagged,
          estimatedMinutes: options.estimate,
        });
        outputJson(task);
      })
    );

  command
    .command('update <idOrName>')
    .description('Update an existing task')
    .option('-n, --name <name>', 'New name')
    .option('--note <text>', 'New note')
    .option('-p, --project <name>', 'Move to project')
    .option('--parent <idOrName>', 'Set parent task (nest under)')
    .option('--no-parent', 'Remove parent (move to project root)')
    .option('-t, --tag <tags...>', 'Replace tags')
    .option('-d, --due <date>', 'Set due date')
    .option('-D, --defer <date>', 'Set defer date')
    .option('-f, --flag', 'Flag the task')
    .option('-F, --unflag', 'Unflag the task')
    .option('-c, --complete', 'Mark as completed')
    .option('-C, --incomplete', 'Mark as incomplete')
    .option('-e, --estimate <minutes>', 'Estimated time in minutes', parseInt)
    .action(
      withErrorHandling(async (idOrName, options) => {
        const of = new OmniFocus();
        const updates: UpdateTaskOptions = {
          ...(options.name && { name: options.name }),
          ...(options.note !== undefined && { note: options.note }),
          ...(options.project && { project: options.project }),
          ...(options.parent !== undefined && { parent: options.parent || '' }),
          ...(options.tag && { tags: options.tag }),
          ...(options.due !== undefined && {
            due: options.due ? parseDateTime(options.due) : null,
          }),
          ...(options.defer !== undefined && {
            defer: options.defer ? parseDateTime(options.defer) : null,
          }),
          ...(options.flag && { flagged: true }),
          ...(options.unflag && { flagged: false }),
          ...(options.complete && { completed: true }),
          ...(options.incomplete && { completed: false }),
          ...(options.estimate !== undefined && { estimatedMinutes: options.estimate }),
        };
        const task = await of.updateTask(idOrName, updates);
        outputJson(task);
      })
    );

  command
    .command('delete <idOrNames...>')
    .alias('rm')
    .description('Delete task(s). Accepts multiple IDs/names. Default: --continue-on-error.')
    .option('--no-continue-on-error', 'Stop on first error (fail-fast)')
    .action(
      withErrorHandling(async (idOrNames, options) => {
        const of = new OmniFocus();

        if (idOrNames.length === 1) {
          // Single delete preserves backward-compatible output
          const result = await of.deleteTask(idOrNames[0]);
          if (result.success) {
            outputJson({ message: 'Task deleted successfully', id: result.id });
          } else {
            throw new Error(result.error || 'Failed to delete task');
          }
          return;
        }

        // Bulk delete: aggregate, continue on error by default
        const continueOnError = options.continueOnError !== false;
        const deleted: string[] = [];
        const failed: Array<{ id: string; error: string }> = [];

        for (let i = 0; i < idOrNames.length; i++) {
          const idOrName = idOrNames[i];
          const result = await of.deleteTask(idOrName);
          if (result.success && result.id) {
            deleted.push(result.id);
          } else {
            failed.push({ id: idOrName, error: result.error || 'Unknown error' });
            if (!continueOnError) {
              // Stop and report what we have so far plus the remaining queue
              const remaining = idOrNames.slice(i + 1);
              for (const r of remaining) {
                failed.push({ id: r, error: 'Not attempted: previous failure with --no-continue-on-error' });
              }
              break;
            }
          }
          // Sleep between deletions to avoid overwhelming OmniFocus
          if (i < idOrNames.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 500));
          }
        }

        outputJson({
          deleted,
          failed,
          totalRequested: idOrNames.length,
          totalDeleted: deleted.length,
          totalFailed: failed.length,
        });

        if (failed.length > 0) {
          process.exitCode = 1;
        }
      })
    );

  command
    .command('view <idOrName>')
    .description('View task details')
    .action(
      withErrorHandling(async (idOrName) => {
        const of = new OmniFocus();
        const task = await of.getTask(idOrName);
        outputJson(task);
      })
    );

  command
    .command('stats')
    .description('Show task statistics')
    .action(
      withErrorHandling(async () => {
        const of = new OmniFocus();
        const stats = await of.getTaskStats();
        outputJson(stats);
      })
    );

  command
    .command('export')
    .description('Export completed/dropped tasks (JSON only)')
    .option('-p, --project <name>', 'Filter by project')
    .option('-f, --from <date>', 'Export tasks completed/dropped after this date')
    .option('-t, --to <date>', 'Export tasks completed/dropped before this date')
    .option('--include-dropped', 'Include dropped tasks')
    .option('--completed-only', 'Only include completed tasks (default includes completed and dropped)')
    .action(
      withErrorHandling(async (options) => {
        const of = new OmniFocus();
        const result = await of.exportTasks({
          project: options.project,
          from: options.from,
          to: options.to,
          includeDropped: options.includeDropped,
          includeCompleted: options.completedOnly ? true : undefined,
        });
        outputJson(result);
      })
    );

  command
    .command('tree')
    .description('Show task hierarchy (nested structure)')
    .option('-p, --project <name>', 'Filter by project')
    .option('-c, --completed', 'Include completed tasks')
    .action(
      withErrorHandling(async (options) => {
        const of = new OmniFocus();
        const filters: TaskFilters = {
          includeCompleted: options.completed,
          ...(options.project && { project: options.project }),
        };
        const tasks = await of.listTasks(filters);

        // Build tree structure
        const taskMap = new Map(tasks.map(t => [t.id, t]));
        const rootTasks = tasks.filter(t => !t.parentId || !taskMap.has(t.parentId));

        const buildTree = (task: Task): any => ({
          id: task.id,
          name: task.name,
          completed: task.completed,
          flagged: task.flagged,
          project: task.project,
          children: tasks
            .filter(t => t.parentId === task.id)
            .map(buildTree),
        });

        const tree = rootTasks.map(buildTree);
        outputJson(tree);
      })
    );

  return command;
}
