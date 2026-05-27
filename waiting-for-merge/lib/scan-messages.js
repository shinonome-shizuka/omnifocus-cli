function run(argv) {
    var parsed = parseArgs(argv, { hours: "number", keywords: "string", limit: "number", dryRun: "string" });
    if (parsed.error) { errorExit(parsed.error); return; }

    var dryRun = parsed.flags.dryRun !== null;
    var hours = parsed.flags.hours || 0;
    var customKeywords = parsed.flags.keywords || null;

    // Load config
    var ofuHome = OFU_HOME;
    var configPath = ofuHome + "/lib/scan-messages-config.json";
    var config = {};
    try {
        var fm = $.NSFileManager.defaultManager;
        var nsData = fm.contentsAtPath(configPath);
        if (nsData) {
            var nsStr = $.NSString.alloc.initWithDataEncoding(nsData, $.NSUTF8StringEncoding);
            config = JSON.parse(nsStr.js);
        }
    } catch(e) {}

    if (!hours) hours = config.hours || 24;
    var keywords = customKeywords ? customKeywords.split(",").map(function(k) { return k.trim(); }) : (config.keywords || []);

    if (keywords.length === 0) {
        errorExit("No keywords configured. Use --keywords or edit scan-messages-config.json");
        return;
    }

    // Apple epoch: 2001-01-01 00:00:00 UTC in nanoseconds
    var now = new Date();
    var appleEpochBase = new Date("2001-01-01T00:00:00Z").getTime();
    var cutoffMs = now.getTime() - hours * 3600 * 1000;
    var cutoffApple = Math.floor((cutoffMs - appleEpochBase) * 1000000);

    var dbPath = $.NSHomeDirectory().js + "/Library/Messages/chat.db";
    var limit = parsed.flags.limit || 200;

    var sql = "SELECT m.ROWID, m.text, m.date, h.id, m.is_from_me " +
        "FROM message m LEFT JOIN handle h ON m.handle_id = h.ROWID " +
        "WHERE m.text IS NOT NULL AND m.date > " + cutoffApple + " " +
        "ORDER BY m.date DESC LIMIT " + limit;

    var output = runSqlite(dbPath, sql);
    if (output === null) return;

    if (!output || output.trim() === "") {
        success("No messages found in the last " + hours + " hours.");
        return;
    }

    var messages;
    try {
        messages = JSON.parse(output);
    } catch(e) {
        errorExit("Failed to parse sqlite output: " + output.substring(0, 200));
        return;
    }

    if (!Array.isArray(messages) || messages.length === 0) {
        success("No messages found in the last " + hours + " hours.");
        return;
    }

    // Load dedup state
    var statePath = ofuHome + "/.scan-state.json";
    var seen = {};
    try {
        var stateData = fm.contentsAtPath(statePath);
        if (stateData) {
            var stateStr = $.NSString.alloc.initWithDataEncoding(stateData, $.NSUTF8StringEncoding);
            seen = JSON.parse(stateStr.js);
        }
    } catch(e) {}

    // Match keywords
    var matched = [];
    for (var i = 0; i < messages.length; i++) {
        var msg = messages[i];
        if (msg.is_from_me === 1 || msg.is_from_me === "1") continue;
        if (!msg.text) continue;
        if (seen[msg.ROWID]) continue;

        var text = msg.text;
        for (var k = 0; k < keywords.length; k++) {
            if (text.indexOf(keywords[k]) !== -1) {
                var msgDate = new Date(appleEpochBase + parseInt(msg.date) / 1000000);
                matched.push({
                    rowid: msg.ROWID,
                    text: text,
                    sender: msg.id || "unknown",
                    date: msgDate
                });
                break;
            }
        }
    }

    if (matched.length === 0) {
        success("No matching messages found in the last " + hours + " hours.");
        return;
    }

    // Dry run: just show results
    if (dryRun) {
        var lines = ["[DRY RUN] " + matched.length + " message(s) matched:\n"];
        for (var j = 0; j < matched.length; j++) {
            lines.push("  " + formatDate(matched[j].date) + " | " + matched[j].sender);
            lines.push("  " + truncate(matched[j].text, 120));
            lines.push("");
        }
        success(lines.join("\n"));
        return;
    }

    // Create tasks in OmniFocus Inbox
    var created = 0;
    for (var m = 0; m < matched.length; m++) {
        var item = matched[m];
        var taskName = truncate(item.text.replace(/\n/g, " "), 100);
        var taskNote = "From: " + item.sender + "\nDate: " + formatDate(item.date) + "\n\n" + item.text;

        var t = ofuApp.Task({name: taskName});
        t.note = taskNote;
        ofuDoc.inboxTasks.push(t);
        seen[item.rowid] = true;
        created++;
    }

    // Save dedup state
    try {
        var stateJson = JSON.stringify(seen);
        var nsJson = $.NSString.alloc.initWithUTF8String(stateJson);
        nsJson.writeToFileAtomicallyEncodingError(statePath, true, $.NSUTF8StringEncoding, null);
    } catch(e) {}

    success("Created " + created + " task(s) in Inbox from " + matched.length + " matched message(s).");
}

function runSqlite(dbPath, sql) {
    try {
        var pipe = $.NSPipe.alloc.init;
        var task = $.NSTask.alloc.init;
        task.executableURL = $.NSURL.fileURLWithPath("/usr/bin/sqlite3");
        var args = $.NSMutableArray.alloc.init;
        args.addObject($(dbPath));
        args.addObject($("-json"));
        args.addObject($("-header"));
        args.addObject($(sql));
        task.arguments = args;
        task.standardOutput = pipe;
        task.launchAndReturnError(null);
        task.waitUntilExit;
        var data = pipe.fileHandleForReading.readDataToEndOfFile;
        var str = $.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding);
        return str.js;
    } catch(e) {
        errorExit("sqlite3 error: " + e.message + ". Grant Full Disk Access to the terminal.");
        return null;
    }
}

function formatDate(d) {
    var y = d.getFullYear();
    var m = ("0" + (d.getMonth() + 1)).slice(-2);
    var day = ("0" + d.getDate()).slice(-2);
    var h = ("0" + d.getHours()).slice(-2);
    var min = ("0" + d.getMinutes()).slice(-2);
    return y + "-" + m + "-" + day + " " + h + ":" + min;
}

function truncate(s, max) {
    if (s.length <= max) return s;
    return s.substring(0, max) + "...";
}
