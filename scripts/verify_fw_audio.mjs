// 游戏内烟花音效验证（接入后的端到端取证）:
//   A 触发点传参: 升空/爆裂/火星分裂事件的距离、方位(声像)、升空时长、时序是否与画面几何一致
//   B 炸点高度设置 → 哨音时长随之变化
//   C 设置项 → 播放引擎: 音量 / 声延迟 / 升空哨音响量 / 裂响亮度 / 碎裂 (store 路径 + 面板 UI 路径)
//   D 节点不泄漏: 一轮之后在播事件数回到 0
//   E 实时录音: 把 master 实际输出录下来解码分析, 确认哨音贯穿升空段、爆裂落在「升空时长 + 声延迟」处
//   F 帧间隔抽样: 空闲 vs 多发齐射（含哨音叠加）
// 用法: node scripts/verify_fw_audio.mjs [输出目录]   (需 dev 服务器已在 8765 运行)
import { chromium } from "playwright";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";

const outDir = process.argv[2] ?? "shots/fw_audio";
const BASE_URL = process.env.GAME_URL ?? "http://127.0.0.1:8765";
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: "chrome",
  args: ["--autoplay-policy=no-user-gesture-required"], // 无头环境里让入园点击后的音频图照常运行
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("favicon")) errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));

const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
};
const sleep = (ms) => page.waitForTimeout(ms);
const store = (k, v) => page.evaluate(([k, v]) => window.__settings.store.set(k, v), [k, v]);

await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => {
  const b = document.getElementById("enter-btn");
  return b && !b.disabled;
}, { timeout: 60000 });
await page.click("#enter-btn");
await store("fireworkPeriod", 0); // 一进园立刻关自动秀, 逐项取证。以前是先等 1.2 秒再关: 入园后 8s 首秀按页面时钟计, 资产加载慢时首轮会抢在这 1.2 秒里放出去,
                                   // 那几发的爆裂声落进下面 A 段的测量窗 (2026-11-30 回归里实际发生: 升空 1 / 爆裂 3)。同 verify_fw_trails_jp / verify_fw_salute 的修法
// 开测前等烟花两池空下来 (抢在关掉之前放出去的那几发要烧完; 声音日志在这之后才套上)
await page.waitForFunction(() => {
  const st = window.__game?.fireworks?.stats;
  if (!st) return false;
  const s = st();
  return s.pending === 0 && s.shells === 0 && s.alive === 0 && s.embers === 0;
}, null, { timeout: 40000 }).catch(() => {});

// 音色库在入园后的空闲帧里切片生成
await page.waitForFunction(() => (window.__game.audio.fw?.bank.progress ?? 0) >= 1, { timeout: 30000 });

