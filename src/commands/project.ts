import { Command } from 'commander';
import { outputJson } from '../lib/output.js';
import { withErrorHandling } from '../lib/command-utils.js';
import { OmniFocus } from '../lib/omnifocus.js';
import { parseDateTime } from '../lib/dates.js';
import type { Project, ProjectFilters, UpdateProjectOptions } from '../types.js';

export function createProjectCommand(): Command {
  const command = new Command('project');
  command.description('Manage OmniFocus projects');

  command
    .command('list')
    .alias('ls')
    .description('List projects')
    .option('-f, --folder <name>', 'Filter by folder')
    .option('-s, --status <status>', 'Filter by status (active, on hold, dropped)')
    .option('-d, --dropped', 'Include dropped projects')
    .action(
      withErrorHandling(async (options) => {
        const of = new OmniFocus();
        const filters: ProjectFilters = {
          includeDropped: options.dropped,
          ...(options.folder && { folder: options.folder }),
          ...(options.status && { status: options.status }),
        };
        const projects = await of.listProjects(filters);
        outputJson(projects);
      })
    );

  command
    .command('create <name>')
    .description('Create a new project')
    .option('-f, --folder <name>', 'Assign to folder')
    .option('--note <text>', 'Add note')
    .option('-t, --tag <tags...>', 'Add tags')
    .option('-s, --sequential', 'Make it a sequential project')
    .option('--status <status>', 'Set status (active, on hold, dropped)')
    .action(
      withErrorHandling(async (name, options) => {
        const of = new OmniFocus();
        const project = await of.createProject({
          name,
          note: options.note,
          folder: options.folder,
          tags: options.tag,
          sequential: options.sequential,
          status: options.status,
        });
        outputJson(project);
      })
    );

  command
    .command('update <idOrNames...>')
    .description('Update project(s). Accepts multiple IDs/names.')
    .option('-n, --name <name>', 'Rename project')
    .option('--note <text>', 'New note')
    .option('-f, --folder <name>', 'Move to folder')
    .option('-t, --tag <tags...>', 'Replace tags')
    .option('-s, --sequential', 'Make it sequential')
    .option('-p, --parallel', 'Make it parallel')
    .option('--status <status>', 'Set status (active, on hold, dropped)')
    .option('-d, --due <date>', 'Set due date')
    .option('-D, --defer <date>', 'Set defer date')
    .option('--continue-on-error', 'Continue on error (bulk mode only)')
    .action(
      withErrorHandling(async (idOrNames, options) => {
        const of = new OmniFocus();
        const updates: UpdateProjectOptions = {
          ...(options.name && { name: options.name }),
          ...(options.note !== undefined && { note: options.note }),
          ...(options.folder && { folder: options.folder }),
          ...(options.tag && { tags: options.tag }),
          ...(options.sequential && { sequential: true }),
          ...(options.parallel && { sequential: false }),
          ...(options.status && { status: options.status }),
          ...(options.defer !== undefined && {
            defer: options.defer ? parseDateTime(options.defer) : null,
          }),
          ...(options.due !== undefined && {
            due: options.due ? parseDateTime(options.due) : null,
          }),
        };

        if (idOrNames.length === 1) {
          const project = await of.updateProject(idOrNames[0], updates);
          outputJson(project);
          return;
        }

        // Bulk update
        const continueOnError = options.continueOnError;
        const updated: Project[] = [];
        const failed: Array<{ id: string; error: string }> = [];

        for (const idOrName of idOrNames) {
          try {
            const project = await of.updateProject(idOrName, updates);
            updated.push(project);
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
    .description('Delete project(s). Accepts multiple IDs/names. Default: --continue-on-error.')
    .option('--no-continue-on-error', 'Stop on first error (fail-fast)')
    .action(
      withErrorHandling(async (idOrNames, options) => {
        const of = new OmniFocus();

        if (idOrNames.length === 1) {
          await of.deleteProject(idOrNames[0]);
          outputJson({ message: 'Project deleted successfully' });
          return;
        }

        // Bulk delete
        const continueOnError = options.continueOnError !== false;
        const deleted: string[] = [];
        const failed: Array<{ id: string; error: string }> = [];

        for (const idOrName of idOrNames) {
          try {
            await of.deleteProject(idOrName);
            deleted.push(idOrName);
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            process.exitCode = 1;
            failed.push({ id: idOrName, error: msg });
            if (!continueOnError) break;
          }
        }

        outputJson({
          deleted,
          failed,
          skipped: idOrNames.slice(deleted.length + failed.length),
          summary: { total: idOrNames.length, deleted: deleted.length, failed: failed.length },
        });
        if (failed.length > 0) {
          process.exitCode = 1;
        }
      })
    );

  command
    .command('view <idOrNames...>')
    .description('View project(s) details')
    .action(
      withErrorHandling(async (idOrNames) => {
        const of = new OmniFocus();

        if (idOrNames.length === 1) {
          const project = await of.getProject(idOrNames[0]);
          outputJson(project);
          return;
        }

        const projects: Project[] = [];
        const failed: Array<{ id: string; error: string }> = [];

        for (const idOrName of idOrNames) {
          try {
            const project = await of.getProject(idOrName);
            projects.push(project);
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            process.exitCode = 1;
            failed.push({ id: idOrName, error: msg });
          }
        }

        outputJson({ projects, failed });
      })
    );

  command
    .command('stats')
    .description('Show project statistics')
    .action(
      withErrorHandling(async () => {
        const of = new OmniFocus();
        const stats = await of.getProjectStats();
        outputJson(stats);
      })
    );

  command
    .command('tag <idOrNames...>')
    .description(
      'Add a tag to project(s) (preserves existing tags). Pass tag name as final positional or via --tag-name.'
    )
    .option('--tag-name <name>', 'Tag to add (alternative to positional)')
    .option('--continue-on-error', 'Continue on error (bulk mode only)')
    .action(
      withErrorHandling(async (idOrNames, options) => {
        const of = new OmniFocus();
        // --tag-name wins; otherwise last positional is the tag
        let tag = options.tagName;
        if (!tag) {
          if (idOrNames.length < 2) {
            throw new Error(
              'project tag requires at least one project ID/name and a tag name (use --tag-name or pass the tag as the last positional)'
            );
          }
          tag = idOrNames[idOrNames.length - 1];
          idOrNames = idOrNames.slice(0, -1);
        }

        if (idOrNames.length === 1) {
          const project = await of.addTagToProject(idOrNames[0], tag);
          outputJson(project);
          return;
        }

        const continueOnError = options.continueOnError;
        const updated: Project[] = [];
        const failed: Array<{ id: string; error: string }> = [];

        for (const idOrName of idOrNames) {
          try {
            const project = await of.addTagToProject(idOrName, tag);
            updated.push(project);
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
    .command('clear <idOrNames...>')
    .description('Delete all tasks in project(s) (dry-run by default)')
    .option('--apply', 'Actually delete tasks (default is dry-run)')
    .action(
      withErrorHandling(async (idOrNames, options) => {
        const of = new OmniFocus();

        if (idOrNames.length === 1) {
          if (options.apply) {
            const result = await of.clearProjectTasks(idOrNames[0]);
            outputJson({ message: `Deleted ${result.count} tasks from "${result.project}"` });
          } else {
            const tasks = await of.listProjectTasks(idOrNames[0]);
            outputJson({
              message: `Dry-run: ${tasks.length} tasks would be deleted. Use --apply to execute.`,
              count: tasks.length,
              tasks: tasks.map((t) => ({ id: t.id, name: t.name })),
            });
          }
          return;
        }

        const results: Array<{ project: string; count: number }> = [];
        const failed: Array<{ id: string; error: string }> = [];

        for (const idOrName of idOrNames) {
          try {
            if (options.apply) {
              const result = await of.clearProjectTasks(idOrName);
              results.push({ project: result.project, count: result.count });
            } else {
              const tasks = await of.listProjectTasks(idOrName);
              results.push({ project: idOrName, count: tasks.length });
            }
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            process.exitCode = 1;
            failed.push({ id: idOrName, error: msg });
          }
        }

        if (options.apply) {
          const totalDeleted = results.reduce((sum, r) => sum + r.count, 0);
          outputJson({
            message: `Deleted ${totalDeleted} tasks from ${results.length} projects`,
            results,
            failed,
          });
        } else {
          outputJson({
            message: `Dry-run: ${results.reduce((sum, r) => sum + r.count, 0)} tasks across ${results.length} projects would be deleted. Use --apply to execute.`,
            results,
            failed,
          });
        }
      })
    );

  return command;
}
