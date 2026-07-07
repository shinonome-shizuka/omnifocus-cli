# PRD: Fix `of` CLI for Bulk Rebuild & Integrity Operations

**Status:** Draft
**Author:** 闲闲 + Hermes
**Date:** 2026-07-06
**Repo:** `~/dev/omnifocus-cli`

---

## 1. Problem

Today the `of` CLI breaks for any non-trivial bulk-edit workflow against a populated OmniFocus database (~180 projects, ~1800 tasks). The four user-facing failures all surfaced in one 90-minute session attempting to rebuild three game projects (`PRAGMATA`, `天国拯救2`, `女神异闻录 3 重制版`):

| # | Surface symptom | Reproducer |
|---|---|---|
| 1 | `of task rm <id>` returns HTTP 500 with empty stderr on **every** task, regardless of age, completion state, or project. | `of task rm cL6QnoasgtF` |
| 2 | `of project update --defer ... --due ...` returns `unknown option`. Project-level dates are unreachable through the CLI. | `of project update X --defer 2026-07-06` |
| 3 | `of task list --project X` is silently inconsistent with `of project list` taskCount. 15 tasks created for project A report `project="B"` after subsequent operations. | `of task list \| grep "project\":"` |
| 4 | `of task create --project <ID>` rejects project IDs (only names). Every batch script using cached IDs fails the first iteration, but `set -e` is normally off so the loop silently keeps running. | `of task create "x" --project "nqoAYRivK_K"` |

These four failures together make the **delete-then-rebuild pattern impossible**. A user has no way to clean up after a bad bulk create except manually in the OmniFocus UI. Given that ~90 minutes of work produced orphan tasks across two projects, the failure mode is high-impact and silent.

## 2. Goals

1. **`of task rm` works for any task in any state.** Including completed, dropped, with parent project, or with active children.
2. **`of project update` exposes `--defer` and `--due` flags.** Match the surface of `of task update`.
3. **`of task create --project` accepts both IDs and names.** Same for `task rm`, `task view`, etc.
4. **`of task list` `project` field always reflects ground truth.** If a task is in project X, its `project` field is `X.name`. Never stale, never misattributed.
5. **Bulk operations are resumable and reportable.** A failed `rm` against one task must not silently abort a loop; the CLI must surface partial-success.
6. **Operator-facing truth.** `of stats` or equivalent reports **actual** project task counts by re-querying, not from cached metadata.

## 3. Non-Goals

- Adding new task fields (repetition, location, etc.). Scope is correctness on existing surface.
- Speeding up JXA traversal. The 15-second-per-call overhead is annoying but acceptable; correctness first.
- Replacing JXA with a different transport. JXA is the right path — it just needs the helpers and find-by-id logic hardened.
- Web UI / dashboard. CLI only.
- Windows / Linux support. macOS only, as currently scoped in `CLAUDE.md`.

## 4. User Stories

### US-1: Delete a stale task

> As a user who created 50 tasks via a buggy script,
> when I run `of task rm <id>` on each one,
> I want every deletion to succeed or surface a specific error message,
> so that I can clean up my OmniFocus without opening the GUI.

**Acceptance:**
- `of task rm <any-valid-id>` exits 0 with `{message: "Task deleted successfully"}`.
- For a non-existent ID, exits 1 with `{error: {detail: "Task not found: <id>"}}` (currently returns empty 500).
- A loop of `rm` calls against 50 tasks completes in <120s wall clock without manual intervention.

### US-2: Set project-level defer/due dates

> As a user planning a multi-task project,
> when I want to anchor the whole project's defer/due range to its first/last child,
> I run `of project update "P3R" --defer 2026-07-06 --due 2026-11-22`,
> and the dates are set atomically.

**Acceptance:**
- `of project update --help` lists `--defer` and `--due` flags.
- Setting them updates the project's defer/due in one JXA call.
- Re-reading via `of project view "P3R"` reflects the change.

