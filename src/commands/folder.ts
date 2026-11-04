import { Command } from 'commander';
import { outputJson } from '../lib/output.js';
import { withErrorHandling } from '../lib/command-utils.js';
import { OmniFocus } from '../lib/omnifocus.js';
import type { Folder, FolderFilters } from '../types.js';

export function createFolderCommand(): Command {
  const command = new Command('folder');
  command.description('View OmniFocus folder hierarchy');

  command
    .command('list')
    .alias('ls')
    .description('List top-level folders with nested children')
    .option('-d, --dropped', 'Include dropped folders')
    .action(
      withErrorHandling(async (options) => {
        const of = new OmniFocus();
        const folders = await of.listFolders({ includeDropped: options.dropped });
        outputJson(folders);
      })
    );

  command
    .command('view <idOrNames...>')
    .description('View folder(s) details and children')
    .option('-d, --dropped', 'Include dropped child folders')
    .action(
      withErrorHandling(async (idOrNames, options) => {
        const of = new OmniFocus();
        const filters: FolderFilters = { includeDropped: options.dropped };

        if (idOrNames.length === 1) {
          const folder = await of.getFolder(idOrNames[0], filters);
          outputJson(folder);
          return;
        }

        const folders: Folder[] = [];
        const failed: Array<{ id: string; error: string }> = [];

        for (const idOrName of idOrNames) {
          try {
            const folder = await of.getFolder(idOrName, filters);
            folders.push(folder);
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            process.exitCode = 1;
            failed.push({ id: idOrName, error: msg });
          }
        }

        outputJson({ folders, failed });
      })
    );

  return command;
}
