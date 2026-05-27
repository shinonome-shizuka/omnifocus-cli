function run(argv) {
    var parsed = parseArgs(argv, { id: "string" });
    if (parsed.error) { errorExit(parsed.error); return; }

    if (parsed.flags.id) {
        try {
            var task = ofuDoc.tasks.byId(parsed.flags.id);
            var line = task.name() + "  [id: " + parsed.flags.id + "]";
            try { if (task.estimatedMinutes()) line += "  ~" + task.estimatedMinutes() + "min"; } catch(e) {}
            try { if (task.completed()) line += "  [done]"; } catch(e) {}
            console.log(line);
        } catch(e) {
            errorExit("Task not found by ID: " + parsed.flags.id);
        }
        return;
    }

    if (parsed.positional.length === 0) {
        errorExit("find-task requires a keyword");
        return;
    }

    var keyword = parsed.positional[0];
    var foundAny = false;

    // Search Inbox
    var inboxTasks;
    try { inboxTasks = ofuDoc.inboxTasks(); } catch(e) { inboxTasks = []; }
    var hasInboxMatch = false;
    for (var i = 0; i < inboxTasks.length; i++) {
        if (inboxTasks[i].name().indexOf(keyword) !== -1) {
            if (!hasInboxMatch) {
                console.log("Inbox  (task match)");
                hasInboxMatch = true;
                foundAny = true;
            }
            console.log("  - " + inboxTasks[i].name());
        }
    }

    // Search projects
    function searchProjects(container, folderPath) {
        var projs = container.projects();
        for (var i = 0; i < projs.length; i++) {
            var proj = projs[i];
            var projPath = folderPath ? folderPath + " / " + proj.name() : proj.name();
            var projectMatched = proj.name().indexOf(keyword) !== -1;
            var taskMatches = [];

            function collectMatches(tasks, taskPathPrefix) {
                for (var j = 0; j < tasks.length; j++) {
                    var t = tasks[j];
                    var tp = taskPathPrefix ? taskPathPrefix + " / " + t.name() : t.name();
                    if (t.name().indexOf(keyword) !== -1) {
                        taskMatches.push({ task: t, path: tp });
                    }
                    collectMatches(t.tasks(), tp);
                }
            }
            collectMatches(proj.tasks(), "");

            if (projectMatched || taskMatches.length > 0) {
                foundAny = true;
                if (projectMatched) {
                    console.log("📁 " + projPath + "  [project match]");
                } else {
                    console.log("📁 " + projPath + "  (task match)");
                }
                var displayTasks = taskMatches.length > 0 ? taskMatches : [];
                for (var k = 0; k < displayTasks.length; k++) {
                    var line = "  - " + displayTasks[k].task.name();
                    try { if (displayTasks[k].task.estimatedMinutes()) line += "  ~" + displayTasks[k].task.estimatedMinutes() + "min"; } catch(e) {}
                    console.log(line);
                }
            }
        }
        var folders = container.folders();
        for (var j = 0; j < folders.length; j++) {
            var newPath = folderPath ? folderPath + " / " + folders[j].name() : folders[j].name();
            searchProjects(folders[j], newPath);
        }
    }

    searchProjects(ofuDoc, "");

    if (!foundAny) {
        errorExit("No matches found for: " + keyword);
    }
}