### US-3: Reference projects by ID in scripts

> As a script author,
> I want `--project` (and `--parent-project` for tasks) to accept both names and IDs,
> so my scripts are resilient to project renames and Unicode edge cases.

**Acceptance:**
- `of task create "x" --project "lmboLWhEX8j"` succeeds and creates the task in the right project.
- `of task create "x" --project "女神异闻录 3 重制版"` also succeeds.
- Either form returns the new task's full record.
- Name collisions (two projects with the same name) return a deterministic error pointing to the IDs.

### US-4: Trust the `task list` `project` field

> As a user reconciling a broken state,
> I want `of task list \| jq '.[].project'` to never lie.
> If a task says `project="P3R"`, it must actually be in the P3R project in OmniFocus.

**Acceptance:**
- After any create/update/delete batch, `of task list --project X` count equals the sum of `project:"X"` strings in `of task list` output.
- A regression test creates 5 tasks in project A, moves 2 to project B via `of task update --project B`, and asserts both lists are consistent.

### US-5: Resumable bulk operations

> As a user running `rm` on 50 tasks,
> if 3 fail, I want a JSON summary at the end
> saying "deleted 47, failed 3: <ids>",
> and I want to retry only the failures by piping them back in.

**Acceptance:**
- A `--continue-on-error` flag (or default-on for `rm`) makes `of task rm <id1> <id2> ...` never abort on the first failure.
- Exit code is non-zero iff any delete failed; stdout JSON includes `{"deleted":[...], "failed":[{"id":..., "error":...}]}`.
- Documented in `--help`.

## 5. Functional Requirements

### 5.1 `task rm` hardening

**File:** `src/lib/omnifocus.ts` — `deleteTask` and `OMNI_HELPERS.deleteObject`.

**Current behavior:** Calls `deleteObject(findTask(idOrName))`. The `deleteObject` is an Omni Automation built-in. Failure returns `statusCode: 500` with empty stderr — a generic catch-all.

**Required behavior:**
- `deleteTask` returns a structured result: `{success: boolean, id?: string, error?: string}`.
- On failure, re-attempt once after a 500ms sleep if the error is `OmniFocusError` with no message (likely a transient lock).
- After second failure, return `{success: false, error: "..."}` and let the caller decide.
- New `deleteTasks(idOrNames: string[])` that loops and never throws; aggregates result.

**Test plan:**
- Unit test (mocked JXA): `deleteTask("valid-id")` → `{success: true}`.
- Unit test: `deleteTask("invalid-id")` → `{success: false, error: "Task not found: invalid-id"}`.
- Integration test (live OmniFocus, 10 fresh tasks): delete all in one `deleteTasks` call, assert exit 0 and all gone from `task list`.

### 5.2 `project update` defer/due support

**File:** `src/commands/project.ts`.

**Required:** Add `--defer` and `--due` flags matching `task update`'s implementation. Wire to a new method `setProjectDates(idOrName, defer, due)` in `OmniFocus` class that calls JXA `project.deferDate = new Date(defer)` and `project.dueDate = new Date(due)`.

**Edge case:** A project without a defer/due currently shows `null` in the serialization. After update, must show ISO string. Backwards compat: don't break existing callers that don't pass these flags.

### 5.3 `--project` accepts ID or name

**File:** All commands with a `--project` or `--parent-project` flag: `task.ts`, `project.ts`.

**Required:** Before lookup, if `idOrName` matches the regex `/^[a-zA-Z0-9_-]{8,}$/`, try `findProject(id)` first; on miss, fall back to `findProject(name)`. If both find, prefer ID. If only name matches and there are duplicates, return the existing multi-match error.

**Test plan:**
- `task create --project "lmboLWhEX8j"` succeeds.
- `task create --project "lmboLWhEX8j-not-real"` returns `Project not found: lmboLWhEX8j-not-real`.
- `task create --project "name-with-multiple"` returns the existing multi-match error pointing at IDs.

