# OmniFocus CLI

[![npm version](https://img.shields.io/npm/v/@stephendolan/omnifocus-cli.svg)](https://www.npmjs.com/package/@stephendolan/omnifocus-cli)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

A command-line interface for OmniFocus on macOS.

## Installation

```bash
bun install -g @stephendolan/omnifocus-cli
```

Requires [Bun](https://bun.sh) and macOS with OmniFocus installed.

## Quick Start

```bash
of inbox count                              # Check inbox
of task list --flagged                      # Flagged tasks
of task create "Buy groceries"              # Quick capture
of task update "Buy groceries" --complete   # Mark done
```

## Commands

### Tasks

```bash
of task list                        # List active tasks
of task list --flagged              # Flagged tasks only
of task list --project "Work"       # Filter by project (accepts ID or name)
of task list --tag "urgent"         # Filter by tag
of task list --completed            # Include completed

of task create "Name" [options]
  --project <name|id>               # Assign to project (accepts ID or name)
  --parent <id|name>                # Nest under parent task
  --tag <tags...>                   # Add tags
  --due <YYYY-MM-DD>                # Set due date
  --defer <YYYY-MM-DD>              # Set defer date
  --flagged                         # Flag the task
  --estimate <minutes>              # Time estimate
  --note <text>                     # Add note

of task update <name|id> [options]
  --complete                        # Mark completed
  --flag / --unflag                 # Toggle flag
  --name <new-name>                 # Rename
  --project/--tag/--due/--defer     # Same as create
  --parent <id|name>                # Nest under parent task
  --no-parent                       # Remove parent (move to project root)

of task view <name|id>              # View details
of task tree                        # Show task hierarchy (nested structure)
of task tree --project "Work"       # Tree filtered by project
of task delete <name|id>            # Delete task
of task delete <id1> <id2> ...      # Delete multiple tasks (default: --continue-on-error)
of task delete <id1> <id2> --no-continue-on-error  # Stop on first error
```

### Bulk Operations

Delete multiple tasks with aggregated results:

```bash
# Delete all tasks in a project
of task list --project "Old Project" --compact | jq -r '.[].id' | xargs of task delete

# Delete with fail-fast
of task delete id1 id2 id3 --no-continue-on-error

# Pipe from search results
of search "deprecated" | jq -r '.[].id' | xargs of task delete
```

Output format for bulk delete:
```json
{
  "deleted": ["id1", "id2"],
  "failed": [{"id": "id3", "error": "Task not found: id3"}],
  "totalRequested": 3,
  "totalDeleted": 2,
  "totalFailed": 1
}
```

Exit code: 0 if all succeed, 1 if any fail.

### Projects

```bash
of project list                     # List active projects
of project list --folder "Work"     # Filter by folder
of project list --status "on hold"  # Filter by status
of project list --dropped           # Include dropped

of project create "Name" [options]
  --folder <name>                   # Assign to folder
  --tag <tags...>                   # Add tags
  --sequential                      # Sequential project
  --note <text>                     # Add note

of project view <name|id>           # View details
of project delete <name|id>         # Delete project
of project update <name|id> --defer 2026-07-06 --due 2026-11-22  # Set dates
```

### Tags

```bash
of tag list                         # All tags with counts
of tag list --unused-days 30        # Stale tags
of tag list --sort usage            # Most used first
of tag list --sort activity         # Most recent first
of tag list --active-only           # Only count incomplete tasks

of tag stats                        # Usage statistics

of tag create "Name"                # Create tag
of tag create "Child" --parent "Parent"  # Nested tag

of tag view <name|path|id>          # View details
of tag update <name> --name "New"   # Rename
of tag update <name> --inactive     # Deactivate
of tag delete <name>                # Delete tag
```

### Inbox

```bash
of inbox list                       # List inbox items
of inbox count                      # Inbox count
of inbox add "Task name"            # Add task to inbox
```

### Perspectives

```bash
of perspective list                 # List all perspectives
of perspective view "Forecast"      # View tasks in perspective
```

### Folders

```bash
of folder list                      # List all folders
of folder list --dropped            # Include dropped
of folder view "Work"               # View folder details
```

### Statistics

```bash
of task stats                       # Task statistics
of project stats                    # Project statistics
of tag stats                        # Tag statistics
```

### Other

```bash
of search "query"                   # Search tasks
```

### MCP Server

Run as an MCP server for AI agent integration:

```bash
of mcp
```

`of mcp` now launches the single MCP server in the companion
`omnifocus-sync-mcp-fork` checkout. The old CLI MCP implementation and its
unprefixed tool names have been removed. Build both projects first. Sibling
checkouts are detected; for another layout, set `OMNIFOCUS_MCP_LAUNCHER` or use:

```bash
of mcp --database-server /path/to/omnifocus-sync-mcp-fork/scripts/run.sh
```

MCP reads use the persisted local SQLite/WAL snapshot (Node >=22.16), or explicit
remote transaction data. MCP writes call this CLI's private named-operation
bridge, which owns application automation and commits with Omni Automation
`Database.save()`. The server independently reads back persisted effects and
reports verification status; this does not prove remote sync or reload externally
written data. Cocoa / AppleScript document saving is not used. The MCP server can locate the CLI with
`OMNIFOCUS_CLI_PATH=/path/to/omnifocus-cli/dist/cli.js`.
Standalone CLI task/project commands remain available with their existing behavior.

Ordinary MCP write responses distinguish `verified`, `pending-database`, and
`acknowledged-unverified`. AFK and monitor transitions additionally require their
own ownership and readback checks; use their lifecycle tools rather than ordinary
tag edits. The companion's `of_agent_reconcile` inspects uncertain legacy writes
and explicitly accepts observed effects or discards unchanged unwritten intents,
without replaying an OmniFocus mutation. Stop Hooks only audit their current session.

See the companion [MCP repository](https://github.com/shinonome-shizuka/omnifocus-sync-mcp)
for read/write contracts, Hook installation, recovery, and validation boundaries.
Changes to the tool registry require reconnecting existing MCP clients.


## JSON Output

All commands output JSON. Use `--compact` for single-line output.

```bash
of task list | jq 'length'                    # Count tasks
of task list | jq '.[] | .name'               # Task names
of task list --flagged | jq '.[] | {name, due}'  # Specific fields
```

## Task Schema

```json
{
  "id": "kXu3B-LZfFH",
  "name": "Task name",
  "completed": false,
  "flagged": true,
  "project": "Project Name",
  "parentId": "abc123",
  "tags": ["tag1", "tag2"],
  "due": "2024-01-15T00:00:00.000Z",
  "defer": null,
  "estimatedMinutes": 30,
  "note": "Notes here",
  "added": "2024-01-01T10:00:00.000Z",
  "modified": "2024-01-10T15:30:00.000Z",
  "completionDate": null,
  "childrenCount": 2,
  "children": [{"id": "child1", "name": "Subtask 1"}, {"id": "child2", "name": "Subtask 2"}]
}
```

## Project Schema

```json
{
  "id": "abc123",
  "name": "Project Name",
  "note": null,
  "status": "active",
  "folder": "Folder Name",
  "sequential": false,
  "defer": "2024-01-01T00:00:00.000Z",
  "due": "2024-12-31T00:00:00.000Z",
  "taskCount": 10,
  "remainingCount": 8,
  "tags": []
}
```

## Troubleshooting

**Permission denied**: Grant automation permission in System Settings > Privacy & Security > Automation.

**Task not found**: Use exact name or ID. IDs appear in JSON output.

**Date format**: Use ISO format `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SS`.

## Development

```bash
git clone https://github.com/stephendolan/omnifocus-cli.git
cd omnifocus-cli
bun install
bun run dev     # Watch mode
bun link        # Link globally as `of`
```

## License

MIT

## Extended standalone CLI commands

The standalone CLI supports bulk `task update/move/view`, `project update/delete/view/tag/clear`, `tag update/delete/view`, and `folder view`. A single target retains the original object response. Multiple targets return successful results and `failed`; any failure sets exit code 1. Updates, moves and project tagging stop on the first error unless `--continue-on-error` is supplied. Project/tag deletion continues by default; `--no-continue-on-error` stops it. Fail-fast output retains prior successes and lists untouched IDs in `skipped`. Bulk operations are sequential and are not atomic; inspect results before retrying.

```bash
of task update ID1 ID2 --flag --dry-run
of task move ID1 ID2 --to PARENT_ID --continue-on-error
of task list --parent PARENT_ID
of task list --tree
of task query --no-parent --due-before 2026-12-01
of task delete PARENT_ID --recursive
of project tag ID1 ID2 --tag-name Review
of project clear ID1 ID2             # preview; --apply executes
```

Recursive deletion collects each complete subtree before deletion, deduplicates overlapping roots, and deletes descendants first. An unreadable subtree is skipped as a whole; recursive fail-fast collection errors abort all deletion. Deletion failures after execution starts can still leave partial results. Exact task IDs take precedence over names; duplicate names require an ID. Project/export folder fields contain full paths separated by ` / `.

For AFK execution triggered by a planned date, use the companion MCP project's project-scoped scheduler. The CLI rechecks the planned date and project in OmniFocus when applying the scheduled claim.

AFK completion-only uses `notify`: release progress and return a completion receipt without HITL. `done` requires explicit acceptance (`humanAction.kind=review`); `needs_human` requires a concrete decision/material/review request. The native bridge validates this before automation. See the companion `docs/hitl-policy.md`; build both repositories together.
