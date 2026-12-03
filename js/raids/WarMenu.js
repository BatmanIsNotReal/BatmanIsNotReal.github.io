// The windows of the war: click a defence building, an enemy outpost or a building held by the enemy
// on the map; plus the battle report that opens after a raid.
import { TILE, FACTIONS, FORT_RADIUS, guardCancelChance, guardPenalty, warnLead } from "./rules.mjs";
import { SCOUT_NOTICED, SCOUT_ESCAPE } from "./intel.mjs";
import BattleAnimation from "./BattleAnimation.js";

const SHARES = [[0.25, "Send a quarter"], [0.5, "Send half"], [0.75, "Send three quarters"], [1, "Send everything"]];

export default class WarMenu {
	// options: { war, town, inventory, familiars, updateBox, onChange() }
	constructor(document, options) {
		this.document = document;
		this.options = options;
		this.modal = document.getElementById("warModal");
		this.title = document.getElementById("warTitle");
		this.body = document.getElementById("warBody");
		this.actions = document.getElementById("warActions");
		document.getElementById("warClose").addEventListener("click", () => this.close());
		this.modal.addEventListener("click", (e) => { if (e.target === this.modal) this.close(); });
		document.addEventListener("keydown", (e) => { if (e.key === "Escape" && this.isOpen()) this.close(); });
		this.current = null;
	}

	isOpen() { return this.modal.style.display === "block"; }
	close() { this.stopBattle(); this.modal.style.display = "none"; this.current = null; }

	stopBattle() {
		this.battle?.stop();
		this.battle = null;
		const content = this.modal.querySelector(".modal-content");
		if (content) content.style.width = "";
	}

	clear(title) {
		this.stopBattle();
		this.title.textContent = title;
		this.body.textContent = "";
		this.actions.textContent = "";
		this.modal.style.display = "block";
	}

	line(text, className = "") {
		const p = this.document.createElement("p");
		p.textContent = text;
		if (className) p.className = className;
		this.body.appendChild(p);
		return p;
	}

	button(label, handler, disabled = false, hint = "") {
		const b = this.document.createElement("button");
		b.type = "button";
		b.className = "button";
		b.textContent = label;
		b.disabled = disabled;
		if (hint) b.title = hint;
		b.addEventListener("click", handler);
		this.actions.appendChild(b);
		return b;
	}

	closeButton() { this.button("Close", () => this.close()); }

	showReport(title, lines) {
		this.current = null;
		this.clear(title);
		for (const text of lines) this.line(text);
		this.closeButton();
	}

	open(tileId) {
		const { war, town } = this.options;
		const type = town.tiles[tileId];
		this.current = tileId;
		if (type === TILE.OUTPOST) return this.openOutpost(tileId);
		if (type === TILE.HELD) return this.openHeld(tileId);
		return this.openDefence(tileId);
	}

	refresh() {
		if (this.current && this.isOpen()) this.open(this.current);
	}

