# Server Farm Tycoon: Master Engineering & Review Specification

This document provides a comprehensive analysis, architectural overhaul specification, and step-by-step implementation blueprint for **Server Farm Tycoon** (`ServerFarmTycoon.html`). Designed for automated ingestion and execution by a **Claude Code Agent**, this document breaks down every system, rendering optimization, economic formula, visual asset, procedural audio synthesizer, and technical requirement in full detail.

---

## 1. Codebase Architecture & Structural Refactoring

### 1.1 Existing Code Analysis & Technical Debt
The original implementation is a monolithic single-file HTML application containing inline CSS, HTML5 Canvas rendering routines, and minified/semi-obfuscated ES6 JavaScript.

* **Coupled State & UI Execution:** Global mutable state (`Q.state`) is mutated directly inside simulation tick functions (`$r`) while UI updates (`ci.update`) rely on string interpolation (`q(e, t)`) and WeakMap DOM diffing (`er`).
* **Thermal Diffusion Bottleneck:** Thermal diffusion (`Qn`) performs an $O(N)$ flat-array loop on every tick ($240\text{ ticks/sec}$ at $4\times$ speed), causing layout recalculation thrashing when room sizes scale past 30 columns.
* **Lack of Module Boundaries:** Engine constants, PRNG instances, canvas contexts, event logging, and economic models share a single global execution thread, making unit testing and feature expansion prone to state corruption.

### 1.2 Target ES Module Project Architecture
When refactoring, split `ServerFarmTycoon.html` into a structured ES module hierarchy:

```
/src
├── /core
│   ├── State.js          # Observable state management
│   ├── Engine.js         # Delta-time fixed-step tick loop (1 tick = 1 in-game hour)
│   ├── PRNG.js           # Seeded deterministic RNG suite (Xoshiro128**)
│   └── EventBus.js       # Publish/subscribe event dispatcher
├── /simulation
│   ├── PowerGrid.js      # Electrical phases, localized busbars, circuit breakers, UPS
│   ├── ThermalGrid.js    # Hot/cold aisle airflow vectors, directional heat, CRAC/CDU
│   ├── Economy.js        # Financial cashflow, loans, taxes, crypto volatility, churn
│   ├── Contracts.js      # Offer generation, SLA strictness, dynamic client needs
│   └── Botnet.js         # Suspicion scaling, police raid algorithms, fines
├── /render
│   ├── CanvasRenderer.js # Layered Canvas 2D view with static offscreen buffer caching
│   ├── SpriteSheet.js    # Procedural tile, rack faceplate, and LED asset generator
│   └── Particles.js      # Thermal distortion, arc sparks, smoke, and mist FX
├── /audio
│   └── SoundEngine.js    # Web Audio API procedural sound & ambient hum synthesizer
├── /ui
│   ├── DOMController.js  # Reactive DOM panel renderer
│   ├── Components.js     # Tooltip managers, modal controllers, tabs, inputs
│   └── Telemetry.js      # Real-time Canvas/SVG telemetry sparkline charts
└── config.js             # Game parameters, hardware specs, balance constants
```

---

## 2. Core Gameplay Systems & Mechanics Deep Dive

### 2.1 Directional Heat & Hot/Cold Aisle Dynamics
**Current Mechanics:** Heat spreads isotropically in 4 cardinal directions (`diffusion = 0.1`) regardless of rack orientation or airflow paths.

**Required Upgrades:**
1. **Rack Orientation Vectors:** Racks store a `facing` property (`NORTH`, `SOUTH`, `EAST`, `WEST`). Heat ejection is directional:
   * $80\%$ ejected behind the rack (exhaust direction).
   * $20\%$ dissipated sideways/front.
2. **Hot/Cold Aisle Containment Bonus:**
   * **Cold Aisle:** Racks positioned facing each other front-to-front form a Cold Aisle. Cold air supplied directly to these tiles increases cooling effectiveness by $+35\%$.
   * **Hot Aisle:** Racks positioned back-to-back form a Hot Aisle. Directing CRAC intake tiles toward Hot Aisles increases heat removal by $2.5\times$.
3. **Liquid Cooling Distribution Units (CDUs):**
   * High-tier hardware (Tier 4 unlock) requiring plumbing tiles.
   * CDUs lower server heat output at the rack level by $60\%$ without relying on air displacement.

### 2.2 Localized Electrical Grid & Circuit Breakers
**Current Mechanics:** Power draw vs capacity is calculated as a global flat sum. Placing a PDU anywhere instantly boosts global capacity.

**Required Upgrades:**
1. **Power Zones & Circuit Busbars:**
   * PDUs and Substations supply dedicated localized power zones via busbar paths.
   * Each rack connects to a specific circuit busbar. Overloading a circuit trips *only* that circuit's breaker, turning off connected racks while leaving the rest of the datacenter online.
