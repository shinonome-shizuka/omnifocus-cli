var assert = require("assert");
var vm = require("vm");
var fs = require("fs");

// --- Mock setup ---

var logOutput = [];
var mockDoc = {};
var out = function(msg) { process.stdout.write(msg + "\n"); };

global.console = {
    log: function() {
        var msg = Array.prototype.slice.call(arguments).join(" ");
        logOutput.push(msg);
    }
};

global.Application = function(name) {
    return { defaultDocument: mockDoc };
};

// --- Mock factories ---

function makeTask(name, id, subtasks, opts) {
    opts = opts || {};
    return {
        name: function() { return name; },
        id: function() { return id; },
        tasks: function() { return subtasks || []; },
        completed: function() { return !!opts.completed; },
        dropped: function() { return !!opts.dropped; },
        completionDate: function() { return opts.completionDate || null; },
        droppedDate: function() { return opts.droppedDate || null; },
        deferDate: function() { return opts.deferDate || null; },
        dueDate: function() { return opts.dueDate || null; },
        estimatedMinutes: function() { return opts.estimatedMinutes || null; },
        delete: function() {},
        note: function() { return opts.note || ""; }
    };
}

function makeProject(name, id, tasks) {
    return {
        name: function() { return name; },
        id: function() { return id; },
        tasks: function() { return tasks || []; }
    };
}

function makeFolder(name, projects, folders) {
    return {
        name: function() { return name; },
        projects: function() { return projects || []; },
        folders: function() { return folders || []; }
    };
}

function makeDoc(topProjects, topFolders, inboxTasks) {
    var allProjects = (topProjects || []).slice();
    function collectFromFolders(folders) {
        for (var i = 0; i < folders.length; i++) {
            allProjects = allProjects.concat(folders[i].projects());
            collectFromFolders(folders[i].folders());
        }
    }
    collectFromFolders(topFolders || []);

    var allTasks = [];
    function collectTasks(container) {
        var tasks = container.tasks();
        for (var i = 0; i < tasks.length; i++) {
            allTasks.push(tasks[i]);
            collectTasks(tasks[i]);
        }
    }
    for (var p = 0; p < allProjects.length; p++) {
        collectTasks(allProjects[p]);
    }
    if (inboxTasks) {
        for (var t = 0; t < inboxTasks.length; t++) {
            allTasks.push(inboxTasks[t]);
        }
    }

    var projectsFn = function() { return topProjects || []; };
    projectsFn.byId = function(id) {
        for (var i = 0; i < allProjects.length; i++) {
            if (allProjects[i].id() === id) return allProjects[i];
        }
        throw new Error("Project not found: " + id);
    };
    return {
        projects: projectsFn,
        folders: function() { return topFolders || []; },
        inboxTasks: function() { return inboxTasks || []; },
        tasks: {
            byId: function(id) {
                for (var i = 0; i < allTasks.length; i++) {
                    if (allTasks[i].id() === id) return allTasks[i];
                }
                throw new Error("Task not found: " + id);
            }
        }
    };
}

function setupDoc(topProjects, topFolders, inboxTasks) {
    mockDoc = makeDoc(topProjects, topFolders, inboxTasks);
    ofuDoc = mockDoc;
}

// Load _shared.js (uses Application() → mockDoc at load time)
var sharedCode = fs.readFileSync(__dirname + "/../lib/_shared.js", "utf8");
vm.runInThisContext(sharedCode, { filename: "_shared.js" });

// --- Tests: parseArgs ---

out("--- parseArgs tests ---");
logOutput = [];

var r = parseArgs(["hello", "world"], {});
assert.deepStrictEqual(r.positional, ["hello", "world"]);
assert.deepStrictEqual(r.flags, {});
out("PASS: positional only");

r = parseArgs(["foo", "--note", "my note", "bar"], { note: "string" });
assert.deepStrictEqual(r.positional, ["foo", "bar"]);
assert.strictEqual(r.flags.note, "my note");
out("PASS: string flag");

r = parseArgs(["--minutes", "30"], { minutes: "number" });
assert.deepStrictEqual(r.positional, []);
assert.strictEqual(r.flags.minutes, 30);
out("PASS: number flag");

