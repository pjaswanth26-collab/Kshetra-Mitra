/**
 * arena.js — Kshetra Mitra Multi-Strategy Arena & Benchmark Engine
 *
 * Capabilities:
 *  1. Side-by-Side Parallel Arena (Runs N strategies on identical seeded worlds concurrently)
 *  2. Headless Batch Benchmark (50 seeds per strategy, computing mean & std-dev for:
 *     - Yield (harvested & deposited)
 *     - Strandings
 *     - Collisions
 *     - Yield per charge cycle)
 *  3. Seed Holdout Partition (Seeds 1-25 for tuning, 26-50 for reported results)
 *  4. Drop-in Custom Strategy Loader (evaluates/registers any strategy implementing decide())
 *  5. Leaderboard scoring & Canvas Bar Chart rendering
 */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    const { SwarmSimulation, CONFIG, SeededRNG } = require("./render.js");
    const GreedyStrategy = require("./strategies/greedy");
    const AuctionStrategy = require("./strategies/auction");
    const ZoneStrategy = require("./strategies/zones");
    const CoordinatedStrategy = require("./strategies/coordinated");
    module.exports = factory(SwarmSimulation, CONFIG, SeededRNG, {
      greedy: GreedyStrategy,
      auction: AuctionStrategy,
      zones: ZoneStrategy,
      coordinated: CoordinatedStrategy
    });
  } else {
    root.ArenaModule = factory(
      root.SwarmSimulation,
      root.CONFIG,
      root.SeededRNG,
      {
        greedy: root.GreedyStrategy,
        auction: root.AuctionStrategy,
        zones: root.ZoneStrategy,
        coordinated: root.CoordinatedStrategy
      }
    );
  }
})(typeof self !== "undefined" ? self : this, function (SwarmSimulation, CONFIG, SeededRNG, defaultStrategies) {
  "use strict";

  // ═══════════════════════════════════════════════════════════════
  // Strategy Registry
  // ═══════════════════════════════════════════════════════════════

  const StrategyRegistry = new Map();

  // Register defaults
  if (defaultStrategies) {
    for (const [key, cls] of Object.entries(defaultStrategies)) {
      if (cls) StrategyRegistry.set(key, cls);
    }
  }

  /**
   * Register a new strategy into the arena.
   */
  function registerStrategy(key, StrategyClass, displayName) {
    StrategyRegistry.set(key.toLowerCase(), StrategyClass);
    if (displayName) StrategyClass.displayName = displayName;
  }

  /**
   * Dynamically evaluate and register a custom strategy source file.
   */
  function loadCustomStrategy(sourceCode, customName = "custom_dropin") {
    try {
      // Create a scoped module environment
      const scopedExports = {};
      const scopedModule = { exports: scopedExports };
      const StrategyBase = typeof self !== "undefined" && self.StrategyInterface
        ? self.StrategyInterface.Strategy
        : (typeof require !== "undefined" ? require("./strategies/interface").Strategy : class {});
      const Actions = typeof self !== "undefined" && self.StrategyInterface
        ? self.StrategyInterface.Actions
        : (typeof require !== "undefined" ? require("./strategies/interface").Actions : {});

      const factoryFn = new Function("module", "exports", "Strategy", "Actions", `
        ${sourceCode}
        if (typeof module.exports === 'function') return module.exports;
        if (typeof CustomStrategy !== 'undefined') return CustomStrategy;
        return module.exports.default || module.exports;
      `);

      let loadedClass = factoryFn(scopedModule, scopedExports, StrategyBase, Actions);
      if (typeof loadedClass !== "function") {
        loadedClass = scopedModule.exports;
      }

      if (typeof loadedClass !== "function") {
        throw new Error("Strategy file must export a strategy class implementing decide(observation, memory).");
      }

      registerStrategy(customName, loadedClass, customName);
      return { success: true, key: customName, strategyClass: loadedClass };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // Statistical Utilities (Mean & Sample Standard Deviation)
  // ═══════════════════════════════════════════════════════════════

  function computeStats(values) {
    if (!values || !Array.isArray(values) || values.length === 0) {
      return { mean: 0, std: 0, min: 0, max: 0, count: 0 };
    }
    const n = values.length;
    const mean = values.reduce((sum, v) => sum + v, 0) / n;
    const variance = n > 1
      ? values.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / (n - 1)
      : 0;
    return {
      mean: Number(mean.toFixed(2)),
      std: Number(Math.sqrt(variance).toFixed(2)),
      min: Number(Math.min(...values).toFixed(2)),
      max: Number(Math.max(...values).toFixed(2)),
      count: n
    };
  }

  // ═══════════════════════════════════════════════════════════════
  // Headless Batch Benchmark Engine
  // ═══════════════════════════════════════════════════════════════

  /**
   * Run headless simulation for a specific strategy and seed.
   */
  function runSingleHeadless(seed, strategyKey, ticks = 600, realism = null) {
    const SimClass = SwarmSimulation || (typeof window !== "undefined" ? window.SwarmSimulation : null);
    if (!SimClass) throw new Error("SwarmSimulation class not available");

    const sim = new SimClass(seed, strategyKey, realism);

    // If strategy registered in StrategyRegistry, override
    if (StrategyRegistry.has(strategyKey)) {
      const Cls = StrategyRegistry.get(strategyKey);
      sim.strategy = new Cls();
    }

    for (let c = 0; c < ticks; c++) {
      sim.tick();
    }

    const totalCharges = sim.robots.reduce((acc, r) => acc + (r.chargeCycles || 0), 0);
    const yieldPerCharge = totalCharges > 0
      ? Number((sim.metrics.harvested / totalCharges).toFixed(2))
      : sim.metrics.harvested;

    return {
      seed,
      strategy: strategyKey,
      harvested: sim.metrics.harvested,
      deposited: sim.metrics.deposited,
      lost: sim.metrics.lost,
      strandings: sim.metrics.strandings,
      collisions: sim.metrics.collisions,
      totalCharges,
      yieldPerCharge
    };
  }

  /**
   * Run batch mode over a range of seeds.
   * Holdout specification:
   *   Seeds 1-25:  Tuning / Development subset
   *   Seeds 26-50: Reported Benchmark Results
   */
  async function runBatchBenchmark({
    strategies = ["greedy", "auction", "zones", "coordinated"],
    seedStart = 26,
    seedEnd = 50,
    ticks = 600,
    realism = null,
    onProgress = null
  } = {}) {
    const results = {};
    const totalRuns = strategies.length * (seedEnd - seedStart + 1);
    let completedRuns = 0;

    for (const stratKey of strategies) {
      results[stratKey] = {
        strategy: stratKey,
        harvestedList: [],
        depositedList: [],
        strandingsList: [],
        collisionsList: [],
        yieldPerChargeList: [],
        rawRuns: []
      };

      for (let s = seedStart; s <= seedEnd; s++) {
        const runRes = runSingleHeadless(s, stratKey, ticks, realism);
        results[stratKey].harvestedList.push(runRes.harvested);
        results[stratKey].depositedList.push(runRes.deposited);
        results[stratKey].strandingsList.push(runRes.strandings);
        results[stratKey].collisionsList.push(runRes.collisions);
        results[stratKey].yieldPerChargeList.push(runRes.yieldPerCharge);
        results[stratKey].rawRuns.push(runRes);

        completedRuns++;
        if (onProgress) {
          onProgress({
            completed: completedRuns,
            total: totalRuns,
            percent: Math.round((completedRuns / totalRuns) * 100),
            currentStrategy: stratKey,
            currentSeed: s
          });
          // Yield to main thread in browser so UI updates
          if (typeof window !== "undefined" && completedRuns % 5 === 0) {
            await new Promise(res => setTimeout(res, 0));
          }
        }
      }

      // Compute aggregate statistics
      results[stratKey].stats = {
        harvested: computeStats(results[stratKey].harvestedList),
        deposited: computeStats(results[stratKey].depositedList),
        strandings: computeStats(results[stratKey].strandingsList),
        collisions: computeStats(results[stratKey].collisionsList),
        yieldPerCharge: computeStats(results[stratKey].yieldPerChargeList)
      };

      // Composite leaderboard score
      // Score = (Harvested * 2) - (Strandings * 45) - (Collisions * 1.5) + (YieldPerCharge * 4)
      const st = results[stratKey].stats;
      const composite = (st.harvested.mean * 2.0)
                      - (st.strandings.mean * 45.0)
                      - (st.collisions.mean * 1.5)
                      + (st.yieldPerCharge.mean * 4.0);
      results[stratKey].compositeScore = Number(composite.toFixed(2));
    }

    // Rank leaderboard by composite score descending
    const leaderboard = Object.values(results).sort((a, b) => b.compositeScore - a.compositeScore);

    return {
      seedRange: [seedStart, seedEnd],
      partition: seedStart >= 26 ? "Reported Results (Seeds 26-50)" : "Tuning / Dev Set (Seeds 1-25)",
      leaderboard,
      results
    };
  }

  // ═══════════════════════════════════════════════════════════════
  // Parallel Multi-Strategy Arena View Controller
  // ═══════════════════════════════════════════════════════════════

  class ParallelArena {
    constructor({
      strategies = ["greedy", "auction", "zones", "coordinated"],
      seed = 42,
      canvases = {},
      realism = null
    } = {}) {
      this.strategyKeys = strategies;
      this.seed = seed;
      this.canvases = canvases; // { [strategyKey]: HTMLCanvasElement }
      this.realism = realism;
      this.sims = {};
      this.isRunning = false;
      this.speed = 1;

      this.initWorld();
    }

    initWorld() {
      const SimClass = SwarmSimulation || (typeof window !== "undefined" ? window.SwarmSimulation : null);
      if (!SimClass) return;

      this.sims = {};
      for (const key of this.strategyKeys) {
        const sim = new SimClass(this.seed, key, this.realism);
        if (StrategyRegistry.has(key)) {
          const Cls = StrategyRegistry.get(key);
          sim.strategy = new Cls();
        }
        this.sims[key] = sim;
      }
    }

    setSeed(newSeed) {
      this.seed = newSeed;
      this.initWorld();
    }

    step() {
      for (const key of this.strategyKeys) {
        if (this.sims[key]) this.sims[key].tick();
      }
      this.render();
    }

    render() {
      if (typeof window === "undefined") return;
      for (const key of this.strategyKeys) {
        const canvas = this.canvases[key];
        const sim = this.sims[key];
        if (canvas && sim) {
          this._drawSimToCanvas(sim, canvas);
        }
      }
    }

    _drawSimToCanvas(sim, canvas) {
      const ctx = canvas.getContext("2d");
      const W = canvas.width;
      const H = canvas.height;
      const scaleX = W / 1000;
      const scaleY = H / 700;

      ctx.save();
      ctx.scale(scaleX, scaleY);

      // Background
      ctx.fillStyle = "#18261a";
      ctx.fillRect(0, 0, 1000, 700);

      // Depot
      ctx.fillStyle = "#b45309";
      ctx.fillRect(920, 15, 68, 60);

      // Chargers
      for (const cs of sim.chargers) {
        ctx.fillStyle = cs._disabled ? "#ef4444" : "#0284c7";
        ctx.beginPath();
        ctx.arc(cs.x, cs.y, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 10px monospace";
        ctx.textAlign = "center";
        ctx.fillText(`⚡ C${cs.id + 1}`, cs.x, cs.y + 4);
      }

      // Obstacles
      for (const obs of sim.obstacles) {
        ctx.fillStyle = obs._isSurge ? "#f43f5e" : "#ef4444";
        ctx.beginPath();
        ctx.arc(obs.x, obs.y, obs.r || 14, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crops
      for (const c of sim.crops) {
        if (!c.alive) continue;
        ctx.fillStyle = c.state === "RIPE" ? "#22c55e" : (c.state === "GROWING" ? "#65a30d" : "#ea580c");
        ctx.beginPath();
        ctx.arc(c.x, c.y, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Robots
      for (const r of sim.robots) {
        ctx.fillStyle = r.state === "STRANDED" ? "#ef4444" : (r.color?.hex || "#38bdf8");
        ctx.beginPath();
        ctx.arc(r.x, r.y, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Mini battery bar
        const bw = 20;
        const bh = 3;
        ctx.fillStyle = "rgba(0,0,0,0.7)";
        ctx.fillRect(r.x - bw / 2, r.y - 17, bw, bh);
        ctx.fillStyle = r.battery > 40 ? "#34d399" : (r.battery > 20 ? "#fbbf24" : "#f87171");
        ctx.fillRect(r.x - bw / 2, r.y - 17, (bw * Math.max(0, r.battery)) / 100, bh);
      }

      ctx.restore();
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // Canvas Chart Renderer
  // ═══════════════════════════════════════════════════════════════

  function renderLeaderboardChart(canvas, leaderboard) {
    if (!canvas || !leaderboard || leaderboard.length === 0) return;
    const ctx = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, W, H);

    const padLeft = 140;
    const padRight = 40;
    const padTop = 30;
    const padBottom = 40;
    const plotW = W - padLeft - padRight;
    const plotH = H - padTop - padBottom;

    const maxHarvest = Math.max(...leaderboard.map(e => e.stats.harvested.mean + e.stats.harvested.std), 10);
    const numStrats = leaderboard.length;
    const barGroupH = plotH / numStrats;
    const barH = Math.min(24, barGroupH * 0.55);

    const colors = {
      greedy: "#e06c53",
      auction: "#38bdf8",
      zones: "#57ba74",
      coordinated: "#a77de0"
    };

    leaderboard.forEach((entry, i) => {
      const y = padTop + i * barGroupH + (barGroupH - barH) / 2;
      const meanVal = entry.stats.harvested.mean;
      const stdVal = entry.stats.harvested.std;
      const barW = (meanVal / maxHarvest) * plotW;

      // Label
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 12px monospace";
      ctx.textAlign = "right";
      const name = entry.strategy.toUpperCase();
      ctx.fillText(name, padLeft - 14, y + barH * 0.7);

      // Bar
      ctx.fillStyle = colors[entry.strategy] || "#38bdf8";
      ctx.fillRect(padLeft, y, barW, barH);

      // Error Bar (Std-Dev)
      const errW = (stdVal / maxHarvest) * plotW;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padLeft + barW - errW, y + barH / 2);
      ctx.lineTo(padLeft + barW + errW, y + barH / 2);
      // Ticks
      ctx.moveTo(padLeft + barW + errW, y + 4);
      ctx.lineTo(padLeft + barW + errW, y + barH - 4);
      ctx.stroke();

      // Value text
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px monospace";
      ctx.textAlign = "left";
      ctx.fillText(`${meanVal} ± ${stdVal} crops`, padLeft + barW + errW + 8, y + barH * 0.7);
    });

    // Chart Title
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("Yield Comparison (Harvested Crops: Mean ± StdDev)", padLeft, 20);
  }

  return {
    StrategyRegistry,
    registerStrategy,
    loadCustomStrategy,
    computeStats,
    runSingleHeadless,
    runBatchBenchmark,
    ParallelArena,
    renderLeaderboardChart
  };
});
