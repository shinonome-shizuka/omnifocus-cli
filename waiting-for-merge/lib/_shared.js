// _shared.js — ofu shared JXA helpers
// Concatenated before command scripts by the bash dispatcher.

var ofuApp = Application("OmniFocus");
var ofuDoc = ofuApp.defaultDocument;

// ID lookup is global (OmniFocus IDs are document-scoped);
// the container parameter only scopes name-based fuzzy matching.
function findProject(nameOrId, container, path) {
    if (!path) path = "";
    try {
        var p = ofuDoc.projects.byId(nameOrId);
        p.name();
        return { project: p, path: path };
    } catch(e) {}
    var projs = container.projects();
    for (var i = 0; i < projs.length; i++) {
        if (projs[i].name().indexOf(nameOrId) !== -1) {
            return { project: projs[i], path: path };
        }
    }
    var folders = container.folders();
    for (var j = 0; j < folders.length; j++) {
        var result = findProject(nameOrId, folders[j], path + folders[j].name() + " / ");
        if (result) return result;
    }
    return null;
}

function parseArgs(argv, spec, aliases) {
    var positional = [];
    var flags = {};
    var keys = Object.keys(spec);
    for (var k = 0; k < keys.length; k++) {
        flags[keys[k]] = null;
    }
    argv = argv.slice();
    var i = 0;
    while (i < argv.length) {
        if (argv[i].indexOf("--") === 0) {
            var flagName = argv[i].slice(2);
            var camelName = flagName.replace(/-([a-z])/g, function(m, c) { return c.toUpperCase(); });
            if (spec.hasOwnProperty(camelName)) {
                if (i + 1 >= argv.length || argv[i + 1].indexOf("-") === 0) {
                    flags[camelName] = "";
                } else {
                    var value = argv[++i];
                    if (spec[camelName] === "number") {
                        value = parseInt(value, 10);
                    }
                    if (camelName === "id" && typeof value === "string" && value.indexOf("omnifocus:///task/") === 0) {
                        value = value.slice("omnifocus:///task/".length);
                    }
                    flags[camelName] = value;
                }
            } else {
                return { positional: positional, flags: flags, error: "unknown flag --" + flagName };
            }
        } else if (argv[i].indexOf("-") === 0 && argv[i] !== "-" && aliases) {
            if (aliases.hasOwnProperty(argv[i])) {
                argv[i] = aliases[argv[i]];
                continue;
            } else {
                return { positional: positional, flags: flags, error: "unknown flag " + argv[i] };
            }
        } else {
            positional.push(argv[i]);
        }
        i++;
    }
    return { positional: positional, flags: flags };
}

// Parse a date string into a JS Date.
// Accepts: "YYYY-MM-DD" → midnight, "YYYY-MM-DDTHH:MM" or "YYYY-MM-DD HH:MM" → with time.
function parseDate(s) {
    if (!s) return null;
    // If already contains 'T' or a space followed by digits, use as-is
    if (/[T ]\d{1,2}:\d{2}/.test(s)) {
        return new Date(s);
    }
    return new Date(s + "T00:00:00");
}

function errorExit(msg) {
    console.log("Error: " + msg);
}

function success(msg) {
    console.log(msg);
}

// Search tasks within a project. Returns array of { task, taskPath }.
// Supports "/" path separator for nested targeting.
function findTask(nameOrPath, project) {
    if (nameOrPath.indexOf("/") !== -1) {
        // Path-based: first match wins at each level (no ambiguity detection).
        var parts = nameOrPath.split("/");        var container = project;
        var lastFound = null;
        var resolvedNames = [];
        for (var p = 0; p < parts.length; p++) {
            var tasks = container.tasks();
            var found = null;
            for (var i = 0; i < tasks.length; i++) {
                if (tasks[i].name().indexOf(parts[p]) !== -1) {
                    found = tasks[i];
                    break;
                }
            }
            if (!found) return [];
            resolvedNames.push(found.name());
            lastFound = found;
            container = found;
        }
        return [{ task: lastFound, taskPath: resolvedNames.join(" / ") }];
    }
    var results = [];
    function search(tasks, path) {
        for (var i = 0; i < tasks.length; i++) {
            var t = tasks[i];
            var currentPath = path ? path + " / " + t.name() : t.name();
            if (t.name().indexOf(nameOrPath) !== -1) {
                results.push({ task: t, taskPath: currentPath });
            }
            search(t.tasks(), currentPath);
        }
    }
    search(project.tasks(), "");
    return results;
}

