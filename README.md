# NEON OVERCLOCK

> **60 FPS Zero-Asset Incremental Node Roguelike** — built with **Vite + Vanilla TypeScript + HTML5 2D Canvas** for Web Portals (**itch.io**, **Poki**, **CrazyGames**) and architected for standalone Windows `.exe` packaging on **Steam** via **Tauri v2 / Electron**.

---

## Highlights

- **100% Procedural Visuals (Zero Image Assets):** Crisp neon vector primitives, glowing power cables with animated energy packets, PCB circuit substrates, additive HDR-style particle explosions, homing micro-missiles, ion storm fields, full-arena Hyperbeams, and jittered chain-lightning arcs rendered directly on Canvas 2D.
- **100% Procedural Audio (Zero Audio Assets):** Built-in `SoundManager` powered by the native **Web Audio API** (oscillators, filtered noise buffers, pitch-combo pickup chimes, and gain envelopes) with independent **Master** and **SFX** volume sliders.
- **3-Minute Wave Director & Multi-Phase Omega Boss:**
  - **0:00 – 0:45:** Intrusion Probe (Glitches & Worms) to build and wire your opening circuit.
  - **0:45 — Mini-Bug Swarm Outbreak:** 24 fast neon-lime mini-bugs rushing in 3 breach clusters + ongoing swarm packs.
  - **1:30 — Armored Elites Vanguard:** Heavy dreadnoughts with ablative cyan shield shells that reduce hull damage until shattered.
  - **3:00 — Multi-Phase Omega Daemon Boss:** 3 visual & mechanical combat phases (*Firewall Shell → Swarm Core → Overclock Meltdown*) with a dedicated top boss phase bar, phase-transition Data Bit bursts, and victory bonus on purge.
- **24-Node Interactive Motherboard Skill Tree (12 Core + 12 Visual Synergy Chips):**
  - **Offense Synergies:** *Overcharge Prism* (bolts passing through Amplifiers double in size & chain to 3–5 enemies), *Seeker Payload* (Crits launch homing micro-missiles), *Tesla Supercell* (Chain Lightning spawns crackling Ion Storm fields).
  - **Network Synergies:** *Laser Conduit* (active power wires become scorching laser tripwires), *Prism Refraction* (bolts through Splitters fan into 3–5 prism beams), *Harmonic Pulse* (Amplifiers refresh nearby turrets & mark foes for +30% damage).
  - **Economy Synergies:** *Singularity Cursor* (magnet radius becomes a slowing emerald siphon vortex), *Harvester Drones* (Miners deploy autonomous Bit-collecting zapping drones), *Bit Volatility* (collecting Data Bits fires piercing plasma shards).
  - **Defense Synergies:** *Aegis Blades* (orbiting amber energy blades around Core), *EMP Singularity* (periodic stun & armor-shred shockwaves), *Core Hyperbeam* (every 5th Core shot fires a screen-spanning railgun beam).
- **UI Polish & Telemetry:**
  - Smoothly animated hover tooltips on both grid nodes and bottom dock cards showing **exact live DPS math**, formulas, and active synergy badges.
  - Detailed **Post-Run Combat Telemetry Summary** with Peak/Avg DPS, Crit Rate, Max Hit, Mini-Bug/Elite/Boss status, and a visual **Damage Output Breakdown** bar chart.
  - Deterministic **`2x` Overclock Speed** with sub-stepped simulation so collisions never tunnel.
- **Steam & Web-Portal Ready (`PlatformBridge`):**
  - Backwards-compatible versioned Base64 save/load layer ready to swap to Steam Cloud / Tauri `AppData`.
  - **8 Built-in Achievements** with queued Steam-style bottom-right slide-in toast popups.
  - Automatic `pauseForAdBreak()` + Web Audio mute on tab switch (`visibilitychange`) and window blur for Poki/CrazyGames QA compliance.
  - Responsive **16:9 letterboxed** viewport with `devicePixelRatio` scaling, **Fullscreen** toggle, and automatic **Quit to Desktop** button (hidden on Web; auto-shown under Tauri v2 / Electron).

---

## Controls

