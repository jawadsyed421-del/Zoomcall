(function () {
  "use strict";
  const C = window.APP_CONFIG;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  // ---------- fill text from config ----------
  document.documentElement.style.setProperty("--brand", C.brandColor);
  document.documentElement.style.setProperty("--fade", (C.fadeMs || 0) + "ms");
  const fill = (cls, val) => $$("." + cls).forEach((el) => (el.textContent = val));
  fill("brand-name", C.brandName);
  fill("meeting-title", C.meetingTitle);
  fill("meeting-id", C.meetingId);
  fill("host-name", C.hostName);
  fill("host-initials", C.hostInitials);
  fill("host-title", C.hostTitle);
  document.title = C.brandName ? C.meetingTitle + " | " + C.brandName : C.meetingTitle;
  if (!C.showRecording) $("#rec-badge").style.display = "none";

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  };
  const activeScreen = () => ($(".screen.active") || {}).id;
  function show(id) {
    $$(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
    // Drop focus so a clicker "Space/Enter" never re-presses the last button.
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  // ---------- camera ----------
  let camStream = null;
  let camOn = true;
  async function startCamera() {
    if (camStream || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return applyCam();
    try {
      camStream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false });
      ["#preview-video", "#self-video", "#connect-cam"].forEach((s) => ($(s).srcObject = camStream));
    } catch (e) {
      camOn = false;
    }
    applyCam();
  }
  function applyCam() {
    const on = camOn && !!camStream;
    if (camStream) camStream.getVideoTracks().forEach((t) => (t.enabled = on));
    $("#screen-lobby .preview").classList.toggle("cam-on", on);
    $("#self-tile").classList.toggle("cam-on", on);
    $("#connect-cam").classList.toggle("on", on);
    $("#screen-connecting").classList.toggle("has-cam", on);
    $("#pv-cam").classList.toggle("off", !on);
    $("#pv-cam").innerHTML = on ? '<i class="ti ti-video"></i>' : '<i class="ti ti-video-off"></i>';
    $("#tb-cam").innerHTML = on
      ? '<i class="ti ti-video"></i><span>Stop Video</span>'
      : '<i class="ti ti-video-off red"></i><span>Start Video</span>';
  }
  function stopCamera() {
    if (camStream) camStream.getTracks().forEach((t) => t.stop());
    camStream = null;
  }
  function toggleCam() {
    if (!camStream && !camOn) { camOn = true; return startCamera(); }
    camOn = !camOn;
    applyCam();
  }

  // ---------- mic (visual only) ----------
  let micOn = false;
  function applyMic() {
    $("#tb-mic").innerHTML = micOn
      ? '<i class="ti ti-microphone"></i><span>Mute</span>'
      : '<i class="ti ti-microphone-off red"></i><span>Unmute</span>';
    $("#self-mic-icon").className = micOn ? "ti ti-microphone" : "ti ti-microphone-off mic-off";
    $("#pv-mic").classList.toggle("off", !micOn);
    $("#pv-mic").innerHTML = micOn ? '<i class="ti ti-microphone"></i>' : '<i class="ti ti-microphone-off"></i>';
    renderParticipants();
  }

  // ---------- 1. landing -> launch -> lobby ----------
  function openMeeting() {
    show("screen-launch");
    startCamera();
    setTimeout(() => show("screen-lobby"), 1800);
  }
  $("#btn-open").addEventListener("click", openMeeting);

  const nameInput = $("#your-name");
  const savedName = store.get("mt_name");
  nameInput.value = (savedName && savedName !== "TEDx Stage" ? savedName : "") || C.yourName || "";
  const syncInitials = () => ($("#preview-initials").textContent = initials(nameInput.value) || "You");
  nameInput.addEventListener("input", () => { $("#name-error").textContent = ""; syncInitials(); });
  $("#pv-cam").addEventListener("click", toggleCam);
  $("#pv-mic").addEventListener("click", () => { micOn = !micOn; applyMic(); });

  // ---------- ringback tone ----------
  let ringCtx = null, ringInt = null;
  function startRing() {
    if (!C.ringSound) return;
    try {
      ringCtx = new (window.AudioContext || window.webkitAudioContext)();
      const burst = () => {
        const t = ringCtx.currentTime;
        const g = ringCtx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.08, t + 0.05);
        g.gain.setValueAtTime(0.08, t + 1.9);
        g.gain.linearRampToValueAtTime(0, t + 2);
        g.connect(ringCtx.destination);
        [440, 480].forEach((f) => {
          const o = ringCtx.createOscillator();
          o.frequency.value = f;
          o.connect(g);
          o.start(t);
          o.stop(t + 2);
        });
      };
      burst();
      ringInt = setInterval(burst, 4000);
    } catch (e) {}
  }
  function stopRing() {
    clearInterval(ringInt);
    if (ringCtx) { ringCtx.close().catch(() => {}); ringCtx = null; }
  }

  // ---------- clip player ----------
  // Each "part" = a stretch where he talks, optionally followed by a silent
  // stretch that loops (with the thinking sound) until the next click.
  // Two players (A/B) take turns so a part from a different file is preloaded.
  const CLIPS = (C.clips || []).map((c) => (typeof c === "string" ? { src: c } : c));
  const vA = $("#hv-a"), vB = $("#hv-b"), vIdle = $("#hv-idle");
  const players = [vA, vB];
  let clipIdx = -1;      // part currently on screen (-1 = none yet)
  let current = null;    // element currently visible
  let inCall = false;
  let waiting = false;   // true while he sits silently waiting for the next click
  [vA, vB, vIdle].forEach((v) => {
    v.addEventListener("contextmenu", (e) => e.preventDefault());
    v.disablePictureInPicture = true;
  });

  // thinking sound
  const sfx = C.thinkingSound ? new Audio(C.thinkingSound) : null;
  if (sfx) { sfx.loop = true; sfx.preload = "auto"; }
  function startThinking() {
    if (!sfx || !inCall) return;
    sfx.volume = C.thinkingVolume == null ? 0.6 : C.thinkingVolume;
    sfx.currentTime = 0;
    sfx.play().catch(() => {});
  }
  function stopThinking() { if (sfx) sfx.pause(); }

  function load(el, src) {
    if (!src) return;
    if (el.dataset.src !== src) { el.dataset.src = src; el.src = src; el.load(); }
  }

  function unlockMedia() {
    // Runs inside a click/keypress so the browser later allows sound.
    if (CLIPS[0]) load(vA, CLIPS[0].src);
    if (C.idleClip) load(vIdle, C.idleClip);
    const media = [vA, vB, vIdle].filter((v) => v.dataset.src);
    if (sfx) media.push(sfx);
    media.forEach((v) => {
      v.volume = 0;
      const p = v.play();
      if (p && p.then) p.then(() => { v.pause(); v.currentTime = 0; v.volume = 1; }).catch(() => { v.volume = 1; });
    });
  }

  function reveal(el) {
    [vA, vB, vIdle].forEach((v) => v.classList.toggle("show", v === el));
    current = el;
    setTimeout(() => {
      [vA, vB, vIdle].forEach((v) => { if (v !== current) v.pause(); });
    }, (C.fadeMs || 0) + 50);
  }

  let playToken = 0;
  function playClip(i) {
    if (i < 0 || i >= CLIPS.length) return;
    const token = ++playToken;            // only the latest press wins
    const clip = CLIPS[i];
    stopThinking();
    waiting = false;
    clipIdx = i;
    flashCounter();

    // Same file already on screen: just jump to the part (no cut needed).
    if (current && current !== vIdle && current.dataset.src === clip.src && current.readyState >= 1) {
      try { current.currentTime = clip.start || 0; } catch (e) {}
      current.muted = false; current.volume = 1;
      current.play().catch(() => {});
      return;
    }

    const el = players[i % 2];            // part i uses slot i%2, so a different next file preloads in the other
    load(el, clip.src);
    el.muted = false;
    el.volume = 1;
    const start = () => {
      if (token !== playToken) return;
      try { el.currentTime = clip.start || 0; } catch (e) {}
      const p = el.play();
      const after = () => {
        if (token !== playToken) return;
        reveal(el);
        $("#speaker-tile").classList.remove("no-video");
        const next = CLIPS[i + 1];
        if (next && next.src !== clip.src) load(players[(i + 1) % 2], next.src); // preload next file
      };
      if (p && p.then) p.then(after).catch(() => {
        el.muted = true;                      // sound blocked: play muted, unmute on next input
        el.play().then(after).catch(() => {});
        toast("Click anywhere to turn on sound");
        const unmute = () => { el.muted = false; };
        document.addEventListener("click", unmute, { once: true });
        document.addEventListener("keydown", unmute, { once: true });
      });
      else after();
    };
    if (el.readyState >= 2) start(); else el.addEventListener("canplay", start, { once: true });
  }

  // Watch the playhead: when a part's talking ends, switch to "waiting".
  function enterWaiting() {
    waiting = true;
    const clip = CLIPS[clipIdx];
    if (clip.waitUntil != null) { startThinking(); return; }   // keep playing the silent stretch
    if (C.idleClip) { vIdle.currentTime = 0; vIdle.play().then(() => reveal(vIdle)).catch(() => {}); }
    else if (current) current.pause();                         // hold the frame
    if (clipIdx < CLIPS.length - 1) startThinking();
  }
  function watch() {
    requestAnimationFrame(watch);
    check();
  }
  function check() {
    if (!inCall || !current || current === vIdle || clipIdx < 0) return;
    const clip = CLIPS[clipIdx];
    const t = current.currentTime;
    if (!waiting && clip.end != null && t >= clip.end) enterWaiting();
    if (waiting && clip.waitUntil != null && t >= clip.waitUntil - 0.08) {
      try { current.currentTime = clip.end; } catch (e) {}        // loop the silent stretch
    }
  }
  requestAnimationFrame(watch);
  vA.addEventListener("timeupdate", check);
  vB.addEventListener("timeupdate", check);

  function onClipEnded(e) {
    if (e.target !== current || waiting) return;
    waiting = true;
    if (C.idleClip) { vIdle.currentTime = 0; vIdle.play().then(() => reveal(vIdle)).catch(() => {}); }
    if (clipIdx < CLIPS.length - 1) startThinking();
    else if (C.endCallAfterLastClip) setTimeout(hostEndsCall, 800);   // last part done: "call ended" pop-up
  }
  vA.addEventListener("ended", onClipEnded);
  vB.addEventListener("ended", onClipEnded);

  [vA, vB].forEach((v) => {
    v.addEventListener("error", () => {
      console.warn("Clip not found:", v.dataset.src, "— put it in /videos and list it in js/config.js");
      if (v === current || clipIdx <= 0) $("#speaker-tile").classList.add("no-video");
    });
    v.addEventListener("waiting", () => { if (v === current) waitStart(); });
    v.addEventListener("playing", () => { if (v === current) hideReconnect(); });
  });
  let waitTimer = null;
  function waitStart() { clearTimeout(waitTimer); waitTimer = setTimeout(() => $("#host-reconnect").classList.add("show"), 1500); }
  function hideReconnect() { clearTimeout(waitTimer); $("#host-reconnect").classList.remove("show"); }

  function nextClip() {
    if (clipIdx + 1 < CLIPS.length) playClip(clipIdx + 1);
    else if (C.endCallAfterLastClip) hostEndsCall();
  }
  function prevClip() {
    if (clipIdx > 0) playClip(clipIdx - 1);
    else if (clipIdx === 0) playClip(0);
  }

  let counterT = null;
  function flashCounter(force) {
    const el = $("#clip-counter");
    if (!force && !el.classList.contains("show")) return;
    el.textContent = "Part " + (clipIdx + 1) + " / " + CLIPS.length + (waiting ? " · waiting" : "");
    el.classList.add("show");
    clearTimeout(counterT);
    counterT = setTimeout(() => el.classList.remove("show"), 2000);
  }

  // ---------- 2. call ----------
  let connectTimers = [];
  let ringing = false;
  let myName = "";
  function placeCall() {
    const name = nameInput.value.trim();
    if (!name) { $("#name-error").textContent = "Enter your name to join"; nameInput.focus(); return; }
    $("#name-error").textContent = "";
    if ($("#remember-name").checked) store.set("mt_name", name);
    myName = name;
    unlockMedia();
    show("screen-connecting");
    applyCam();
    startRing();
    ringing = true;
    $("#connect-status").textContent = "Ringing…";
    if (!C.answerOnClick) connectTimers = [setTimeout(answer, C.connectDelayMs)];
  }
  $("#btn-call").addEventListener("click", placeCall);
  function answer() {
    if (!ringing) return;
    ringing = false;
    stopRing();
    $("#connect-status").textContent = "Connecting…";
    setTimeout(enterMeeting, 600);
  }
  $("#btn-cancel-call").addEventListener("click", () => {
    connectTimers.forEach(clearTimeout);
    ringing = false;
    stopRing();
    show("screen-lobby");
  });

  // ---------- 3. meeting ----------
  let joinedAt = 0;
  let timerInt = null;
  let chatTimers = [];
  let handRaised = false;

  function enterMeeting() {
    inCall = true;
    joinedAt = Date.now();
    show("screen-meeting");
    $("#self-name").textContent = myName;
    $("#self-name-big").textContent = myName;
    applyCam(); applyMic();
    clipIdx = -1; current = null;
    playClip(0);
    startTimer();
    startChatScript();
    renderParticipants();
    $("#pcount").textContent = C.participantCount;
    $("#tb-pcount").textContent = C.participantCount;
    bumpIdle();
  }

  function startTimer() {
    clearInterval(timerInt);
    const tick = () => {
      const s = Math.max(0, Math.floor((Date.now() - joinedAt) / 1000));
      const pad = (n) => String(n).padStart(2, "0");
      $("#mt-timer").textContent = pad(Math.floor(s / 3600)) + ":" + pad(Math.floor((s % 3600) / 60)) + ":" + pad(s % 60);
    };
    tick();
    timerInt = setInterval(tick, 1000);
  }

  // ---------- participants ----------
  const FIRST = ["Aarav","Priya","Rahul","Sana","Arjun","Fatima","Vikram","Neha","Imran","Ananya","Rohan","Zoya","Karan","Meera","Aditya","Ayesha","Siddharth","Pooja","Faizan","Kavya"];
  const LAST = ["Sharma","Verma","Khan","Mehta","Sheikh","Rao","Gupta","Ali","Patel","Singh","Iyer","Qureshi","Reddy","Joshi","Malik"];
  const COLORS = ["#7b61ff","#e8590c","#2b8a3e","#c2255c","#1971c2","#5f3dc4","#d9480f","#0b7285","#a61e4d","#364fc7"];
  const attendees = [];
  for (let i = 0; i < Math.max(0, C.participantCount - 2); i++) {
    const f = FIRST[(i * 7) % FIRST.length], l = LAST[(i * 3 + Math.floor(i / FIRST.length)) % LAST.length];
    attendees.push({ name: f + " " + l, cam: i % 5 === 0 });
  }
  function initials(n) {
    return (n || "").trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase();
  }
  function esc(s) { const d = document.createElement("div"); d.textContent = s; return d.innerHTML; }
  function pRow(name, role, color, mic, cam, hand) {
    return '<li><span class="p-av" style="background:' + color + '">' + esc(initials(name)) + "</span>" +
      '<span class="p-name">' + esc(name) + (role ? ' <span class="p-role">(' + role + ")</span>" : "") + "</span>" +
      '<span class="p-icons">' + (hand ? "✋" : "") +
      (mic ? '<i class="ti ti-microphone"></i>' : '<i class="ti ti-microphone-off mic-off"></i>') +
      (cam ? '<i class="ti ti-video"></i>' : '<i class="ti ti-video-off"></i>') + "</span></li>";
  }
  function renderParticipants() {
    const q = ($("#p-search").value || "").toLowerCase();
    let html = "";
    if (!q || C.hostName.toLowerCase().includes(q)) html += pRow(C.hostName, C.hostTitle, C.brandColor, true, true);
    if (myName && (!q || myName.toLowerCase().includes(q))) html += pRow(myName, "Me", "#495057", micOn, camOn && !!camStream, handRaised);
    attendees.forEach((a, i) => {
      if (!q || a.name.toLowerCase().includes(q)) html += pRow(a.name, "", COLORS[i % COLORS.length], false, a.cam);
    });
    $("#plist").innerHTML = html;
  }
  $("#p-search").addEventListener("input", renderParticipants);

  // ---------- chat ----------
  let unread = 0;
  function addMsg(from, text, me) {
    const time = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const el = document.createElement("div");
    el.className = "msg" + (me ? " me" : "");
    el.innerHTML = '<div class="msg-head"><b>' + esc(me ? "Me" : from) + "</b> to Everyone · " + time + '</div><div class="msg-body">' + esc(text) + "</div>";
    const list = $("#chat-list");
    list.appendChild(el);
    list.scrollTop = list.scrollHeight;
    if (!me && !$("#panel-chat").classList.contains("open")) {
      unread++;
      $("#chat-badge").textContent = unread;
      $("#chat-badge").classList.add("show");
    }
  }
  function startChatScript() {
    chatTimers.forEach(clearTimeout);
    $("#chat-list").innerHTML = "";
    chatTimers = (C.chatScript || []).map((m) => setTimeout(() => addMsg(m.from, m.text), m.at * 1000));
  }
  function sendChat() {
    const ta = $("#chat-text");
    const v = ta.value.trim();
    if (!v) return;
    addMsg(myName, v, true);
    ta.value = "";
  }
  $("#chat-send").addEventListener("click", sendChat);
  $("#chat-text").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendChat(); }
  });

  // ---------- panels ----------
  function togglePanel(which) {
    const p = $("#panel-" + which);
    const other = which === "chat" ? "participants" : "chat";
    const opening = !p.classList.contains("open");
    if (window.innerWidth <= 900) $("#panel-" + other).classList.remove("open");
    p.classList.toggle("open", opening);
    $("#tb-" + which).classList.toggle("on", opening);
    if (window.innerWidth <= 900) $("#tb-" + other).classList.remove("on");
    if (which === "chat" && opening) {
      unread = 0;
      $("#chat-badge").classList.remove("show");
      setTimeout(() => $("#chat-text").focus(), 50);
    }
  }
  $("#tb-participants").addEventListener("click", () => togglePanel("participants"));
  $("#tb-chat").addEventListener("click", () => togglePanel("chat"));
  $$("[data-close]").forEach((b) => b.addEventListener("click", () => togglePanel(b.dataset.close)));

  // ---------- toolbar ----------
  $("#tb-mic").addEventListener("click", () => { micOn = !micOn; applyMic(); });
  $("#tb-cam").addEventListener("click", toggleCam);
  $("#tb-share").addEventListener("click", () => toast("Host disabled participant screen sharing."));
  $("#tb-ai").addEventListener("click", () => toast("AI Companion isn't enabled for this meeting."));

  const pops = { "#btn-info": "#pop-info", "#btn-view": "#pop-view", "#tb-react": "#pop-react", "#tb-more": "#pop-more", "#tb-leave": "#pop-leave" };
  Object.keys(pops).forEach((btn) => {
    $(btn).addEventListener("click", (e) => {
      e.stopPropagation();
      const p = $(pops[btn]);
      const was = p.classList.contains("open");
      closePops();
      if (!was) p.classList.add("open");
    });
  });
  function closePops() { $$(".popover.open").forEach((p) => p.classList.remove("open")); }
  document.addEventListener("click", (e) => { if (!e.target.closest(".popover")) closePops(); });

  $$("#pop-react .emoji-row button").forEach((b) => b.addEventListener("click", () => { floatReaction(b.textContent); closePops(); }));
  function floatReaction(em) {
    const s = document.createElement("span");
    s.textContent = em;
    $("#reaction-float").appendChild(s);
    setTimeout(() => s.remove(), 2700);
  }
  function toggleHand() {
    handRaised = !handRaised;
    $("#react-raise").textContent = handRaised ? "✋ Lower Hand" : "✋ Raise Hand";
    $("#btn-raise").textContent = handRaised ? "Lower hand" : "Raise hand";
    $("#self-name").textContent = (handRaised ? "✋ " : "") + myName;
    renderParticipants();
    closePops();
  }
  $("#react-raise").addEventListener("click", toggleHand);
  $("#btn-raise").addEventListener("click", toggleHand);

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  }
  $$("[data-act]").forEach((b) => b.addEventListener("click", () => {
    const a = b.dataset.act;
    if (a === "fullscreen") toggleFullscreen();
    else if (a === "captions") toast("Captions haven't been enabled by the host.");
    else if (a === "settings") toast("Settings are unavailable during this call.");
    closePops();
  }));

  // ---------- stage mode: auto-hide toolbar + cursor ----------
  let idleT = null;
  function bumpIdle() {
    const m = $("#screen-meeting");
    m.classList.remove("idle");
    clearTimeout(idleT);
    if (C.autoHideMs > 0) idleT = setTimeout(() => {
      if (!$(".popover.open") && !$(".panel.open")) m.classList.add("idle");
    }, C.autoHideMs);
  }
  document.addEventListener("mousemove", () => { if (inCall) bumpIdle(); });

  // ---------- leave / end ----------
  function cleanupMeeting() {
    inCall = false;
    clearInterval(timerInt);
    chatTimers.forEach(clearTimeout);
    [vA, vB, vIdle].forEach((v) => { v.pause(); v.classList.remove("show"); });
    stopThinking();
    current = null;
    hideReconnect();
    $$(".panel.open").forEach((p) => p.classList.remove("open"));
    $$(".tb-btn.on").forEach((b) => b.classList.remove("on"));
    unread = 0; $("#chat-badge").classList.remove("show");
    handRaised = false;
    $("#screen-meeting").classList.remove("idle");
    stopCamera();
  }
  $("#leave-confirm").addEventListener("click", () => {
    cleanupMeeting();
    $("#left-title").textContent = "You have left the meeting";
    show("screen-left");
  });
  function hostEndsCall() {
    if (!inCall) return;
    [vA, vB, vIdle].forEach((v) => v.pause());
    stopThinking();
    inCall = false;
    $("#modal-ended").classList.add("open");
  }
  $("#ended-ok").addEventListener("click", closeEnded);
  function closeEnded() {
    $("#modal-ended").classList.remove("open");
    cleanupMeeting();
    $("#left-title").textContent = "The meeting has ended";
    show("screen-left");
  }
  function rejoin() {
    camOn = true;
    show("screen-lobby");
    startCamera();
  }
  $("#btn-rejoin").addEventListener("click", rejoin);

  // ---------- clicker / keyboard ----------
  const NEXT = ["ArrowRight", "PageDown", "ArrowDown", " ", "Enter"];
  const PREV = ["ArrowLeft", "PageUp", "ArrowUp"];
  document.addEventListener("keydown", (e) => {
    const t = e.target;
    const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA");
    const scr = activeScreen();
    if (typing && !(scr === "screen-lobby" && e.key === "Enter")) return;
    if (e.key === "f" || e.key === "F") { toggleFullscreen(); return; }
    if ((e.key === "i" || e.key === "I") && scr === "screen-meeting") { flashCounter(true); return; }
    const isNext = NEXT.includes(e.key), isPrev = PREV.includes(e.key);
    if (!isNext && !isPrev) return;
    e.preventDefault();
    if (t && t.tagName === "BUTTON") t.blur();
    if (e.repeat) return;
    if (scr === "screen-landing" && isNext) openMeeting();
    else if (scr === "screen-lobby" && isNext) placeCall();
    else if (scr === "screen-connecting" && isNext) answer();
    else if (scr === "screen-meeting") {
      if ($("#modal-ended").classList.contains("open")) { if (isNext) closeEnded(); return; }
      if (!inCall) return;
      isNext ? nextClip() : prevClip();
    } else if (scr === "screen-left" && isNext) rejoin();
  });

  // ---------- toast ----------
  let toastT = null;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove("show"), 3200);
  }

  syncInitials();
})();
