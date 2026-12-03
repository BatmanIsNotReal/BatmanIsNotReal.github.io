// The battle: two forces of unit groups fight second by second until one is gone.
// Pure numbers (no page, no saved state), so it can be tested alone.
//
// A group is { name, key, hp, attack, speed, ranged, flying, support, power, n, pool }: n units of the same kind,
// `pool` is their total health. Rules:
//   - every second each group deals (units x attack x pace) damage, one target at a time; damage that is left
//     over after a group is wiped out goes on to the next target.
//   - melee units cannot hit flying units (they are out of reach); ranged units can hit anything.
//   - normal melee units go for the enemy's melee front line first; FAST melee units (speed 8+) slip past it and
//     go for the ranged units first; ranged units pick the most dangerous group.
//   - speed sets the pace of melee units (slow units hit less often than fast ones); ranged ground units have none.
//   - siege units (huge trolls) are out of reach of fast melee units and hit the walls and defenders (the garrison group) four times as hard.
//   - Shamans heal the most wounded group; Conjurers call draugrs (melee and archers) to fight for their side.
import { UNIT_BY_KEY, powerOf } from "./units.mjs";
import { weatherDeal, weatherTaken, rages, RAGE_CONTROL_PER_MAGE_SHARE } from "./weather.mjs";

// Formations: how an army lines up. Classic is the baseline; the others trade one strength for another.
//   Defensive: archers and mages shoot from behind the melee line (+10% ranged damage for the first 10 seconds) and
//              fast melee units cannot slip past the line for the first 5 seconds; the melee line hits 15% less.
//   Aggressive: melee hits hard (+30%), flyers (+15%), the ranged rear less (-10%); everybody takes 5% more damage.
export const FORMATIONS = {
	classic: { name: "Classic", text: "Melee in front, ranged behind, flyers above. No bonuses and no weaknesses. The enemy bandits fight Aggressive, the Clan of the Pale Moon Defensive, the Gnarlmaw Nest Classic." },
	defensive: { name: "Defensive", text: "Ranged units shoot from behind the melee line: +10% ranged damage for the first 10 seconds and fast melee units cannot slip past the line for 5 seconds. The melee line hits 15% less. Best for armies with many archers and mages." },
	aggressive: { name: "Aggressive", text: "Melee charges in: +30% melee and +15% flying damage, -10% ranged damage, and every unit takes 5% more damage. Best for armies of mostly melee units." },
};
export const DEFENSIVE_VOLLEY_SECONDS = 10;
export const DEFENSIVE_SCREEN_SECONDS = 5;
// the formation each faction fights in
export const FACTION_FORMATION = { bandits: "aggressive", nest: "classic", clan: "defensive" };

function dealMult(form, g, seconds) {
	if (form === "defensive") return g.ranged ? (seconds <= DEFENSIVE_VOLLEY_SECONDS ? 1.1 : 1) : g.flying ? 1 : 0.85;
	if (form === "aggressive") return g.ranged ? 0.9 : g.flying ? 1.15 : 1.3;
	return 1;
}
function takenMult(form, g) {
	if (form === "defensive") return 1;
	if (form === "aggressive") return 1.05;
	return 1;
}

export const MAX_SECONDS = 90;
export const SUMMON_EVERY = 4;     // seconds between two summonings
export const SUMMONS_PER_CONJURER = 4;
export const HEAL_SHARE = 0.01;    // a shaman heals this share of the group's full health every second
export const SIEGE_WALL_MULT = 4;   // siege units hit walls and defenders (the "garrison" group) this much harder
export const WINNER_RECOVERY = 0.3; // share of the dead of the winning side that turn out to be only wounded

export function makeGroup(def, n, fed = 1) {
	// a starving group fights at half power: health and attack both shrink with the square root of 1/2
	const f = fed >= 1 ? 1 : Math.sqrt(fed);
	const hp = def.hp * f;
	return {
		key: def.key, name: def.name, cls: def.class || "", hp, attack: def.attack * f, speed: def.speed ?? null,
		ranged: Boolean(def.ranged), flying: Boolean(def.flying), support: def.support || null, power: def.power,
		n, n0: n, pool: n * hp, summoned: false,
	};
}

