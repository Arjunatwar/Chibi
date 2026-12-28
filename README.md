<p align="center">
  <img src="docs/chibi-icon.png" alt="Chibi logo" width="88" />
</p>

<h1 align="center">Chibi</h1>

<p align="center">
  A lightweight 3D Windows desktop companion powered by your own Google Gemini API key.<br />
  <a href="https://chibi-companion.vercel.app">Wishlist Website</a>
</p>

> **Status:** Source repository only. Public installer releases are intentionally paused until final polish and testing are complete.

---

## What Chibi Is

Chibi is a tray-only, always-on-top 3D desktop companion built with **Tauri v2 (Rust + Win32)**, **Three.js (WebGL)**, and a local **Node.js + Express** backend using **Google Gemini**. She sits cleanly on top of your Windows 10/11 desktop, stays out of your taskbar and Alt+Tab, pauses automatically during fullscreen games and videos, and interacts with your open windows and desktop icons through physical 20-bone animations.

---

## Voice and screen control in 1.4

Turn on **Voice** in Settings or from the tray. Speak directly to Chibi. Say “voice off” to release the microphone or type “voice on” to reconnect. For help in a supported application, enable **Share active window** and **Computer control**, bring the window forward and say “Use my computer to find tulips in this document”. Chibi checks the foreground window before each step. Say “stop sharing my screen” to revoke sharing. Press **Esc** to stop Voice and tracked work.

Detected speech and shared snapshots go to Google. Nearby voices can be picked up, and private content can appear in snapshots. Turn sharing off before opening sensitive material. Usage limits and charges may apply.

Try “move to the center then wave”, “add a note picnic ideas”, “research laptops under 80000 INR and make a spreadsheet”, or “task status”. The companion calls the underlying services directly and reports completion. Files are saved under Downloads → Chibi. Use Settings → More options → Review for optional visual review.

[Voice commands and checkout](docs/VOICE.md) · [Feature coverage and known limitations](docs/WORKSPACE-AUDIT.md)

![Mochi, Chibi’s strawberry bunny character](docs/mochi.png)

## Key Features

