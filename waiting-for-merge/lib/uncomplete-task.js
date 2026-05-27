function run(argv) {
    var resolved = resolveTaskLocator(argv, { id: "string" }, ofuDoc);
    if (resolved.error) { errorExit(resolved.error); return; }
    resolved.task.markIncomplete();
    success("Uncompleted: " + resolved.task.name());
}