// Search across all projects, folders, and Inbox. Returns array of { task, folderPath, projectName, taskPath }.
function findAllTasks(keyword, doc) {
    var results = [];
    var inboxTasks;
    try { inboxTasks = doc.inboxTasks(); } catch(e) { inboxTasks = []; }
    for (var i = 0; i < inboxTasks.length; i++) {
        if (inboxTasks[i].name().indexOf(keyword) !== -1) {
            results.push({ task: inboxTasks[i], folderPath: "", projectName: "Inbox", taskPath: inboxTasks[i].name() });
        }
    }
    function searchFolder(container, folderPath) {
        var projs = container.projects();
        for (var i = 0; i < projs.length; i++) {
            searchProjectTasks(projs[i], folderPath, projs[i].name());
        }
        var folders = container.folders();
        for (var j = 0; j < folders.length; j++) {
            var newPath = folderPath ? folderPath + " / " + folders[j].name() : folders[j].name();
            searchFolder(folders[j], newPath);
        }
    }
    function searchProjectTasks(proj, folderPath, projName) {
        function searchTasks(tasks, taskPathPrefix) {
            for (var i = 0; i < tasks.length; i++) {
                var t = tasks[i];
                var tp = taskPathPrefix ? taskPathPrefix + " / " + t.name() : t.name();
                if (t.name().indexOf(keyword) !== -1) {
                    results.push({ task: t, folderPath: folderPath, projectName: projName, taskPath: tp });
                }
                searchTasks(t.tasks(), tp);
            }
        }
        searchTasks(proj.tasks(), "");
    }
    searchFolder(doc, "");
    return results;
}

// Unified resolver for task commands. Returns { task, flags } or { error }.
function resolveTaskLocator(argv, spec, doc) {
    var parsed = parseArgs(argv, spec);
    if (parsed.error) return { error: parsed.error };

    if (parsed.flags.id) {
        try {
            var task = doc.tasks.byId(parsed.flags.id);
            task.name();
            return { task: task, flags: parsed.flags };
        } catch(e) {
            return { error: "Task not found by ID: " + parsed.flags.id };
        }
    }

    var positional = parsed.positional;
    if (positional.length === 0) return { error: "requires a task name or --id" };

    if (positional.length >= 2) {
        var found = findProject(positional[0], doc);
        if (!found) return { error: "Project not found: " + positional[0] };
        var taskResults = findTask(positional[1], found.project);
        if (taskResults.length === 0) return { error: "Task not found: " + positional[1] + " in " + found.project.name() };
        if (taskResults.length > 1) {
            var lines = [];
            for (var i = 0; i < taskResults.length; i++) {
                lines.push("  - " + found.project.name() + " / " + taskResults[i].taskPath);
            }
            return { error: '"' + positional[1] + '" matched ' + taskResults.length + ' tasks in ' + found.project.name() + ':\n' + lines.join("\n") };
        }
        return { task: taskResults[0].task, flags: parsed.flags };
    }

    var results = findAllTasks(positional[0], doc);
    if (results.length === 0) return { error: "No task found matching: " + positional[0] };
    if (results.length > 1) {
        var lines = [];
        for (var i = 0; i < results.length; i++) {
            var loc = (results[i].folderPath ? results[i].folderPath + " / " : "") + results[i].projectName + " / " + results[i].taskPath;
            lines.push("  - " + loc);
        }
        return { error: '"' + positional[0] + '" matched ' + results.length + ' tasks in:\n' + lines.join("\n") + '\nSpecify project to disambiguate' };
    }
    return { task: results[0].task, flags: parsed.flags };
}

