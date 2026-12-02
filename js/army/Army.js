import { UNITS, UNIT_BY_KEY, CLASSES, upkeepOf, influenceOf, sacrificeOf, ROUND_SECONDS } from "./units.mjs";

// How many of one kind you have. `fed` is 1 while the army is fed and 0.5 while it starves (it fights at half strength).
class UnitStack {
	constructor() {
		this.ammount = 0;
		this.fed = 1;
	}
}

// The army: counts of every unit, buying, upkeep (blood and flesh) and the influence the units give.
export default class Army {
	constructor() {
		this.stacks = Object.fromEntries(UNITS.map((u) => [u.key, new UnitStack()]));
		this.starving = { blood: false, flesh: false };
		this.formation = "classic"; // how the army lines up in battle (battle.mjs: FORMATIONS)
	}

	// The list the war works with: [{ key, vampire }] (the stack has `ammount`, like the old vampires)
	get units() {
		return UNITS.map((u) => ({ key: u.key, vampire: this.stacks[u.key] }));
	}

	count(key) { return this.stacks[key].ammount; }
	total() { return UNITS.reduce((sum, u) => sum + this.stacks[u.key].ammount, 0); }

	// The room the army takes in the crypts
	slotsUsed() { return UNITS.reduce((sum, u) => sum + this.stacks[u.key].ammount * u.slots, 0); }

	power() { return UNITS.reduce((sum, u) => sum + this.stacks[u.key].ammount * u.power * this.stacks[u.key].fed, 0); }

	// What the whole army eats per second: { blood, flesh }
	upkeepPerSecond() {
		const total = { blood: 0, flesh: 0 };
		for (const u of UNITS) {
			const each = upkeepOf(u);
			total.blood += each.blood * this.stacks[u.key].ammount;
			total.flesh += each.flesh * this.stacks[u.key].ammount;
		}
		return total;
	}

	// What the army gives every round in influence
	influencePerRound() { return UNITS.reduce((sum, u) => sum + this.stacks[u.key].ammount * influenceOf(u), 0); }

	// Why a unit cannot be bought now (null when it can). capacity: the room the crypts have.
	problem(key, inventory, capacity) {
		const u = UNIT_BY_KEY[key];
		if (!u) return "Unknown unit.";
		if (capacity <= 0) return "You need a crypt to train units.";
		if (this.slotsUsed() + u.slots > capacity) return "Your crypts are full (" + this.slotsUsed() + " of " + capacity + " places). Build more crypts or upgrade them.";
		const missing = Object.keys(u.cost).filter((kind) => u.cost[kind] > 0 && (inventory.items[kind] || 0) < u.cost[kind]);
		if (missing.length) return "You do not have enough " + missing.join(", ") + ".";
		return null;
	}

	buy(key, inventory, capacity) {
		const problem = this.problem(key, inventory, capacity);
		if (problem) return { ok: false, message: problem };
		const u = UNIT_BY_KEY[key];
		for (const kind of Object.keys(u.cost)) inventory.items[kind] = (inventory.items[kind] || 0) - u.cost[kind];
		this.stacks[key].ammount++;
		return { ok: true, message: "A " + u.name.toLowerCase() + " joins your army." };
	}

	// Gives one unit to the blood extractor: it is gone and you get blood or flesh (units.mjs: sacrificeOf)
	sacrifice(key, inventory, hasExtractor) {
		const u = UNIT_BY_KEY[key];
		if (!u) return { ok: false, message: "Unknown unit." };
		if (!hasExtractor) return { ok: false, message: "You need a blood extractor to sacrifice units." };
		if (this.stacks[key].ammount < 1) return { ok: false, message: "You have no " + u.name.toLowerCase() + " to sacrifice." };
		const got = sacrificeOf(u);
		this.stacks[key].ammount--;
		if (got.blood > 0) inventory.addBlood(got.blood);
		if (got.flesh > 0) inventory.addFlesh(got.flesh);
		const text = [got.blood > 0 ? Math.round(got.blood).toLocaleString("en-US") + " blood" : "", got.flesh > 0 ? Math.round(got.flesh).toLocaleString("en-US") + " flesh" : ""].filter(Boolean).join(" and ");
		return { ok: true, message: "A " + u.name.toLowerCase() + " was sacrificed: " + text + "." };
	}

	// Once per round: the army eats (blood and flesh) and gives its influence to the account.
	// What cannot be paid: the units that eat it fight at half strength until the food is there again.
	// Returns the lines for the update log.
	updateTen(inventory, account) {
		const lines = [];
		const need = this.upkeepPerSecond();
		const paid = {};
		const short = {};
		for (const kind of ["blood", "flesh"]) {
			const want = need[kind] * ROUND_SECONDS;
			const have = Math.max(0, inventory.items[kind] || 0);
			paid[kind] = Math.min(want, have);
			short[kind] = want > 0 && have < want - 1e-9;
			inventory.items[kind] = (inventory.items[kind] || 0) - paid[kind];
		}
		for (const u of UNITS) {
			const eats = CLASSES[u.class].eats;
			this.stacks[u.key].fed = eats.some((kind) => short[kind]) ? 0.5 : 1;
		}
		for (const kind of ["blood", "flesh"]) {
			if (short[kind] && !this.starving[kind]) lines.push("Your army is starving: not enough " + kind + "! The units that eat " + kind + " fight at half strength.");
			if (!short[kind] && this.starving[kind]) lines.push("Your army has " + kind + " again and fights at full strength.");
			this.starving[kind] = short[kind];
		}
		if (account) account.influence = Math.round(this.influencePerRound());
		return lines;
	}
}