	// ----- defence buildings -----
	openDefence(id) {
		const { war, town, inventory, familiars, updateBox } = this.options;
		const info = war.defenceInfo(id);
		if (!info) return this.close();
		this.clear(info.name);
		this.line(town.Buildings[info.key].description.replace(/^./, (c) => c.toUpperCase()) + ".");
		if (info.type === TILE.WATCH_TOWER) {
			this.line(`You have ${info.towers} watch tower${info.towers === 1 ? "" : "s"}: raids are announced ${warnLead(info.towers) * 10} seconds before they arrive, with a rough estimate of their strength and what they are made of (scouts and spies give better numbers). More towers give more warning, and make scouts and spies more reliable. A camp that settles within 6 tiles of a tower may raid it and burn it down.`);
		} else if (info.type === TILE.GUARD_OUTPOST || info.type === TILE.PATROL_CAMP) {
			this.line(`You have ${info.guards} guard outpost${info.guards === 1 ? "" : "s"} and ${info.patrols} patrol camp${info.patrols === 1 ? "" : "s"}: ${Math.round(guardCancelChance(info.guards, info.patrols) * 100)}% of raids are turned back before they set out, and the raiders who do come are ${Math.round((1 - guardPenalty(info.guards, info.patrols)) * 100)}% weaker. Each guard outpost weakens raiders 5% and turns back 20% of the raids; a patrol camp is the cheap version with 2% and 8%.`);
		} else if (info.type === TILE.CARAVAN) {
			const routes = town.tradeReport().routes.filter((r) => r.open);
			this.line(`A rest place for caravans. It adds 4 gold every 10 seconds to every trade route within 2 tiles (60% of that when it is not right on the road), up to 3 such outposts per route. A guard outpost or fort within 3 tiles makes it 50% better and also makes the route safer.`);
			this.line(routes.length ? "Your routes: " + routes.map((r) => `${r.dir} (${r.caravans} caravan outpost${r.caravans === 1 ? "" : "s"}, +${Math.round(r.caravanBonus * 10) / 10} gold)`).join(", ") + "." : "You have no open trade route yet: build a bazaar and roads.");
		} else {
			this.line(`It protects every building within ${FORT_RADIUS} tiles. A raid has to beat the army and the garrison; even then it only breaks the fort's walls first. A fort that is worn down completely falls.`);
		}
		if (info.full > 0) this.line(`Garrison: power ${Math.round(info.garrison).toLocaleString("en-US")} of ${Math.round(info.full).toLocaleString("en-US")} (it grows as you level up).` + (info.damage > 0.01 ? ` Damaged: ${Math.round(info.damage * 100)}%, it heals slowly.` : ""));
		const upkeep = town.upkeepText(id);
		this.line("Income: none. Upkeep: " + (upkeep || "none") + ".");
		const demolish = town.demolishInfo(id, familiars);
		this.button("Demolish", () => {
			this.line("Really demolish it? You get back " + demolish.refunds.map((r) => r.amount.toLocaleString("en-US") + " " + r.label).join(", ") + ". Press Demolish again to confirm.", "demolish-note");
			this.actions.textContent = "";
			this.button("Demolish for real", () => {
				const result = town.demolishTile(id, inventory, familiars, updateBox, this.document);
				this.options.onChange();
				this.showReport(result.ok ? "Demolished" : "Cannot demolish", [result.message]);
			});
			this.closeButton();
		}, !!demolish.blocked, demolish.blocked || "");
		this.closeButton();
	}

	// ----- attacks -----
	attackButtons(sendPower, enemyPower, act) {
		const army = this.options.war.armyPower();
		for (const [share, label] of SHARES) {
			const ratio = (army * share) / Math.max(1, enemyPower);
			const odds = ratio >= 1.6 ? "good odds" : ratio >= 0.85 ? "an even fight" : "poor odds";
			this.button(`${label} (${odds})`, () => act(share), army <= 0, `Power ${Math.round(army * share).toLocaleString("en-US")}`);
		}
	}

	showResult(result) {
		this.current = null;
		const title = result.won ? "Victory" : result.ok ? "Defeat" : "Cannot attack";
		const replay = this.options.war.takeReplay?.();
		this.clear(replay && result.ok !== false ? "The battle" : title);
		if (replay && result.ok !== false) {
			// watch the fight first; the outcome shows when it ends (or when you skip)
			this.modal.querySelector(".modal-content").style.width = "min(100%, 41rem)";
			const outcome = this.document.createElement("div");
			outcome.style.display = "none";
			for (const text of result.lines) {
				const p = this.document.createElement("p");
				p.textContent = text;
				outcome.appendChild(p);
			}
			const animation = (this.battle = new BattleAnimation(this.document, replay, {
				onDone: () => { this.title.textContent = title; outcome.style.display = "block"; },
			}));
			this.body.append(animation.element, outcome);
			this.closeButton();
			animation.start();
		} else {
			for (const text of result.lines) this.line(text);
			this.closeButton();
		}
		this.options.onChange();
	}

