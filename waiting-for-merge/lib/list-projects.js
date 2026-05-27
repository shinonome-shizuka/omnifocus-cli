function run() {
    function walk(container, prefix) {
        var projs = container.projects();
        for (var i = 0; i < projs.length; i++) {
            console.log(prefix + projs[i].name() + "  [" + projs[i].id() + "]");
        }
        var folders = container.folders();
        for (var j = 0; j < folders.length; j++) {
            console.log(prefix + "📁 " + folders[j].name() + "/");
            walk(folders[j], prefix + "  ");
        }
    }

    walk(ofuDoc, "");
}
