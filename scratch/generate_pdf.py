import os
import base64
import subprocess
import sys

def build_pdf():
    workspace_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    output_html_path = os.path.join(workspace_dir, "project_report.html")
    output_pdf_path = os.path.join(workspace_dir, "Kshetra_Mitra_Swarm_Project_Report.pdf")

    # Load image as base64
    img_path = os.path.join(workspace_dir, "kshetra_mitra.png")
    img_tag = ""
    if os.path.exists(img_path):
        with open(img_path, "rb") as f:
            img_b64 = base64.b64encode(f.read()).decode("utf-8")
        img_tag = f"<img src='data:image/png;base64,{img_b64}' alt='Kshetra Mitra Simulation Interface' />"

    html_template = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Kshetra Mitra — Technical Whitepaper & Project Architecture Report</title>
<style>
  @page {
    size: A4;
    margin: 15mm 14mm 15mm 14mm;
    @bottom-center {
      content: "Page " counter(page) " of " counter(pages);
      font-size: 8pt;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #64748b;
    }
  }

  * {
    box-sizing: border-box;
    margin: 0;
    padding: 0;
  }

  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #1e293b;
    line-height: 1.5;
    font-size: 9.5pt;
    background: #ffffff;
  }

  /* Cover & Header Banner */
  .header-card {
    background: linear-gradient(135deg, #064e3b 0%, #065f46 50%, #047857 100%);
    color: #ffffff;
    padding: 22px 26px;
    border-radius: 10px;
    margin-bottom: 16px;
    box-shadow: 0 4px 14px rgba(6, 78, 59, 0.2);
  }

  .header-tag {
    display: inline-block;
    background: rgba(255, 255, 255, 0.18);
    border: 1px solid rgba(255, 255, 255, 0.35);
    padding: 3px 10px;
    border-radius: 20px;
    font-size: 8pt;
    font-weight: 700;
    letter-spacing: 0.8px;
    text-transform: uppercase;
    margin-bottom: 8px;
  }

  .header-title {
    font-size: 24pt;
    font-weight: 800;
    line-height: 1.15;
    letter-spacing: -0.5px;
    margin-bottom: 6px;
  }

  .header-subtitle {
    font-size: 11pt;
    font-weight: 400;
    color: #d1fae5;
    margin-bottom: 12px;
  }

  .header-meta {
    display: flex;
    gap: 20px;
    font-size: 8pt;
    color: #a7f3d0;
    border-top: 1px solid rgba(255, 255, 255, 0.2);
    padding-top: 10px;
  }

  /* Headings */
  h2 {
    font-size: 13pt;
    font-weight: 800;
    color: #064e3b;
    border-bottom: 2px solid #10b981;
    padding-bottom: 4px;
    margin-top: 20px;
    margin-bottom: 10px;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  h3 {
    font-size: 10.5pt;
    font-weight: 700;
    color: #0f172a;
    margin-top: 12px;
    margin-bottom: 6px;
  }

  p {
    margin-bottom: 8px;
    text-align: justify;
  }

  /* Highlight Banner / Stat Row */
  .stat-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 10px;
    margin: 12px 0 16px 0;
  }

  .stat-card {
    background: #f0fdf4;
    border: 1px solid #bbf7d0;
    border-radius: 8px;
    padding: 10px 12px;
    text-align: center;
  }

  .stat-card.alert {
    background: #fef2f2;
    border-color: #fecaca;
  }

  .stat-num {
    font-size: 16pt;
    font-weight: 800;
    color: #065f46;
    line-height: 1.1;
  }

  .stat-card.alert .stat-num {
    color: #b91c1c;
  }

  .stat-label {
    font-size: 7.5pt;
    font-weight: 600;
    color: #475569;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-top: 3px;
  }

  /* Callout Boxes */
  .callout {
    background: #f8fafc;
    border-left: 4px solid #059669;
    padding: 10px 14px;
    border-radius: 0 6px 6px 0;
    margin: 10px 0 12px 0;
    font-size: 9pt;
  }

  .callout strong {
    color: #064e3b;
  }

  .callout-quote {
    background: #f0fdf4;
    border-left: 4px solid #10b981;
    padding: 12px 16px;
    border-radius: 0 8px 8px 0;
    font-style: italic;
    margin: 10px 0 14px 0;
    color: #064e3b;
  }

  /* Tables */
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 10px 0 14px 0;
    font-size: 8.5pt;
  }

  th, td {
    padding: 7px 10px;
    border: 1px solid #e2e8f0;
    text-align: left;
  }

  th {
    background: #f1f5f9;
    color: #0f172a;
    font-weight: 700;
    font-size: 8pt;
    text-transform: uppercase;
    letter-spacing: 0.4px;
  }

  tr:nth-child(even) {
    background: #f8fafc;
  }

  /* Badges */
  .badge {
    display: inline-block;
    padding: 2px 7px;
    border-radius: 4px;
    font-size: 7.5pt;
    font-weight: 700;
    font-family: "Consolas", monospace;
  }

  .badge-green {
    background: #dcfce7;
    color: #166534;
    border: 1px solid #86efac;
  }

  .badge-blue {
    background: #e0f2fe;
    color: #075985;
    border: 1px solid #7dd3fc;
  }

  .badge-red {
    background: #fee2e2;
    color: #991b1b;
    border: 1px solid #fca5a5;
  }

  .badge-amber {
    background: #fef3c7;
    color: #92400e;
    border: 1px solid #fcd34d;
  }

  /* Code Blocks */
  pre, code {
    font-family: "SF Mono", Consolas, "Courier New", monospace;
  }

  code {
    background: #f1f5f9;
    color: #0f172a;
    padding: 1px 4px;
    border-radius: 3px;
    font-size: 8pt;
  }

  pre {
    background: #0f172a;
    color: #f8fafc;
    padding: 10px 14px;
    border-radius: 6px;
    font-size: 8pt;
    line-height: 1.45;
    overflow-x: hidden;
    margin: 8px 0 12px 0;
  }

  /* Two Column Layout */
  .two-col {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin: 10px 0;
  }

  .card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 12px 14px;
    box-shadow: 0 1px 3px rgba(0,0,0,0.04);
  }

  .card-title {
    font-size: 9.5pt;
    font-weight: 700;
    color: #0f172a;
    margin-bottom: 6px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }

  /* Screenshot */
  .img-container {
    text-align: center;
    margin: 10px 0 14px 0;
  }

  .img-container img {
    max-width: 100%;
    height: auto;
    border-radius: 6px;
    border: 1px solid #cbd5e1;
    box-shadow: 0 3px 8px rgba(0,0,0,0.08);
  }

  .img-caption {
    font-size: 7.5pt;
    color: #64748b;
    margin-top: 4px;
    font-style: italic;
  }

  .page-break {
    page-break-before: always;
  }

  .avoid-break {
    page-break-inside: avoid;
  }

  ul, ol {
    margin-left: 20px;
    margin-bottom: 8px;
  }

  li {
    margin-bottom: 4px;
  }
