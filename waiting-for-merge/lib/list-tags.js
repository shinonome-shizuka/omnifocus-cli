function run() {
    function walkTags(container, prefix) {
        var tags = container.tags();
        for (var i = 0; i < tags.length; i++) {
            console.log(prefix + "🏷 " + tags[i].name() + "  [" + tags[i].id() + "]");
            walkTags(tags[i], prefix + "  ");
        }
    }

    walkTags(ofuDoc, "");
}