	// ----- the faction strongholds -----
	openStrongholds() {
		const { war } = this.options;
		this.current = null;
		this.clear("Faction strongholds");
		this.line("Every faction has a home with five stages. Win a stage to take its loot (including blood and flesh) and weaken that faction's outposts. Clear all five and their raids stop for a while, but the stronghold comes back stronger. Defeats cost units but the stage stays where it is.");
		this.line(`Your army: power ${Math.round(war.armyPower()).toLocaleString("en-US")}.`);
		for (const s of war.strongholdInfo()) {
			const box = this.document.createElement("div");
			box.className = "stronghold";
			const head = this.document.createElement("p");
			head.innerHTML = "";
			const b = this.document.createElement("b");
			b.textContent = s.name + (s.clears > 0 ? ` (cleared ${s.clears}x)` : "");
			head.append(b);
			box.append(head);
			const map = this.document.createElement("p");
			map.textContent = s.stages.map((n, i) => (i < s.stage ? "\u25CF " : i === s.stage ? "\u25B6 " : "\u25CB ") + n).join("  \u2192  ");
			box.append(map);
			const info = this.document.createElement("p");
			info.textContent = s.locked ? `Locked until level ${s.unlock}.` : `Next: ${s.stages[s.stage]} - defenders of strength ${s.text}.`;
			box.append(info);
			if (!s.locked) {
				const row = this.document.createElement("div");
				row.className = "cave-actions war-actions";
				for (const [share, label] of SHARES) {
					const ratio = (war.armyPower() * share) / Math.max(1, s.strength);
					const odds = ratio >= 1.6 ? "good odds" : ratio >= 0.85 ? "an even fight" : "poor odds";
					const button = this.document.createElement("button");
					button.type = "button"; button.className = "button";
					button.textContent = `${label} (${odds})`;
					button.disabled = war.armyPower() <= 0;
					button.addEventListener("click", () => {
						const result = war.attackStronghold(s.faction, share);
						this.options.onChange();
						this.openStrongholds();
						const p = this.document.createElement("p");
						p.className = "stronghold-result";
						p.textContent = result.lines.join(" ");
						this.body.prepend(p);
					});
					row.append(button);
				}
				box.append(row);
			}
			this.body.append(box);
		}
		this.closeButton();
	}

	// A small box with a heading inside the window
	section(title, className = "") {
		const box = this.document.createElement("section");
		box.className = "war-section" + (className ? " " + className : "");
		if (title) {
			const h = this.document.createElement("h4");
			h.textContent = title;
			box.append(h);
		}
		this.body.appendChild(box);
		return box;
	}

	// "Label: value" in a section; a title (hover text) can explain it
	fact(box, label, value, hint = "") {
		const p = this.document.createElement("p");
		p.className = "war-fact";
		const l = this.document.createElement("span");
		l.className = "war-fact-label";
		l.textContent = label;
		const v = this.document.createElement("span");
		v.className = "war-fact-value";
		v.textContent = value;
		if (hint) p.title = hint;
		p.append(l, v);
		box.appendChild(p);
		return p;
	}

	// a button inside a section instead of the bottom row
	buttonIn(box, label, handler, disabled = false, hint = "") {
		const b = this.document.createElement("button");
		b.type = "button";
		b.className = "button";
		b.textContent = label;
		b.disabled = disabled;
		if (hint) b.title = hint;
		b.addEventListener("click", handler);
		let row = box.querySelector(".war-buttons");
		if (!row) { row = this.document.createElement("div"); row.className = "war-buttons"; box.appendChild(row); }
		row.appendChild(b);
		return b;
	}

