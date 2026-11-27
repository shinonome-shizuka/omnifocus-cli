# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A CLI tool for OmniFocus on macOS that uses JavaScript for Automation (JXA) to interact with OmniFocus via AppleScript. The CLI provides gh-style commands for managing tasks, projects, inbox, perspectives, and search.

## Unified MCP architecture (2026-11-04)

This repository owns native macOS automation. `of mcp` launches the companion `omnifocus-sync-mcp-fork` service; the old `src/mcp/server.ts` and unprefixed MCP tools are removed. Do not reintroduce a second registry.

- `src/commands/mcp.ts`: unified launcher and hidden named-operation bridge.
- `src/lib/native-write.ts`: validates JSON requests, executes automation, and commits real writes using Omni Automation `Database.save()`. `dryRun` does not save. Never use Cocoa / AppleScript `defaultDocument.save()`.
- `src/lib/native-write-scripts.ts`: named native operations and native lifecycle eligibility checks; no arbitrary script endpoint.
- The companion service reads persisted SQLite/WAL snapshots, verifies writes independently, and owns AFK/monitor ledgers and Hooks. Local save does not prove remote sync or reload external direct database edits.
- Standalone CLI queries retain their existing automation behavior; only unified MCP reads use the companion data layer. Native updates may have succeeded before an error: inspect before retry, never fall back to raw database writes.

Build both repositories. Sibling checkout names are detected; otherwise set `OMNIFOCUS_MCP_LAUNCHER` to the fork's `scripts/run.sh` and `OMNIFOCUS_CLI_PATH` to this checkout's `dist/cli.js`. The unified data service requires Node >=22.16.0.

Validate with `bun run build`, `bun run typecheck`, `bun run lint`, `bun run test`, and `bun test`. Tests must not mutate real user tasks; any authorized live verification uses disposable objects and verifies cleanup. Workflow details are in the companion repository's `docs/unified-entry.md` and `docs/afk-hooks-verification.md`.

## Essential Commands

### Development Workflow
```bash
bun install                    # Install dependencies
bun run build                  # Build TypeScript to dist/
bun run dev                    # Watch mode for development
bun link                       # Link binary for local testing (creates `of` command)
```

### Testing the CLI
After `bun link`, use `of` command globally:
```bash
of task list                   # List tasks
of project list                # List projects
of inbox count                 # Get inbox count
```

## Architecture

### Core Integration Layer (src/lib/omnifocus.ts)

The `OmniFocus` class is the central integration point:
- **JXA Execution**: Writes JavaScript to temp files and executes via `osascript -l JavaScript`
- **Omni Automation API**: Uses OmniFocus's Omni Automation JavaScript API (formerly JXA)
- **Helper Functions**: `OMNI_HELPERS` constant contains reusable JXA functions for serialization, finding objects, and tag management
- **Script Wrapping**: `wrapOmniScript()` wraps Omni Automation code in the required Application boilerplate
- **Filter Building**: Dynamic filter generation for tasks and projects via `buildTaskFilters()` and `buildProjectFilters()`

### Command Structure

Commands follow Commander.js patterns:
- Each command module exports a `createXCommand()` function returning a configured Command
- Commands use `executeOmniFocusCommand()` helper that handles spinner, OmniFocus instance, and error handling
- All commands output JSON for machine-readable automation

Files:
- `src/cli.ts` - Main entry point, registers all commands
- `src/commands/task.ts` - Task CRUD operations
- `src/commands/project.ts` - Project CRUD operations
- `src/commands/inbox.ts` - Inbox list/count
- `src/commands/perspective.ts` - Perspective switching and viewing
- `src/commands/search.ts` - Task search
- `src/commands/tag.ts` - Tag management and statistics

### Type Definitions

Core types in `src/types.ts`:
- `Task` - Includes id, name, completed, flagged, project, tags, defer/due dates, estimates
- `Project` - Status (active/on hold/dropped), folder, sequential flag, task counts
- Filter interfaces for tasks and projects
- Create/update option interfaces

### Omni Automation API Types

`src/types/omniautomation.d.ts` provides TypeScript definitions for OmniFocus's JavaScript API objects like Task, Project, Folder, Tag, Perspective.

## Key Patterns

