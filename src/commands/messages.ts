import { Command } from 'commander';
import { execFile } from 'child_process';
import { readFile, writeFile, access } from 'fs/promises';
import { join } from 'path';
import { outputJson } from '../lib/output.js';
import { withErrorHandling } from '../lib/command-utils.js';
import { OmniFocus } from '../lib/omnifocus.js';

// Apple epoch: 2001-01-01 00:00:00 UTC in nanoseconds
export const APPLE_EPOCH_BASE = new Date('2001-01-01T00:00:00Z').getTime();
export const STATE_FILE = join(process.env.HOME || '', '.of-scan-state.json');

export interface ScanMessage {
  ROWID: number;
  text: string;
  date: number;
  id: string | null;
  is_from_me: number;
}

export interface MatchedMessage {
  rowid: number;
  text: string;
  sender: string;
  date: string;
}

export interface ScanState {
  [rowid: string]: boolean;
}

function execFileAsync(file: string, args: string[]): Promise<{ stdout: string }> {
  return new Promise((resolve, reject) => {
    execFile(file, args, (error, stdout) => {
      if (error) reject(error);
      else resolve({ stdout });
    });
  });
}

export function computeCutoffApple(hours: number): number {
  const now = Date.now();
  const cutoffMs = now - hours * 3600 * 1000;
  return Math.floor((cutoffMs - APPLE_EPOCH_BASE) * 1000000);
}

export function buildSql(cutoffApple: number, limit: number): string {
  return (
    `SELECT m.ROWID, m.text, m.date, h.id, m.is_from_me ` +
    `FROM message m LEFT JOIN handle h ON m.handle_id = h.ROWID ` +
    `WHERE m.text IS NOT NULL AND m.date > ${cutoffApple} ` +
    `ORDER BY m.date DESC LIMIT ${limit}`
  );
}

export function filterMessages(
  messages: ScanMessage[],
  keywords: string[],
  state: ScanState
): MatchedMessage[] {
  const matched: MatchedMessage[] = [];
  for (const msg of messages) {
    if (msg.is_from_me === 1 || msg.is_from_me === '1') continue;
    if (!msg.text) continue;
    if (state[msg.ROWID]) continue;

    const text = msg.text;
    for (const keyword of keywords) {
      if (text.includes(keyword)) {
        const msgDate = new Date(APPLE_EPOCH_BASE + msg.date / 1000000);
        matched.push({
          rowid: msg.ROWID,
          text: text,
          sender: msg.id || 'unknown',
          date: msgDate.toISOString(),
        });
        break;
      }
    }
  }
  return matched;
}

export async function loadState(): Promise<ScanState> {
  try {
    const data = await readFile(STATE_FILE, 'utf-8');
    return JSON.parse(data);
  } catch {
    return {};
  }
}

export async function saveState(state: ScanState): Promise<void> {
  await writeFile(STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
}

export async function scanMessages(
  hours: number,
  keywords: string[],
  limit: number
): Promise<MatchedMessage[]> {
  const cutoffApple = computeCutoffApple(hours);
  const dbPath = join(process.env.HOME || '', 'Library/Messages/chat.db');

  // Check if we can access the database
  try {
    await access(dbPath);
  } catch {
    throw new Error(
      'Cannot access iMessage database. Grant Full Disk Access to the terminal in System Settings > Privacy & Security.'
    );
  }

  const sql = buildSql(cutoffApple, limit);
  const { stdout } = await execFileAsync('/usr/bin/sqlite3', [
    dbPath,
    '-json',
    '-header',
    sql,
  ]);

  if (!stdout.trim()) {
    return [];
  }

  const messages: ScanMessage[] = JSON.parse(stdout);
  const state = await loadState();
  return filterMessages(messages, keywords, state);
}

export function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.substring(0, max) + '...';
}

export function createMessagesCommand(): Command {
  const command = new Command('messages');
  command.description('Scan iMessage and create tasks');

  command
    .command('scan')
    .description('Scan iMessage for keywords and optionally create tasks')
    .option('--hours <n>', 'Scan messages from last n hours', '24')
    .option('--keywords <kw>', 'Comma-separated keywords')
    .option('--limit <n>', 'Max messages to scan', '200')
    .option('--dry-run', 'Only show matches, do not create tasks')
    .option('--create', 'Create tasks in OmniFocus Inbox')
    .action(
      withErrorHandling(async (options) => {
        const hours = parseInt(options.hours, 10);
        const limit = parseInt(options.limit, 10);

        let keywords: string[] = [];
        if (options.keywords) {
          keywords = options.keywords.split(',').map((k: string) => k.trim());
        }

        if (keywords.length === 0) {
          throw new Error('No keywords specified. Use --keywords or configure defaults.');
        }

        const matched = await scanMessages(hours, keywords, limit);

        if (matched.length === 0) {
          outputJson({ message: `No matching messages found in the last ${hours} hours.`, matched: 0 });
          return;
        }

        if (options.dryRun || !options.create) {
          outputJson({
            message: `Dry-run: ${matched.length} message(s) matched. Use --create to create tasks.`,
            matched: matched.length,
            messages: matched.map((m) => ({
              sender: m.sender,
              date: m.date,
              text: truncate(m.text, 120),
            })),
          });
          return;
        }

        // Create tasks
        const of = new OmniFocus();
        const state = await loadState();
        let created = 0;

        for (const item of matched) {
          const taskName = truncate(item.text.replace(/\n/g, ' '), 100);
          const taskNote = `From: ${item.sender}\nDate: ${item.date}\n\n${item.text}`;

          await of.createTask({
            name: taskName,
            note: taskNote,
          });

          state[item.rowid] = true;
          created++;
        }

        await saveState(state);

        outputJson({
          message: `Created ${created} task(s) in Inbox from ${matched.length} matched message(s).`,
          created,
          matched: matched.length,
        });
      })
    );

  return command;
}
