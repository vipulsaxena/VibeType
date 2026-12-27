// `window.vibeUnity` is set by src/unity/renderer.ts.
mergeInto(LibraryManager.library, {
  VibeTape: function (at, room) { HEAPF32.set(window.vibeUnity.tape.subarray(0, room), at >> 2); },
  VibeBytes: function (slot, at) { HEAPU8.set(window.vibeUnity.load[slot], at); },
  // The page takes every touch and key itself. Unity listening too would crash it: its listeners may wait, which a browser only allows inside a frame.
  VibeReady__deps: ["$JSEvents"],
  VibeReady: function (most) {
    JSEvents.removeAllEventListeners();
    JSEvents.registerOrRemoveHandler = function () { return 0; };
    window.vibeUnity.ready(most);
  },
  VibeSay: function (at) { window.vibeUnity.said(UTF8ToString(at)); }
});
