// Weather: the whole world has one weather at a time, and it changes the battles. Pure data and numbers.
// Units are described by a few tags: ranged, flying, fast (speed 8+), vampirical (class or clan), animal (see RAGE_UNITS),
// dragon, nightwalker. Every effect is small (10 to 20%), because it adds to formations and intel.
export const WEATHER = {
	blueSky: { name: "Blue sky", weight: 30, rarity: "common", text: "Ranged units shoot their best (+10% damage), but flying units lose the surprise (-10% damage)." },
	fog: { name: "Fog", weight: 18, rarity: "common", text: "Ranged units see poorly (-15% damage). Flying units are hidden until they are close: +15% damage and 10% less damage taken." },
	rain: { name: "Rain", weight: 18, rarity: "common", text: "Fast units (speed 8+) slip and strike 15% less often, and dragons attack 15% weaker." },
	storm: { name: "Storm", weight: 12, rarity: "common", text: "The wind throws off archers and flyers: ranged and flying units deal 15% less damage." },
	darkNight: { name: "Dark night", weight: 9, rarity: "uncommon", text: "Almost no moonlight. Nightwalkers hit 20% harder and take 10% less damage, but all ranged units lose 10% damage." },
	cursedSun: { name: "Cursed sun", weight: 9, rarity: "uncommon", text: "A burning sun: vampirical units (and the Clan of the Pale Moon) deal 18% less damage and take 10% more." },
	bloodMoon: { name: "Blood moon", weight: 4, rarity: "rare", text: "Vampirical units deal 20% more damage, but bloodhounds, huge bats and werewolves fall into a blood rage and charge at random targets. Every mage in your army calms the rage." },
};
export const WEATHER_KEYS = Object.keys(WEATHER);
export const RAGE_UNITS = new Set(["bloodhound", "hugeBat", "werewolf"]);
export const WEATHER_ROUNDS = [60, 90]; // how long a weather lasts (10 to 15 minutes)
export const RAGE_CONTROL_PER_MAGE_SHARE = 4; // a side whose power is 10% mages keeps 40% of its raging units under control (at most 80%)

export function rollWeather(rand = Math.random, previous = null) {
	const list = WEATHER_KEYS.filter((k) => k !== previous);
	let total = list.reduce((s, k) => s + WEATHER[k].weight, 0);
	let pick = rand() * total;
	for (const k of list) { pick -= WEATHER[k].weight; if (pick < 0) return k; }
	return list[0];
}
export const weatherRounds = (rand = Math.random) => WEATHER_ROUNDS[0] + Math.floor(rand() * (WEATHER_ROUNDS[1] - WEATHER_ROUNDS[0] + 1));

// g: { key, ranged, flying, speed, cls }
const fast = (g) => !g.ranged && (g.speed ?? 0) >= 8;
const vampiric = (g) => g.cls === "vampirical";

// How hard a group hits in this weather (1 = as normal)
export function weatherDeal(kind, g) {
	switch (kind) {
		case "blueSky": return g.flying ? 0.9 : g.ranged ? 1.1 : 1;
		case "fog": return g.flying ? 1.15 : g.ranged ? 0.85 : 1;
		case "rain": return (fast(g) ? 0.85 : 1) * (g.key === "bloodDragon" ? 0.85 : 1);
		case "storm": return g.ranged || g.flying ? 0.85 : 1;
		case "darkNight": return (g.key === "nightwalker" ? 1.2 : 1) * (g.ranged ? 0.9 : 1);
		case "cursedSun": return vampiric(g) ? 0.82 : 1;
		case "bloodMoon": return vampiric(g) ? 1.2 : 1;
		default: return 1;
	}
}
// How much damage a group takes in this weather
export function weatherTaken(kind, g) {
	switch (kind) {
		case "fog": return g.flying ? 0.9 : 1;
		case "darkNight": return g.key === "nightwalker" ? 0.9 : 1;
		case "cursedSun": return vampiric(g) ? 1.1 : 1;
		default: return 1;
	}
}
export const rages = (kind, g) => kind === "bloodMoon" && RAGE_UNITS.has(g.key);
