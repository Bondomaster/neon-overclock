# NEON OVERCLOCK

> **60 FPS Zero-Asset Incremental Node Roguelike** — built with **Vite + Vanilla TypeScript + HTML5 2D Canvas** for Web Portals (**itch.io**, **Poki**, **CrazyGames**) and architected for standalone Windows `.exe` packaging on **Steam** via **Tauri v2 / Electron**.

---

## Highlights

- **100% Procedural Visuals (Zero Image Assets):** Crisp neon vector primitives, glowing power cables with animated energy packets, PCB circuit substrates, additive HDR-style particle explosions, shockwave rings, and jittered chain-lightning arcs rendered directly on Canvas 2D.
- **100% Procedural Audio (Zero Audio Assets):** Built-in `SoundManager` powered by the native **Web Audio API** (oscillators, filtered noise buffers, pitch-combo pickup chimes, and gain envelopes) with independent **Master** and **SFX** volume sliders.
- **Addictive 3-Minute Roguelike Loop:**
  1. Defend the central **CPU Core** against 6 escalating malware phases and 2 **Malware Daemon Boss** encounters.
  2. Click & drag **Turrets**, **Amplifiers**, **Miners**, and **Splitters** onto the `13×7` tactical grid and drag power wires from the Core to bring circuits online.
  3. Hover your mouse cursor over dropped **Data Bits (`◆`)** to magnetically vacuum them in.
  4. When the 3:00 timer completes (or the Core is breached), invest harvested Data Bits into the interactive **12-Node Motherboard Skill Tree** (**Clock Speed**, **Arc Conduit / Chain Lightning**, **Bus Expansion / Multi-Wire**, **Flux Magnet**, **Crypto Daemon**, **Crit Matrix**, and more) and immediately launch your next run.
- **Steam & Web-Portal Ready (`PlatformBridge`):**
  - Versioned, UTF-8 Base64-encoded save/load layer ready to swap to Steam Cloud / Tauri `AppData`.
  - **8 Built-in Achievements** with queued Steam-style bottom-right slide-in toast popups.
  - Automatic `pauseForAdBreak()` + Web Audio mute on tab switch (`visibilitychange`) and window blur for Poki/CrazyGames QA compliance.
  - Responsive **16:9 letterboxed** viewport with `devicePixelRatio` scaling, **Fullscreen** toggle, and automatic **Quit to Desktop** button (hidden on Web; auto-shown under Tauri v2 / Electron).
- **Mandatory Game Juice:** Delta-time (`dt`) independent physics for 60Hz/144Hz parity, trauma-based screen shake, object-pooled particles (720 slots) & floating damage/currency numbers (128 slots), plus **hit-stop + white flash frames** on critical hits.

---

## Controls

| Action | Input |
| --- | --- |
| Deploy Energy Node | Drag card from bottom dock (or press `1`–`4` + click empty tile) |
| Connect Power Wire | Drag from **CPU Core** (or any powered node) to another node |
| Collect Data Bits | Hover mouse cursor over dropped `◆` Data Bits |
| Overclock Selected Node (Mk.I → Mk.III) | Click node, then click **Overclock** or press `E` |
| Salvage Node (75% Energy Refund) | Right-click node or press `R` while selected |
| Sever Power Wire | Right-click directly on a wire |
| Pause / Resume | `Space` / `P` / `Esc` |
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
    ├── style.css                    # 16:9 letterbox stage, neon HUD & Steam toast styles
    ├── types/
    │   └── game.ts                  # Strict interfaces, save schema & entity definitions
    ├── config/
    │   ├── constants.ts             # Virtual 1920x1080 space, grid metrics & node blueprints
    │   ├── achievements.ts          # 8 built-in achievement definitions
    │   └── upgrades.ts              # 12 Motherboard Skill Tree nodes & bonus calculators
    ├── platform/
    │   └── PlatformBridge.ts        # PlatformBridge interface, WebPlatformAdapter & Steam/Poki hooks
    ├── audio/
    │   └── SoundManager.ts          # Native Web Audio API procedural SFX engine
    ├── core/
    │   ├── MathUtils.ts             # Vector math, easing curves & formatting helpers
    │   ├── InputManager.ts          # DPR/letterbox-aware virtual coordinate input mapper
    │   ├── SaveManager.ts           # Save sanitization & persistence via PlatformBridge
    │   └── AchievementManager.ts    # Stat tracking & achievement unlock triggers
    ├── effects/
    │   ├── ParticlePool.ts          # Pre-allocated zero-GC additive particle pool
    │   ├── FloatingTextPool.ts      # Pre-allocated ease-out floating text pool
    │   └── CameraShake.ts           # Trauma camera shake, crit hit-stop & breach vignette
    ├── gameplay/
    │   ├── GridSystem.ts            # Tactical grid, wire validation, BFS power graph & auras
    │   ├── WaveDirector.ts          # 3-minute 6-phase wave & Malware Daemon boss spawner
    │   └── RunSession.ts            # Delta-time run loop, wiring UX, combat & Bit magnet
    ├── rendering/
    │   ├── ArenaRenderer.ts         # Procedural Canvas 2D arena, entities & in-run HUD/Dock
    │   └── MotherboardRenderer.ts   # Procedural interactive PCB Motherboard Skill Tree
    └── ui/
        ├── ToastRenderer.ts         # Steam-style bottom-right achievement toast queue
        ├── OverlayUI.ts             # Title, Summary, Pause, Settings sliders & Achievements UI
        └── GameApp.ts               # Master 60/144Hz loop, 16:9 DPR scaling & state machine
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

The production bundle outputs to `dist/` (`~34 kB` gzipped total) and uses relative asset paths (`base: './'`), ready to upload directly to **itch.io**, **Poki**, **CrazyGames**, or wrap in **Tauri v2 / Electron** for **Steam**.

---

## Packaging for Steam (Tauri v2 / Electron)

Swap `createPlatformBridge()` in `src/platform/PlatformBridge.ts` to inject a `SteamTauriAdapter` (invoking `steamworks-rs` commands for Steam Cloud saves and Steam Achievements). The UI automatically detects `window.__TAURI__`, `window.__TAURI_INTERNALS__`, and Electron runtimes to surface the **Quit to Desktop** button.

---

## License

MIT
