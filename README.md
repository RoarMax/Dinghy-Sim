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
- **Course Modes & AI Fleet:**
  - **Practice Loop** (endless 3-mark sailing)
  - **Olympic Triangle** (5-leg Windward–Wing–Leeward–Windward–Finish regatta)
  - **Fleet Race vs 5 Boats** with **Beginner**, **Intermediate**, and **Expert** AI sailors, live standings, and individual hull/sail numbers
- **Tactical Compass & Mast Wind Indicators:**
  - Live **Tactical Compass HUD** tracking Heading, TWA, AWA, Opposite Tack target, Header/Lift shift bar relative to mean or custom zeroed reference (`Zero Ref`), and wind-shift sparkline.
  - Masthead fly wind indicator plus lower-mast vane forward of the boom, and wool telltales on the sail.
- **Five Camera Modes & Procedural Sailing Audio:**
  - Cycle between **Chase**, **First-Person (Helm POV)**, **Helm Quarter**, **Tactical Overhead**, and **Free Orbit** views.
  - Synthesized Web Audio wind, hull-water rushing, planing hiss, wave slap, and luffing flutter (with mute toggle).
- **Coastal Regatta Atmosphere:**
  - Custom animated ocean shader, drifting 3D cumulus clouds, sun shadows, buoyed course marks, a patrolling safety RIB with blinking strobe and stern wake, and flapping coastal seagulls overhead.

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
| **Cycle Camera View** | `B` | Chase → 1st Person → Helm → Tactical → Orbit |
| **Toggle Trim Dock** | `H` | Collapse or expand bottom control dock |
| **Toggle Tactical Compass** | `N` | Show or hide top tactical compass |
| **Mute / Unmute Audio** | `M` | Toggle procedural wind & hull audio |
| **Right Capsized Boat** | `T` | Recover cleanly after a capsize |
| **Pause / Resume** | `Esc` or `P` | Open pause menu |

*(All rig trim sliders and the 2D body-trim pad are also clickable/draggable directly in the HUD.)*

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


## Legal Disclaimer

This is a physics-based simulator for a 4.2-meter single-handed Olympic racing dinghy, inspired by ILCA 4/6/7 / Laser class racing. The International Laser Class Association (ILCA) is the sole legal owner of the ILCA trademark for sailing events, boats, sails, equipment, and merchandise. According to ILCA Bylaws, ILCA holds ownership of the trademark and registers and enforces it worldwide through its Executive Secretary and World Council. This is an unofficial, non-commercial fan project and is not affiliated with, endorsed by, or sponsored by the International Laser Class Association (ILCA).