// 给播放引擎的三个入口套一层调用日志
await page.evaluate(() => {
  const fw = window.__game.audio.fw;
  window.__fwLog = [];
  for (const m of ["launch", "burst", "crack"]) {
    const orig = fw[m].bind(fw);
    fw[m] = (...args) => {
      const o = args[args.length - 1] || {};
      window.__fwLog.push({ m, kind: args[0], dist: o.dist, pan: o.pan, ascent: o.ascent, endDist: o.endDist, t: window.__game.audio.ctx.currentTime });
      return orig(...args);
    };
  }
  // 烟花 v2.8 (园内发射架从管口沿管轴出膛): 爆裂声的声像改成按「炸点自己的位置」验 (同 A2 对升空声的做法) —— 记下每次爆裂的坐标
  window.__bursts = [];
  window.__game.fireworks.onBurst = (e) => { window.__bursts.push({ x: e.x, y: e.y, z: e.z, kind: e.kind }); };
});
const log = () => page.evaluate(() => window.__fwLog);
const clearLog = () => page.evaluate(() => { window.__fwLog = []; window.__bursts = []; });
const standAt = (x, z, tx, tz) => page.evaluate(([x, z, tx, tz]) => {
  window.__game.player.teleport(x, z);
  window.__game.player.setView(Math.atan2(-(tx - x), -(tz - z)), 0.25);
}, [x, z, tx, tz]);
// 画面几何 → 期望的声学参数 (与 fireworks.js acoustics 同口径)
const expect = (lid) => page.evaluate((lid) => {
  const fw = window.__game.fireworks, L = fw.getLaunchers()[lid];
  const cam = window.__game.camera;
  const e = cam.matrixWorld.elements;
  const right = { x: e[0], y: e[1], z: e[2] };
  // 烟花 v2.8: 园内发射架从管口出膛 —— 升空声的位置是下一发那根管的管口 (多管的轮换, 所以要在发射前问 nextTube)
  const nt = fw.nextTube ? fw.nextTube(lid) : null;
  const tube = nt ? { x: nt.muzzle[0], y: nt.muzzle[1], z: nt.muzzle[2] } : { x: L.x, y: L.mz, z: L.z };
  const d = Math.hypot(tube.x - cam.position.x, tube.y - cam.position.y, tube.z - cam.position.z);
  const pan = 0.85 * ((tube.x - cam.position.x) * right.x + (tube.z - cam.position.z) * right.z + (tube.y - cam.position.y) * right.y) / d;
  return { kind: L.kind, tubeDist: d, tubePan: pan, cam: { x: cam.position.x, y: cam.position.y, z: cam.position.z } };
}, lid);
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// ---------- A: 触发点传参 ----------
// 站园心朝 +x 看: +z 一侧在右 (pan>0), -z 一侧在左 (pan<0)
await standAt(0, 40, 10, 40);
await sleep(400);
const sites = await page.evaluate(() => window.__game.fireworks.getLaunchers().map((l) => ({ id: l.id, kind: l.kind, x: l.x, z: l.z })));
const iC = sites.findIndex((s) => s.z > 50 && s.kind === "C");   // L6 椰芯 (11, 84): 右侧
const iA = sites.findIndex((s) => s.z < -10 && s.kind === "A");  // L2 牡丹 (56, -30): 左侧
const expC = await expect(iC);
await clearLog();
await page.evaluate((lid) => window.__game.fireworks.fire(lid), iC);
await sleep(6200);
const logC = await log();
const launchC = logC.filter((e) => e.m === "launch");
const burstC = logC.filter((e) => e.m === "burst");
const crackC = logC.filter((e) => e.m === "crack");
check("A1 椰芯: 1 次升空 + 1 次爆裂 + 16-20 次火星分裂",
  launchC.length === 1 && burstC.length === 1 && crackC.length >= 16 && crackC.length <= 20,
  `升空 ${launchC.length} / 爆裂 ${burstC.length} / 分裂 ${crackC.length}`);
const lc = launchC[0] || {}, bc = burstC[0] || {};
check("A2 升空声: 管口距离/方位与相机几何一致, 炸点在右侧 → pan>0",
  !!lc.dist && near(lc.dist, expC.tubeDist, 0.3) && near(lc.pan, expC.tubePan, 0.02) && lc.pan > 0.5,
  `dist ${lc.dist?.toFixed(2)} (期望 ${expC.tubeDist.toFixed(2)}) pan ${lc.pan?.toFixed(3)} (期望 ${expC.tubePan.toFixed(3)})`);
const ascExp = 3.5;
check("A3 哨音时长 = 实际升空时间(默认炸点高度 55m ≈ 3.3-3.7s), 炸点距离不小于管口距离",
  !!lc.ascent && lc.ascent > 3.3 && lc.ascent < 3.7 && lc.endDist >= lc.dist - 0.5,
  `ascent ${lc.ascent?.toFixed(3)}s  endDist ${lc.endDist?.toFixed(1)}m`);
