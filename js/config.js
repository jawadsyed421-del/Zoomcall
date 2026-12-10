// ---------------------------------------------------------------
// Everything you'd want to change lives here.
// ---------------------------------------------------------------
window.APP_CONFIG = {
  // Leave empty for no product name anywhere (icon only).
  brandName: "",
  brandColor: "#0b5cff",

  // The call
  meetingTitle: "Ali Hemani's Meeting",
  meetingId: "845 2210 9931",
  hostName: "Ali Hemani",
  hostInitials: "AH",
  hostTitle: "Host",

  // Name on your own camera tile (the stage laptop). Pre-filled in the lobby.
  yourName: "Participant",

  // ---- What he says, in order ----
  // Each press of "next" on the clicker plays the next part.
  //   start / end : the part where he TALKS (seconds into the video)
  //   waitUntil   : after "end" he sits silently until this time; that silent
  //                 stretch loops (with the thinking sound) until the next click.
  // A part with no "end" plays to the end of the file.
  // A plain file name ("videos/x.mp4") also works = play the whole file.
  clips: [
    { src: "videos/clip1.mp4", start: 0,    end: 23.5, waitUntil: 27.1 },
    { src: "videos/clip1.mp4", start: 27.1, end: 32.6, waitUntil: 37.0 },
    { src: "videos/clip1.mp4", start: 36.9 },
  ],

  // Sound that loops while he's silent, waiting for the next click.
  thinkingSound: "videos/thinking.mp3",
  thinkingVolume: 0.6,

  // Optional: a silent clip of him just listening / nodding.
  // It loops between clips so he never looks frozen. null = hold last frame.
  idleClip: null, // e.g. "videos/idle.mp4"

  // Cross-fade time between clips (ms). 0 = hard cut.
  fadeMs: 180,

  // Calling: ring for this long, then he "picks up".
  connectDelayMs: 4000,
  // true = keep ringing until the clicker is pressed (exact timing on stage).
  answerOnClick: false,
  // Play a ringback tone while calling.
  ringSound: true,

  // After the last clip, the next press ends the call.
  endCallAfterLastClip: true,

  // Hide toolbar + mouse cursor after this many ms without mouse movement.
  autoHideMs: 2500,

  // Show the red "Recording…" badge.
  showRecording: false,

  // Attendee count (you + host for a 1:1 call).
  participantCount: 2,

  // Chat messages that appear by themselves. Empty for a 1:1 call.
  chatScript: [],
};

// ---- Clicker / keyboard ----
// Next:  → / PageDown / ↓ / Space / Enter   (most presentation clickers send PageDown)
// Back:  ← / PageUp / ↑
// F = fullscreen,  I = show which clip is playing (for you, hides after 2s)
