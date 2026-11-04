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
    .option('--parent <idOrName>', 'Get children of specific task')
    .option('--tree', 'Show hierarchical tree structure')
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

        if (options.parent) {
          // Filter to children of specific parent
          const parentTask = await of.getTask(options.parent);
          const children = tasks.filter((t) => t.parentId === parentTask.id);
          outputJson(children);
        } else if (options.tree) {
          // Build recursive tree structure
          const taskMap = new Map(tasks.map((t) => [t.id, t]));
          const buildTree = (task: Task): any => ({
            ...task,
            children: tasks.filter((c) => c.parentId === task.id).map(buildTree),
          });
          const tree = tasks.filter((t) => !t.parentId || !taskMap.has(t.parentId)).map(buildTree);
          outputJson(tree);
        } else {
          outputJson(tasks);
        }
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
    .command('update <idOrNames...>')
    .description('Update task(s). Accepts multiple IDs/names.')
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
    .option('--continue-on-error', 'Continue on error (bulk mode only)')
    .option('--dry-run', 'Preview changes without executing')
    .action(
      withErrorHandling(async (idOrNames, options) => {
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

        // Dry-run mode: preview changes
        if (options.dryRun) {
          const previews = [];
          for (const idOrName of idOrNames) {
            const current = await of.getTask(idOrName);
            previews.push({
              id: current.id,
              name: current.name,
              changes: {
                ...(options.name && { name: { from: current.name, to: options.name } }),
                ...(options.note !== undefined && {
                  note: { from: current.note, to: options.note },
                }),
                ...(options.project && { project: { from: current.project, to: options.project } }),
                ...(options.parent !== undefined && {
                  parent: { from: current.parentId, to: options.parent || null },
                }),
                ...(options.tag && { tags: { from: current.tags, to: options.tag } }),
                ...(options.due !== undefined && {
                  due: { from: current.due, to: options.due ? parseDateTime(options.due) : null },
                }),
                ...(options.defer !== undefined && {
                  defer: {
                    from: current.defer,
                    to: options.defer ? parseDateTime(options.defer) : null,
                  },
                }),
                ...(options.flag && { flagged: { from: current.flagged, to: true } }),
                ...(options.unflag && { flagged: { from: current.flagged, to: false } }),
                ...(options.complete && { completed: { from: current.completed, to: true } }),
                ...(options.incomplete && { completed: { from: current.completed, to: false } }),
                ...(options.estimate !== undefined && {
                  estimatedMinutes: { from: current.estimatedMinutes, to: options.estimate },
                }),
              },
            });
          }
          outputJson({ dryRun: true, previews });
          return;
        }

        if (idOrNames.length === 1) {
          const task = await of.updateTask(idOrNames[0], updates);
          outputJson(task);
          return;
        }

        // Bulk update
        const continueOnError = options.continueOnError;
        const updated: Task[] = [];
        const failed: Array<{ id: string; error: string }> = [];

        for (const idOrName of idOrNames) {
          try {
            const task = await of.updateTask(idOrName, updates);
            updated.push(task);
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            process.exitCode = 1;
            failed.push({ id: idOrName, error: msg });
            if (!continueOnError) break;
          }
        }

        outputJson({
          updated,
          failed,
          skipped: idOrNames.slice(updated.length + failed.length),
          summary: { total: idOrNames.length, updated: updated.length, failed: failed.length },
        });
      })
    );

  command
    .command('delete <idOrNames...>')
    .alias('rm')
    .description('Delete task(s). Accepts multiple IDs/names. Default: --continue-on-error.')
    .option('--no-continue-on-error', 'Stop on first error (fail-fast)')
    .option('-r, --recursive', 'Delete task and all its children')
    .action(
      withErrorHandling(async (idOrNames, options) => {
        const of = new OmniFocus();
        const continueOnError = options.continueOnError !== false;
        const collectionFailed: Array<{ id: string; error: string }> = [];

        if (options.recursive) {
          // Recursive delete: collect all descendants first
          const allToDelete = new Set<string>();
          const collectChildren = async (
            idOrName: string,
            collected: Set<string>,
            visiting: Set<string>
          ) => {
            const task = await of.getTask(idOrName);
            if (visiting.has(task.id)) throw new Error(`Cycle in task hierarchy: ${task.id}`);
            if (allToDelete.has(task.id) || collected.has(task.id)) return;
            visiting.add(task.id);
            if (task.children && task.children.length > 0) {
              for (const child of task.children) {
                await collectChildren(child.id, collected, visiting);
              }
            }
            visiting.delete(task.id);
            collected.add(task.id);
          };
          for (let i = 0; i < idOrNames.length; i++) {
            const idOrName = idOrNames[i];
            try {
              const collected = new Set<string>();
              await collectChildren(idOrName, collected, new Set<string>());
              for (const id of collected) allToDelete.add(id);
            } catch (error) {
              const msg = error instanceof Error ? error.message : String(error);
              collectionFailed.push({ id: idOrName, error: msg });
              if (!continueOnError) {
                for (const remaining of idOrNames.slice(i + 1)) {
                  collectionFailed.push({
                    id: remaining,
                    error: 'Not attempted: previous failure with --no-continue-on-error',
                  });
                }
                break;
              }
            }
          }
          if (!continueOnError && collectionFailed.length > 0) {
            for (const id of allToDelete) {
              collectionFailed.push({ id, error: 'Not attempted: recursive collection failed' });
            }
            allToDelete.clear();
          }
          idOrNames = [...allToDelete];
        }
        const totalRequested = idOrNames.length + collectionFailed.length;

        if (idOrNames.length === 1 && collectionFailed.length === 0) {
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
        const deleted: string[] = [];
        const failed = [...collectionFailed];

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
                failed.push({
                  id: r,
                  error: 'Not attempted: previous failure with --no-continue-on-error',
                });
              }
              break;
            }
          }
          // Sleep between deletions to avoid overwhelming OmniFocus
          if (i < idOrNames.length - 1) {
            await new Promise((resolve) => setTimeout(resolve, 500));
          }
        }

        outputJson({
          deleted,
          failed,
          totalRequested,
          totalDeleted: deleted.length,
          totalFailed: failed.length,
        });

        if (failed.length > 0) {
          process.exitCode = 1;
        }
      })
    );

  command
    .command('move <idOrNames...>')
    .description(
      'Move task(s) to parent or project root. Use --to <id> for parent, --to-root for project root.'
    )
    .option('--to <idOrName>', 'Target parent task')
    .option('--to-root', 'Move to project root (remove parent)')
    .option('--continue-on-error', 'Continue on error (bulk mode only)')
    .action(
      withErrorHandling(async (idOrNames, options) => {
        if (!options.to && !options.toRoot) {
          throw new Error('Must specify --to <parent> or --to-root');
        }
        if (options.to && options.toRoot) {
          throw new Error('Cannot specify both --to and --to-root');
        }

        const of = new OmniFocus();
        const updates: UpdateTaskOptions = options.toRoot ? { parent: '' } : { parent: options.to };

        if (idOrNames.length === 1) {
          const task = await of.updateTask(idOrNames[0], updates);
          outputJson(task);
          return;
        }

        const continueOnError = options.continueOnError;
        const updated: Task[] = [];
        const failed: Array<{ id: string; error: string }> = [];

        for (const idOrName of idOrNames) {
          try {
            const task = await of.updateTask(idOrName, updates);
            updated.push(task);
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            process.exitCode = 1;
            failed.push({ id: idOrName, error: msg });
            if (!continueOnError) break;
          }
        }

        outputJson({
          updated,
          failed,
          skipped: idOrNames.slice(updated.length + failed.length),
          summary: { total: idOrNames.length, updated: updated.length, failed: failed.length },
        });
      })
    );

  command
    .command('view <idOrNames...>')
    .description('View task(s) details')
    .action(
      withErrorHandling(async (idOrNames) => {
        const of = new OmniFocus();

        if (idOrNames.length === 1) {
          const task = await of.getTask(idOrNames[0]);
          outputJson(task);
          return;
        }

        const tasks: Task[] = [];
        const failed: Array<{ id: string; error: string }> = [];

        for (const idOrName of idOrNames) {
          try {
            const task = await of.getTask(idOrName);
            tasks.push(task);
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            process.exitCode = 1;
            failed.push({ id: idOrName, error: msg });
          }
        }

        outputJson({ tasks, failed });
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
    .option(
      '--completed-only',
      'Only include completed tasks (default includes completed and dropped)'
    )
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
        const taskMap = new Map(tasks.map((t) => [t.id, t]));
        const rootTasks = tasks.filter((t) => !t.parentId || !taskMap.has(t.parentId));

        const buildTree = (task: Task): any => ({
          id: task.id,
          name: task.name,
          completed: task.completed,
          flagged: task.flagged,
          project: task.project,
          children: tasks.filter((t) => t.parentId === task.id).map(buildTree),
        });

        const tree = rootTasks.map(buildTree);
        outputJson(tree);
      })
    );

  command
    .command('query')
    .description('Query tasks with advanced filters')
    .option('-p, --project <name>', 'Filter by project')
    .option('-t, --tag <name>', 'Filter by tag')
    .option('-f, --flagged', 'Only flagged tasks')
    .option('--completed', 'Include completed tasks')
    .option('--overdue', 'Only overdue tasks (due date passed)')
    .option('--due-before <date>', 'Tasks due before date')
    .option('--due-after <date>', 'Tasks due after date')
    .option('--defer-before <date>', 'Tasks deferred before date')
    .option('--defer-after <date>', 'Tasks deferred after date')
    .option('--parent <idOrName>', 'Children of specific task')
    .option('--no-parent', 'Only top-level tasks (no parent)')
    .action(
      withErrorHandling(async (options) => {
        const of = new OmniFocus();
        const filters: TaskFilters = {
          includeCompleted: options.completed,
          ...(options.flagged && { flagged: true }),
          ...(options.project && { project: options.project }),
          ...(options.tag && { tag: options.tag }),
        };
        let tasks = await of.listTasks(filters);

        // Date filters (client-side)
        if (options.overdue) {
          const now = new Date().toISOString();
          tasks = tasks.filter((t) => t.due && t.due < now && !t.completed);
        }
        if (options.dueBefore) {
          const cutoff = parseDateTime(options.dueBefore);
          tasks = tasks.filter((t) => t.due && t.due < cutoff);
        }
        if (options.dueAfter) {
          const cutoff = parseDateTime(options.dueAfter);
          tasks = tasks.filter((t) => t.due && t.due > cutoff);
        }
        if (options.deferBefore) {
          const cutoff = parseDateTime(options.deferBefore);
          tasks = tasks.filter((t) => t.defer && t.defer < cutoff);
        }
        if (options.deferAfter) {
          const cutoff = parseDateTime(options.deferAfter);
          tasks = tasks.filter((t) => t.defer && t.defer > cutoff);
        }

        // Parent filter
        if (options.parent) {
          const parentTask = await of.getTask(options.parent);
          tasks = tasks.filter((t) => t.parentId === parentTask.id);
        } else if (options.parent === false) {
          tasks = tasks.filter((t) => !t.parentId);
        }

        outputJson(tasks);
      })
    );

  return command;
}
