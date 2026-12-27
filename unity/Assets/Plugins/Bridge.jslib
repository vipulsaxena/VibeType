// The page builds the letters and hands them over here. `window.vibeShare` is set by src/unity/main.ts.
mergeInto(LibraryManager.library, {
  VibeScene: function () {
    var text = window.vibeShare.scene, size = lengthBytesUTF8(text) + 1, at = _malloc(size);
    stringToUTF8(text, at, size);
    return at;
  },
  VibeFree: function (at) { _free(at); },
  VibeFloats: function (mesh, what, at) { HEAPF32.set(window.vibeShare.meshes[mesh][["pos", "nor", "uv"][what]], at >> 2); },
  VibeIndex: function (mesh, at) { HEAPU32.set(window.vibeShare.meshes[mesh].index, at >> 2); },
  VibePicture: function (at, size) { window.vibeShare.picture(new Blob([HEAPU8.slice(at, at + size)], { type: "image/png" })); },
  VibeReady: function () { window.vibeShare.ready(); }
});