r = parseArgs(["task", "--note", "n", "--defer", "2026-05-01", "--minutes", "15"], { note: "string", defer: "string", minutes: "number" });
assert.deepStrictEqual(r.positional, ["task"]);
assert.strictEqual(r.flags.note, "n");
assert.strictEqual(r.flags.defer, "2026-05-01");
assert.strictEqual(r.flags.minutes, 15);
out("PASS: multiple flags");

r = parseArgs(["task"], { note: "string", due: "string" });
assert.strictEqual(r.flags.note, null);
assert.strictEqual(r.flags.due, null);
out("PASS: unset flags are null");

r = parseArgs(["--id", "m6PVDg33S1n"], { id: "string" });
assert.strictEqual(r.flags.id, "m6PVDg33S1n");
out("PASS: --id bare ID");

r = parseArgs(["--id", "omnifocus:///task/m6PVDg33S1n"], { id: "string" });
assert.strictEqual(r.flags.id, "m6PVDg33S1n");
out("PASS: --id URI stripping");

r = parseArgs(["--id", "someOtherId"], { id: "string" });
assert.strictEqual(r.flags.id, "someOtherId");
out("PASS: --id non-URI value");

r = parseArgs(["--note"], { note: "string" });
assert.strictEqual(r.flags.note, "");
out("PASS: flag at end of args gets empty string");

r = parseArgs(["--unknown", "val"], {});
assert.strictEqual(r.error, "unknown flag --unknown");
out("PASS: unknown flag error");

r = parseArgs(["--append-note", "extra"], { appendNote: "string" });
assert.strictEqual(r.flags.appendNote, "extra");
out("PASS: kebab-case flag");

// --- Tests: parseArgs short aliases ---

out("\n--- parseArgs alias tests ---");
logOutput = [];

var aliasSpec = { project: "string", from: "string", format: "string", withNotes: "boolean" };
var aliasMap = { "-p": "--project", "-f": "--from", "-F": "--format", "-n": "--with-notes" };

r = parseArgs(["-p", "MyProject"], aliasSpec, aliasMap);
assert.strictEqual(r.flags.project, "MyProject");
out("PASS: short alias -p resolves to --project");

r = parseArgs(["-f", "2026-04-01"], aliasSpec, aliasMap);
assert.strictEqual(r.flags.from, "2026-04-01");
out("PASS: short alias -f resolves to --from");

r = parseArgs(["-F", "json"], aliasSpec, aliasMap);
assert.strictEqual(r.flags.format, "json");
out("PASS: short alias -F resolves to --format");

r = parseArgs(["task", "-p", "Proj", "-n"], aliasSpec, aliasMap);
assert.deepStrictEqual(r.positional, ["task"]);
assert.strictEqual(r.flags.project, "Proj");
assert.strictEqual(r.flags.withNotes, "");
out("PASS: mixed positional + short aliases");

r = parseArgs(["--project", "A", "-f", "2026-01-01"], aliasSpec, aliasMap);
assert.strictEqual(r.flags.project, "A");
assert.strictEqual(r.flags.from, "2026-01-01");
out("PASS: mixed long and short flags");

r = parseArgs(["hello"], aliasSpec, aliasMap);
assert.strictEqual(r.positional[0], "hello");
out("PASS: no aliases provided, positional works");

r = parseArgs(["hello", "world"], {});
assert.deepStrictEqual(r.positional, ["hello", "world"]);
assert.deepStrictEqual(r.flags, {});
out("PASS: no aliases param (backward compat)");

r = parseArgs(["-x", "val"], aliasSpec, aliasMap);
assert.strictEqual(r.error, "unknown flag -x");
out("PASS: unknown short flag error");

// --- Tests: findProject ---

out("\n--- findProject tests ---");
logOutput = [];

setupDoc([makeProject("HI-FI", "id1"), makeProject("EZ2ON", "id2")], []);

r = findProject("id1", mockDoc);
assert.ok(r);
assert.strictEqual(r.project.name(), "HI-FI");
assert.strictEqual(r.path, "");
out("PASS: find by ID");

r = findProject("id2", mockDoc);
assert.ok(r);
assert.strictEqual(r.project.name(), "EZ2ON");
out("PASS: find by ID top-level");

