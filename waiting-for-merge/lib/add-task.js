function run(argv) {
    if (argv.length < 1) {
        errorExit("add-task requires a task name");
        return;
    }

    var parsed = parseArgs(argv, { note: "string", defer: "string", due: "string", minutes: "number" });
    if (parsed.error) {
        errorExit(parsed.error);
        return;
    }

    var t = ofuApp.Task({name: parsed.positional[0]});
    if (parsed.flags.note) t.note = parsed.flags.note;
    if (parsed.flags.defer) t.deferDate = parseDate(parsed.flags.defer);
    if (parsed.flags.due) t.dueDate = parseDate(parsed.flags.due);
    if (parsed.flags.minutes) t.estimatedMinutes = parsed.flags.minutes;

    if (parsed.positional.length >= 2) {
        var found = findProject(parsed.positional[0], ofuDoc);
        if (!found) {
            errorExit("Project not found: " + parsed.positional[0]);
            return;
        }
        t.name = parsed.positional[1];
        found.project.tasks.push(t);
        success("Created: " + parsed.positional[1] + " in " + found.project.name());
    } else {
        ofuDoc.inboxTasks.push(t);
        success("Created: " + parsed.positional[0] + " in Inbox");
    }
}
