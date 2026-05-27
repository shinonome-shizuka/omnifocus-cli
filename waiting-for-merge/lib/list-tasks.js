function run(argv) {
    var target = argv[0];
    if (!target) {
        errorExit("list-tasks requires a project name or ID");
        return;
    }

    var found = findProject(target, ofuDoc);
    if (!found) {
        errorExit("Project not found: " + target);
        return;
    }

    var proj = found.project;
    if (found.path) {
        console.log("📁 " + found.path);
    }

    function printTasks(container, prefix) {
        var tasks = container.tasks();
        for (var i = 0; i < tasks.length; i++) {
            var t = tasks[i];
            var line = prefix + "- " + t.name();
            try { if (t.deferDate()) line += "  defer:" + t.deferDate().toISOString().slice(0,10); } catch(e) {}
            try { if (t.dueDate()) line += "  due:" + t.dueDate().toISOString().slice(0,10); } catch(e) {}
            try { if (t.estimatedMinutes()) line += "  ~" + t.estimatedMinutes() + "min"; } catch(e) {}
            try {
                var completed = t.completed();
                if (completed) line += "  [done]";
            } catch(e) {}
            console.log(line);
            printTasks(t, prefix + "  ");
        }
    }

    var tasks = proj.tasks();
    console.log(proj.name() + " (" + tasks.length + " tasks):");
    printTasks(proj, "  ");
}