// 烟花 v2.8 起常规弹沿管轴飞出: L6 的炸点离座心 20–23 米 (朝园心), 从这台相机 (园心朝 +x 看) 量, 爆裂声的自然声像是约 0.28–0.36 ——
// 旧判据「> 0.35」卡在自然范围中间 (2026-12-01 回归咬线 0.292)。改成与 A2 同一口径: 距离 / 声像 = 「炸点自己的位置 + 相机几何」;「同侧」只要求明显为正
const bu = await page.evaluate(() => {
  const b = window.__bursts?.[0];
  if (!b) return null;
  const cam = window.__game.camera, e = cam.matrixWorld.elements, right = { x: e[0], y: e[1], z: e[2] };
  const dx = b.x - cam.position.x, dy = b.y - cam.position.y, dz = b.z - cam.position.z, d = Math.hypot(dx, dy, dz);
  return { dist: d, pan: 0.85 * (dx * right.x + dz * right.z + dy * right.y) / d };
});
check("A4 爆裂声在升空后 ascent 秒触发 (±0.12s), 距离 / 声像与炸点自己的位置一致, 且与升空声同侧 (pan > 0.2)",
  !!bc.t && near(bc.t - lc.t, lc.ascent, 0.12) && !!bu && near(bc.dist, bu.dist, 0.3) && near(bc.pan, bu.pan, 0.02) && bc.pan > 0.2 && bc.kind === "C",
  `Δt=${(bc.t - lc.t).toFixed(3)}s  burst pan ${bc.pan?.toFixed(3)} (按炸点位置算是 ${bu?.pan.toFixed(3)})  dist ${bc.dist?.toFixed(1)}m (按炸点位置算是 ${bu?.dist.toFixed(1)}m)`);
const crackDt = crackC.map((e) => e.t - bc.t);
// 判据按大火星自己的运动范围来 (fireworks.js burstCrossette / splitStar), 不卡声像的绝对下限:
//   时间: 每颗飞 splitAt = 0.8–1.2s 才分裂, 但按墙钟量会有不到一帧的偏差 —— 大火星在爆裂那一帧出生 (壳体循环在前), 同一帧的星体循环里
//         就先扣了一次寿命; 每帧又是先扣寿命再判到点 → 分裂可以比 splitAt 早不到一帧 (不会晚), 时间戳还按音频块 (约 3ms) 走。
//         判据两侧各放宽一帧 (40ms, 约合 25Hz 的帧): 原先写 0.79–1.21, 144Hz 下两侧都只剩几毫秒余量, 遇到一个长帧就挂
//         (下限在 2026-11-29 连跑 14 遍里挂过一遍, 实测 0.78x; 60Hz 的机器上更是常挂)
//   声像: 大火星以 9–13 m/s 朝随机方向飞, 阻尼 0.6/秒 → 离爆裂点最多 13 × (1 − 0.6^1.2) / ln(1/0.6) ≈ 11.7m; 每次脆响按火星当时的位置算声像 ——
//         都在爆裂点那一侧、横向散开不超过这段飞行距离, 声像彼此不同 (跨度 ≥ 0.03; 16–20 颗随机散开, 实测跨度 0.11–0.22)。
//         「彼此不同」要直接比声像, 别比换算成米的横向偏移: 每颗火星到相机的距离本来就不同, 同一个声像配不同距离也会算出不同的米数
//         (原先要求每颗 pan > 0.3: 爆裂点自己的声像各遍在 0.37–0.50 之间, 火星散开后最靠中的一颗能到 0.29, 约两三成的遍数会挂)
const latOf = (e) => (e.pan / 0.85) * e.dist;   // 事件位置在相机右方多少米 (与 acoustics 同口径: pan = 0.85 × 横向偏移 / 距离)
const crackPans = crackC.map((e) => e.pan), crackLat = crackC.map(latOf), burstLat = latOf(bc), panSpread = Math.max(...crackPans) - Math.min(...crackPans);
check("A5 火星分裂脆响落在爆裂后 0.8-1.2s (两侧各允许一帧的偏差), 各带自己的声像 (按火星自己的位置: 与爆裂点同侧, 横向散开 ≤ 12m, 声像跨度 ≥ 0.03)",
  crackC.length > 0 && crackDt.every((d) => d >= 0.76 && d <= 1.24) && crackLat.every((v) => v > 0 && Math.abs(v - burstLat) <= 12) && panSpread >= 0.03,
  `Δt ${Math.min(...crackDt).toFixed(2)}–${Math.max(...crackDt).toFixed(2)}s  pan ${Math.min(...crackPans).toFixed(2)}–${Math.max(...crackPans).toFixed(2)}  离爆裂点横向 ${(Math.min(...crackLat) - burstLat).toFixed(1)}…${(Math.max(...crackLat) - burstLat).toFixed(1)}m`);

