// The battle animation: replays a fight you started, second by second, from the recording the battle
// simulation makes (js/army/battle.mjs, `replay`). It is only a picture: the outcome was decided before it
// plays, and each sprite stands for a share of a group (the bars below show the real numbers).

import { WEATHER } from "../army/weather.mjs";
import { FORMATIONS } from "../army/battle.mjs";

const APPROACH = 2.2; // seconds the armies take to march up before the fight starts
const W = 600, H = 330, GROUND = 205, PANEL = 228;
const CLASS_COLOR = { mage: "#8a5ad8", monstrous: "#5fa05a", vampirical: "#c0283c", demonic: "#e0661e", other: "#b0a090" };
const FACTION_COLOR = { bandits: "#b08a58", nest: "#6c8c52", clan: "#9a8ad0" };
const SKY = {
	blueSky: ["#4f86c6", "#bcd8ee"], fog: ["#8c9296", "#c4c8c8"], rain: ["#4a5560", "#7c8890"], storm: ["#262c38", "#4a5262"],
	darkNight: ["#07071a", "#1c1c3c"], cursedSun: ["#6a6a1a", "#c0b038"], bloodMoon: ["#2a0508", "#6a1418"],
};
const DIRT = { blueSky: "#4a5a2c", fog: "#4a5048", rain: "#34402c", storm: "#2c3228", darkNight: "#171a14", cursedSun: "#3c3a1a", bloodMoon: "#2a1412" };

const isBig = (g) => g.hp >= 1000 || g.support === "siege";
const rank = (g) => (g.key === "garrison" ? 4 : g.support === "healer" || g.support === "summoner" ? 3 : g.cls === "mage" || (g.ranged && !g.flying) ? 2 : g.flying ? 1 : 0);

export default class BattleAnimation {
	// replay: { a, b (group lists), frames, seconds, forms, weather, won, faction }
	constructor(document, replay, { onDone } = {}) {
		this.document = document;
		this.replay = replay;
		this.onDone = onDone;
		this.fightTime = Math.max(6, Math.min(18, replay.seconds * 1.6)); // fights last only a few simulated seconds: play them slowly
		this.duration = APPROACH + this.fightTime;
		this.elapsed = 0;
		this.speed = 1;
		this.paused = false;
		this.done = false;
		this.running = false;
		this.corpses = [];
		this.shots = [];
		this.sparks = [];
		this.last = 0;
		this.shotClock = 0;
		this.groups = { a: this.prepare(replay.a, "a"), b: this.prepare(replay.b, "b") };
		for (const g of [...this.groups.a, ...this.groups.b]) g.shown = Math.ceil(g.count * Math.min(1, this.aliveAt(g, 0) / g.peak) - 1e-6);

		const box = (this.element = document.createElement("div"));
		box.className = "battle-anim";
		this.canvas = document.createElement("canvas");
		this.canvas.width = W;
		this.canvas.height = H;
		this.canvas.style.cssText = "width:100%;image-rendering:pixelated;display:block;border:2px solid #4a2a32;background:#000";
		this.ctx = this.canvas.getContext("2d");
		this.ctx.imageSmoothingEnabled = false;
		const bar = document.createElement("div");
		bar.className = "war-buttons";
		bar.style.justifyContent = "center";
		const mk = (label, handler) => {
			const b = document.createElement("button");
			b.type = "button"; b.className = "button"; b.textContent = label;
			b.addEventListener("click", handler);
			bar.appendChild(b);
			return b;
		};
		this.pauseButton = mk("Pause", () => { this.paused = !this.paused; this.pauseButton.textContent = this.paused ? "Play" : "Pause"; });
		this.speedButton = mk("Speed x2", () => { this.speed = this.speed === 1 ? 2 : 1; this.speedButton.textContent = this.speed === 1 ? "Speed x2" : "Speed x1"; });
		this.skipButton = mk("Skip", () => this.finish());
		this.controls = bar;
		box.append(this.canvas, bar);
	}

	// the sprites of every group: how many there are, where they stand, what they look like
	prepare(list, team) {
		const peaks = list.map((g, i) => Math.max(g.n0, ...this.replay.frames.map((f) => f[team][i] || 0)));
		return list.map((g, i) => {
			const peak = Math.max(1, peaks[i]);
			const big = isBig(g);
			const count = big ? Math.max(1, Math.min(4, Math.round(Math.log10(peak + 1) * 1.6))) : Math.max(1, Math.min(18, Math.round(Math.sqrt(peak) * 1.3)));
			const faction = this.replay.faction;
			const color = g.key === "garrison" ? "#9a9a9a" : team === "a" ? CLASS_COLOR[g.cls] || CLASS_COLOR.other : FACTION_COLOR[faction] || "#a08060";
			return { ...g, index: i, team, peak, count, big, rank: rank(g), color, shown: count, seed: Math.random() * 6 };
		});
	}