const alive = (g) => (g.pool <= 1e-9 ? 0 : Math.ceil(g.pool / g.hp - 1e-9));
const maxPool = (g) => alive(g) * g.hp;
const pace = (g) => (g.speed === null ? 1 : 0.7 + 0.06 * g.speed);
const threat = (g) => alive(g) * g.attack;

// Who this group attacks (null: nobody it can reach)
function pickTarget(attacker, enemies, rand, screened = false, raging = false) {
	const live = enemies.filter((g) => alive(g) > 0);
	if (!live.length) return null;
	let pool;
	if (attacker.ranged) {
		pool = live;
	} else {
		const ground = live.filter((g) => !g.flying);
		if (!ground.length) return null;
		if ((attacker.speed ?? 0) >= 8 && !screened) { const back = ground.filter((g) => g.ranged && g.support !== "siege"); pool = back.length ? back : ground; } // siege units stand too far back to be reached
		else pool = ground.filter((g) => !g.ranged).length ? ground.filter((g) => !g.ranged) : ground;
	}
	if (raging) return pool[Math.floor(rand() * pool.length)]; // blood rage: any target will do
	let best = null;
	for (const g of pool) if (!best || threat(g) > threat(best) * (0.98 + 0.04 * rand())) best = g;
	return best;
}

function shuffle(list, rand) {
	const a = list.slice();
	for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
	return a;
}