const expA = await expect(iA);
await clearLog();
await page.evaluate((lid) => window.__game.fireworks.fire(lid), iA);
await sleep(1200);
const logA = await log();
const la = logA.find((e) => e.m === "launch") || {};
check("A6 牡丹(另一侧): 炸点在左侧 → pan<0, 距离一致",
  !!la.dist && near(la.dist, expA.tubeDist, 0.3) && near(la.pan, expA.tubePan, 0.02) && la.pan < -0.3,
  `dist ${la.dist?.toFixed(2)} (期望 ${expA.tubeDist.toFixed(2)}) pan ${la.pan?.toFixed(3)} (期望 ${expA.tubePan.toFixed(3)})`);
await sleep(4800); // 等这发的尾音走完

// ---------- B: 炸点高度 → 哨音时长 ----------
const ascAt = async (h) => {
  await store("fireworkHeight", h);
  await clearLog();
  await page.evaluate((lid) => window.__game.fireworks.fire(lid), iA);
  await sleep(700);
  const l = (await log()).find((e) => e.m === "launch");
  await sleep(Math.ceil((l?.ascent ?? 3.5) * 1000) + 3600);
  return l?.ascent ?? 0;
};
const asc90 = await ascAt(90), asc25 = await ascAt(25);
await store("fireworkHeight", 55);
// 哨音时长 = (√(2·g·(h + 0.42)) − V_BURST) / g (g = 7.5, V_BURST = 2.5), 而壳体炸高每发带 ±8% 的自然变化 (fireworks.js launchFrom):
// 90m → 4.38–4.77s, 25m → 2.17–2.37s。判据要罩住整个自然范围 —— 原先 90m 的下限写 4.4, 比自然范围的下端还高, 约 5% 的遍数会挂
check("B 炸点高度 90m / 25m → 哨音时长 ≈ 4.6s / 2.3s (罩住炸高 ±8% 的自然范围)", asc90 > 4.35 && asc90 < 4.8 && asc25 > 2.15 && asc25 < 2.4,
  `${asc90.toFixed(2)}s / ${asc25.toFixed(2)}s`);

// ---------- C: 设置项 → 播放引擎 ----------
const voice = () => page.evaluate(() => {
  const fw = window.__game.audio.fw;
  return { volume: fw.volume, delay: fw.delay, brightness: fw.brightness, crackle: fw.crackle, ascentDb: fw.ascentDb };
});
await store("fireworkVolume", 50); await store("fireworkSoundDelay", false); await store("fireworkAscentVolume", 200);
await store("fireworkCrisp", 150); await store("fireworkCrackle", false);
let v = await voice();
check("C1 store 路径: 音量 50% / 延迟关 / 哨音 200%(+6dB) / 亮度 150%(+4dB) / 碎裂关",
  near(v.volume, 0.5, 1e-3) && v.delay === false && near(v.ascentDb, 6.02, 0.05) && near(v.brightness, 4, 1e-3) && v.crackle === false,
  JSON.stringify(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === "number" ? +x.toFixed(2) : x]))));