r = findProject("HI", mockDoc);
assert.ok(r);
assert.strictEqual(r.project.name(), "HI-FI");
out("PASS: fuzzy name match");

r = findProject("NONEXISTENT", mockDoc);
assert.strictEqual(r, null);
out("PASS: not found returns null");

var innerProject = makeProject("日语", "id3");
var innerFolder = makeFolder("学习", [innerProject], []);
var outerFolder = makeFolder("个人", [], [innerFolder]);
setupDoc([], [outerFolder]);

r = findProject("日语", mockDoc);
assert.ok(r);
assert.strictEqual(r.project.name(), "日语");
assert.strictEqual(r.path, "个人 / 学习 / ");
out("PASS: nested folder path tracking");

r = findProject("id3", mockDoc);
assert.ok(r);
assert.strictEqual(r.project.name(), "日语");
out("PASS: ID lookup in nested folder");

var projA = makeProject("调研A", "idA");
var projB = makeProject("调研B", "idB");
var folderA = makeFolder("工作", [projA], []);
var folderB = makeFolder("游戏", [projB], []);
setupDoc([], [folderA, folderB]);

r = findProject("调研", mockDoc);
assert.ok(r);
assert.ok(r.project.name().indexOf("调研") !== -1);
out("PASS: fuzzy match across folders (returns first)");

// --- Tests: findTask ---

out("\n--- findTask tests ---");

var subtask1 = makeTask("子任务A", "tid1");
var subtask2 = makeTask("子任务B", "tid2");
var parentTask = makeTask("父任务", "tid3", [subtask1, subtask2]);
var loneTask = makeTask("独立任务", "tid4");
var proj = makeProject("测试项目", "pid1", [parentTask, loneTask]);
setupDoc([proj], []);

// Keyword search — single match
r = findTask("独立", proj);
assert.strictEqual(r.length, 1);
assert.strictEqual(r[0].task.name(), "独立任务");
assert.strictEqual(r[0].taskPath, "独立任务");
out("PASS: keyword search single match");

// Keyword search — multiple matches (父任务, 子任务A, 子任务B, 独立任务)
r = findTask("任务", proj);
assert.strictEqual(r.length, 4);
out("PASS: keyword search multiple matches (" + r.length + ")");

// Keyword search — nested subtask
r = findTask("子任务A", proj);
assert.strictEqual(r.length, 1);
assert.strictEqual(r[0].task.name(), "子任务A");
assert.strictEqual(r[0].taskPath, "父任务 / 子任务A");
out("PASS: keyword search finds nested subtask with path");

// Path-based search — parent/child
r = findTask("父任务/子任务A", proj);
assert.strictEqual(r.length, 1);
assert.strictEqual(r[0].task.name(), "子任务A");
assert.strictEqual(r[0].taskPath, "父任务 / 子任务A");
out("PASS: path-based search parent/child");

// Path-based search — non-existent parent
r = findTask("不存在/子任务", proj);
assert.strictEqual(r.length, 0);
out("PASS: path-based search non-existent parent returns empty");

// Path-based search — non-existent child
r = findTask("父任务/不存在", proj);
assert.strictEqual(r.length, 0);
out("PASS: path-based search non-existent child returns empty");

// No matches
r = findTask("NONEXISTENT", proj);
assert.strictEqual(r.length, 0);
out("PASS: no matches returns empty");

// --- Tests: findAllTasks ---

out("\n--- findAllTasks tests ---");

var inboxTask = makeTask("收件箱任务", "iid1");
var taskInProj1 = makeTask("调研教材", "iid2");
var proj1 = makeProject("日语", "pid1", [taskInProj1]);
var taskInProj2 = makeTask("调研资料", "iid3");
var proj2 = makeProject("英语", "pid2", [taskInProj2]);
var folder = makeFolder("学习", [proj1, proj2], []);
setupDoc([], [folder], [inboxTask]);

// Search matching tasks across projects
r = findAllTasks("调研", mockDoc);
assert.strictEqual(r.length, 2);
out("PASS: findAllTasks across projects");

// Search matching in Inbox
r = findAllTasks("收件箱", mockDoc);
assert.strictEqual(r.length, 1);
assert.strictEqual(r[0].projectName, "Inbox");
assert.strictEqual(r[0].taskPath, "收件箱任务");
out("PASS: findAllTasks finds Inbox task");

