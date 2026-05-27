function run(argv) {
    var target = argv[0];
    if (!target) {
        errorExit("clear-tasks requires a project name or ID");
        return;
    }

    var found = findProject(target, ofuDoc);
    if (!found) {
        errorExit("Project not found: " + target);
        return;
    }

    var proj = found.project;
    var tasks = proj.tasks();
    var count = tasks.length;
    for (var i = tasks.length - 1; i >= 0; i--) {
        tasks[i].delete();
    }
    success("Cleared " + count + " tasks from " + proj.name());
}
