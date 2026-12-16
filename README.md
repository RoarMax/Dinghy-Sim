# Single-Handed Racing Dinghy Sim

**Author:** Ruaidhrí Maxwell

> **First Coding Project Note:**  
> Welcome to my first real 3D web game & sailing physics simulator! Every module in this repo includes inline notes explaining what each piece does—from turning wind angles into sail lift and drag, to animating ocean waves, flexing the mast, and hiking the sailor off the gunwale without letting feet clip through the hull.

**Single-Handed Racing Dinghy Sim** is a standalone 3D Three.js racing simulator for a 4.2-meter single-handed Olympic racing dinghy, built with React, TypeScript, Tailwind CSS, and Three.js.

---

## Features

- **Three Sail Sizes (Real Rig Areas):**
  - **4.70 m² (50.6 sq ft)** — lighter rig for smaller sailors or heavy breeze
  - **5.76 m² (62.0 sq ft)** — mid-size radial-style Olympic rig
  - **7.06 m² (76.0 sq ft)** — full-power rig for Masters & heavy-air hiking
- **Sailor & Sea-State Tuning:**
  - **Sailor Weight (45–110 kg)** & **Sailor Height (150–205 cm)** directly affect hiking lever arm, righting moment ($N\cdot m$), hull displacement, and planing threshold.
  - **Base Wind (5–25 kts)** with dynamic gusts, wind shifts, and **Coastal Chop / Wave Slider (0.05 m flat lake → 1.80 m heavy sea)** inducing realistic hull pitching, wave slamming upwind, and wave-surfing downwind.
- **Full Dinghy Controls & Auto-Trim Guide:**
  - Independent **Mainsheet, Boom Vang, Downhaul (Cunningham), Outhaul, and Centreboard**, plus **two-hand Body Trim (IJKL)** for hiking out and shifting weight fore/aft.
  - Optional **Auto-Trim** toggles for Vang, Downhaul, and Outhaul so you can watch recommended trim targets dynamically adjust between beating and running.
- **Course Modes & Fleet Racing:**
  - **Practice Loop** (endless 3-mark sailing)
  - **Olympic Triangle** (5-leg Windward–Wing–Leeward–Windward–Finish regatta)
  - **Fleet Race vs 5 Boats** against **Beginner**, **Intermediate**, and **Expert** fleet sailors, live standings, and individual hull/sail numbers
- **Tactical Compass & Mast Wind Indicators:**
  - Live **Tactical Compass HUD** tracking Heading, TWA, AWA, Opposite Tack target, Header/Lift shift bar relative to mean or custom zeroed reference (`Zero Ref`), and wind-shift sparkline.
  - Masthead fly wind indicator plus lower-mast vane forward of the boom, and wool telltales on the sail.
- **Six Camera Modes & Procedural Sailing Audio:**
  - Cycle between **Chase**, **First-Person (Helm POV)**, **Helm Quarter**, **Tactical Overhead**, **Free Orbit**, and **Safety RIB** views.
  - Synthesized Web Audio wind, hull-water rushing, planing hiss, wave slap, and luffing flutter (with mute toggle).
- **Coastal Regatta Atmosphere:**
  - Moody Irish Sea coastal overcast sky shader, grey-teal ocean chop, granite shoreline seawall & offshore Martello tower island, buoyed course marks, a patrolling dirty-yellow Humber Assault safety RIB with its bearded safety helm driver, and flapping coastal seagulls overhead.

---

## Controls

| Action | Keys | Notes |
| --- | --- | --- |
| **Steer (Rudder)** | `A` / `D` or `←` / `→` | Helm turns smoothly; rudder flow scales when tacking |
| **Mainsheet** | `W` / `S` or `↑` / `↓` | Sheet in (`W`) / Ease out (`S`) |
| **Boom Vang** | `Q` / `E` | Ease (`Q`) / Tighten (`E`) — controls leech twist & lower mast bend |
| **Downhaul** | `Z` / `X` | Ease (`Z`) / Tighten (`X`) — pulls draft forward & flattens upper sail |
| **Outhaul** | `C` / `V` | Ease (`C`) / Tighten (`V`) — adjusts foot camber/depth |
| **Centreboard** | `R` / `F` | Board Down (`R`) / Board Up (`F`) — balances lateral resistance vs leeway |
| **Body Trim / Hike** | `I` / `K` / `J` / `L` | Forward (`I`), Aft (`K`), Port (`J`), Starboard (`L`) |
| **Center Sailor Weight** | `Space` | Returns sailor cleanly to cockpit center |
| **Cycle Camera View** | `B` | Chase → 1st Person → Helm → Tactical → Orbit → Safety RIB |
| **Toggle Trim Dock** | `H` | Collapse or expand bottom control dock |
| **Toggle Tactical Compass** | `N` | Show or hide top tactical compass |
| **Mute / Unmute Audio** | `M` | Toggle procedural wind & hull audio |
| **Right Capsized Boat** | `T` | Recover cleanly after a capsize |
| **Pause / Resume** | `Esc` or `P` | Open pause menu |