### 5.4 `task list` `project` field truthfulness

**File:** `src/lib/omnifocus.ts` — `serializeTask`.

**Investigation needed:** The current bug — 15 PRAGMATA tasks reporting `project="P3R"` — is hypothesized to be one of:

(a) `containingProject` returns a stale cached reference when the parent was renamed.
(b) `flattenedTasks` includes dropped/duplicate references.
(c) A bug in `findTask` (used elsewhere) caches results by name.

**Required:**
- Reproduce the bug in a test: create project A, create task in A, rename A to B, query task, assert `project="B"`.
- If the bug is in `containingProject`, switch to `task.parent && task.parent.id === project.id` lookup.
- Add a sanity check in `serializeTask`: if `containingProject` is null but `task.id` is valid, log a warning rather than return `null`.

### 5.5 Resumable bulk delete

**File:** `src/commands/task.ts` — `delete` / `rm`.

**Required:**
- Accept variadic args: `of task rm <id1> <id2> ... <idN>`.
- Loop with `--continue-on-error` (default true for rm).
- Aggregate results to JSON.
- Exit 0 if all succeed, exit 1 if any fail (with the failure list in stdout JSON).

## 6. Non-Functional Requirements

- **Performance:** A bulk `rm` of 50 tasks must complete in <120s (currently unmeasurable because every rm fails).
- **Error messages:** Every error path returns a JSON object with `detail` field. No empty 500s.
- **No silent failures:** Every CLI command must produce stdout JSON on success and a non-empty error detail on failure. Existing `withErrorHandling` HOF partially covers this; tighten the catch to require `e.message` non-empty.
- **Backwards compatibility:** All existing commands and flags continue to work. No breaking changes to existing successful flows.
- **Documentation:** `README.md` updates the "Bulk operations" section with a worked example of `of task rm` over a list piped from `of task list --project X | jq`.

## 7. Open Questions

1. **Should `of stats project` re-query task counts, or trust `flattenedTasks.length`?** If `project list` is currently broken (returns 0 for projects that have tasks), we need to fix it before relying on it for verification.
2. **Should the JXA timeout (currently 30s, 60s for perspectives) be exposed as a flag?** Long bulk operations may need >30s.
3. **Should `deleteObject` failures surface OmniFocus's actual error message?** Currently the 500 hides it. May need to wrap `deleteObject` in a try/catch and inspect `e.appErrorCode` or `e.number`.

## 8. Out of Scope

- Building a daemon / background watcher (JXA calls stay synchronous).
- Replacing `findTask` / `findProject` linear scans with an indexed lookup (would help at 10k+ tasks; we're at 1.8k).
- Multi-OmniFocus-database support (user has one).
- Sync to Things 3 / Reminders / Apple Calendar. The PRD is for OmniFocus CLI alone.

## 9. Success Metrics

- After fix, the 90-minute rebuild workflow that produced today's orphan state would complete in <15 minutes wall clock with zero orphans.
- `of task rm` success rate goes from 0% to 100% on the user's database.
- `of project update --defer/--due` round-trips successfully.
- The integrity test (`task list --project X` matches sum of `project:"X"`) passes for X ∈ {PRAGMATA, 天国拯救2, 女神异闻录 3 重制版} after a 100-task bulk create/delete cycle.

## 10. Milestones

- **M1 (this week):** Fix `task rm` 500 bug + add `--defer/--due` to `project update`. Land integrity test that catches the `project`-field-mislies bug.
- **M2 (next week):** `--project` accepts ID. Variadic `task rm` with `--continue-on-error`. README bulk-ops section.
- **M3 (later):** Investigate and fix root cause of `task list project` field staleness. Add `of stats project` with re-queried counts.

## 11. Related Issues

- `omni-focus-cli#20` — `process.exit()` truncating piped output at 512 bytes. (Already addressed in CLAUDE.md but relevant context.)
- `omni-focus-cli#?` — TBD: file new issue for the four failures catalogued in §1.