#!/usr/bin/env node
/**
 * Records a crisp 32-second Computer-in-Use demo of Devfolio Advisor
 * using a local `next start` server, headless Chrome CDP interactions,
 * and ffmpeg H.264 encoding (24fps, 1280x800, faststart).
 *
 * Outputs:
 *   - docs/demo/devfolio-advisor-demo.mp4
 *   - public/demos/devfolio-advisor-demo.mp4
 *   - docs/demo/devfolio-advisor-poster.png
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const ROOT = process.cwd();
const PORT = 3457;
const CDP_PORT = 9234;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const FFMPEG = "/opt/homebrew/bin/ffmpeg";
const WIDTH = 1280;
const HEIGHT = 800;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "devfolio-demo-"));
const framesDir = path.join(tmpDir, "frames");
fs.mkdirSync(framesDir, { recursive: true });
const chromeProfile = path.join(tmpDir, "chrome-profile");

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForUrl(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalJS(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    return res?.result?.value;
  }
  close() {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
  }
}

async function main() {
  console.log("1. Starting local Next.js production server...");
  const server = spawn("npx", ["next", "start", "-H", "127.0.0.1", "-p", String(PORT)], {
    cwd: ROOT,
    stdio: "ignore",
    env: { ...process.env, NODE_ENV: "production" },
  });

  let chrome;
  let cdp;

  try {
    await waitForUrl(`${BASE_URL}/demo`);
    console.log("2. Launching headless Chrome with CDP...");
    chrome = spawn(
      CHROME,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--hide-scrollbars",
        `--remote-debugging-port=${CDP_PORT}`,
        `--user-data-dir=${chromeProfile}`,
        `--window-size=${WIDTH},${HEIGHT}`,
        "about:blank",
      ],
      { stdio: "ignore" }
    );

    await waitForUrl(`http://127.0.0.1:${CDP_PORT}/json/version`);
    const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
    const pageTarget = targets.find((t) => t.type === "page");
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error("No Chrome page target found");
    }

    cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const shots = [];
    let shotIdx = 0;

    async function capture(label, durationSec) {
      await sleep(220);
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
      const file = path.join(framesDir, `shot-${String(++shotIdx).padStart(3, "0")}.png`);
      fs.writeFileSync(file, Buffer.from(data, "base64"));
      shots.push({ file, duration: durationSec, label });
      console.log(`   Captured [${shotIdx}] ${label} (${durationSec}s)`);
      return file;
    }

    async function navigate(urlPath) {
      await cdp.send("Page.navigate", { url: `${BASE_URL}${urlPath}` });
      await sleep(1100);
    }

    // Scene 1: Terminal Home Page (/)
    await navigate("/");
    await sleep(600);
    await capture("Home terminal landing", 3.5);

    // Scene 2: Public Review Workbench (/demo) — Hero & Evidence
    await navigate("/demo");
    await sleep(400);
    // Open first evidence file so visitors see actual synthetic code
    await cdp.evalJS(`
      const firstDetails = document.querySelector('.workbench-file-list details');
      if (firstDetails) firstDetails.open = true;
    `);
    await capture("Public workbench hero + evidence", 3.5);

    // Scroll to show Evidence + Review editor cleanly
    await cdp.evalJS(`window.scrollTo({ top: 360, behavior: 'instant' });`);
    await capture("Evidence snapshot & editable review", 3.5);

    // Scene 3: Run 6 deterministic output-contract checks (PASS 6/6)
    await cdp.evalJS(`
      const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Run checks'));
      if (btn) btn.click();
    `);
    await sleep(250);
    await cdp.evalJS(`window.scrollTo({ top: 1020, behavior: 'instant' });`);
    const posterFile = await capture("6/6 Contract Met — all checks passing", 4.5);

    // Check off two action tasks in the checklist
    await cdp.evalJS(`
      const boxes = [...document.querySelectorAll('.workbench-tasks input[type="checkbox"]')];
      if (boxes[0]) boxes[0].click();
      if (boxes[1]) boxes[1].click();
      window.scrollTo({ top: 1420, behavior: 'instant' });
    `);
    await capture("Interactive action checklist progress (2/5)", 3.5);

    // Scene 4: Load deliberately flawed review -> catch fabricated file citation!
    await cdp.evalJS(`
      window.scrollTo({ top: 520, behavior: 'instant' });
      const flawBtn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Try a flawed review'));
      if (flawBtn) flawBtn.click();
    `);
    await sleep(250);
    await capture("Flawed review loaded (fabricated lib/redis.ts)", 3.0);

    await cdp.evalJS(`
      const runBtn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Run checks'));
      if (runBtn) runBtn.click();
    `);
    await sleep(250);
    await cdp.evalJS(`window.scrollTo({ top: 1020, behavior: 'instant' });`);
    await capture("0/6 Needs Attention — catches hallucinated citation", 5.0);

    // Scene 5: Switch to Backend perspective -> Run checks -> Export Markdown
    await cdp.evalJS(`
      window.scrollTo({ top: 420, behavior: 'instant' });
      const backendBtn = [...document.querySelectorAll('.workbench-perspectives button')].find(b => b.textContent.trim() === 'Backend');
      if (backendBtn) backendBtn.click();
    `);
    await sleep(250);
    await cdp.evalJS(`
      const runBtn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('Run checks'));
      if (runBtn) runBtn.click();
    `);
    await sleep(250);
    await cdp.evalJS(`window.scrollTo({ top: 1040, behavior: 'instant' });`);
    await capture("Backend advisor perspective — 6/6 Contract Met", 4.0);

    // Save crisp poster frame (the workbench hero + evidence or 6/6 pass view — let's capture full hero+top-of-workbench as poster)
    await cdp.evalJS(`window.scrollTo({ top: 0, behavior: 'instant' });`);
    await sleep(200);
    const { data: heroPosterData } = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.mkdirSync(path.join(ROOT, "docs", "demo"), { recursive: true });
    fs.mkdirSync(path.join(ROOT, "public", "demos"), { recursive: true });
    fs.writeFileSync(path.join(ROOT, "docs", "demo", "devfolio-advisor-poster.png"), Buffer.from(heroPosterData, "base64"));
    // Also save posterFile copy for verification if needed
    fs.copyFileSync(posterFile, path.join(tmpDir, "pass-check.png"));

    // Build ffmpeg xfade slideshow (smooth 0.35s crossfades at 24fps)
    console.log("3. Encoding smooth 24fps H.264 MP4 with ffmpeg...");
    const args = ["-y"];
    for (const s of shots) {
      args.push("-loop", "1", "-t", String(s.duration), "-i", s.file);
    }

    const fadeDur = 0.35;
    const filters = [];
    let offset = 0;
    let prevLabel = "0:v";

    for (let i = 0; i < shots.length - 1; i++) {
      offset += shots[i].duration - fadeDur;
      const outLabel = i === shots.length - 2 ? "vout" : `v${i + 1}`;
      filters.push(
        `[${prevLabel}][${i + 1}:v]xfade=transition=fade:duration=${fadeDur}:offset=${offset.toFixed(2)}[${outLabel}]`
      );
      prevLabel = outLabel;
    }

    const outDocs = path.join(ROOT, "docs", "demo", "devfolio-advisor-demo.mp4");
    const outPublic = path.join(ROOT, "public", "demos", "devfolio-advisor-demo.mp4");

    args.push(
      "-filter_complex", filters.join(";"),
      "-map", "[vout]",
      "-r", "24",
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-crf", "24",
      "-preset", "medium",
      "-movflags", "+faststart",
      outDocs
    );

    const ff = spawnSync(FFMPEG, args, { stdio: "pipe" });
    if (ff.status !== 0) {
      console.error(ff.stderr?.toString());
      throw new Error(`ffmpeg exited with status ${ff.status}`);
    }

    fs.copyFileSync(outDocs, outPublic);
    const stat = fs.statSync(outDocs);
    console.log(`✅ Demo recorded: ${outDocs} (${(stat.size / 1024).toFixed(1)} KB)`);
    console.log(`✅ Public copy:   ${outPublic}`);
    console.log(`✅ Poster image:  ${path.join(ROOT, "docs", "demo", "devfolio-advisor-poster.png")}`);
  } finally {
    cdp?.close();
    try { chrome?.kill("SIGTERM"); } catch { /* ignore */ }
    try { server?.kill("SIGTERM"); } catch { /* ignore */ }
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore Chrome exit race */ }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