// Collect completed/dropped tasks across projects. Returns array of { folder, project, tasks[] }.
// options: { includeCompleted, includeDropped, fromDate, toDate, projectFilter, withNotes, verbose }
// Each task in tasks[] is { name, status, completedDate, children[], ... }
function collectDoneTasks(doc, options) {
    if (!options) options = {};
    var includeCompleted = options.includeCompleted !== false;
    var includeDropped = !!options.includeDropped;
    var fromDate = options.fromDate ? new Date(options.fromDate + "T00:00:00") : null;
    var toDate = options.toDate ? new Date(options.toDate + "T23:59:59") : null;
    var projectFilter = options.projectFilter || null;
    var result = [];

    function formatDate(d) {
        if (!d) return null;
        var dt = new Date(d);
        var y = dt.getFullYear();
        var m = ("0" + (dt.getMonth() + 1)).slice(-2);
        var day = ("0" + dt.getDate()).slice(-2);
        return y + "-" + m + "-" + day;
    }

    function formatTimestamp(d) {
        if (!d) return null;
        var dt = new Date(d);
        var y = dt.getFullYear();
        var m = ("0" + (dt.getMonth() + 1)).slice(-2);
        var day = ("0" + dt.getDate()).slice(-2);
        var h = ("0" + dt.getHours()).slice(-2);
        var min = ("0" + dt.getMinutes()).slice(-2);
        var s = ("0" + dt.getSeconds()).slice(-2);
        return y + "-" + m + "-" + day + "T" + h + ":" + min + ":" + s;
    }

    function inDateRange(date) {
        if (!date) return false;
        var d = new Date(date);
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
        return true;
    }

    function collectTaskTree(tasks) {
        var collected = [];
        for (var i = 0; i < tasks.length; i++) {
            var t = tasks[i];
            var isCompleted = t.completed();
            var isDropped = false;
            try { isDropped = t.dropped(); } catch(e) {}

            var status = null;
            var taskDate = null;
            if (isCompleted && includeCompleted) {
                status = "completed";
                taskDate = t.completionDate();
            } else if (isDropped && includeDropped) {
                status = "dropped";
                try { taskDate = t.droppedDate(); } catch(e) { taskDate = null; }
            }

            var children = collectTaskTree(t.tasks());
            if (status && inDateRange(taskDate)) {
                var taskObj = { name: t.name(), status: status };
                if (status === "completed") {
                    taskObj.completedDate = formatTimestamp(taskDate);
                } else {
                    taskObj.droppedDate = formatTimestamp(taskDate);
                }
                if (options.withNotes) {
                    try { taskObj.note = t.note() || null; } catch(e) { taskObj.note = null; }
                }
                try {
                    var tagList = t.tags();
                    if (tagList && tagList.length > 0) {
                        taskObj.tags = [];
                        for (var ti = 0; ti < tagList.length; ti++) {
                            taskObj.tags.push(tagList[ti].name());
                        }
                    }
                } catch(e) {}
                if (options.verbose) {
                    var dd = formatTimestamp(t.deferDate());
                    if (dd) taskObj.deferDate = dd;
                    var dued = formatTimestamp(t.dueDate());
                    if (dued) taskObj.dueDate = dued;
                    var em = t.estimatedMinutes();
                    if (em) taskObj.estimatedMinutes = em;
                }
                if (children.length > 0) taskObj.children = children;
                collected.push(taskObj);
            } else if (children.length > 0) {
                collected.push.apply(collected, children);
            }
        }
        return collected;
    }

    function processProject(proj, folderPath) {
        var collected = collectTaskTree(proj.tasks());
        if (collected.length === 0) return;
        result.push({
            folder: folderPath,
            project: proj.name(),
            tasks: collected
        });
    }

    if (projectFilter) {
        var found = findProject(projectFilter, doc);
        if (!found) return { error: "Project not found: " + projectFilter };
        processProject(found.project, found.path.replace(/ \/ $/, ""));
    } else {
        function walkFolders(container, folderPath) {
            var projs = container.projects();
            for (var i = 0; i < projs.length; i++) {
                processProject(projs[i], folderPath);
            }
            var folders = container.folders();
            for (var j = 0; j < folders.length; j++) {
                var newPath = folderPath ? folderPath + " / " + folders[j].name() : folders[j].name();
                walkFolders(folders[j], newPath);
            }
        }
        walkFolders(doc, "");
    }

    return result;
}