// Verify folder path in results
r = findAllTasks("教材", mockDoc);
assert.strictEqual(r.length, 1);
assert.strictEqual(r[0].folderPath, "学习");
assert.strictEqual(r[0].projectName, "日语");
out("PASS: findAllTasks includes folder path");

// No matches
r = findAllTasks("NONEXISTENT", mockDoc);
assert.strictEqual(r.length, 0);
out("PASS: findAllTasks no matches returns empty");

// --- Tests: resolveTaskLocator ---

out("\n--- resolveTaskLocator tests ---");

var taskA = makeTask("任务A", "tidA");
var taskB = makeTask("任务B", "tidB");
var locProj = makeProject("定位项目", "pidL", [taskA, taskB]);
setupDoc([locProj], []);

// --id lookup
r = resolveTaskLocator(["--id", "tidA"], { id: "string" }, mockDoc);
assert.ok(r.task);
assert.strictEqual(r.task.name(), "任务A");
out("PASS: resolveTaskLocator --id lookup");

// --id with URI
r = resolveTaskLocator(["--id", "omnifocus:///task/tidB"], { id: "string" }, mockDoc);
assert.ok(r.task);
assert.strictEqual(r.task.name(), "任务B");
out("PASS: resolveTaskLocator --id URI");

// --id not found
r = resolveTaskLocator(["--id", "nonexistent"], { id: "string" }, mockDoc);
assert.ok(r.error);
assert.ok(r.error.indexOf("Task not found") !== -1);
out("PASS: resolveTaskLocator --id not found");

// Single arg — unique match
r = resolveTaskLocator(["任务A"], {}, mockDoc);
assert.ok(r.task);
assert.strictEqual(r.task.name(), "任务A");
out("PASS: resolveTaskLocator single arg unique match");

// Two args — project + task
r = resolveTaskLocator(["定位项目", "任务B"], {}, mockDoc);
assert.ok(r.task);
assert.strictEqual(r.task.name(), "任务B");
out("PASS: resolveTaskLocator two args project+task");

// Two args — project not found
r = resolveTaskLocator(["不存在", "任务A"], {}, mockDoc);
assert.ok(r.error);
assert.ok(r.error.indexOf("Project not found") !== -1);
out("PASS: resolveTaskLocator project not found");

// Two args — task not found
r = resolveTaskLocator(["定位项目", "不存在"], {}, mockDoc);
assert.ok(r.error);
assert.ok(r.error.indexOf("Task not found") !== -1);
out("PASS: resolveTaskLocator task not found in project");

// Flags preserved
r = resolveTaskLocator(["--id", "tidA", "--note", "hello"], { id: "string", note: "string" }, mockDoc);
assert.strictEqual(r.flags.note, "hello");
out("PASS: resolveTaskLocator flags preserved");

// Ambiguous — multiple matches across projects
var ambTask1 = makeTask("调研", "amb1");
var ambTask2 = makeTask("调研", "amb2");
var ambProj1 = makeProject("P1", "ap1", [ambTask1]);
var ambProj2 = makeProject("P2", "ap2", [ambTask2]);
setupDoc([ambProj1, ambProj2], []);

r = resolveTaskLocator(["调研"], {}, mockDoc);
assert.ok(r.error);
assert.ok(r.error.indexOf("matched 2") !== -1);
out("PASS: resolveTaskLocator ambiguous match error");

// No args
r = resolveTaskLocator([], {}, mockDoc);
assert.ok(r.error);
out("PASS: resolveTaskLocator no args error");

// --- Tests: errorExit / success ---

out("\n--- errorExit / success tests ---");
logOutput = [];

errorExit("something broke");
assert.strictEqual(logOutput[logOutput.length - 1], "Error: something broke");
out("PASS: errorExit logs Error: prefix");

logOutput = [];
success("all good");
assert.strictEqual(logOutput[logOutput.length - 1], "all good");
out("PASS: success logs message");

out("\n=== All tests passed ===");

// --- Tests: collectDoneTasks ---

out("\n--- collectDoneTasks tests ---");

