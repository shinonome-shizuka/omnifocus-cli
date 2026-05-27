function run(argv) {
    var resolved = resolveTaskLocator(argv, { id: "string" }, ofuDoc);
    if (resolved.error) { errorExit(resolved.error); return; }
    resolved.task.markComplete();
    success("Completed: " + resolved.task.name());
}
