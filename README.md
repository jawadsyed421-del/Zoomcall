# Stage video call

A video-call style page for a stage talk: the audience sees a "call" with Ali Hemani, where his recorded clips play part by part, advanced with a presentation clicker.

## Run

Needs [Node.js](https://nodejs.org). On Windows, double-click `START.bat`, or:

```
node server.js
```

then open http://localhost:5173 in Chrome and allow the camera.

## Controls

| Key | Action |
|---|---|
| → / PageDown / ↓ / Space / Enter | Next (join → call → next part → end call) |
| ← / PageUp / ↑ | Replay previous part |
| F | Full screen |
| I | Show which part is playing (2 s) |

## Setup

Everything is in `js/config.js`: names, the video file and the split points of each part (`start`, `end`, `waitUntil`), the thinking sound and its volume, ring time, and more.
