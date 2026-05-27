function run() {
    var tasks;
    try { tasks = ofuDoc.inboxTasks(); } catch(e) { tasks = []; }

    console.log("Inbox (" + tasks.length + " tasks):");

    function printTasks(container, prefix) {
        var subtasks = container.tasks();
        for (var i = 0; i < subtasks.length; i++) {
            var t = subtasks[i];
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

    for (var i = 0; i < tasks.length; i++) {
        var t = tasks[i];
        var line = "  - " + t.name();
        try { if (t.deferDate()) line += "  defer:" + t.deferDate().toISOString().slice(0,10); } catch(e) {}
        try { if (t.dueDate()) line += "  due:" + t.dueDate().toISOString().slice(0,10); } catch(e) {}
        try { if (t.estimatedMinutes()) line += "  ~" + t.estimatedMinutes() + "min"; } catch(e) {}
        try {
            var completed = t.completed();
            if (completed) line += "  [done]";
        } catch(e) {}
        console.log(line);
        printTasks(t, "    ");
    }
}