// sideA and sideB: arrays of groups. Returns { winner: "a" | "b", seconds }
export function simulate(sideA, sideB, rand = Math.random, forms = {}, weather = null) {
	const form = { a: forms.a || "classic", b: forms.b || "classic" };
	const teams = { a: sideA, b: sideB };
	const enemyOf = (team) => (team === "a" ? sideB : sideA);
	for (const g of sideA) g.team = "a";
	for (const g of sideB) g.team = "b";
	let quiet = 0, seconds = 0;
	// mages calm the blood rage: the bigger their share of a side's power, the fewer of its raging units run wild
	const control = {};
	for (const team of ["a", "b"]) {
		const side = teams[team].filter((g) => !g.summoned);
		const total = side.reduce((s, g) => s + g.n0 * g.power, 0) || 1;
		const mages = side.filter((g) => g.cls === "mage").reduce((s, g) => s + g.n0 * g.power, 0);
		control[team] = Math.min(0.8, (mages / total) * RAGE_CONTROL_PER_MAGE_SHARE);
	}
	const summonCount = { a: 0, b: 0 };
	const summons = (team) => {
		const list = teams[team];
		let melee = list.find((g) => g.summoned && !g.ranged), archer = list.find((g) => g.summoned && g.ranged);
		if (!melee) { melee = makeGroup(UNIT_BY_KEY.draugr, 0); melee.summoned = true; melee.team = team; melee.n0 = 0; list.push(melee); }
		if (!archer) { archer = makeGroup(UNIT_BY_KEY.draugrArcher, 0); archer.summoned = true; archer.team = team; archer.n0 = 0; list.push(archer); }
		return [melee, archer];
	};

	// a picture of the fight for the battle animation: how many of every group are alive each second
	const frames = [];
	const snap = () => frames.push({ a: sideA.map(alive), b: sideB.map(alive) });
	snap();
	while (seconds < MAX_SECONDS) {
		seconds++;
		let dealt = 0;
		const all = [...sideA, ...sideB].filter((g) => alive(g) > 0);
		for (const g of shuffle(all, rand)) {
			if (alive(g) === 0) continue;
			// healing
			if (g.support === "healer") {
				const own = teams[g.team].filter((x) => alive(x) > 0 && x.pool < maxPool(x) - 1e-9);
				if (own.length) {
					const worst = own.reduce((w, x) => (x.pool / maxPool(x) < w.pool / maxPool(w) ? x : w));
					worst.pool = Math.min(maxPool(worst), worst.pool + alive(g) * HEAL_SHARE * maxPool(worst));
				}
			}
			// attacking
			let damage = alive(g) * g.attack * pace(g) * dealMult(form[g.team], g, seconds) * weatherDeal(weather, g);
			const enemyTeam = g.team === "a" ? "b" : "a";
			const screened = form[enemyTeam] === "defensive" && seconds <= DEFENSIVE_SCREEN_SECONDS;
			for (let step = 0; step < 8 && damage > 1e-9; step++) {
				const wild = rages(weather, g) && rand() < 1 - control[g.team];
				const target = pickTarget(g, enemyOf(g.team), rand, screened, wild);
				if (!target) break;
				const taken = takenMult(form[enemyTeam], target) * weatherTaken(weather, target);
				const mult = g.support === "siege" && target.key === "garrison" ? SIEGE_WALL_MULT : 1;
				const hit = Math.min(damage * mult, target.pool / taken);
				target.pool -= hit * taken;
				damage -= hit / mult;
				dealt += hit;
			}
		}
		// the conjurers call their draugrs
		if (seconds % SUMMON_EVERY === 0) {
			for (const team of ["a", "b"]) {
				const conjurers = teams[team].filter((g) => g.support === "summoner").reduce((sum, g) => sum + alive(g), 0);
				if (conjurers <= 0) continue;
				const room = conjurers * SUMMONS_PER_CONJURER - summonCount[team];
				const add = Math.min(room, conjurers);
				if (add <= 0) continue;
				const [melee, archer] = summons(team);
				for (let i = 0; i < add; i++) {
					const g = (summonCount[team] + i) % 2 === 0 ? melee : archer;
					g.pool += g.hp;
				}
				summonCount[team] += add;
			}
		}
		snap();
		const left = { a: sideA.some((g) => alive(g) > 0 && g.attack > 0), b: sideB.some((g) => alive(g) > 0 && g.attack > 0) };
		if (!left.a || !left.b) break;
		quiet = dealt <= 1e-9 ? quiet + 1 : 0;
		if (quiet >= 3) break; // nobody can reach anybody
	}
	// who won: the side that still has units; at a standstill or the time limit, the side with more of its power left
	const fraction = (list) => {
		const real = list.filter((g) => !g.summoned && g.n0 > 0);
		const start = real.reduce((s, g) => s + g.n0 * g.power, 0);
		return start > 0 ? real.reduce((s, g) => s + Math.min(g.n0, alive(g)) * g.power, 0) / start : 0;
	};
	const aLive = sideA.some((g) => alive(g) > 0 && g.attack > 0), bLive = sideB.some((g) => alive(g) > 0 && g.attack > 0);
	let winner;
	if (aLive && !bLive) winner = "a";
	else if (bLive && !aLive) winner = "b";
	else winner = fraction(sideA) > fraction(sideB) ? "a" : "b";
	const meta = (g) => ({ key: g.key, name: g.name, cls: g.cls, ranged: g.ranged, flying: g.flying, support: g.support, speed: g.speed, hp: g.hp, n0: g.n0 });
	return { winner, seconds, fractionA: fraction(sideA), fractionB: fraction(sideB), replay: { a: sideA.map(meta), b: sideB.map(meta), frames, seconds, forms: form, weather } };
}

// How many of each real (not summoned) group died; the winners get a share of their dead back as wounded
export function casualties(side, won, rand = Math.random) {
	const result = {};
	for (const g of side) {
		if (g.summoned || g.n0 <= 0) continue;
		let dead = Math.max(0, g.n0 - Math.min(g.n0, alive(g)));
		if (won && dead > 0) dead -= Math.min(dead, Math.floor(dead * WINNER_RECOVERY + rand()));
		result[g.key] = (result[g.key] || 0) + dead;
	}
	return result;
}

export const powerOfSide = (side) => side.filter((g) => !g.summoned).reduce((s, g) => s + g.n0 * g.power, 0);