*(The on-screen Rudder helm bar, all rig trim sliders, and the 2D body-trim pad are also clickable/draggable directly in the HUD.)*

---

## Getting Started

### Prerequisites
- **Node.js** 20+ (tested on Node 22)
- **npm** (or Bun)

### Install & Run Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Run Physics & Tactical Compass Tests

```bash
npx tsx --test src/sim/dinghyPhysics.test.ts src/sim/tacticalCompass.test.ts
```

### Typecheck & Build

```bash
npm run lint
npm run build
```

---

## Release Notes

- Fixed "Sail trim currently drives thrust only. Heading comes from the helm seat's view direction, and there is no centre-of-effort to centre-of-lateral-resistance yaw moment in the ship steering script, so sheeting in or out will not turn the boat. Tracked as a feature request: add a yaw torque term from trim and heel, blended into the existing turn rate, with a cap so it assists the helm rather than replacing it."
- Added an interactive on-screen **Rudder** control (`A/D`, `←/→`, port/starboard steer buttons, draggable tiller bar) with a live **Weather / Lee Helm** CE-vs-CLR balance indicator in the bottom HUD dock.
- Upgraded the safety boat to a weathered dirty-yellow Humber Assault-style RIB with twin inline jockey seats, black wear patches, and a custom safety helm driver, plus a **Safety RIB** camera view (`B`).

---

## Project Structure

```text
single-handed-racing-dinghy-sim/
├── .github/
│   └── workflows/
│       └── deploy-pages.yml    # GitHub Actions workflow for GitHub Pages
├── index.html                  # Page title & OpenGraph metadata
├── package.json                # Scripts and dependencies
├── vite.config.ts              # Vite + Tailwind config with relative subpath support
└── src/
    ├── App.tsx                 # Root state, keyboard controls, camera & HUD wiring
    ├── main.tsx                # React mount entry point
    ├── index.css               # Tailwind CSS global styles & custom range sliders
    ├── sim/
    │   ├── dinghyTypes.ts      # Shared interfaces & 4.70 / 5.76 / 7.06 m² rig specs
    │   ├── dinghyPhysics.ts    # Aerodynamics, hydrodynamics, wave surf, roll/yaw/pitch
    │   ├── waveField.ts        # Multi-component directional coastal wave sampler
    │   ├── fleetSailors.ts          # Beginner / Intermediate / Expert fleet tacking & trim logic
    │   ├── tacticalCompass.ts  # Header/lift math, opposite tack angle & wind shift history
    │   ├── dinghyPhysics.test.ts
    │   └── tacticalCompass.test.ts
    ├── scene/
    │   ├── DinghySceneController.ts  # Three.js render loop, cameras, input sync
    │   ├── dinghyBoatModel.ts        # 4.2m hull, bending mast, cambered sail, foils, wind vanes
    │   ├── sailorModel.ts            # Articulated sailor rig with non-clipping hike kinematics
    │   ├── oceanEnvironment.ts       # Water shader, buoys, coastal shoreline & Martello tower, seagulls
    │   ├── safetyRibModel.ts         # Dirty-yellow Humber Assault safety RIB & safety helm character
    │   └── textures.ts               # Procedural canvas sail emblem, deck grip & wake sprites
    ├── components/
    │   ├── TitleScreen.tsx           # Launch screen, rig/sailor/wave setup & legal disclaimer
    │   ├── SailingHud.tsx            # Speed/VMG/Heel card, fleet standings & trim dock
    │   ├── TacticalCompass.tsx       # Compass tape, header/lift bar & shift sparkline
    │   ├── WindRoseDial.tsx          # Compact rotating wind & heading dial
    │   ├── PauseModal.tsx            # Mid-sail pause overlay
    │   └── RaceFinishModal.tsx       # Olympic/Fleet podium & race timing summary
    └── audio/
        └── sailingAudio.ts           # Procedural Web Audio ocean & breeze synthesizer
```

---

## Legal Disclaimer

This is a physics-based simulator for a 4.2-meter single-handed Olympic racing dinghy, inspired by ILCA 4/6/7 / Laser class racing. The International Laser Class Association (ILCA) is the sole legal owner of the ILCA trademark for sailing events, boats, sails, equipment, and merchandise. According to ILCA Bylaws, ILCA holds ownership of the trademark and registers and enforces it worldwide through its Executive Secretary and World Council. This is an unofficial, non-commercial fan project and is not affiliated with, endorsed by, or sponsored by the International Laser Class Association (ILCA).