// 面板 UI 路径: 开关点一下、滑杆拖一下
await page.keyboard.press("KeyO");
await sleep(700);
await page.evaluate(() => {
  const h = [...document.querySelectorAll(".set-group h3")].find((n) => n.textContent === "烟花");
  h?.scrollIntoView({ block: "start" });
});
await page.click('button.set-switch[aria-label="真实声延迟"]');
await page.evaluate(() => {
  const input = [...document.querySelectorAll(".set-slider")].find((i) => i.getAttribute("aria-label") === "裂响亮度");
  input.value = "50";
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
await sleep(300);
await page.screenshot({ path: `${outDir}/ingame_settings_fireworks.png` });
v = await voice();
check("C2 面板 UI 路径: 点「真实声延迟」→ 开, 「裂响亮度」拖到 50% → -4dB",
  v.delay === true && near(v.brightness, -4, 1e-3), `delay ${v.delay} brightness ${v.brightness}`);
await page.keyboard.press("KeyO");
await sleep(400);
// 恢复默认 (也是持久化路径: 重载后应读到默认)
for (const [k, val] of [["fireworkVolume", 100], ["fireworkSoundDelay", true], ["fireworkAscentVolume", 100], ["fireworkCrisp", 100], ["fireworkCrackle", true]]) await store(k, val);
v = await voice();
check("C3 恢复默认后播放引擎回到 100% / 延迟开 / +0dB / +0dB / 碎裂开",
  near(v.volume, 1, 1e-3) && v.delay && near(v.ascentDb, 0, 1e-3) && near(v.brightness, 0, 1e-3) && v.crackle,
  JSON.stringify(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === "number" ? +x.toFixed(2) : x]))));

// ---------- E: 实时录音 (站在 L6 旁约 12m, 背景音乐保持开启) ----------
await standAt(sites[iC].x - 12, sites[iC].z + 2, sites[iC].x, sites[iC].z);
await sleep(400);
await page.evaluate((lid) => {
  const a = window.__game.audio;
  const dest = a.ctx.createMediaStreamDestination();
  a.master.connect(dest);
  const rec = new MediaRecorder(dest.stream, { mimeType: "audio/webm;codecs=opus", audioBitsPerSecond: 128000 });
  const chunks = [];
  window.__recDone = new Promise((resolve) => {
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      new Blob(chunks, { type: "audio/webm" }).arrayBuffer().then((buf) => {
        const u8 = new Uint8Array(buf);
        let bin = "";
        for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        resolve(btoa(bin));
      });
    };
  });
  rec.start();
  window.__rec = rec;
  setTimeout(() => window.__game.fireworks.fire(lid), 500);   // 录 0.5s 底噪后发射
}, iC);
const nearDist = await expect(iC);
await sleep(7500);
const webmB64 = await page.evaluate(() => new Promise((resolve) => { window.__rec.stop(); window.__recDone.then(resolve); }));
writeFileSync(`${outDir}/ingame_capture.webm`, Buffer.from(webmB64, "base64"));
const pcm = await page.evaluate(async (b64) => {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const buf = await window.__game.audio.ctx.decodeAudioData(u8.buffer);
  const L = buf.getChannelData(0), R = buf.getChannelData(buf.numberOfChannels > 1 ? 1 : 0);
  const i16 = new Int16Array(L.length * 2);
  for (let i = 0; i < L.length; i++) {
    i16[i * 2] = Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767)));
    i16[i * 2 + 1] = Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767)));
  }
  const b = new Uint8Array(i16.buffer);
  let out = "";
  for (let i = 0; i < b.length; i += 0x8000) out += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return { sr: buf.sampleRate, b64: btoa(out) };
}, webmB64);
{
  const data = Buffer.from(pcm.b64, "base64");
  const hdr = Buffer.alloc(44);
  const ch = 2, sr = pcm.sr;
  hdr.write("RIFF", 0); hdr.writeUInt32LE(36 + data.length, 4); hdr.write("WAVE", 8); hdr.write("fmt ", 12);
  hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20); hdr.writeUInt16LE(ch, 22);
  hdr.writeUInt32LE(sr, 24); hdr.writeUInt32LE(sr * ch * 2, 28); hdr.writeUInt16LE(ch * 2, 32); hdr.writeUInt16LE(16, 34);
  hdr.write("data", 36); hdr.writeUInt32LE(data.length, 40);
  writeFileSync(`${outDir}/ingame_capture.wav`, Buffer.concat([hdr, data]));
}