// ---------- the enemy ----------
// What each faction fields: kind -> [name, hp, attack, speed, ranged, flying, share of the strength]
const FORCES = {
	bandits: [["Bandit", 50, 14, 5, 0, 0, 0.4], ["Bandit archer", 40, 20, null, 1, 0, 0.35], ["Horse rider", 60, 24, 9, 0, 0, 0.25]],
	nest: [["Ghoul", 60, 16, 6, 0, 0, 0.35], ["Acid spitter", 40, 24, null, 1, 0, 0.25], ["Carrion bat", 30, 14, 10, 0, 1, 0.2], ["Brute", 200, 50, 3, 0, 0, 0.2]],
	clan: [["Blade dancer", 70, 22, 6, 0, 0, 0.35], ["Blood mage", 50, 34, null, 1, 0, 0.3], ["Glider", 40, 20, 9, 0, 1, 0.15], ["Elder guard", 250, 70, 4, 0, 0, 0.2]],
};
const GARRISON_UNIT = { key: "garrison", name: "Defenders", hp: 120, attack: 40, speed: null, ranged: true, flying: false, support: null };
GARRISON_UNIT.power = powerOf(GARRISON_UNIT);

// strength: the enemy's strength (same scale as unit power). Bigger forces get tougher soldiers, not only more of them.
export function enemyForce(faction, strength, garrisonPower = 0) {
	const list = FORCES[faction] || FORCES.bandits;
	const tier = Math.max(1, Math.ceil(strength / 200));
	const groups = [];
	for (const [name, hp, attack, speed, ranged, flying, share] of list) {
		const def = { key: "e_" + name, name, class: faction === "clan" ? "vampirical" : "other", hp: hp * tier, attack: attack * tier, speed, ranged: Boolean(ranged), flying: Boolean(flying), support: null };
		def.power = powerOf(def);
		const n = Math.max(1, Math.round((strength * share) / def.power));
		groups.push(makeGroup(def, n));
	}
	if (garrisonPower > 0) groups.push(makeGroup(GARRISON_UNIT, Math.max(1, Math.round(garrisonPower / GARRISON_UNIT.power))));
	return groups;
}

// your army: [{ key, vampire: { ammount, fed } }], share of it that fights
export function armyGroups(army, share = 1) {
	const groups = [];
	for (const u of army) {
		const def = UNIT_BY_KEY[u.key];
		const n = Math.round(u.vampire.ammount * share);
		if (def && n > 0) groups.push(makeGroup(def, n, u.vampire.fed ?? 1));
	}
	return groups;
}

// Fights your army against an enemy force. ownGarrison / enemyGarrison: power of defenders (stone walls) on each side.
// youAttack: true when you are the attacker (only decides ties). Returns { won, ownLoss, enemyLoss, dead, seconds }
export function fight(army, share, faction, strength, { ownGarrison = 0, enemyGarrison = 0, walls = 0, youAttack = false, rand = Math.random, formation = "classic", weather = null } = {}) {
	const own = armyGroups(army, share);
	if (ownGarrison > 0) own.push(makeGroup(GARRISON_UNIT, Math.max(1, Math.round(ownGarrison / GARRISON_UNIT.power))));
	const enemy = enemyForce(faction, strength, enemyGarrison + walls);
	if (!own.length) return { won: false, ownLoss: 1, enemyLoss: 0, dead: {}, seconds: 0 };
	const r = simulate(own, enemy, rand, { a: FORMATIONS[formation] ? formation : "classic", b: FACTION_FORMATION[faction] || "classic" }, weather);
	let won = r.winner === "a";
	if (r.seconds >= MAX_SECONDS && Math.abs(r.fractionA - r.fractionB) < 0.02) won = !youAttack;
	const real = own.filter((g) => g.key !== "garrison");
	return { won, ownLoss: 1 - r.fractionA, enemyLoss: 1 - r.fractionB, seconds: r.seconds, dead: casualties(real, won, rand), replay: { ...r.replay, won, faction } };
}