### Physical 3D Behavior & Animations
- **Single-owner animation state machine:** Strict priority levels (`REST`, `AUTO`, `USER`, `TRANS`, `HARD`) prevent walking, sitting, falling, or prop animations from overlapping or interrupting each other abruptly.
- **Window & tab climbing:** Detects windowed apps via Win32 (`DWMWA_EXTENDED_FRAME_BOUNDS`), walks underneath the titlebar, climbs up, sits cleanly with bent legs over the edge, and reads books while perched. If you close or minimize her seat, she falls angrily with a reaction bubble.
- **Smooth climb down:** Prepares, crouches, arcs off the window edge parabolically, and lands cleanly on the taskbar instead of teleporting.
- **True 4 desktop corners & multi-monitor roaming:** Reaches the actual visual left/right edges and all 4 desktop corners (`top_left`, `top_right`, `bottom_left`, `bottom_right`) without getting stuck short due to transparent window padding. Automatically detects connected monitors via Tauri `available_monitors()`, walks smoothly across screens (adjusting to each monitor's taskbar height), bounces off the outer virtual screen bezels when thrown, and supports `"go to the other monitor"` / `"go to monitor 2"` commands. Never camps in the center of your screen unless you explicitly ask.
- **Taskbar sitting & wall-facing contralateral climb:** Sits cleanly on top of the taskbar edge (`sit_taskbar`, legs forward) or climbs windowed apps facing into the surface with contralateral reach-grab-pull motion. Each monitor tracks its own maximized occlusion so a maximized app on Monitor 1 does not hide climbable tabs on Monitor 2.
- **Smart Video vs. Music prompt:** Classifies media titles and audio before dancing so trailers, tutorials, and talking videos never trigger random dancing. When uncertain, Chibi shows a clickable **Video / Music** bubble (and listens for your reply) and remembers your choice.
- **Angry Mischief Mode & drag-shake dizzy:** Throwing her or closing her tab triggers an angry mood where she may climb to an active window's top-right edge and minimize it (up to 2 pranks max per incident). Apologizing (`"sorry"`, `"calm down"`) or patting her head calms her right back down. Dragging and shaking her back and forth makes her dizzy and pouty (normal mouse movement never triggers dizziness).
- **2D desktop icon play & restore:** When you are actually on the desktop (`Progman`/`WorkerW`), Chibi backs up every icon position first, physically moves in 2D `(x, y)` right next to each target icon, reaches out, carries it to its new position, and commits the move upon arrival. Asking her to arrange icons back sends her to walk each displaced icon back to its saved spot.
- **Speaking mouth animation (lip-sync):** Animated 3D mouth rig mounted on the `Head` bone, driven both by live Web Audio `AnalyserNode` RMS amplitude during Gemini Live voice playback and by natural syllable cadence during speech-bubble replies.
- **Summonable 3D props:** Her 3D chair (with popcorn for windowed movies/players), hardcover storybook (facing her, pages flipping strictly on the open side), mini holographic keyboard (with glowing Enter key slam animation), and app-launch portal stay hidden until needed.
- **Real-time music & video reactions:** Uses Windows Global System Media Transport Controls (GSMTC) together with a zero-dependency 11 KB C# WASAPI Loopback 1024-point FFT analyzer (`tools/chibi-audio/ChibiAudio.cs`) to detect live playback status, track title/artist, video vs. music classification, BPM, bass/mid/treble energy, and beat hits directly from speaker output (no microphone required, zero audio recorded or uploaded).
  - **Videos:** Automatically summons her 3D chair + popcorn in windowed mode and reacts with subtle nods and excited forward leans on dramatic audio spikes.
  - **Music (human-like, never the same dance twice):** Matches 8 distinct choreography styles (`pop_groove`, `bounce_hiphop`, `edm_hype`, `lofi_sway`, `rock_headbang`, `disco_twirl`, `desi_bhangra`, `kpop_sharp`) to track genre/title cues and live audio fingerprints. Uses hierarchical phase delays (hips -> spine -> chest -> head, shoulders -> elbows -> wrists), weighted downbeat pocket drops, grounded `rootX` weight transfers over the planted foot, asymmetric arm arcs, organic bar drift, and smooth cross-fading across 4 sub-phrases every 8 beats.
- **Full 3-axis 20-bone flexibility:** All 17 core skeletal joints (`Hips`, `Spine`, `Chest`, `Neck`, `Head`, shoulders, forearms, hands, thighs, shins, feet) move across all 3 axes (`rx`, `ry`, `rz`) with counter-twist isolation between hips and chest, plus spring-damper physics on both pigtails.
- **Ragdoll throw physics & angry recovery:** Dragging and flinging Chibi triggers real mid-air tumble, left/right/top wall bounces, floor bounce, taskbar slide friction, flat body-crash landing (`front`/`back`/`side_l`/`side_r`) with center-pivot framing, sprawled rest, get-up recovery, and an angry stomp reaction.
- **Fullscreen & game auto-pause:** Detects Direct3D fullscreen, presentation mode, and monitor-filling windows via `SHQueryUserNotificationState` + monitor bounds, hiding Chibi and suspending `requestAnimationFrame` and microphone capture until you exit.

### AI Brain, Voice & Privacy
- **Voice** connects to Gemini Live automatically when enabled. Local Windows speech handles private confirmations. A model cannot approve its own actions.
- **Browser curiosity & on-demand tips:** Silently checks active browser window titles only (zero history, extensions, or sensitive queries) to occasionally ask what is on your mind. Suggestions appear strictly when you ask for them.
- **Clean consumer tray & crisp 100% cap:** `skipTaskbar: true`, `WS_EX_TOOLWINDOW` enforced, `WS_EX_APPWINDOW` stripped. The system tray includes chat, Voice and stop-sharing controls, Settings and Quit. Scale caps at `100%` so textures never stretch or pixelate.
- **Editorial studio UI & reliability:** Matching studio palette across Setup, Settings, and companion bubbles, with security headers (`nosniff`, `DENY`, `Referrer-Policy`), structured JSON logs, rate limits (`429` + `Retry-After`), and Gemini API timeouts.
- **Bring your own Gemini key:** On first launch, Chibi waves from the left side of the setup window while asking for your Gemini API key (with a direct link to Google AI Studio) and whether you want her to start with Windows. After setup, she drops onto the taskbar.
- **Screen questions** require permission. Chibi can send the selected frame to Gemini when you ask about the display.
- **Location consent:** Disabled by default. Asking for local weather prompts once for permission before checking approximate IP location (or you can name any city directly without enabling location).
- **On-demand typing & Enter press:** Chibi brings out her mini 3D keyboard **only** when you explicitly ask her to type, write something, or press Enter. Background keyboard activity is never tracked, logged, or reacted to.
- **Event-based cursor reactions:** Reacts to head-pats, rapid clicking, dragging near her, fast swooshes, and mouse shakes rather than staring constantly at your cursor.

---

## Recent Visual & Animation Fixes (v10 to v15)

Preview of the repaired 20-bone Chibi mesh (`docs/model-check-v10.png`):

![Chibi v10 mesh verification: front, speaking mouth close-up, chair sit, and side walk](docs/model-check-v10.png)

Preview of all 8 human-like audio-reactive dance styles (`docs/dances-human-v15.png`):

![Chibi human-like dance styles: hip-hop, pop groove, disco, bhangra, rock, k-pop, lo-fi, edm](docs/dances-human-v15.png)

Preview of ragdoll throw physics, flat body-crash landing, and angry recovery (`docs/ragdoll-v14.png`):

![Chibi ragdoll throw and body-crash fall sequence](docs/ragdoll-v14.png)

- **Mesh & shading cleanup (`dist/assets/chibi/chibi_mesh.bin`):**
  - Removed **6,706** exact duplicate coplanar triangles that caused z-fighting speckles.
  - Repaired **9,513** zero-length vertex normals and **219** inverted normals using position-welded smooth area-weighted normals.
  - Reassigned **13,591** stray pigtail bone weights (`LeftPigtail`/`RightPigtail`) that leaked below `y = 0.34` into the lower skirt/hips.
  - Smoothly blended **15,253** lower outer skirt vertices between `Hips`, `LeftUpLeg`, and `RightUpLeg` to eliminate the hard seam cliff at `y = 0.18` during walking and sitting.
  - Disabled mipmap bleeding (`generateMipmaps = false`, `THREE.LinearFilter`) and widened the inner peach waist lining (`waistBell`) so her original `albedo_2k.png` artwork stays crisp and solid from every angle.
- **Speaking mouth rig:** Added a 3-layer anime mouth (`rim`, `inner`, `tongue`) on `bonesByName.Head` hidden when silent and animated smoothly while speaking.
- **2D icon walk-to-move:** Replaced the single bottom-taskbar swat with a multi-icon 2D `approach -> reach -> carry -> return` sequence using physical-to-logical coordinate mapping (`workArea`). Added `POST /api/companion/icons/restore-plan` so restoring icons animates each one back individually.
- **True desktop corners:** Updated `clampWinX`/`clampWinY` to account for transparent window padding around Chibi's body, added `top_left`, `top_right`, `bottom_left`, `bottom_right`, and `corner` targets, and wired natural language intents in `companion-backend.cjs`.

---

## Architecture

```text
chibi/
├── dist/
│   ├── companion.html            # Transparent 340x420 overlay window UI
│   ├── setup.html                # First-run setup (live 3D Chibi + API key + autostart)
│   ├── settings.html             # Consumer Settings window
│   ├── companion-backend.cjs     # Express routes: Gemini chat, voice and screen permissions, Win32 windows/icons, weather consent
│   ├── server.cjs                # Bundled Node.js host and local WebSocket gateway
│   ├── voice/                    # Gemini Live, command routing, local confirmation, checkout and background work
│   ├── workspace/                # Shared desktop, memory, research, media and project services
│   └── assets/
│       ├── companion-stage.js    # Three.js renderer, 20-bone FSM, mouth lip-sync, 2D icon carry, corners
│       ├── companion-stage.css   # Speech bubble, particles, chat box, right-click menu
│       ├── three.module.min.js   # Three.js runtime
│       └── chibi/                # 20-bone mesh, metadata, original albedo_2k.png, app icon
├── src-tauri/
│   ├── src/main.rs               # Tauri v2 shell: Win32 topmost/click-through, tray, fullscreen pause, typing pulse
│   ├── tauri.conf.json           # Window config & product metadata
│   ├── capabilities/             # Tauri permission capabilities
│   ├── permissions/              # Custom companion command permissions
│   └── icons/icon.ico            # Multi-size transparent Chibi app icon (16px to 256px)
├── build/                        # Source PNG & ICO brand assets
├── installer/
│   └── chibi_installer.iss       # Inno Setup 6 script (splits large builds into .bin slices)
├── tools/
│   └── chibi-audio/ChibiAudio.cs # Zero-dependency WASAPI Loopback FFT / beat / BPM analyzer
└── docs/                         # README visual assets
```

---

## Local Development & Build

### Prerequisites
- Windows 10 or Windows 11 (x64)
- Node.js 24 with built-in SQLite, Windows English speech recognition and Chrome or Edge for browser tasks
- Rust (`x86_64-pc-windows-gnu` or MSVC) + Tauri v2 CLI (only needed when rebuilding `src-tauri`)
- Inno Setup 6 (optional, for compiling `installer/chibi_installer.iss`)
- A Google Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### Steps
1. Install Node dependencies:
   ```powershell
   npm install
   ```
2. Verify JavaScript syntax:
   ```powershell
   node --check dist/companion-backend.cjs
   node --check dist/assets/companion-stage.js
   ```
3. Build the Tauri shell (from `src-tauri/`):
   ```powershell
   cd src-tauri
   cargo build --release
   ```
4. User data is saved locally per-user at `%APPDATA%\KIRA-Companion\` (`companion\state.json`, `companion\desktop-icons-backup.json`, and local encrypted/protected key config). API keys and user state are never committed to this repository.

---

## Privacy & Safety Notes
- **Local-first:** All configuration, icon position backups, and API keys live on your PC only.
- **No background typing tracking:** Chibi brings out her keyboard strictly when you explicitly ask her to write, type, or press Enter.
- **Music analysis** uses local WASAPI loopback and FFT. Voice uses a separate microphone. Switching Voice off stops listening and disconnects the shared screen.
- **Control and consent** include separate screen and approximate location permissions. External messages, changes to files, cart actions and payment requests have explicit confirmation steps. Review the merchant page before confirming a purchase.
- **Binary helpers excluded:** Large helper executables (`bin/`, compiled `.exe`/`.bin` installers) are excluded from git history and will be packaged cleanly when public releases begin.

---

## License

Copyright (c) 2026 Arjunatwar. All rights reserved. Public releases are currently paused.