// 录音分析: 每 100ms 的 线性电平 / 25ms 内峰值 / 950-3600kHz 频带功率与最强谱线
// (频带避开八音盒 BGM 的基音 523-880Hz —— 哨音在升空段应当是这个频带里的最强谱线, 且一路下不来地往上滑)
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const ur = re[i + j], ui = im[i + j], xr = re[i + j + len / 2], xi = im[i + j + len / 2];
        const vr = xr * cr - xi * ci, vi = xr * ci + xi * cr;
        re[i + j] = ur + vr; im[i + j] = ui + vi;
        re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi;
        const nc = cr * wi + ci * wr;
        cr = cr * wr - ci * wi; ci = nc;
      }
    }
  }
}
{
  const w = readWav(`${outDir}/ingame_capture.wav`);
  const N = 4096, hop = Math.round(w.sr * 0.1);
  const re = new Float64Array(N), im = new Float64Array(N), H = new Float64Array(N);
  for (let i = 0; i < N; i++) H[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
  const rows = [];
  let gpk = 0;
  for (let s = 0; s + N <= w.L.length; s += hop) {
    let e = 0, pk = 0;
    const e1 = Math.min(w.L.length, s + hop);   // 末窗可能不足 100ms
    for (let i = s; i < e1; i++) {
      e += (w.L[i] * w.L[i] + w.R[i] * w.R[i]) / 2;
      pk = Math.max(pk, Math.abs(w.L[i]), Math.abs(w.R[i]));
    }
    gpk = Math.max(gpk, pk);
    for (let i = 0; i < N; i++) { re[i] = ((w.L[s + i] + w.R[s + i]) / 2) * H[i]; im[i] = 0; }
    fft(re, im);
    let best = 0, bf = 0, band = 0;
    for (let k = 1; k < N / 2; k++) {
      const f = (k * w.sr) / N;
      if (f < 950 || f > 3600) continue;
      const p = re[k] * re[k] + im[k] * im[k];
      band += p;
      if (p > best) { best = p; bf = f; }
    }
    rows.push({ t: s / w.sr, db: 10 * Math.log10(e / (e1 - s) + 1e-30), pk: 20 * Math.log10(pk + 1e-9), band: 10 * Math.log10(band + 1e-30), f: bf });
  }
  const inWin = (a, b) => rows.filter((r) => r.t >= a && r.t <= b);
  const maxIn = (a, b, key) => inWin(a, b).reduce((m, r) => (r[key] > m[key] ? r : m));
  const med = (arr) => { const b = [...arr].sort((x, y) => x - y); return b[b.length >> 1]; };
  // 时间线: 发射在录音 0.5s 处。近处管口闷响比远处爆裂更响, 不能拿「全程最响」当爆裂 ——
  // 先取 1.3s 内最响的窗 = 闷响, 再取其后 2.9-4.6s 内峰值最大的窗 = 爆裂
  const thump = maxIn(0.3, 1.3, "db");
  const burst = maxIn(thump.t + 2.9, thump.t + 4.6, "pk");
  const asc = inWin(thump.t + 0.4, burst.t - 0.3);
  const fEarly = med(asc.slice(0, 5).map((r) => r.f));
  const fLate = med(asc.slice(-10).map((r) => r.f));
  const bgBand = med(inWin(0, 0.45).map((r) => r.band));
  const ascBand = med(asc.map((r) => r.band));
  const bg = inWin(0, 0.45);
  console.log(`录音 ${(w.L.length / w.sr).toFixed(1)}s @${w.sr}Hz, 站在发射架旁 ${nearDist.tubeDist.toFixed(1)}m, 全局峰值 ${(20 * Math.log10(gpk)).toFixed(2)} dBFS`);
  console.log(`发射前底噪(音乐+环境): 峰值 ${Math.max(...bg.map((r) => r.pk)).toFixed(1)} dBFS; 管口闷响 @${thump.t.toFixed(1)}s: 峰值 ${thump.pk.toFixed(1)} dBFS; 爆裂 @${burst.t.toFixed(1)}s: 峰值 ${burst.pk.toFixed(1)} dBFS`);
  console.log("升空段每 100ms (距闷响秒: 电平dBFS / 950-3.6kHz 最强谱线Hz):");
  console.log(asc.map((r) => `${(r.t - thump.t).toFixed(1)}:${r.db.toFixed(0)}/${r.f.toFixed(0)}`).join("  "));
  check("E0 爆裂落在发射后「升空时长 + 声延迟」处 (3.3-4.1s)", burst.t - thump.t > 3.3 && burst.t - thump.t < 4.1, `间隔 ${(burst.t - thump.t).toFixed(1)}s`);
  check("E1 升空段有持续的哨音: 频带内最强谱线一路从 1.5kHz 以下上滑到 1.8kHz 以上", asc.length > 15 && fEarly < 1500 && fLate > 1800 && fLate - fEarly > 400 && asc.slice(1).filter((r, k) => r.f < asc[k].f - 150).length <= 2,
    `早段中位 ${fEarly.toFixed(0)}Hz → 晚段中位 ${fLate.toFixed(0)}Hz, 共 ${asc.length} 个窗`);
  check("E2 哨音频带能量高于发射前底噪 6dB 以上", ascBand - bgBand > 6, `${ascBand.toFixed(1)} vs ${bgBand.toFixed(1)} dB (带内)`);
  writeFileSync(`${outDir}/ingame_capture_rows.json`, JSON.stringify(rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, x]) => [k, +x.toFixed(2)])))));
}