	openOutpost(id) {
		const { war } = this.options;
		const info = war.outpostInfo(id);
		if (!info) return this.close();
		const num = (v) => Math.round(v).toLocaleString("en-US");
		const cap = (t) => t[0].toUpperCase() + t.slice(1);
		this.clear(cap(info.label));
		const wx = war.weatherInfo();
		const costs = war.intelCosts();
		const price = (c) => Object.entries(c).map(([k, v]) => v.toLocaleString("en-US") + " " + k).join(", ");

		// who, and what they want
		const who = this.section("");
		this.fact(who, "Faction", cap(info.name));
		this.fact(who, "Purpose", cap(info.goal));
		this.fact(who, "Raids sent", String(info.raids) + (info.raiding ? " (a party is out on the march, so the camp is weaker)" : ""));

		// what they hold of yours
		const loot = Object.entries(info.stolen).filter(([, v]) => v > 0).map(([k, v]) => v.toLocaleString("en-US") + " " + k);
		if (info.captives > 0 || loot.length) {
			const held = this.section("Holding", "war-alert");
			if (info.captives > 0) this.fact(held, "Captive familiars", num(info.captives), "Destroying the camp frees them.");
			if (loot.length) this.fact(held, "Stolen goods", loot.join(", "), "You get it back when the camp falls.");
		}

		// the enemy
		const enemy = this.section("Defenders");
		this.fact(enemy, "Strength", info.text);
		const sources = ["Nothing known", "Watch tower estimate", "Scout report", "Spy report"];
		this.fact(enemy, "Intel", sources[info.intel] + (info.intel >= 2 ? `, fresh for ${Math.ceil(info.intelLeft / 6)} more min` : ""), "Watch towers give a rough estimate. Scouts give a closer one, spies the exact numbers.");
		this.fact(enemy, "Weather", wx.name, wx.text);

		// scouts and spies
		const intel = this.section("Gather intel");
		const escape = Math.round((SCOUT_ESCAPE[wx.kind] ?? 0.5) * 100);
		this.buttonIn(intel, `Scout (${price(costs.scout)})`, () => this.intelResult(id, war.sendScout(id)), false, `Rarely fails: a ${Math.round(SCOUT_NOTICED * 100)}% chance he is noticed, and then the ${wx.name.toLowerCase()} gives him ${escape}% to slip away. A rough report, and he sees whether a raiding party is out.`);
		this.buttonIn(intel, `Spy (${price(costs.spy)}, ${Math.round(costs.spyChance * 100)}% to get in)`, () => this.intelResult(id, war.sendSpy(id)), false, "Learns everything about the camp, but may be caught and may alert the camp.");

		// the fight
		const fight = this.section("Attack");
		this.fact(fight, "Your army", `power ${num(war.armyPower())} (${num(war.armyCount())} units)`, "Some of your units will die in the fight. Destroying the camp stops its raids and frees buildings it holds.");
		this.buttonIn(fight, info.baitCooldown > 0 ? `Bait the garrison (wait ${Math.ceil(info.baitCooldown / 6)} min)` : "Bait the garrison (25% of your army)", () => this.showResult(war.baitOutpost(id)), info.baitCooldown > 0, "A quarter of your army lures part of the garrison out into the open, away from its walls. Whatever the camp loses stays lost.");
		const army = war.armyPower();
		for (const [share, label] of SHARES) {
			const ratio = (army * share) / Math.max(1, info.strength * 1.25);
			const odds = ratio >= 1.6 ? "good odds" : ratio >= 0.85 ? "an even fight" : "poor odds";
			this.buttonIn(fight, `${label} (${odds})`, () => this.showResult(war.attackOutpost(id, share)), army <= 0, `Power ${num(army * share)}`);
		}
		this.closeButton();
	}

	// the lines a scout or spy brought back, then the camp's window again
	intelResult(id, result) {
		this.options.onChange();
		this.open(id);
		const box = this.document.createElement("section");
		box.className = "war-section war-report";
		for (const text of result.lines) {
			const p = this.document.createElement("p");
			p.textContent = text;
			box.append(p);
		}
		this.body.insertBefore(box, this.body.firstChild);
	}

	openHeld(id) {
		const { war } = this.options;
		const info = war.heldInfo(id);
		if (!info) return this.close();
		this.clear(`Your ${info.name.toLowerCase()} is held by raiders`);
		this.line(`It does nothing while the enemy holds it. Raiders stationed here: strength ${info.text}. Destroying their outpost frees it as well.`);
		this.line(`Your army: power ${Math.round(war.armyPower()).toLocaleString("en-US")}.`);
		this.attackButtons(war.armyPower(), info.garrison, (share) => this.showResult(war.retake(id, share)));
		this.closeButton();
	}
}