	start() {
		this.running = true;
		this.last = performance.now();
		this.loop = (now) => {
			if (!this.running) return;
			const dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
			this.last = now;
			this.step(dt);
			this.draw();
			this.frame = requestAnimationFrame(this.loop);
		};
		this.frame = requestAnimationFrame(this.loop);
	}

	stop() {
		this.running = false;
		if (this.frame) cancelAnimationFrame(this.frame);
	}

	finish() {
		if (this.done) return;
		this.done = true;
		this.elapsed = this.duration;
		this.step(0);
		this.draw();
		this.stop();
		this.controls.style.display = "none";
		this.onDone?.();
	}

	// ---- time ----
	simTime() { return Math.max(0, Math.min(1, (this.elapsed - APPROACH) / this.fightTime)) * this.replay.seconds; }

	// alive in group g at simulated time t (between two recorded seconds)
	aliveAt(g, t) {
		const frames = this.replay.frames;
		const i = Math.min(frames.length - 1, Math.floor(t)), j = Math.min(frames.length - 1, i + 1);
		const a = frames[i][g.team][g.index] || 0, b = frames[j][g.team][g.index] || 0;
		return a + (b - a) * (t - Math.floor(t));
	}

	step(dt) {
		if (!this.paused && !this.done) this.elapsed += dt * this.speed;
		const t = this.simTime();
		const all = [...this.groups.a, ...this.groups.b];
		for (const g of all) {
			const frac = Math.min(1, this.aliveAt(g, t) / g.peak);
			const shown = Math.ceil(g.count * frac - 1e-6);
			for (let k = shown; k < g.shown; k++) this.die(g, k, t);
			g.shown = shown;
		}
		if (!this.paused) {
			this.fire(dt, t);
			for (const s of this.shots) s.t += dt / s.time;
			for (const s of this.shots) if (s.t >= 1 && !s.hit) { s.hit = true; this.spark(s.tx, s.ty, s.color, 5); }
			this.shots = this.shots.filter((s) => s.t < 1);
			for (const c of this.corpses) c.age += dt;
			this.corpses = this.corpses.filter((c) => c.age < 4);
			for (const p of this.sparks) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 120 * dt; p.age += dt; }
			this.sparks = this.sparks.filter((p) => p.age < 0.6);
		}
		if (!this.done && this.elapsed >= this.duration) this.finish();
	}

	// where sprite k of group g stands at simulated time t
	place(g, k, t) {
		const dir = g.team === "a" ? 1 : -1;
		const col = Math.floor(k / 4), row = k % 4;
		const home = g.team === "a" ? 175 - g.rank * 34 : 425 + g.rank * 34;
		let x = home - dir * col * 14;
		const march = Math.min(1, this.elapsed / APPROACH);
		if (g.rank <= 1 && g.key !== "garrison") x += dir * (112 - g.rank * 6 - Math.min(col, 3) * 3) * march;
		let y = GROUND - 14 + row * 16 - (g.big ? 6 : 0) + (g.big ? (k % 2) * 10 : 0);
		const fight = g.rank <= 1 && this.elapsed > APPROACH ? Math.sin(this.elapsed * 7 + k * 1.7 + g.seed) * 3 : 0;
		x += dir * fight;
		if (g.flying) y = 90 + row * 14 + Math.sin(this.elapsed * 4 + k + g.seed) * 5;
		else y += Math.abs(Math.sin(this.elapsed * 8 + k * 2 + g.seed)) * (g.rank <= 1 && this.elapsed < APPROACH ? -2 : 0);
		return { x, y };
	}

	die(g, k, t) {
		const p = this.place(g, k, t);
		this.corpses.push({ x: p.x, y: p.y, g, age: 0 });
		this.spark(p.x, p.y - 6, "#a01820", 6);
	}

	spark(x, y, color, n) {
		for (let i = 0; i < n; i++) this.sparks.push({ x, y, vx: (Math.random() - 0.5) * 70, vy: -Math.random() * 60, color, age: 0 });
	}

	// arrows, spells and boulders from the units that shoot
	fire(dt, t) {
		if (this.elapsed < APPROACH * 0.6 || this.done) return;
		this.shotClock += dt;
		for (const g of [...this.groups.a, ...this.groups.b]) {
			if (!g.ranged && g.key !== "garrison" && g.cls !== "mage") continue;
			if (g.shown <= 0) continue;
			const foes = (g.team === "a" ? this.groups.b : this.groups.a).filter((f) => f.shown > 0);
			if (!foes.length) continue;
			const rate = (g.big ? 0.5 : 0.35) * g.shown;
			if (Math.random() < rate * dt) {
				const k = Math.floor(Math.random() * g.shown), from = this.place(g, k, t);
				const f = foes[Math.floor(Math.random() * foes.length)], fk = Math.floor(Math.random() * f.shown), to = this.place(f, fk, t);
				const kind = g.big ? "rock" : g.cls === "mage" || g.support ? "orb" : "arrow";
				this.shots.push({ x: from.x, y: from.y - 12, tx: to.x, ty: to.y - 8, t: 0, time: kind === "rock" ? 0.8 : 0.45, kind, color: kind === "orb" ? (g.color) : "#e8dcc0", dir: g.team === "a" ? 1 : -1 });
			}
		}
		// the melee clash throws up sparks
		if (this.elapsed > APPROACH && Math.random() < 6 * dt) this.spark(300 + (Math.random() - 0.5) * 30, GROUND + Math.random() * 30 - 10, "#ffd36a", 2);
	}

	// ---- drawing ----
	draw() {
		const ctx = this.ctx, r = this.replay, t = this.simTime();
		const kind = SKY[r.weather] ? r.weather : "blueSky";
		const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
		sky.addColorStop(0, SKY[kind][0]); sky.addColorStop(1, SKY[kind][1]);
		ctx.fillStyle = sky; ctx.fillRect(0, 0, W, GROUND);
		this.drawSkyThing(kind);
		// ground and walls
		ctx.fillStyle = DIRT[kind] || "#3a4a2a"; ctx.fillRect(0, GROUND - 30, W, PANEL - GROUND + 30);
		ctx.fillStyle = "rgba(0,0,0,0.18)";
		for (let x = 0; x < W; x += 24) ctx.fillRect(x + ((x / 24) % 2) * 8, GROUND - 22 + ((x / 24) % 3) * 14, 12, 3);
		for (const team of ["a", "b"]) {
			if (this.groups[team].some((g) => g.key === "garrison")) this.drawWall(team);
		}
		// units, back to front
		const sprites = [];
		for (const g of [...this.groups.a, ...this.groups.b]) {
			if (g.key === "garrison") { for (let k = 0; k < g.shown; k++) sprites.push({ g, k, ...this.place(g, k, t) }); continue; }
			for (let k = 0; k < g.shown; k++) sprites.push({ g, k, ...this.place(g, k, t) });
		}
		for (const c of this.corpses) this.drawCorpse(c);
		sprites.sort((p, q) => p.y - q.y);
		for (const s of sprites) this.drawUnit(s.g, s.x, s.y, s.k);
		for (const s of this.shots) this.drawShot(s);
		for (const p of this.sparks) { ctx.globalAlpha = 1 - p.age / 0.6; ctx.fillStyle = p.color; ctx.fillRect(p.x, p.y, 2, 2); }
		ctx.globalAlpha = 1;
		this.drawWeather(kind);
		this.drawPanel(t);
	}

	drawSkyThing(kind) {
		const ctx = this.ctx;
		if (kind === "bloodMoon") { ctx.fillStyle = "#c0202a"; ctx.beginPath(); ctx.arc(300, 54, 30, 0, 6.3); ctx.fill(); ctx.fillStyle = "rgba(120,0,10,0.5)"; ctx.beginPath(); ctx.arc(292, 48, 9, 0, 6.3); ctx.fill(); }
		else if (kind === "darkNight") { ctx.fillStyle = "#e8e8d0"; for (let i = 0; i < 26; i++) ctx.fillRect((i * 97) % W, (i * 53) % 120, 2, 2); ctx.beginPath(); ctx.arc(480, 46, 14, 0, 6.3); ctx.fill(); }
		else if (kind === "cursedSun") { ctx.fillStyle = "#1a1408"; ctx.beginPath(); ctx.arc(300, 56, 28, 0, 6.3); ctx.fill(); ctx.strokeStyle = "#e8d84a"; ctx.lineWidth = 4; ctx.stroke(); }
		else if (kind === "blueSky") { ctx.fillStyle = "#fff6c0"; ctx.beginPath(); ctx.arc(480, 44, 18, 0, 6.3); ctx.fill(); }
	}

	drawWeather(kind) {
		const ctx = this.ctx, e = this.elapsed;
		if (kind === "rain" || kind === "storm") {
			ctx.strokeStyle = "rgba(190,210,230,0.5)"; ctx.lineWidth = 1; ctx.beginPath();
			for (let i = 0; i < (kind === "storm" ? 90 : 60); i++) {
				const x = (i * 71 + e * 220) % (W + 40) - 20, y = (i * 43 + e * 520) % PANEL;
				ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 11);
			}
			ctx.stroke();
			if (kind === "storm" && Math.sin(e * 1.7) > 0.985) { ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(0, 0, W, PANEL); }
		}
		if (kind === "fog") {
			for (let i = 0; i < 5; i++) { ctx.fillStyle = "rgba(220,224,224,0.16)"; ctx.fillRect(((i * 150 + e * 12) % (W + 200)) - 200, 80 + i * 24, 300, 38); }
		}
		if (kind === "darkNight") { ctx.fillStyle = "rgba(0,0,20,0.28)"; ctx.fillRect(0, 0, W, PANEL); }
		if (kind === "bloodMoon") { ctx.fillStyle = "rgba(120,0,0,0.18)"; ctx.fillRect(0, 0, W, PANEL); }
		if (kind === "cursedSun") { ctx.fillStyle = "rgba(160,150,20,0.12)"; ctx.fillRect(0, 0, W, PANEL); }
	}

	drawWall(team) {
		const ctx = this.ctx, x = team === "a" ? 70 : 500;
		const g = this.groups[team].find((q) => q.key === "garrison");
		const frac = Math.max(0.15, Math.min(1, this.aliveAt(g, this.simTime()) / g.peak));
		ctx.fillStyle = "#6a6a70"; ctx.fillRect(x, GROUND - 40, 30, 70);
		ctx.fillStyle = "#4a4a50";
		for (let i = 0; i < 4; i++) ctx.fillRect(x + i * 8, GROUND - 46, 6, 8);
		ctx.fillStyle = "#8a8a92"; for (let j = 0; j < 4; j++) ctx.fillRect(x + 2, GROUND - 34 + j * 16, 26, 2);
		ctx.fillStyle = "rgba(20,10,10," + (1 - frac) * 0.7 + ")"; ctx.fillRect(x, GROUND - 40, 30, 70);
	}

	drawUnit(g, x, y, k) {
		const ctx = this.ctx, dir = g.team === "a" ? 1 : -1, s = g.big ? 2.8 : 1.75;
		ctx.save();
		ctx.translate(Math.round(x), Math.round(y));
		ctx.scale(dir * s, s);
		ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.fillRect(-4, g.flying ? 22 : 0, 8, 2);
		const c = g.color, dark = "#201418";
		if (g.flying) {
			const flap = Math.sin(this.elapsed * 14 + k) > 0 ? -4 : 2;
			ctx.fillStyle = dark; ctx.fillRect(-9, -8 + flap, 7, 3); ctx.fillRect(2, -8 + flap, 7, 3);
			ctx.fillStyle = c; ctx.fillRect(-3, -9, 6, 8); ctx.fillRect(-2, -12, 4, 4);
			ctx.fillStyle = "#ffe060"; ctx.fillRect(1, -11, 1, 1);
		} else {
			ctx.fillStyle = dark; ctx.fillRect(-3, -7, 2, 7); ctx.fillRect(1, -7, 2, 7);        // legs
			ctx.fillStyle = c; ctx.fillRect(-4, -15, 8, 9);                                      // body
			ctx.fillStyle = g.team === "a" ? "#e0c8b0" : "#b8b0a0"; ctx.fillRect(-3, -20, 6, 5); // head
			ctx.fillStyle = dark; ctx.fillRect(1, -19, 1, 2);                                     // eye
			if (g.key === "garrison") { ctx.fillStyle = "#5a5a60"; ctx.fillRect(-3, -21, 6, 2); }
			if (g.cls === "mage" || g.support) {
				ctx.fillStyle = "#6a4a2a"; ctx.fillRect(5, -22, 1, 22);
				ctx.fillStyle = g.support === "healer" ? "#60e080" : g.support === "summoner" ? "#a0e0ff" : "#d8a0ff"; ctx.fillRect(4, -25, 3, 3);
			} else if (g.ranged) {
				ctx.fillStyle = "#6a4a2a"; ctx.fillRect(5, -18, 1, 10); ctx.fillRect(4, -18, 1, 1); ctx.fillRect(4, -9, 1, 1);
			} else {
				ctx.fillStyle = "#d0d0dc"; ctx.fillRect(5, -20, 1, 12);
				ctx.fillStyle = "#6a4a2a"; ctx.fillRect(4, -9, 3, 1);
			}
		}
		if (g.big) { ctx.fillStyle = dark; ctx.fillRect(-5, -23, 2, 3); ctx.fillRect(3, -23, 2, 3); } // horns
		ctx.restore();
	}

	drawCorpse(c) {
		const ctx = this.ctx, g = c.g, s = g.big ? 2.8 : 1.75;
		ctx.save();
		ctx.globalAlpha = Math.max(0, 1 - c.age / 4);
		ctx.translate(Math.round(c.x), Math.round(c.y));
		ctx.fillStyle = "#5a0c14"; ctx.fillRect(-6 * s, -1, 12 * s, 3);
		ctx.fillStyle = g.color; ctx.fillRect(-5 * s, -3, 9 * s, 3);
		ctx.restore();
	}

	drawShot(s) {
		const ctx = this.ctx, t = s.t;
		const x = s.x + (s.tx - s.x) * t, arc = s.kind === "rock" ? 70 : 24;
		const y = s.y + (s.ty - s.y) * t - Math.sin(t * Math.PI) * arc;
		if (s.kind === "arrow") {
			ctx.fillStyle = s.color; ctx.fillRect(Math.round(x), Math.round(y), 5, 1);
		} else if (s.kind === "orb") {
			ctx.fillStyle = s.color; ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.arc(x, y, 7, 0, 6.3); ctx.fill();
			ctx.globalAlpha = 1; ctx.fillRect(Math.round(x) - 2, Math.round(y) - 2, 5, 5);
		} else {
			ctx.fillStyle = "#7a7a80"; ctx.beginPath(); ctx.arc(x, y, 5, 0, 6.3); ctx.fill();
		}
	}

	// the names on top and a health bar for every group at the bottom
	drawPanel(t) {
		const ctx = this.ctx, r = this.replay;
		ctx.fillStyle = "#140b10"; ctx.fillRect(0, PANEL, W, H - PANEL);
		ctx.fillStyle = "#4a2a32"; ctx.fillRect(0, PANEL, W, 2); ctx.fillRect(W / 2 - 1, PANEL, 2, H - PANEL);
		ctx.font = "11px VT323, monospace"; ctx.textBaseline = "middle";
		const weather = WEATHER[r.weather]?.name;
		ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(0, 0, W, 18);
		ctx.fillStyle = "#ffd36a"; ctx.textAlign = "left";
		ctx.fillText(`You: ${FORMATIONS[r.forms.a]?.name || ""}`, 8, 9);
		ctx.textAlign = "center"; ctx.fillText(weather || "", W / 2, 9);
		ctx.textAlign = "right"; ctx.fillText(`Enemy: ${FORMATIONS[r.forms.b]?.name || ""}`, W - 8, 9);
		for (const team of ["a", "b"]) {
			const list = this.groups[team].filter((g) => g.peak > 0 && (g.n0 > 0 || g.shown > 0 || this.aliveAt(g, t) > 0));
			const rows = Math.max(1, list.length), rowH = Math.min(15, (H - PANEL - 8) / rows), x0 = team === "a" ? 8 : W / 2 + 8, width = W / 2 - 16;
			list.forEach((g, i) => {
				const y = PANEL + 6 + i * rowH + rowH / 2, alive = Math.ceil(this.aliveAt(g, t) - 1e-6);
				ctx.textAlign = "left"; ctx.fillStyle = "#d8cdbc";
				ctx.fillText(g.name.slice(0, 16), x0, y);
				ctx.fillStyle = "#2a1a20"; ctx.fillRect(x0 + 104, y - 3, width - 168, 6);
				ctx.fillStyle = g.team === "a" ? "#5fb05a" : "#c8403c"; ctx.fillRect(x0 + 104, y - 3, (width - 168) * Math.max(0, Math.min(1, alive / g.peak)), 6);
				ctx.textAlign = "right"; ctx.fillStyle = "#d8cdbc"; ctx.fillText(Math.max(0, alive).toLocaleString("en-US"), x0 + width, y);
			});
		}
	}
}