// Basic: completed tasks across projects
var cTask1 = makeTask("任务1", "ct1", null, { completed: true, completionDate: "2026-04-10T10:00:00" });
var cTask2 = makeTask("任务2", "ct2", null, { completed: true, completionDate: "2026-04-15T14:30:00" });
var activeTask = makeTask("进行中", "ct3");
var cProj1 = makeProject("项目A", "cp1", [cTask1, activeTask]);
var cProj2 = makeProject("项目B", "cp2", [cTask2]);
setupDoc([cProj1, cProj2], []);

r = collectDoneTasks(mockDoc, { includeCompleted: true });
assert.strictEqual(r.length, 2);
assert.strictEqual(r[0].project, "项目A");
assert.strictEqual(r[0].tasks.length, 1);
assert.strictEqual(r[0].tasks[0].name, "任务1");
assert.strictEqual(r[0].tasks[0].status, "completed");
assert.strictEqual(r[1].tasks[0].name, "任务2");
out("PASS: collectDoneTasks basic completed across projects");

// Empty: no completed tasks
var emptyProj = makeProject("空项目", "ep1", [makeTask("进行中", "et1")]);
setupDoc([emptyProj], []);
r = collectDoneTasks(mockDoc, { includeCompleted: true });
assert.strictEqual(r.length, 0);
out("PASS: collectDoneTasks no completed tasks returns empty");

// Nested subtasks
var childDone = makeTask("子任务完成", "st1", null, { completed: true, completionDate: "2026-04-14T09:00:00" });
var childActive = makeTask("子任务进行", "st2");
var parentDone = makeTask("父任务", "st3", [childDone, childActive], { completed: true, completionDate: "2026-04-15T10:00:00" });
var nestProj = makeProject("嵌套项目", "np1", [parentDone]);
setupDoc([nestProj], []);

r = collectDoneTasks(mockDoc, { includeCompleted: true });
assert.strictEqual(r.length, 1);
assert.strictEqual(r[0].tasks.length, 1);
assert.strictEqual(r[0].tasks[0].name, "父任务");
assert.ok(r[0].tasks[0].children);
assert.strictEqual(r[0].tasks[0].children.length, 1);
assert.strictEqual(r[0].tasks[0].children[0].name, "子任务完成");
out("PASS: collectDoneTasks nested subtasks");

// Orphan children: parent not done but child is done
var orphanChild = makeTask("孤儿子任务", "oc1", null, { completed: true, completionDate: "2026-04-12T08:00:00" });
var activeParent = makeTask("活跃父任务", "oc2", [orphanChild]);
var orphanProj = makeProject("孤儿项目", "op1", [activeParent]);
setupDoc([orphanProj], []);

r = collectDoneTasks(mockDoc, { includeCompleted: true });
assert.strictEqual(r.length, 1);
assert.strictEqual(r[0].tasks.length, 1);
assert.strictEqual(r[0].tasks[0].name, "孤儿子任务");
out("PASS: collectDoneTasks orphan completed child of active parent");

// Folder structure
var folderTask = makeTask("文件夹任务", "ft1", null, { completed: true, completionDate: "2026-04-11T11:00:00" });
var folderProj = makeProject("文件夹内项目", "fp1", [folderTask]);
var folder = makeFolder("工作", [folderProj], []);
setupDoc([], [folder]);

r = collectDoneTasks(mockDoc, { includeCompleted: true });
assert.strictEqual(r.length, 1);
assert.strictEqual(r[0].folder, "工作");
assert.strictEqual(r[0].project, "文件夹内项目");
out("PASS: collectDoneTasks folder path tracking");

// Project filter
var filterProj = makeProject("目标项目", "fp2", [makeTask("F1", "f1", null, { completed: true, completionDate: "2026-04-01T00:00:00" })]);
var otherProj = makeProject("其他项目", "fp3", [makeTask("F2", "f2", null, { completed: true, completionDate: "2026-04-01T00:00:00" })]);
setupDoc([filterProj, otherProj], []);

r = collectDoneTasks(mockDoc, { includeCompleted: true, projectFilter: "目标" });
assert.strictEqual(r.length, 1);
assert.strictEqual(r[0].project, "目标项目");
out("PASS: collectDoneTasks project filter");