// ---------- D: 节点不泄漏 ----------
await page.waitForFunction(() => window.__game.audio.fw.active === 0, { timeout: 20000 }).catch(() => {});
const active = await page.evaluate(() => window.__game.audio.fw.active);
check("D 一轮之后在播事件数回到 0", active === 0, `active=${active}`);

// ---------- F: 帧间隔抽样: 空闲 vs 齐射 ----------
const sampleFrames = (ms) => page.evaluate((ms) => new Promise((resolve) => {
  const dt = [];
  let last = performance.now();
  const t0 = last;
  const tick = (now) => {
    dt.push(now - last);
    last = now;
    if (now - t0 < ms) requestAnimationFrame(tick); else resolve(dt);
  };
  requestAnimationFrame(tick);
}), ms);
const stat = (dt) => {
  const s = [...dt].sort((a, b) => a - b);
  return { avg: dt.reduce((a, b) => a + b, 0) / dt.length, p95: s[Math.floor(s.length * 0.95)], max: s[s.length - 1], n: dt.length };
};
await standAt(0, 40, 0, 0);
const idle = stat(await sampleFrames(3000));
const busyPromise = sampleFrames(7000);
for (let k = 0; k < 9; k++) {
  await page.evaluate(() => window.__game.fireworks.getLaunchers().forEach((_, i) => window.__game.fireworks.fire(i)));
  await sleep(750);
}
const busy = stat(await busyPromise);
console.log(`帧间隔 空闲: avg ${idle.avg.toFixed(1)}ms p95 ${idle.p95.toFixed(1)} max ${idle.max.toFixed(1)}  |  齐射(6 站 × 9 轮): avg ${busy.avg.toFixed(1)}ms p95 ${busy.p95.toFixed(1)}ms max ${busy.max.toFixed(1)}ms  (无头软渲染, 只看相对差)`);
check("F 齐射时帧间隔没有明显恶化 (p95 增幅 < 30%)", busy.p95 < idle.p95 * 1.3 + 4, `p95 ${idle.p95.toFixed(1)} → ${busy.p95.toFixed(1)}ms`);

check("全程无控制台报错 / 页面异常", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();

function readWav(path) {
  const b = readFileSync(path);
  const ch = b.readUInt16LE(22), sr = b.readUInt32LE(24);
  const n = (b.length - 44) / (2 * ch);
  const c = [];
  for (let k = 0; k < ch; k++) {
    const f = new Float32Array(n);
    for (let i = 0; i < n; i++) f[i] = b.readInt16LE(44 + (i * ch + k) * 2) / 32768;
    c.push(f);
  }
  return { sr, L: c[0], R: c[1] ?? c[0] };
}

const failed = results.filter((r) => !r).length;
console.log(`\nVERIFY_DONE  ${results.length - failed}/${results.length} 通过`);
process.exit(failed ? 1 : 0);
