// `window.vibeUnity` is set by src/unity/renderer.ts.
mergeInto(LibraryManager.library, {
  VibeTape: function (at, room) { HEAPF32.set(window.vibeUnity.tape.subarray(0, room), at >> 2); },
  VibeBytes: function (slot, at) { HEAPU8.set(window.vibeUnity.load[slot], at); },
  VibeReady: function (most) { window.vibeUnity.ready(most); },
  VibeSay: function (at) { window.vibeUnity.said(UTF8ToString(at)); }
});