r = collectDoneTasks(mockDoc, { includeCompleted: true, projectFilter: "不存在" });
assert.ok(r.error);
out("PASS: collectDoneTasks project filter not found");

// Date range filtering
var dateProj = makeProject("日期项目", "dp1", [
    makeTask("早", "d1", null, { completed: true, completionDate: "2026-03-15T10:00:00" }),
    makeTask("中", "d2", null, { completed: true, completionDate: "2026-04-10T10:00:00" }),
    makeTask("晚", "d3", null, { completed: true, completionDate: "2026-05-01T10:00:00" })
]);
setupDoc([dateProj], []);

r = collectDoneTasks(mockDoc, { includeCompleted: true, fromDate: "2026-04-01", toDate: "2026-04-30" });
assert.strictEqual(r.length, 1);
assert.strictEqual(r[0].tasks.length, 1);
assert.strictEqual(r[0].tasks[0].name, "中");
out("PASS: collectDoneTasks date range closed interval");

r = collectDoneTasks(mockDoc, { includeCompleted: true, fromDate: "2026-04-01" });
assert.strictEqual(r[0].tasks.length, 2);
out("PASS: collectDoneTasks from only");

r = collectDoneTasks(mockDoc, { includeCompleted: true, toDate: "2026-04-30" });
assert.strictEqual(r[0].tasks.length, 2);
out("PASS: collectDoneTasks to only");

// Dropped tasks
var dropTask = makeTask("丢弃任务", "dt1", null, { dropped: true, droppedDate: "2026-04-05T10:00:00" });
var dropDone = makeTask("完成也丢弃?", "dt2", null, { completed: true, completionDate: "2026-04-06T10:00:00" });
var dropProj = makeProject("丢弃项目", "dp2", [dropTask, dropDone]);
setupDoc([dropProj], []);

r = collectDoneTasks(mockDoc, { includeCompleted: true, includeDropped: true });
assert.strictEqual(r[0].tasks.length, 2);
out("PASS: collectDoneTasks with-dropped includes both");

r = collectDoneTasks(mockDoc, { includeCompleted: false, includeDropped: true });
assert.strictEqual(r[0].tasks.length, 1);
assert.strictEqual(r[0].tasks[0].status, "dropped");
out("PASS: collectDoneTasks dropped-only");

// withNotes and verbose
var noteTask = makeTask("有备注", "nt1", null, {
    completed: true, completionDate: "2026-04-01T00:00:00",
    note: "这是备注", deferDate: "2026-03-28T00:00:00",
    dueDate: "2026-04-05T00:00:00", estimatedMinutes: 30
});
var noteProj = makeProject("备注项目", "np2", [noteTask]);
setupDoc([noteProj], []);

r = collectDoneTasks(mockDoc, { includeCompleted: true, withNotes: true, verbose: true });
assert.strictEqual(r[0].tasks[0].note, "这是备注");
assert.strictEqual(r[0].tasks[0].deferDate, "2026-03-28T00:00:00");
assert.strictEqual(r[0].tasks[0].dueDate, "2026-04-05T00:00:00");
assert.strictEqual(r[0].tasks[0].estimatedMinutes, 30);
out("PASS: collectDoneTasks withNotes and verbose");

r = collectDoneTasks(mockDoc, { includeCompleted: true });
assert.ok(!r[0].tasks[0].hasOwnProperty("note"));
assert.ok(!r[0].tasks[0].hasOwnProperty("deferDate"));
out("PASS: collectDoneTasks without notes/verbose omits fields");

// verbose with null values omits fields
var nullMetaTask = makeTask("无元数据", "nm1", null, {
    completed: true, completionDate: "2026-04-01T00:00:00"
});
var nullMetaProj = makeProject("无元数据项目", "nmp1", [nullMetaTask]);
setupDoc([nullMetaProj], []);

r = collectDoneTasks(mockDoc, { includeCompleted: true, verbose: true });
assert.ok(!r[0].tasks[0].hasOwnProperty("deferDate"));
assert.ok(!r[0].tasks[0].hasOwnProperty("dueDate"));
assert.ok(!r[0].tasks[0].hasOwnProperty("estimatedMinutes"));
out("PASS: collectDoneTasks verbose omits null metadata fields");

out("\n=== All collectDoneTasks tests passed ===");