### JXA Script Execution
1. Build JavaScript string with embedded helper functions
2. Use `escapeString()` for all user input to prevent injection
3. Wrap in `wrapOmniScript()` to add Application boilerplate
4. Write to temp file, execute via osascript, clean up temp file
5. Parse JSON output from serialized OmniFocus objects

### Error Handling
Commands use `withErrorHandling()` HOF which:
- Catches errors and outputs JSON error objects to stdout
- Sets `process.exitCode = 1` on failure; never truncates pending stdout with process.exit()
- Error format: `{"error": {"name": "...", "detail": "...", "statusCode": ...}}`
- OmniFocus API errors (like "Task not found") bubble up from JXA execution

### Perspective Tasks
`getPerspectiveTasks()` requires an OmniFocus window to be open because it:
1. Switches window to the specified perspective
2. Traverses the visible content tree
3. Collects Task objects from the tree nodes
4. Uses 60s timeout (longer than default 30s) due to perspective switching delay

## Important Constraints

- **macOS Only**: Uses osascript which is macOS-specific
- **OmniFocus Required**: Must have OmniFocus installed and running
- **Window Requirement**: Perspective viewing requires an OmniFocus window to be open
- **Permissions**: First run requires granting Automation permissions in System Settings
- **ESM Modules**: Uses ES modules (type: "module" in package.json), all imports need .js extensions
- **Never call `process.exit()`**: It terminates the process before async stdout pipe writes drain, truncating piped output at ~512 bytes (issue #20). Set `process.exitCode` instead and let the event loop finish naturally. Commander's built-in exit (for `--help`, `--version`, parse errors) is suppressed via `program.exitOverride()` in `src/cli.ts` for the same reason.
- **Runtime split**: bun is a *dev* dependency (TS execution, build via tsup, test runner). The shipped binary uses `#!/usr/bin/env node` because bun drops queued stdout writes on exit even without a `process.exit()` call (root cause of issue #20). Standalone users need Node >=22.12; the unified MCP data layer requires Node >=22.16. Do not reintroduce a `bun` shebang on `dist/cli.js`.

## Testing Notes

- `bun run test` uses vitest; CI runs `bun test` (bun's native runner). They have different semantics — verify both locally before pushing.
- Bun's native test runner snapshots any `process.exitCode` mutation during a test and uses it as the suite's exit code, even when reverted. Tests that need to assert exit behavior must run the code in a child process.

## Date Handling

- Accept ISO format strings: `YYYY-MM-DD` or full ISO like `2024-01-15T10:00:00`
- Store and output as ISO strings in Task objects
- Client applications can parse and format dates as needed

## Task/Project Identification

Both `findTask()` and `findProject()` JXA helpers accept:
- Primary key ID (e.g., "kXu3B-LZfFH")
- Exact name match

Commands use "idOrName" pattern for flexible lookups.

## Agent skills

### Issue tracker

Issues tracked in GitHub. Use `gh` CLI for all operations. See `docs/agents/issue-tracker.md`.

### Triage labels

Standard triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context repo. Read `CONTEXT.md` and `docs/adr/` at repo root. See `docs/agents/domain.md`.

<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **omnifocus-cli**. Use the GitNexus MCP tools to understand code, assess impact, and navigate safely.

> If any GitNexus tool warns the index is stale, run `npx gitnexus analyze` in terminal first.

## Always Do

- **MUST run impact analysis before editing any symbol.** Before modifying a function, class, or method, run `gitnexus_impact({target: "symbolName", direction: "upstream"})` and report the blast radius (direct callers, affected processes, risk level) to the user.
- **MUST run `gitnexus_detect_changes()` before committing** to verify your changes only affect expected symbols and execution flows.
- **MUST warn the user** if impact analysis returns HIGH or CRITICAL risk before proceeding with edits.
- When exploring unfamiliar code, use `gitnexus_query({query: "concept"})` to find execution flows instead of grepping. It returns process-grouped results ranked by relevance.
- When you need full context on a specific symbol — callers, callees, which execution flows it participates in — use `gitnexus_context({name: "symbolName"})`.

## When Debugging

1. `gitnexus_query({query: "<error or symptom>"})` — find execution flows related to the issue
2. `gitnexus_context({name: "<suspect function>"})` — see all callers, callees, and process participation
3. `READ gitnexus://repo/omnifocus-cli/process/{processName}` — trace the full execution flow step by step
4. For regressions: `gitnexus_detect_changes({scope: "compare", base_ref: "main"})` — see what your branch changed

## When Refactoring

- **Renaming**: MUST use `gitnexus_rename({symbol_name: "old", new_name: "new", dry_run: true})` first. Review the preview — graph edits are safe, text_search edits need manual review. Then run with `dry_run: false`.
- **Extracting/Splitting**: MUST run `gitnexus_context({name: "target"})` to see all incoming/outgoing refs, then `gitnexus_impact({target: "target", direction: "upstream"})` to find all external callers before moving code.
- After any refactor: run `gitnexus_detect_changes({scope: "all"})` to verify only expected files changed.

## Never Do

- NEVER edit a function, class, or method without first running `gitnexus_impact` on it.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis.
- NEVER rename symbols with find-and-replace — use `gitnexus_rename` which understands the call graph.
- NEVER commit changes without running `gitnexus_detect_changes()` to check affected scope.

## Tools Quick Reference

| Tool | When to use | Command |
|------|-------------|---------|
| `query` | Find code by concept | `gitnexus_query({query: "auth validation"})` |
| `context` | 360-degree view of one symbol | `gitnexus_context({name: "validateUser"})` |
| `impact` | Blast radius before editing | `gitnexus_impact({target: "X", direction: "upstream"})` |
| `detect_changes` | Pre-commit scope check | `gitnexus_detect_changes({scope: "staged"})` |
| `rename` | Safe multi-file rename | `gitnexus_rename({symbol_name: "old", new_name: "new", dry_run: true})` |
| `cypher` | Custom graph queries | `gitnexus_cypher({query: "MATCH ..."})` |

## Impact Risk Levels

| Depth | Meaning | Action |
|-------|---------|--------|
| d=1 | WILL BREAK — direct callers/importers | MUST update these |
| d=2 | LIKELY AFFECTED — indirect deps | Should test |
| d=3 | MAY NEED TESTING — transitive | Test if critical path |

## Resources

| Resource | Use for |
|----------|---------|
| `gitnexus://repo/omnifocus-cli/context` | Codebase overview, check index freshness |
| `gitnexus://repo/omnifocus-cli/clusters` | All functional areas |
| `gitnexus://repo/omnifocus-cli/processes` | All execution flows |
| `gitnexus://repo/omnifocus-cli/process/{name}` | Step-by-step execution trace |

## Self-Check Before Finishing

Before completing any code modification task, verify:
1. `gitnexus_impact` was run for all modified symbols
2. No HIGH/CRITICAL risk warnings were ignored
3. `gitnexus_detect_changes()` confirms changes match expected scope
4. All d=1 (WILL BREAK) dependents were updated

## Keeping the Index Fresh

After committing code changes, the GitNexus index becomes stale. Re-run analyze to update it:

```bash
npx gitnexus analyze
```

If the index previously included embeddings, preserve them by adding `--embeddings`:

```bash
npx gitnexus analyze --embeddings
```

To check whether embeddings exist, inspect `.gitnexus/meta.json` — the `stats.embeddings` field shows the count (0 means no embeddings). **Running analyze without `--embeddings` will delete any previously generated embeddings.**

> Claude Code users: A PostToolUse hook handles this automatically after `git commit` and `git merge`.

## CLI

| Task | Read this skill file |
|------|---------------------|
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->

## Bulk command maintenance

See README's extended command section for defaults and output contracts. Preserve successful results when a later bulk item fails; report skipped IDs and set `process.exitCode = 1`. Recursive deletion must not execute an incompletely collected subtree. Failure tests run commands in child processes so Bun exit-code tracking and module mocks cannot contaminate other tests. `bun run test` and `bun test` must both pass.

Local `.agents/` and `.claude/` scaffolding is not shipped. The retired follow-up Hook is not the AFK lifecycle; current workflow behavior belongs to the companion MCP repository.

For planned AFK starts, the native workflow script checks the current Action's own planned date and containing project's root task ID immediately before adding the progress tag. Build both repositories together when changing this contract.

AFK completion-only uses `notify`: release progress and return a completion receipt without HITL. `done` requires explicit acceptance (`humanAction.kind=review`); `needs_human` requires a concrete decision/material/review request. The native bridge validates this before automation. See the companion `docs/hitl-policy.md`; build both repositories together.
