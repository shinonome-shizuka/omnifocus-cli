function run(argv) {
    var resolved = resolveTaskLocator(argv, { id: "string" }, ofuDoc);
    if (resolved.error) { errorExit(resolved.error); return; }
    var name = resolved.task.name();
    resolved.task.delete();
    success("Deleted: " + name);
}
