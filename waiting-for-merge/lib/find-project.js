function run(argv) {
    var keyword = argv[0];
    if (!keyword) {
        errorExit("find-project requires a keyword");
        return;
    }

    function search(container, path) {
        var projs = container.projects();
        for (var i = 0; i < projs.length; i++) {
            var p = projs[i];
            if (p.name().indexOf(keyword) !== -1) {
                console.log(path + p.name() + "  [" + p.id() + "]");
            }
        }
        var folders = container.folders();
        for (var j = 0; j < folders.length; j++) {
            search(folders[j], path + folders[j].name() + " / ");
        }
    }

    search(ofuDoc, "");
}