2. **UPS Battery Runtime Mechanics:**
   * Refactor UPS units from instant event shields into energy storage banks ($\text{kWh}$).
   * During grid flicker or blackout events, UPS units supply emergency power for:
     $$T_{\text{backup}} = \frac{\text{UPS Battery Capacity (kWh)}}{\text{Active Connected Draw (kW)}}$$
3. **Dynamic Electricity Tariffs & Solar Subsidies:**
   * Implement peak daytime energy pricing ($2.5\times$ base rate between $12:00$ and $18:00$).
   * Solar roof panels and battery banks can store daytime energy to offset peak rates.

### 2.3 Granular Server Hardware & Customization
**Current Mechanics:** Racks hold generic `basic`, `pro`, or `blade` servers with static stats.

**Required Upgrades:**
1. **Rack Unit Space (42U Standard):** Racks feature a 42U slot height. Hardware modules consume variable space ($1\text{U}$, $2\text{U}$, $4\text{U}$).
2. **Component Swapping:**
   * **CPUs:** Single-core high-frequency vs multi-core density.
   * **RAM Modules:** Required for high-tier Fintech and Database SLAs.
   * **GPUs / ASICs:** High VRAM cards for AI Training and Crypto Mining jobs.
   * **PSU Efficiency Ratings:** 80 Plus Titanium PSUs cut waste heat generation by $5\%–15\%$.
3. **Hardware Degradation:**
   * Server health degrades over time ($0.05\%/\text{hr}$ operating $>38^\circ\text{C}$; $0.3\%/\text{hr}$ operating $>45^\circ\text{C}$).
   * Preventive maintenance (dusting fans, replacing thermal paste) restores health at a fraction of server replacement cost.

### 2.4 Job Economy Expansion

| Job Vertical | Tier | Hardware Requirement | Dynamic Mechanics | Risk / Reward Profile |
| :--- | :--- | :--- | :--- | :--- |
| **Contract Hosting** | 1 | Standard Compute | Fixed hourly pay, SLA satisfaction decay | Low risk, baseline steady income |
| **Crypto Mining** | 2 | GPU / ASIC Compute | Volatile coin price curve, difficulty scaling | High thermal load, market crash risk |
| **SaaS / Cloud Hosting** | 3 | High RAM & Compute | Exponential user growth with zero downtime | Passive scale, heavy churn on downtime |
| **Grey-market Botnet** | 3 | CPU Compute | Extremely high payout per compute unit | Police raids, server seizures, heavy fines |
| **AI LLM Training** | 4 | GPU Clusters (VRAM) | Multi-day batch jobs, power burst consumption | Extreme heat spikes, massive payout |
| **High-Frequency Trading**| 5 | Low-Latency CPU + UPS | Zero-tolerance uptime SLA ($99.999\%$) | Instant contract cancellation on single trip |

---

## 3. Visuals, Graphics & Rendering Overhaul

### 3.1 Procedural Sprite Canvas Engine
Replace monochrome flat shapes with procedural HTML5 Canvas vector sprites:
1. **Raised Datacenter Floor:** Textured floor tiles with perforated vents for cold air flow, tile bevels, and subtle under-floor cable tray paths.
2. **Server Cabinet Faceplates:** Metallic outer frames, perforated mesh front doors, and status LED lights:
   * **Green:** Operational & online.
   * **Blinking Amber:** High utilization / rebooting.
   * **Red:** Thermal shutdown / failed.
   * **Off:** Unoccupied slot.
3. **Animated Cooling Units:** Rotating fan blades on Fan Walls, CRACs, and Chillers whose spin speed scales directly with current cooling load ($0\%$ to $100\%$).

### 3.2 Visual Effects (VFX) Particle System
Layer a lightweight particle engine over the main canvas:
* **Heat Distortion FX:** Sine-wave displacement particles rendering above racks operating above $38^\circ\text{C}$.
* **Overheat Smoke:** Dark wisping smoke particle trails rising from failed server slots.
* **Electrical Arc Sparks:** Blue/yellow spark bursts during power trip or flicker events.
* **Cooling Mist:** Cold white vapor particles emitting from active CRAC supply vents.

---

## 4. Web Audio API Procedural Sound Engine

Implement a zero-dependency Web Audio API synthesizer for sound design:

```javascript
class SoundEngine {
  constructor() {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.humOsc = null;
    this.humGain = null;
  }

  // Datacenter ambient low-frequency hum
  startDatacenterHum(serverLoadRatio = 0.5) {
    if (this.humOsc) return;
    
    this.humOsc = this.ctx.createOscillator();
    this.humGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    this.humOsc.type = 'sawtooth';
    this.humOsc.frequency.setValueAtTime(60, this.ctx.currentTime); // 60Hz electrical hum

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(120 + (serverLoadRatio * 200), this.ctx.currentTime);

    this.humGain.gain.setValueAtTime(0.06, this.ctx.currentTime);

    this.humOsc.connect(filter);
    filter.connect(this.humGain);
    this.humGain.connect(this.ctx.destination);
    this.humOsc.start();
  }

  // UI Interaction Sound Effects
  playClick() {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(800, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(400, this.ctx.currentTime + 0.04);
    gain.gain.setValueAtTime(0.08, this.ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, this.ctx.currentTime + 0.04);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.04);
  }

  playAlarm() {
    // Two-tone warning beep for power trips or police raids
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(880, this.ctx.currentTime);
    osc.frequency.setValueAtTime(440, this.ctx.currentTime + 0.15);
    gain.gain.setValueAtTime(0.12, this.ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, this.ctx.currentTime + 0.3);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.3);
  }
}
```

