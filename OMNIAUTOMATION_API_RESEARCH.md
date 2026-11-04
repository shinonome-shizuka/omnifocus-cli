# Omni Automation integration notes

Updated 2026-11-04. This is a code integration note, not a claim of live application verification.

The checked-in `src/types/omniautomation.d.ts` declares `moveTasks(tasks, position)` with two arguments; `position` accepts a Project, Task or Task.ChildInsertionLocation. The standalone parent update now passes the parent Task as the second argument instead of supplying an ignored third argument. This corrects the generated invocation; a build alone does not prove an application round-trip.

Task resolution checks exact IDs before exact names and rejects ambiguous names with candidate IDs. Project serialization and exports use the complete parent-folder path. Isolated helper tests cover ID precedence, ambiguity, missing tasks and folder ancestry.

Earlier notes inferred that absent fields in an old declaration meant the application had no planned-date or repetition API. That inference was invalid; do not treat the declarations as an exhaustive capability inventory. Consult the current native bridge and verified API behavior for supported operations.

See [README](README.md) for bulk commands and [CLAUDE.md](CLAUDE.md) for the unified MCP boundary. Production MCP export is data reading plus formatting; the standalone CLI's older export implementation remains separate.
