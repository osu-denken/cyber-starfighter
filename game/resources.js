// Defer disposal until shared resources are no longer referenced by the scene.
export function createResourceManager(getScene) {
    const retired = new Set();
    function resources(object, visit) {
        object.traverse(node => {
            if (node.geometry) visit(node.geometry);
            if (node.material) for (const material of [].concat(node.material)) visit(material);
        });
    }
    return {
        retire(object) {
            object.removeFromParent ? object.removeFromParent() : object.parent?.remove(object);
            resources(object, resource => retired.add(resource));
        },
        release() {
            if (!retired.size) return;
            resources(getScene(), resource => retired.delete(resource));
            for (const resource of retired) resource.dispose();
            retired.clear();
        }
    };
}