---

## 5. Economy Rebalance & Banking System

### 5.1 Dynamic Contract Payout Formula
To smooth progress and prevent mid-game plateaus at Tier 3 (Colocation), scale contract payouts dynamically with player reputation:

$$\text{Payout} = \text{Compute} \times \text{BaseRate} \times \text{ClientMult} \times \left(1 + 0.08 \times \text{SalesLevel}\right) \times \left(1 + \left(\frac{\text{Reputation}}{100}\right)^{1.2}\right)$$

### 5.2 Banking & Loan System
Integrate a Financial Services tab:
* **Micro-Loan:** $\$5,000$ at $5\%$ daily interest (Tier 1 unlock).
* **Expansion Mortgage:** $\$50,000$ at $2.5\%$ daily interest over 30 days (Tier 3 unlock).
* **Corporate Bond:** $\$500,000$ at $1.8\%$ daily interest (Tier 5 unlock).

### 5.3 Expanded Founder Perks
1. **Automated Maintenance (`autoMaint`):** Auto-repairs failed servers if cash reserves allow (Max level 3).
2. **Solar Subsidies (`greenEnergy`):** Reduces energy cost per Watt by $4\%$ per level (Max level 5).
3. **Insurance Policy (`insurance`):** Recovers $25\%–75\%$ of confiscated funds during Botnet police raids (Max level 3).
4. **SLA Grace Period (`slaGrace`):** Increases client patience duration during outages by $+2$ hours per level (Max level 4).

---

## 6. UI/UX Glassmorphism & Telemetry Overhaul

* **Telemetry Dashboard:** Real-time Canvas line charts monitoring 24-hour thermal trends, active power draw vs grid capacity, and cashflow velocity.
* **PUE Index Metric:** Real-time Power Usage Effectiveness indicator:
  $$\text{PUE} = \frac{\text{Total Datacenter Power Draw}}{\text{IT Hardware Power Draw}}$$
  *(Target PUE: $1.1–1.3$; inefficient cooling increases overall operating overhead).*
* **Hotkeys & Controls:**
  * `Space`: Pause / Resume simulation.
  * `1`, `2`, `3`: Simulation speed multipliers ($1\times, 2\times, 4\times$).
  * `R`, `F`, `C`, `E`, `U`, `G`, `L`: Entity build shortcuts.
  * `H` / `P`: Toggle Heatmap / Power Grid overlays.
  * `Shift + Left Click`: Continuous multi-tile placement.

---

## 7. Performance & Optimization Roadmap

1. **Offscreen Canvas Caching:** Render static floor tiles, walls, and grid lines onto an offscreen `<canvas>` buffer once. Draw this offscreen canvas during the render frame loop in a single `drawImage()` call to eliminate $90\%$ of repeated `strokeRect` and `fillRect` draw calls.
2. **Spatial Hashing for Heat Calculations:** Replace full-grid linear searches with spatial boundary lookups for active cooling units (`fanWall`, `crac`, `chiller`).
3. **Memory Garbage Collection Minimization:** Pre-allocate particle arrays, floater text objects, and color string buffers to prevent frame drops during the `requestAnimationFrame` render loop.

---

## 8. Step-by-Step Implementation Checklist for Claude Code Agent

1. [ ] **Phase 1: Project Modularization** — Extract inline scripts into clean ES modules (`State.js`, `Engine.js`, `PRNG.js`).
2. [ ] **Phase 2: Thermal & Power Grid Engine Refactor** — Implement directional heat ejection, local PDU circuit zones, and PUE tracking.
3. [ ] **Phase 3: Visuals & Canvas Rendering** — Build offscreen canvas caching, procedural sprite generators, fan animations, and particle FX.
4. [ ] **Phase 4: Web Audio Synthesizer** — Instantiate `SoundEngine.js` with triggers for UI interactions, alarms, and datacenter background hum.
5. [ ] **Phase 5: Job & Economy Expansion** — Implement AI Training jobs, SaaS cloud hosting, banking loans, and dynamic energy tariffs.
6. [ ] **Phase 6: UI Telemetry & Controls** — Create telemetry sparkline charts, glassmorphism CSS panels, and hotkey listeners.
7. [ ] **Phase 7: Optimization & Verification** — Verify 60 FPS rendering at $4\times$ speed on $30\times 30$ room grids and confirm zero save file corruption.
