import os
import subprocess

workspace_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
html_path = os.path.join(workspace_dir, "simple_summary.html")
pdf_path = os.path.join(workspace_dir, "Kshetra_Mitra_Simple_Summary.pdf")

html_content = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Kshetra Mitra — Simple Summary</title>
<style>
  @page {
    size: A4;
    margin: 18mm 16mm;
    @bottom-center {
      content: "Page " counter(page) " of " counter(pages);
      font-size: 8pt;
      font-family: sans-serif;
      color: #64748b;
    }
  }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    color: #1e293b;
    line-height: 1.6;
    font-size: 10.5pt;
    background: #ffffff;
    margin: 0;
    padding: 0;
  }
  .banner {
    background: linear-gradient(135deg, #065f46, #047857);
    color: white;
    padding: 20px 24px;
    border-radius: 10px;
    margin-bottom: 20px;
  }
  .banner h1 {
    margin: 0 0 6px 0;
    font-size: 22pt;
  }
  .banner p {
    margin: 0;
    font-size: 11pt;
    color: #d1fae5;
  }
  h2 {
    color: #065f46;
    font-size: 13pt;
    border-bottom: 2px solid #10b981;
    padding-bottom: 4px;
    margin-top: 18px;
    margin-bottom: 10px;
  }
  .card {
    background: #f8fafc;
    border: 1px solid #e2e8f0;
    border-left: 5px solid #10b981;
    padding: 12px 16px;
    border-radius: 0 8px 8px 0;
    margin: 12px 0;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin: 12px 0;
  }
  .box {
    background: #f0fdf4;
    border: 1px solid #bbf7d0;
    padding: 12px;
    border-radius: 8px;
  }
  .box strong {
    color: #065f46;
    display: block;
    margin-bottom: 4px;
  }
  ul {
    margin: 6px 0 10px 20px;
    padding: 0;
  }
  li {
    margin-bottom: 5px;
  }
  .tag {
    display: inline-block;
    background: #e0f2fe;
    color: #0369a1;
    padding: 2px 8px;
    border-radius: 4px;
    font-size: 8.5pt;
    font-weight: bold;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 12px 0;
    font-size: 9.5pt;
  }
  th, td {
    padding: 8px 12px;
    border: 1px solid #cbd5e1;
    text-align: left;
  }
  th {
    background: #f1f5f9;
  }
</style>
</head>
<body>

  <div class="banner">
    <h1>🌾 Kshetra Mitra (क्षेत्र मित्र)</h1>
    <p>A smart team of small farm robots working together like an ant colony.</p>
  </div>

  <h2>1. What is this project? (The Simple Idea)</h2>
  <div class="card">
    <p>Imagine a farm with ripe fruits that will rot in 3 days if nobody picks them. Big tractors cost $500,000, crush the soil, and break down easily. Finding farm workers is also getting harder every year.</p>
    <p><strong>Kshetra Mitra</strong> is a team (swarm) of <strong>6 small, low-cost robots</strong> that work together in the field to pick crops and recharge themselves — <strong>without needing a human boss, a central server, or Wi-Fi</strong>.</p>
  </div>

  <h2>2. What tools did we use to build it?</h2>
  <div class="grid">
    <div class="box">
      <strong>🐍 Python & Pygame</strong>
      The desktop simulator where you can watch the robots roam the field, see their batteries, and watch crops grow in 60 frames per second.
    </div>
    <div class="box">
      <strong>🌐 HTML5 Canvas & JavaScript</strong>
      The web-based visual arena where you can test different robot tactics side-by-side right in your browser.
    </div>
    <div class="box">
      <strong>⚙️ NumPy & Node.js</strong>
      NumPy does the fast math for robot motion, while Node.js runs 100 automated stress tests in the background.
    </div>
    <div class="box">
      <strong>⚡ Seeded PRNG & Headless Chrome</strong>
      Guarantees every experiment is 100% fair and reproducible, and builds professional PDF summaries automatically.
    </div>
  </div>

  <h2>3. How does it work? (The Smart Tricks)</h2>
  <ul>
    <li><strong>No Central Master:</strong> Every robot makes its own choices. If one robot breaks down, the others don't stop; they just keep harvesting.</li>
    <li><strong>Limited Eyes (Local Vision):</strong> Robots can only see what is close to them (their local 130px radar circle), keeping the hardware cheap.</li>
    <li><strong>The "Never Die" Battery Rule:</strong> Before picking a crop, a robot calculates: <em>"Do I have enough battery to reach the crop AND drive back to a charger with 15% extra safety margin?"</em> If no, it goes to charge first. That is why <strong>zero robots die in the field</strong>.</li>
    <li><strong>Simple Walkie-Talkie Messages:</strong>
      <ul>
        <li><em>"I claim this crop!"</em> &rarr; so two robots don't fight over the same tomato.</li>
        <li><em>"I reserve Charger #1!"</em> &rarr; so they don't all crowd around one charging plug.</li>
        <li><em>"I'm 90% charged, I'm leaving!"</em> &rarr; so the next waiting robot can dock.</li>
      </ul>
    </li>
    <li><strong>Pheromone Trails (Like Ants):</strong> When a robot harvests a crop, it leaves an invisible digital "green trail" so nearby teammates know where ripe crops are.</li>
    <li><strong>Dodging Obstacles:</strong> If a wild animal or another robot gets close, an invisible magnetic repulsion field gently pushes them apart.</li>
  </ul>

  <h2>4. How much better is it? (The Proof)</h2>
  <table>
    <thead>
      <tr>
        <th>Tactics</th>
        <th>Crops Picked</th>
        <th>Dead / Stranded Robots</th>
        <th>Verdict</th>
      </tr>
    </thead>
    <tbody>
      <tr style="background: #f0fdf4; font-weight: bold;">
        <td>🌾 Kshetra Mitra (Coordinated)</td>
        <td>29.0 crops (+47%)</td>
        <td>0.0 (100% Survived)</td>
        <td>🏆 Best & Safest</td>
      </tr>
      <tr>
        <td>❌ Selfish / Greedy (No talking)</td>
        <td>19.2 crops</td>
        <td>1.8 dead robots per run</td>
        <td>Crowd chargers & run out of battery</td>
      </tr>
      <tr>
        <td>⚠️ Fixed Zones (Divide field)</td>
        <td>16.1 crops</td>
        <td>0.1 dead robots</td>
        <td>Robots get bored if their zone has no crops</td>
      </tr>
    </tbody>
  </table>

  <h2>5. Where can this be used in the real world?</h2>
  <ul>
    <li><strong>Berry & Vegetable Farms:</strong> Strawberries, tomatoes, and greens that rot in 2–3 days if not picked on time.</li>
    <li><strong>Saving Farm Soil:</strong> Small 50 kg rovers don't squash soil compaction like 15-ton heavy tractors do.</li>
    <li><strong>Affordable for Normal Farmers:</strong> A team of 6 micro-rovers costs ~$11,000 to build compared to $500,000 for a giant combine.</li>
    <li><strong>Warehouses & Rescue:</strong> The exact same logic can help warehouse robots move packages or rescue drones find people in disasters without Wi-Fi.</li>
  </ul>

</body>
</html>
"""

with open(html_path, "w", encoding="utf-8") as f:
    f.write(html_content)

chrome_path = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
subprocess.run([
    chrome_path,
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    f"--print-to-pdf={pdf_path}",
    f"file:///{html_path.replace(os.sep, '/')}"
], capture_output=True)

print("Generated:", pdf_path)