| Action | Input |
| --- | --- |
| Quick-Build Node | Hover empty grid tile + press `1`–`4` (or drag card from bottom dock) |
| Connect Power Wire | Drag from **CPU Core** (or any powered node) to another node |
| Collect Data Bits | Hover mouse cursor over dropped `◆` Data Bits |
| Inspect Live DPS & Stat Math | Hover any placed node, CPU Core, or dock blueprint card |
| Overclock Selected Node (Mk.I → Mk.III) | Click node, then click **Overclock** or press `E` |
| Salvage Node (75% Energy Refund) | Right-click node or press `R` while selected |
| Sever Power Wire | Right-click directly on a wire |
| Cycle Speed `1x → 2x → Pause → 1x` | `Space` (or click `1X / 2X` in top-right bar) |
| Instant Pause / Resume | `P` / `Esc` |
| Toggle Fullscreen | `F` |
| Mute / Unmute Audio | `M` |

---

## Architecture

```text
neon-overclock/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
└── src/
    ├── main.ts                      # Entry point
    ├── style.css                    # 16:9 letterbox stage, neon HUD, telemetry bars & toast styles
    ├── types/
    │   └── game.ts                  # Strict interfaces, save schema, synergies & telemetry types
    ├── config/
    │   ├── constants.ts             # Virtual 1920x1080 space, grid metrics & node blueprints
    │   ├── achievements.ts          # 8 built-in achievement definitions
    │   └── upgrades.ts              # 24 Motherboard Skill Tree nodes (12 Core + 12 Synergies)
    ├── platform/
    │   └── PlatformBridge.ts        # PlatformBridge interface, WebPlatformAdapter & Steam/Poki hooks
    ├── audio/
    │   └── SoundManager.ts          # Native Web Audio API procedural SFX engine
    ├── core/
    │   ├── MathUtils.ts             # Vector math, easing curves & formatting helpers
    │   ├── InputManager.ts          # DPR/letterbox-aware virtual coordinate input mapper
    │   ├── SaveManager.ts           # Backwards-compatible save sanitization & persistence
    │   └── AchievementManager.ts    # Stat tracking & achievement unlock triggers
    ├── effects/
    │   ├── ParticlePool.ts          # Pre-allocated 720-slot zero-GC additive particle pool
    │   ├── FloatingTextPool.ts      # Pre-allocated 128-slot ease-out floating text pool
    │   └── CameraShake.ts           # Trauma camera shake, crit hit-stop & breach vignette
    ├── gameplay/
    │   ├── GridSystem.ts            # Tactical grid, wire validation, BFS power graph & auras
    │   ├── WaveDirector.ts          # 3-minute wave director (0:45 swarm, 1:30 elites, 3:00 boss)
    │   └── RunSession.ts            # Delta-time run loop, 12 synergies, boss phases & DPS math
    ├── rendering/
    │   ├── ArenaRenderer.ts         # Procedural Canvas 2D arena, synergy VFX & smooth DPS tooltips
    │   └── MotherboardRenderer.ts   # Procedural 24-node PCB Motherboard Skill Tree & smooth tooltips
    └── ui/
        ├── ToastRenderer.ts         # Steam-style bottom-right achievement toast queue
        ├── OverlayUI.ts             # Title, Combat Telemetry Summary, Settings & Achievements UI
        └── GameApp.ts               # Master 1x/2x loop, 16:9 DPR scaling & state machine
```

---

## Getting Started

### Prerequisites
- **Node.js** `>= 18` (tested on Node `v24.x`)
- **npm** `>= 9`

### Install & Run Locally

```bash
npm install
npm run dev
```

> **Windows PowerShell note:** If PowerShell execution policy restricts `npm.ps1`, run `npm.cmd install` and `npm.cmd run dev`.

### Production Build & Typecheck

```bash
npm run typecheck
npm run build
npm run preview
```

The production bundle outputs to `dist/` (`~48 kB` gzipped total) and uses relative asset paths (`base: './'`), ready to upload directly to **itch.io**, **Poki**, **CrazyGames**, or wrap in **Tauri v2 / Electron** for **Steam**.

---

## Packaging for Steam (Tauri v2 / Electron)

Swap `createPlatformBridge()` in `src/platform/PlatformBridge.ts` to inject a `SteamTauriAdapter` (invoking `steamworks-rs` commands for Steam Cloud saves and Steam Achievements). The UI automatically detects `window.__TAURI__`, `window.__TAURI_INTERNALS__`, and Electron runtimes to surface the **Quit to Desktop** button.

---

## License

MIT
