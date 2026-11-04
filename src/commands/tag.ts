import { Command } from 'commander';
import { outputJson } from '../lib/output.js';
import { withErrorHandling } from '../lib/command-utils.js';
import { OmniFocus } from '../lib/omnifocus.js';
import type { Tag, UpdateTagOptions } from '../types.js';

export function createTagCommand(): Command {
  const command = new Command('tag');
  command.description('Manage and analyze OmniFocus tags');

  command
    .command('list')
    .alias('ls')
    .description('List tags with usage information')
    .option('-u, --unused-days <days>', 'Show tags unused for N days', parseInt)
    .option('-s, --sort <field>', 'Sort by: name, usage, activity (default: name)', 'name')
    .option('-a, --active-only', 'Only count active (incomplete) tasks')
    .action(
      withErrorHandling(async (options) => {
        const of = new OmniFocus();
        const tags = await of.listTags({
          unusedDays: options.unusedDays,
          sortBy: options.sort,
          activeOnly: options.activeOnly,
        });
        outputJson(tags);
      })
    );

  command
    .command('create <name>')
    .description('Create a new tag')
    .option('-p, --parent <name>', 'Create as child of parent tag')
    .option('-s, --status <status>', 'Set status (active, on hold, dropped)')
    .action(
      withErrorHandling(async (name, options) => {
        const of = new OmniFocus();
        const tag = await of.createTag({
          name,
          parent: options.parent,
          status: options.status,
        });
        outputJson(tag);
      })
    );

  command
    .command('view <idOrNames...>')
    .description('View tag(s) details')
    .action(
      withErrorHandling(async (idOrNames) => {
        const of = new OmniFocus();

        if (idOrNames.length === 1) {
          const tag = await of.getTag(idOrNames[0]);
          outputJson(tag);
          return;
        }

        const tags: Tag[] = [];
        const failed: Array<{ id: string; error: string }> = [];

        for (const idOrName of idOrNames) {
          try {
            const tag = await of.getTag(idOrName);
            tags.push(tag);
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            process.exitCode = 1;
            failed.push({ id: idOrName, error: msg });
          }
        }

        outputJson({ tags, failed });
      })
    );

  command
    .command('update <idOrNames...>')
    .description('Update tag(s). Accepts multiple IDs/names.')
    .option('-n, --name <name>', 'Rename tag')
    .option('-s, --status <status>', 'Set status (active, on hold, dropped)')
    .option('--continue-on-error', 'Continue on error (bulk mode only)')
    .action(
      withErrorHandling(async (idOrNames, options) => {
        const of = new OmniFocus();
        const updates: UpdateTagOptions = {
          ...(options.name && { name: options.name }),
          ...(options.status && { status: options.status }),
        };

        if (idOrNames.length === 1) {
          const tag = await of.updateTag(idOrNames[0], updates);
          outputJson(tag);
          return;
        }

        // Bulk update
        const continueOnError = options.continueOnError;
        const updated: Tag[] = [];
        const failed: Array<{ id: string; error: string }> = [];

        for (const idOrName of idOrNames) {
          try {
            const tag = await of.updateTag(idOrName, updates);
            updated.push(tag);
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
    .description('Delete tag(s). Accepts multiple IDs/names. Default: --continue-on-error.')
    .option('--no-continue-on-error', 'Stop on first error (fail-fast)')
    .action(
      withErrorHandling(async (idOrNames, options) => {
        const of = new OmniFocus();

        if (idOrNames.length === 1) {
          await of.deleteTag(idOrNames[0]);
          outputJson({ message: 'Tag deleted successfully' });
          return;
        }

        const continueOnError = options.continueOnError !== false;
        const deleted: string[] = [];
        const failed: Array<{ id: string; error: string }> = [];

        for (const idOrName of idOrNames) {
          try {
            await of.deleteTag(idOrName);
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
      })
    );

  command
    .command('stats')
    .description('Show tag usage statistics')
    .action(
      withErrorHandling(async () => {
        const of = new OmniFocus();
        const stats = await of.getTagStats();
        outputJson(stats);
      })
    );

  return command;
}