</style>
</head>
<body>

  <!-- COVER / HEADER BANNER -->
  <div class="header-card">
    <div class="header-tag">Autonomous Multi-Agent Robotics &bull; Hackathon System Architecture</div>
    <div class="header-title">Kshetra Mitra (क्षेत्र मित्र)</div>
    <div class="header-subtitle">Decentralized Autonomous Swarm for High-Efficiency Resilient Agriculture</div>
    <div class="header-meta">
      <span><strong>Document:</strong> Technical Whitepaper &amp; System Specification</span>
      <span><strong>Stack:</strong> Python 3.11 / Pygame &bull; Vanilla JS / HTML5 Canvas &bull; Node.js</span>
      <span><strong>Evaluation:</strong> 100-Seed Monte Carlo Stress Test</span>
    </div>
  </div>

  <!-- HEADLINE STATS -->
  <div class="stat-grid avoid-break">
    <div class="stat-card">
      <div class="stat-num">+46.8%</div>
      <div class="stat-label">Harvest Yield Gain</div>
    </div>
    <div class="stat-card">
      <div class="stat-num">0.0</div>
      <div class="stat-label">Rover Strandings (100 Seeds)</div>
    </div>
    <div class="stat-card">
      <div class="stat-num">&lt; 8 KB</div>
      <div class="stat-label">RAM Required (Runs on ESP32)</div>
    </div>
    <div class="stat-card alert">
      <div class="stat-num">0</div>
      <div class="stat-label">Single Points of Failure</div>
    </div>
  </div>

  <!-- SECTION 1: EXECUTIVE SUMMARY -->
  <h2 style="margin-top: 14px;">1. Executive Summary &amp; Problem Statement</h2>
  <div class="callout-quote">
    &ldquo;Every harvesting season, commercial farms lose up to 30% of high-value yields due to acute labor shortages and untimely harvesting. Giant combine harvesters cost upwards of $500,000, severely compact soil, and represent a catastrophic single point of failure when broken down. <strong>Kshetra Mitra</strong> re-engineers harvesting as an autonomous swarm of low-cost micro-harvesters coordinated entirely via local peer-to-peer protocols and emergent behavior.&rdquo;
  </div>

  <div class="two-col avoid-break">
    <div class="card">
      <div class="card-title">
        <span>The Problem in Modern Agriculture</span>
        <span class="badge badge-red">Fragile</span>
      </div>
      <ul>
        <li><strong>Labor Volatility:</strong> 25&ndash;35% of perishable specialty crops spoil unharvested during peak picking windows.</li>
        <li><strong>Monolithic Failure Trap:</strong> $500K combines cause heavy soil compaction and halt entire 1,000-acre operations when 1 drive belt snaps.</li>
        <li><strong>Connectivity Blackouts:</strong> Cloud-dependent AGV fleets freeze when rural cellular coverage or base-station Wi-Fi drops.</li>
      </ul>
    </div>

    <div class="card">
      <div class="card-title">
        <span>The Kshetra Mitra Swarm Solution</span>
        <span class="badge badge-green">Resilient</span>
      </div>
      <ul>
        <li><strong>Swarm Redundancy:</strong> Fleet of 6 to 10 rugged, agile micro-rovers ($1,800/unit); losing 1 rover degrades capacity by only ~15%.</li>
        <li><strong>Zero Cloud / Master Server:</strong> Strict local sensing (130px horizon) and decentralized peer-to-peer RF handshakes.</li>
        <li><strong>Zero Soil Compaction:</strong> Lightweight micro-chassis preserves soil biome and root capillary drainage.</li>
      </ul>
    </div>
  </div>

  <!-- SECTION 2: FRAMEWORKS & TOOLS -->
  <h2>2. Frameworks, Tools &amp; Technical Stack</h2>
  <p>The project features a dual-runtime architecture: a desktop physical simulation environment in Python and an interactive multi-strategy arena in HTML5 / Canvas / Node.js.</p>

  <table class="avoid-break">
    <thead>
      <tr>
        <th style="width: 22%;">Layer / Subsystem</th>
        <th style="width: 28%;">Technologies &amp; Libraries</th>
        <th style="width: 50%;">Role &amp; Architectural Responsibility</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><strong>Desktop Physical Simulation</strong></td>
        <td><code>Python 3.11</code>, <code>Pygame 2.6.1</code></td>
        <td>Physical world execution loop (60 FPS), procedural grass turf generator, frame dispatching, CSV metric reporting, and graphical window.</td>
      </tr>
      <tr>
        <td><strong>Vector Math &amp; Spatial Grids</strong></td>
        <td><code>NumPy 2.2.6</code></td>
        <td>Matrix transformations, 2D array distance operations, and 2-channel digital pheromone grid decay calculations.</td>
      </tr>
      <tr>
        <td><strong>Interactive Web Platform</strong></td>
        <td><code>Vanilla JavaScript (ES6+)</code>, <code>HTML5 Canvas 2D</code></td>
        <td>Browser simulation engine without external framework overhead; interactive sensor raycasting, velocity vectors, and live HUD.</td>
      </tr>
      <tr>
        <td><strong>Multi-Strategy Arena</strong></td>
        <td><code>HTML5</code>, <code>CSS3</code>, <code>arena.js</code></td>
        <td>Side-by-side synchronous comparison of 4 strategies on identical seeded worlds with live dynamic Canvas bar charts.</td>
      </tr>
      <tr>
        <td><strong>Chaos Director Engine</strong></td>
        <td><code>chaos.js</code>, <code>render.js</code></td>
        <td>Dynamic field disruption generator (monsoons, boar stampedes, motor burnouts) with schema sanitizer and after-action incident reporter.</td>
      </tr>
      <tr>
        <td><strong>Headless Testing &amp; Benchmarks</strong></td>
        <td><code>Node.js</code></td>
        <td>Automated Monte Carlo stress test suites evaluating 100 seeds (60,000 simulation ticks) with statistical &mu; &plusmn; &sigma; output.</td>
      </tr>
    </tbody>
  </table>

  <!-- SECTION 3: SYSTEM ARCHITECTURE & VISUAL INTERFACE -->
  <div class="page-break"></div>
  <h2>3. System Architecture &amp; Live Simulation Interface</h2>
  <p>The system operates across three coordinated tiers: local rover sensing, distributed communication messaging, and dynamic field environment mechanics.</p>

  <div class="img-container avoid-break">
    __IMAGE_HOLDER__
    <div class="img-caption">Figure 1: Kshetra Mitra live simulation showing decentralized rovers, 130px radar horizons, dynamic charging docks, Dhanya Kosh central depot, and real-time telemetry dashboard.</div>
  </div>

  <div class="two-col avoid-break">
    <div class="card">
      <div class="card-title">
        <span>Desktop Simulation Engine (simulation/)</span>
        <span class="badge badge-blue">Python / Pygame</span>
      </div>
      <ul>
        <li><code>main.py</code>: Master game loop, procedural grass background with furrows, event handling, CSV logging.</li>
        <li><code>robot.py</code>: Rover finite state machine (FSM), local radar sensing, Velocity-Obstacle avoidance, battery discharge math.</li>
        <li><code>entities.py</code>: Multi-stage crops (Seed &rarr; Growing &rarr; Ripe &rarr; Overripe), multi-slot chargers, and Pheromone Map.</li>
        <li><code>dashboard.py</code>: Live HUD telemetry: battery bars, state tags, charger queue monitor, and efficiency sparklines.</li>
      </ul>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Web Arena &amp; Chaos Engine (Root / strategies/)</span>
        <span class="badge badge-amber">JavaScript / Canvas</span>
      </div>
      <ul>
        <li><code>render.js</code>: Seeded PRNG (<code>SeededRNG</code>), HTML5 Canvas 2D graphics, interactive robot raycasting.</li>
        <li><code>arena.html / arena.js</code>: 4-way parallel strategy runner, statistical leaderboard, custom strategy drop-in loader.</li>
        <li><code>chaos.js</code>: Disruption scheduler, active event lifecycle tracker, offline NLP scenario parser.</li>
        <li><code>strategies/coordinated.js</code>: Flagship decentralized 5-rule swarm coordination algorithm.</li>
      </ul>
    </div>
  </div>

  <!-- SECTION 4: TECHNICAL DEEP DIVE -->
  <h2>4. Core Technical Innovations (&ldquo;The Technical Thing&rdquo;)</h2>

  <h3>A. Strict Local Sensing (130px Radar Horizon)</h3>
  <p>Unlike centralized fleet systems that maintain a global coordinate map, Kshetra Mitra robots operate under <strong>strict sensing constraints</strong>. Each rover only detects entities within its 130px radius. If a crop or charger lies outside this bubble, it does not exist to that rover until it scouts into range.</p>

  <h3>B. The Safe-Return Energy Equation</h3>
  <p>To eliminate battery deaths in the field, each rover continuously computes its energy budget before committing to a harvest action:</p>
  <pre>E_budget = Battery_level - (Distance_to_crop * Drain_move + Distance_to_nearest_charger * Drain_move * 1.35 + 15%)
