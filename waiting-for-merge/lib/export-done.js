// export-done.js — Export completed/dropped tasks from OmniFocus
function run(argv) {
    var aliases = {
        "-p": "--project", "-f": "--from", "-t": "--to",
        "-F": "--format", "-o": "--output", "-n": "--with-notes",
        "-d": "--with-dropped", "-D": "--dropped-only", "-v": "--verbose"
    };
    var spec = {
        project: "string", from: "string", to: "string",
        format: "string", output: "string",
        withNotes: "string", withDropped: "string",
        droppedOnly: "string", verbose: "string"
    };
    var parsed = parseArgs(argv, spec, aliases);
    if (parsed.error) { errorExit(parsed.error); return; }

    var options = {
        includeCompleted: parsed.flags.droppedOnly === null,
        includeDropped: parsed.flags.withDropped !== null || parsed.flags.droppedOnly !== null,
        projectFilter: parsed.flags.project || null,
        fromDate: parsed.flags.from || null,
        toDate: parsed.flags.to || null,
        withNotes: parsed.flags.withNotes !== null,
        verbose: parsed.flags.verbose !== null
    };

    var result = collectDoneTasks(ofuDoc, options);
    if (result.error) { errorExit(result.error); return; }

    var format = parsed.flags.format || "text";
    var output = "";

    if (format === "json") {
        output = JSON.stringify(result, null, 2);
    } else {
        output = formatText(result, options);
    }

    if (parsed.flags.output !== null) {
        var path = parsed.flags.output || "~/Desktop/ofu-export." + (format === "json" ? "json" : "txt");
        path = path.replace(/^~/, $.NSHomeDirectory().js);
        var ns = $.NSString.alloc.initWithString(output);
        if (!ns.writeToFileAtomicallyEncodingError(path, true, $.NSUTF8StringEncoding, null)) {
            errorExit("Failed to write to " + path);
            return;
        }
        success("Written to " + path);
    } else {
        console.log(output);
    }
}

function formatText(groups, options) {
    if (groups.length === 0) return "No completed tasks found";

    var lines = [];
    var totalTasks = 0;
    var showStatus = options.includeCompleted && options.includeDropped;

    for (var g = 0; g < groups.length; g++) {
        var header = "📁 ";
        header += groups[g].folder ? groups[g].folder + " / " : "";
        header += groups[g].project;
        lines.push(header);
        var taskCount = formatTaskLines(groups[g].tasks, lines, "  ", showStatus, options);
        totalTasks += taskCount;
        lines.push("");
    }

    lines.push(groups.length + " projects, " + totalTasks + " tasks exported");
    return lines.join("\n");
}

function formatTaskLines(tasks, lines, prefix, showStatus, options) {
    var count = 0;
    for (var i = 0; i < tasks.length; i++) {
        var t = tasks[i];
        count++;
        var line = prefix + "- " + t.name;
        if (t.status === "completed" && t.completedDate) {
            line += "  completed:" + t.completedDate.split("T")[0];
        } else if (t.status === "dropped" && t.droppedDate) {
            line += "  dropped:" + t.droppedDate.split("T")[0];
        }
        if (showStatus) line += "  [" + t.status + "]";
        if (t.tags && t.tags.length > 0) line += "  #" + t.tags.join(" #");
        if (options.verbose) {
            if (t.deferDate) line += "  defer:" + t.deferDate.split("T")[0];
            if (t.dueDate) line += "  due:" + t.dueDate.split("T")[0];
            if (t.estimatedMinutes) line += "  ~" + t.estimatedMinutes + "min";
        }
        lines.push(line);
        if (options.withNotes && t.note) {
            lines.push(prefix + "  " + t.note.replace(/\n/g, "\n" + prefix + "  "));
        }
        if (t.children) {
            count += formatTaskLines(t.children, lines, prefix + "  ", showStatus, options);
        }
    }
    return count;
}
