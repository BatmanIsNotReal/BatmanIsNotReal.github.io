import { UNITS, CLASSES, upkeepOf, influenceOf, sacrificeOf } from "./units.mjs";
import { FORMATIONS } from "./battle.mjs";
import formatNumber from "../formatNumber.js";

const small = (value) => (value < 10 ? String(Math.round(value * 100) / 100) : formatNumber(Math.round(value)));
const LABELS = { blood: "blood", flesh: "flesh", iron: "iron", bronze: "bronze", gold: "gold" };

// The army pop-up: all the units by class, what they can do, what they cost and eat, and a button to train them.
export default class ArmyShop {
	// getCapacity(): the room the crypts give;  onBuy(key): trains one (returns { ok, message })
	constructor(container, army, inventory, { getCapacity, onBuy, canSacrifice = () => false, onSacrifice = null, onFormation = null }) {
		this.onFormation = onFormation;
		this.container = container;
		this.army = army;
		this.inventory = inventory;
		this.getCapacity = getCapacity;
		this.onBuy = onBuy;
		this.canSacrifice = canSacrifice;
		this.onSacrifice = onSacrifice;
		this.rows = {};
		this.build();
	}

	element(tag, className, text) {
		const el = document.createElement(tag);
		if (className) el.className = className;
		if (text !== undefined) el.textContent = text;
		return el;
	}

	build() {
		this.container.replaceChildren();
		this.summary = this.element("p", "army-summary");
		this.message = this.element("p", "army-message");
		this.container.append(this.summary, this.message);
		// the formation the army fights in
		const form = this.element("section", "army-formation");
		form.append(this.element("h4", "army-class-title", "Formation"));
		const buttons = this.element("div", "formation-buttons");
		this.formationText = this.element("p", "unit-text");
		this.formationButtons = {};
		for (const [key, f] of Object.entries(FORMATIONS)) {
			const b = this.element("button", "unit-buy formation-button", f.name);
			b.type = "button";
			b.addEventListener("click", () => { this.army.formation = key; if (this.onFormation) this.onFormation(key); this.refresh(); });
			this.formationButtons[key] = b;
			buttons.append(b);
		}
		form.append(buttons, this.formationText);
		this.container.append(form);
		for (const [classKey, cls] of Object.entries(CLASSES)) {
			const group = this.element("section", "army-class");
			group.append(this.element("h4", "army-class-title", cls.name + " (" + cls.text + ")"));
			const list = this.element("div", "army-units");
			for (const u of UNITS.filter((unit) => unit.class === classKey)) {
				const row = this.element("div", "unit-row");
				const head = this.element("div", "unit-head");
				const count = this.element("span", "unit-count");
				head.append(this.element("b", "", u.name), count);
				const stats = this.element("p", "unit-stats",
					"HP " + u.hp + " · Attack " + u.attack + " · " + (u.ranged ? "Ranged" : "Melee")
					+ (u.speed !== null ? " · Speed " + u.speed : "") + (u.flying ? " · Flying" : "")
					+ " · Power " + formatNumber(u.power) + " · " + u.slots + (u.slots === 1 ? " place" : " places"));
				const text = this.element("p", "unit-text", u.text);
				const cost = this.element("p", "unit-cost");
				const eats = upkeepOf(u);
				const eatText = Object.entries(eats).filter(([, v]) => v > 0).map(([kind, v]) => small(v) + " " + kind).join(" + ");
				const button = this.element("button", "unit-buy", "Train");
				button.type = "button";
				button.addEventListener("click", () => this.buy(u.key));
				const give = sacrificeOf(u);
				const sacrifice = this.element("button", "unit-buy unit-sacrifice", "Sacrifice");
				sacrifice.type = "button";
				sacrifice.title = "Needs a blood extractor. Gives " + Object.entries(give).filter(([, v]) => v > 0).map(([k, v]) => small(v) + " " + k).join(" + ");
				sacrifice.addEventListener("click", () => this.sacrificeOne(u.key));
				row.append(head, stats, text, cost, this.element("p", "unit-eats", "Eats " + eatText + " per second · gives " + small(influenceOf(u)) + " influence per round"), button, sacrifice);
				list.append(row);
				this.rows[u.key] = { count, cost, button, sacrifice, row };
			}
			group.append(list);
			this.container.append(group);
		}
	}

	buy(key) {
		const result = this.onBuy(key);
		this.message.textContent = result.message;
		this.message.className = "army-message " + (result.ok ? "army-good" : "army-bad");
		this.refresh();
	}

	sacrificeOne(key) {
		if (!this.onSacrifice) return;
		const result = this.onSacrifice(key);
		this.message.textContent = result.message;
		this.message.className = "army-message " + (result.ok ? "army-good" : "army-bad");
		this.refresh();
	}

	// Brings the numbers up to date (called whenever the game updates its display)
	refresh() {
		const army = this.army, capacity = this.getCapacity();
		for (const [key, b] of Object.entries(this.formationButtons)) b.classList.toggle("formation-chosen", army.formation === key);
		this.formationText.textContent = (FORMATIONS[army.formation] || FORMATIONS.classic).text;
		const eats = army.upkeepPerSecond();
		this.summary.textContent = "Army: " + formatNumber(army.total()) + " units · power " + formatNumber(Math.round(army.power()))
			+ " · room " + army.slotsUsed() + " of " + capacity
			+ " · eats " + small(eats.blood) + " blood and " + small(eats.flesh) + " flesh per second"
			+ (army.starving.blood || army.starving.flesh ? " · STARVING" : "")
			+ (capacity <= 0 ? " · build a crypt to train units" : "");
		for (const u of UNITS) {
			const r = this.rows[u.key];
			r.count.textContent = "× " + formatNumber(army.count(u.key));
			r.cost.replaceChildren();
			r.cost.append("Cost: ");
			const prices = Object.keys(u.cost).filter((kind) => u.cost[kind] > 0);
			prices.forEach((kind, index) => {
				const span = this.element("span", this.inventory.items[kind] < u.cost[kind] ? "price-short" : "", formatNumber(u.cost[kind]) + " " + LABELS[kind]);
				span.title = u.cost[kind].toLocaleString("en-US") + " needed, " + Math.floor(this.inventory.items[kind] || 0).toLocaleString("en-US") + " owned";
				r.cost.append(span, index < prices.length - 1 ? ", " : "");
			});
			r.button.disabled = Boolean(army.problem(u.key, this.inventory, capacity));
			r.sacrifice.disabled = !this.canSacrifice() || army.count(u.key) < 1;
		}
	}
}