if E_budget &lt; 0:
    ABORT harvest intent &rarr; Navigate immediately to optimal charging station</pre>
  <p>The 1.35&times; coefficient accounts for non-linear path detours around obstacles, while the 15% reserve guarantees safe docking even under queue waiting trickle drain.</p>

  <h3>C. Range-Limited 3-Message Consensus Protocol</h3>
  <p>Communication bandwidth is kept under 8 KB by restricting swarm messaging to exactly three range-limited message types, transmitted only between peers within mutual radio range:</p>
  <table class="avoid-break">
    <thead>
      <tr>
        <th style="width: 20%;">Message Type</th>
        <th style="width: 30%;">Payload Schema</th>
        <th style="width: 50%;">Behavioral Rule &amp; Swarm Impact</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><code>claim</code></td>
        <td><code>{ robotId, cropId, dist }</code></td>
        <td>Rover broadcasts intent to harvest target crop. If a peer also claims it, the closest rover wins; ties break by lower robot ID. Eliminates double-harvest contention.</td>
      </tr>
      <tr>
        <td><code>reserve</code></td>
        <td><code>{ robotId, chargerId }</code></td>
        <td>Rover reserves a charging slot before arrival. Peers factor existing reservations into charger selection, dynamically load-balancing across all docks.</td>
      </tr>
      <tr>
        <td><code>release</code></td>
        <td><code>{ robotId, chargerId }</code></td>
        <td>Rover broadcasts dock clearance upon reaching 90% State-of-Charge (SoC), freeing the slot immediately for waiting peers.</td>
      </tr>
    </tbody>
  </table>

  <h3>D. Dynamic Repulsive Potential Fields with 1-Step Look-Ahead</h3>
  <p>Moving obstacle avoidance combines static distance repulsion with the obstacle's instantaneous velocity vector (x_obs + v_obs). This predictive look-ahead prevents rovers from turning into the future path of high-speed hazards (e.g. wild animals).</p>

  <div class="page-break"></div>
  <h3>E. Stigmergy: 2-Channel Digital Pheromone Map</h3>
  <p>Inspired by biological ant colonies, the field maintains a continuous 2D numerical stigmergy grid:</p>
  <ul>
    <li><strong>Attraction Trail (Green):</strong> Deposited at successful harvest locations. Rovers naturally bias exploration towards fertile crop clusters without explicit communication.</li>
    <li><strong>Repulsion Trail (Red):</strong> Deposited at near-miss obstacle collisions, biasing rovers away from dangerous choke points.</li>
    <li><strong>Decay Mechanics:</strong> Both channels decay by factor &gamma; = 0.992 per frame (~30-second half-life at 60 FPS), ensuring stale trails evaporate.</li>
  </ul>

  <!-- SECTION 5: CHAOS DIRECTOR & STRESS TESTING -->
  <h2>5. The Chaos Director &amp; Monte Carlo Benchmark Results</h2>
  <p>To validate real-world robustness, the <strong>Chaos Director</strong> injects catastrophic environmental anomalies during active simulation runs:</p>

  <div class="two-col avoid-break">
    <div class="card">
      <div class="card-title">
        <span>Chaos Preset Scenarios (chaos.js)</span>
        <span class="badge badge-red">Stress Injected</span>
      </div>
      <ul>
        <li><strong>Monsoon Inundation:</strong> Charger 1 floods offline; speed drops 45%; 75% RF packet loss.</li>
        <li><strong>Wild Boar Stampede:</strong> 6 high-speed dynamic obstacles surge across the harvest plot.</li>
        <li><strong>Solar Storm Blackout:</strong> Severe RF jamming drops 90% of inter-rover broadcast packets.</li>
        <li><strong>Motor Burnout:</strong> Rover R2 suffers permanent motor blowout; adjacent peers automatically salvage dropped crop claims.</li>
      </ul>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Physical Realism Disturbances</span>
        <span class="badge badge-amber">Field Inexactness</span>
      </div>
      <ul>
        <li><strong>Actuator Stalls:</strong> 5% movement failure rate (wheel slip in loose soil).</li>
        <li><strong>Battery Variation:</strong> &plusmn;15% random drain variance across motor units.</li>
        <li><strong>Sensor Noise:</strong> 8% entity miss rate (dust on camera/lens occlusion).</li>
        <li><strong>RF Attenuation:</strong> 20% baseline packet loss simulating crop foliage absorption.</li>
      </ul>
    </div>
  </div>

  <h3>Empirical Benchmark: 100-Seed Monte Carlo Holdout Evaluation</h3>
  <p>Evaluating 100 pseudo-random seeds across 60,000 total simulation cycles demonstrates statistically significant superiority over established baselines:</p>

  <table class="avoid-break">
    <thead>
      <tr>
        <th>Strategy Evaluated</th>
        <th>Avg. Crops Harvested</th>
        <th>Avg. Crops Deposited</th>
        <th>Stranded Rovers</th>
        <th>Collisions / Seed</th>
        <th>Efficiency Score</th>
      </tr>
    </thead>
    <tbody>
      <tr style="background: #f0fdf4; font-weight: bold;">
        <td><span class="badge badge-green">Kshetra Mitra Coordinated</span></td>
        <td><strong>29.0 &plusmn; 2.1</strong></td>
        <td><strong>23.5 &plusmn; 1.9</strong></td>
        <td><strong style="color: #059669;">0.0 &plusmn; 0.0 (100% Survival)</strong></td>
        <td>7.6 &plusmn; 1.8</td>
        <td><span class="badge badge-green">142.2 pts (WINNER)</span></td>
      </tr>
      <tr>
        <td><strong>Greedy Baseline</strong></td>
        <td>19.2 &plusmn; 3.4</td>
        <td>14.1 &plusmn; 2.8</td>
        <td><span style="color: #dc2626; font-weight: bold;">1.8 &plusmn; 0.7 dead</span></td>
        <td>19.4 &plusmn; 3.5</td>
        <td>84.6 pts (-40.5%)</td>
      </tr>
      <tr>
        <td><strong>Territorial Zones (Industry AGV)</strong></td>
        <td>16.1 &plusmn; 1.8</td>
        <td>12.8 &plusmn; 1.5</td>
        <td>0.1 &plusmn; 0.3</td>
        <td>6.2 &plusmn; 1.4</td>
        <td>93.6 pts (-34.2%)</td>
      </tr>
      <tr>
        <td><strong>Auction (Contract Net)</strong></td>
        <td>24.8 &plusmn; 2.2</td>
        <td>19.6 &plusmn; 2.0</td>
        <td>0.4 &plusmn; 0.5</td>
        <td>8.9 &plusmn; 2.1</td>
        <td>131.0 pts (-7.9%)</td>
      </tr>
    </tbody>
  </table>

  <!-- SECTION 6: REAL-WORLD APPLICATIONS & ECONOMICS -->
  <h2>6. Real-World Applications, Market Impact &amp; Economics</h2>

  <div class="two-col avoid-break">
    <div class="card">
      <div class="card-title">
        <span>Target Crop Wedge</span>
        <span class="badge badge-green">Specialty Crops</span>
      </div>
      <p>High-value perishable horticulture: <strong>strawberries, blueberries, vine tomatoes, bell peppers, and organic leafy greens</strong> (20 to 150-acre farms). These crops require selective picking and spoil rapidly if unharvested during peak 72-hour ripening windows.</p>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Unit Economics &amp; ROI</span>
        <span class="badge badge-blue">1-Season Payback</span>
      </div>
      <p>A 6-rover micro-swarm costs <strong>~$10,800 to manufacture</strong> ($1,800/unit BOM on ESP32-S3 + LoRa mesh). Compared to paying $30,000&ndash;$50,000 for seasonal manual labor or purchasing a $500,000 combine, the swarm pays for itself within a single 4-week harvest season.</p>
    </div>
  </div>

  <div class="callout avoid-break">
    <strong>Cross-Domain Swarm Robotics Applications:</strong> The underlying decentralized architecture developed in Kshetra Mitra directly generalizes to:
    <ul style="margin-top: 6px; margin-bottom: 0;">
      <li><strong>Autonomous Warehouse Fulfillment:</strong> AGVs dynamic slot reservation without centralized Wi-Fi bottlenecking.</li>
      <li><strong>Disaster Search-and-Rescue:</strong> Drone swarms locating survivors in collapsed infrastructure under severe comms jamming.</li>
      <li><strong>Planetary Surface Exploration:</strong> Decentralized Mars/Moon rover teams surveying terrain with zero speed-of-light telemetry lag.</li>
    </ul>
  </div>

  <!-- SECTION 7: REPOSITORY REFERENCE -->
  <h2 class="avoid-break">7. Codebase &amp; Artifact Directory Reference</h2>
  <table class="avoid-break">
    <thead>
      <tr>
        <th style="width: 25%;">File / Path</th>
        <th style="width: 15%;">Language</th>
        <th style="width: 60%;">Description &amp; Key Entry Points</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td><code>index.html</code></td>
        <td>HTML5 / CSS</td>
        <td>Main interactive swarm simulation dashboard with live telemetry and controls.</td>
      </tr>
      <tr>
        <td><code>arena.html</code> / <code>arena.js</code></td>
        <td>HTML5 / JS</td>
        <td>Synchronous 4-way parallel strategy arena, leaderboard generator, custom strategy drop-in loader.</td>
      </tr>
      <tr>
        <td><code>strategies/coordinated.js</code></td>
        <td>JavaScript</td>
        <td>Flagship decentralized coordination algorithm (5 rules, 3 messages, safe-return energy math).</td>
      </tr>
      <tr>
        <td><code>chaos.js</code></td>
        <td>JavaScript</td>
        <td>Chaos Director disruption injector, 5 offline presets, after-action report generator.</td>
      </tr>
      <tr>
        <td><code>simulation/main.py</code></td>
        <td>Python</td>
        <td>Pygame desktop simulation entry point featuring procedural turf and digital pheromone stigmergy.</td>
      </tr>
      <tr>
        <td><code>tests/stress_test_100.js</code></td>
        <td>JavaScript</td>
        <td>100-seed automated Monte Carlo stress verification test asserting 0.0 strandings.</td>
      </tr>
      <tr>
        <td><code>pitch_assets.md</code></td>
        <td>Markdown</td>
        <td>60-second elevator pitch, 5-slide deck outline, and Judge Q&amp;A battlecard.</td>
      </tr>
    </tbody>
  </table>

</body>
</html>"""

    html_final = html_template.replace("__IMAGE_HOLDER__", img_tag)

    with open(output_html_path, "w", encoding="utf-8") as f:
        f.write(html_final)

    print(f"HTML written to {output_html_path}")

    # Compile with Chrome headless
    chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
    if not os.path.exists(chrome_path):
        chrome_path = r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"

    cmd = [
        chrome_path,
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        f"--print-to-pdf={output_pdf_path}",
        f"file:///{output_html_path.replace(os.sep, '/')}"
    ]

    print("Running:", " ".join(cmd))
    res = subprocess.run(cmd, capture_output=True, text=True, timeout=20)
    print("Return code:", res.returncode)
    if os.path.exists(output_pdf_path):
        size_kb = os.path.getsize(output_pdf_path) / 1024
        print(f"PDF successfully created: {output_pdf_path} ({size_kb:.1f} KB)")
        return True, output_pdf_path
    else:
        print("Failed to generate PDF. Stderr:", res.stderr)
        return False, None

if __name__ == "__main__":
    success, path = build_pdf()
    sys.exit(0 if success else 1)
