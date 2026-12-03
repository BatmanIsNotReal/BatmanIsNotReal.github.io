// Intel: how much you know about an enemy force. Pure numbers, no page and no saved state.
//   0  nothing:          a wide range (plus or minus 30%), no unit types
//   1  watch tower:      a rough range (25%) and what most of the force is made of
//   2  scout:            a closer range (15%, 12% with a watch tower) and the same unit types
//   3  spy:              the exact strength and every unit, and the formation
import { enemyForce, FACTION_FORMATION, FORMATIONS } from "../army/battle.mjs";

export const INTEL = { NONE: 0, TOWER: 1, SCOUT: 2, SPY: 3 };
export const INTEL_ROUNDS = 60;          // how long scout and spy reports stay fresh (10 minutes)
export const SCOUT_NOTICED = 0.25;       // chance a scout is noticed by the camp
// ...and then the weather decides whether he slips away (he still brings his report, but the camp is alerted)
export const SCOUT_ESCAPE = { fog: 0.8, darkNight: 0.8, rain: 0.6, storm: 0.6, cursedSun: 0.5, bloodMoon: 0.5, blueSky: 0.3 };
export const SCOUT_ALERT = 0.05;         // a camp that noticed a scout grows this much stronger
export const RAZE_TYPES = [10, 11, 27];  // watch towers, guard outposts and patrol camps can be razed by a winning raid
export const RAZE_CHANCE = 0.15;         // chance that a winning raid razes such a building instead of taking it
export const RAZE_SALVAGE = 0.5;         // the share of the usual demolish refund you get from the ruins
export const SPY_SUCCESS = 0.6;          // chance a spy gets in; every watch tower adds 5 points, at most 75%
export const SPY_CAUGHT_ALERT = 0.5;     // chance a caught spy alerts the camp (it grows 10% stronger)
export const TOWER_BURN_RADIUS = 6;      // a camp this close to a watch tower may raid and burn it
export const TOWER_BURN_CHANCE = 0.35;   // chance a building raid from such a camp goes for the tower
export const BAIT_SHARE = 0.25;          // the share of your army that goes out as bait
export const BAIT_SORTIE = 0.4;          // the share of a camp's strength that rallies out after the bait
export const BAIT_COOLDOWN = 30;         // rounds before the same camp falls for it again (5 minutes)

const SPREAD = [0.3, 0.25, 0.15, 0];

export const spyChance = (towers) => Math.min(0.75, SPY_SUCCESS + 0.05 * towers);

// What it costs to send them. base: the strength of an average raid party at your level (rules.mjs: baseStrength)
export const scoutCost = (base) => ({ wood: Math.max(50, Math.round(base * 8)), iron: Math.max(5, Math.round(base * 0.4)) });
export const spyCost = (base) => ({ bronze: Math.max(10, Math.round(base)), gold: Math.max(3, Math.round(base * 0.4)) });

const round = (v) => {
	const digits = Math.pow(10, Math.max(0, Math.floor(Math.log10(Math.max(1, v))) - 1));
	return Math.max(1, Math.round(v / digits) * digits);
};
const n = (v) => Math.round(v).toLocaleString("en-US");

// What the force is made of: shares of its power that are melee, ranged and flying
export function makeup(faction, strength) {
	const groups = enemyForce(faction, strength);
	const total = { melee: 0, ranged: 0, flying: 0 };
	for (const g of groups) total[g.flying ? "flying" : g.ranged ? "ranged" : "melee"] += g.n0 * g.power;
	const sum = total.melee + total.ranged + total.flying || 1;
	return { groups, shares: { melee: total.melee / sum, ranged: total.ranged / sum, flying: total.flying / sum } };
}

export function dominantText(faction, strength) {
	const { shares } = makeup(faction, strength);
	const order = Object.entries(shares).sort((a, b) => b[1] - a[1]);
	const label = { melee: "melee", ranged: "ranged", flying: "flying" };
	if (order[0][1] >= 0.55) return `mostly ${label[order[0][0]]} units`;
	return `a mix of ${label[order[0][0]]} and ${label[order[1][0]]} units`;
}

// The text for the windows. level: 0..3 (INTEL), strength: the enemy's real strength.
export function intelText(level, faction, strength, towers = 0) {
	if (level >= INTEL.SPY) {
		const { groups } = makeup(faction, strength);
		const form = FORMATIONS[FACTION_FORMATION[faction] || "classic"].name;
		return `exactly ${n(strength)}: ${groups.map((g) => n(g.n0) + " " + g.name.toLowerCase()).join(", ")}; they fight in the ${form} formation`;
	}
	const spread = level === INTEL.SCOUT && towers > 0 ? 0.12 : SPREAD[Math.max(0, Math.min(2, level))];
	const range = `between ${n(round(strength * (1 - spread)))} and ${n(round(strength * (1 + spread)))}`;
	return level >= INTEL.TOWER ? `${range}, ${dominantText(faction, strength)}` : range;
}
