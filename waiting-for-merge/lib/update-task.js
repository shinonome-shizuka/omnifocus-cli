function run(argv) {
    var resolved = resolveTaskLocator(argv, { id: "string", note: "string", appendNote: "string", due: "string", defer: "string", minutes: "number" }, ofuDoc);
    if (resolved.error) { errorExit(resolved.error); return; }
    if (resolved.flags.note && resolved.flags.appendNote) { errorExit("Cannot use both --note and --append-note"); return; }
    if (resolved.flags.minutes !== null && isNaN(resolved.flags.minutes)) { errorExit("--minutes requires a number"); return; }

    var t = resolved.task;
    var changes = [];

    if (resolved.flags.note) {
        t.note = resolved.flags.note;
        changes.push("note");
    }
    if (resolved.flags.appendNote) {
        var existing = "";
        try { existing = t.note() || ""; } catch(e) {}
        t.note = existing + resolved.flags.appendNote;
        changes.push("note (appended)");
    }
    if (resolved.flags.due) {
        var d = parseDate(resolved.flags.due);
        if (!d || isNaN(d.getTime())) { errorExit("Invalid date: " + resolved.flags.due + " (expected YYYY-MM-DD or YYYY-MM-DDTHH:MM)"); return; }
        t.dueDate = d;
        changes.push("due:" + resolved.flags.due);
    }
    if (resolved.flags.defer) {
        var dd = parseDate(resolved.flags.defer);
        if (!dd || isNaN(dd.getTime())) { errorExit("Invalid date: " + resolved.flags.defer + " (expected YYYY-MM-DD or YYYY-MM-DDTHH:MM)"); return; }
        t.deferDate = dd;
        changes.push("defer:" + resolved.flags.defer);
    }
    if (resolved.flags.minutes) {
        t.estimatedMinutes = resolved.flags.minutes;
        changes.push("~" + resolved.flags.minutes + "min");
    }

    if (changes.length === 0) {
        errorExit("update-task requires at least one flag (--note, --append-note, --due, --defer, --minutes)");
        return;
    }
    success("Updated: " + t.name() + " [" + changes.join(", ") + "]");
}
