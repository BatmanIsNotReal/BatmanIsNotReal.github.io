// The units of the army: pure data, no page and no saved state (so it can be tested on its own).
// Every number here is a first guess, meant to be tuned while playing.
//
//   class      mage / monstrous / vampirical / demonic. It decides what the unit eats:
//              mages and monstrous units eat flesh, vampirical ones blood, demonic ones both.
//   hp, attack  how tough and how hard hitting.
//   speed      1 (very slow) to 10 (very fast). Ranged units that do not fly have no speed.
//   ranged     true: fights from a distance.   flying: cannot be hit by melee units while it is in the air.
//   power      what the unit is worth in the war (js/raids/). The same scale as before.
//   slots      how much room it takes in the crypts (big monsters take more).
//   cost       what it costs once: blood, flesh, iron, bronze, gold.

export const CLASSES = {
	mage: { name: "Mages", eats: ["flesh"], text: "consume flesh" },
	monstrous: { name: "Monstrous", eats: ["flesh"], text: "consume flesh" },
	vampirical: { name: "Vampirical", eats: ["blood"], text: "consume blood" },
	demonic: { name: "Demonic", eats: ["blood", "flesh"], text: "consume both" },
};

export const UPKEEP_PER_POWER = 0.01;   // resources per second that one unit eats, per point of power (big units eat a little less: power ^ 0.85)
export const INFLUENCE_PER_POWER = 0.06; // influence per round that one unit gives, per point of power
export const ROUND_SECONDS = 10;

// What a unit is worth in the war (and for upkeep and influence). Fighting strength grows with the SQUARE ROOT of
// hp x attack (two armies of the same kind fight like their counts, one big unit is worth many small ones),
// so that is what power follows. Ranged, flying and fast units get a bonus.
export function powerOf(stats) {
	const bonus = (stats.ranged ? 1.2 : 1) * (stats.flying ? 1.3 : 1) * ((stats.speed ?? 0) >= 8 ? 1.1 : 1);
	return Math.max(1, Math.round(0.25 * Math.sqrt(stats.hp * stats.attack) * bonus));
}

// `power` is only given for the support mages (their worth is in what they do for the others)
const unit = (key, name, cls, role, stats, power, cost, text, slots = 1) => ({
	key, name, class: cls, role, ...stats, power: power ?? powerOf(stats), cost: { blood: 0, flesh: 0, iron: 0, bronze: 0, gold: 0, ...cost }, text, slots,
	ranged: Boolean(stats.ranged), flying: Boolean(stats.flying), speed: stats.speed ?? null, support: stats.role || null,
});

export const UNITS = [
	// Mages
	unit("sorcerer", "Sorcerer", "mage", "ranged magic", { hp: 100, attack: 70, ranged: true }, null, { flesh: 300 }, "The average mage: ranged magic attacks, medium health and attack."),
	unit("conjurer", "Conjurer", "mage", "summoner", { hp: 50, attack: 20, ranged: true, role: "summoner" }, 22, { flesh: 280 }, "Calls draugrs, both melee and archers, to fight for him. Low health and attack."),
	unit("shaman", "Shaman", "mage", "healer", { hp: 80, attack: 10, ranged: true, role: "healer" }, 20, { flesh: 260 }, "Stays in the middle of the fight and heals the units around him. Low attack, medium health."),
	// Monstrous
	unit("bloodhound", "Bloodhound", "monstrous", "fast melee", { hp: 42, attack: 20, speed: 9 }, null, { flesh: 80 }, "Fast and fragile. Good against ranged units in big numbers."),
	unit("draugr", "Draugr", "monstrous", "melee", { hp: 96, attack: 24, speed: 5 }, null, { flesh: 150 }, "Undead melee fighter: medium health, attack and speed."),
	unit("draugrArcher", "Draugr archer", "monstrous", "ranged", { hp: 66, attack: 33, ranged: true }, null, { flesh: 180 }, "The undead archer: medium health and attack, shoots from a distance."),
	unit("hugeBat", "Huge bat", "monstrous", "flyer", { hp: 24, attack: 16, speed: 10, flying: true }, null, { flesh: 70 }, "Very fast and fragile. Cannot be hit by melee units while it is in the air. Best in high numbers."),
	unit("werewolf", "Werewolf", "monstrous", "fast bruiser", { hp: 1000, attack: 640, speed: 9 }, null, { flesh: 3000, iron: 40, bronze: 10 }, "Fast, tough and hits hard. Exceptional in numbers, but expensive.", 2),
	unit("nightwalker", "Nightwalker", "monstrous", "colossus", { hp: 12000, attack: 3000, speed: 1 }, null, { flesh: 20000, bronze: 50, gold: 25 }, "A huge undead monster powered by blood magic. Exceptional health and attack, but very slow and very expensive.", 5),
	unit("hugeTroll", "Huge troll", "monstrous", "siege", { hp: 2500, attack: 900, ranged: true, role: "siege" }, null, { flesh: 25000, iron: 300, bronze: 100, gold: 40 }, "A siege monster that hurls boulders from far behind the lines. Fast units cannot reach it, and it smashes walls and defenders four times as hard, so storming camps and strongholds costs far fewer lives. Very expensive.", 6),
	// Vampirical
	unit("commonVampire", "Common vampire", "vampirical", "melee", { hp: 48, attack: 12, speed: 5 }, null, { blood: 60 }, "The average vampire: low health and attack, medium speed."),
	unit("elderVampire", "Elder vampire", "vampirical", "melee", { hp: 280, attack: 280, speed: 5 }, null, { blood: 900, iron: 25, bronze: 5 }, "A vampire of age and experience: medium health, attack and speed."),
	unit("manananggal", "Manananggal", "vampirical", "flyer", { hp: 90, attack: 140, speed: 8, flying: true }, null, { blood: 500, iron: 10 }, "A winged vampire. Low health, medium attack, high speed. Cannot be hit by melee units while it is in the air."),
	// Demonic
	unit("imp", "Imp", "demonic", "melee", { hp: 24, attack: 6, speed: 5 }, null, { blood: 40, flesh: 20 }, "A small creature from the underworld: low health and attack, medium speed. Good in huge numbers."),
	unit("demon", "Demon", "demonic", "melee", { hp: 1500, attack: 2670, speed: 3 }, null, { blood: 5000, flesh: 5000, iron: 100, gold: 10 }, "A big evil creature: medium health, high attack, slow.", 3),
	unit("bloodDragon", "Blood dragon", "demonic", "ranged flyer", { hp: 400, attack: 660, speed: 3, ranged: true, flying: true }, null, { blood: 2500, flesh: 2500, gold: 5 }, "A medium sized dragon with a ranged attack: low health, medium attack, slow. The only airborne unit that avoids melee completely.", 3),
	unit("jormungandr", "Jormungandr", "demonic", "colossus", { hp: 40000, attack: 10000, speed: 2 }, null, { blood: 40000, flesh: 40000, gold: 100 }, "A huge serpent of chaos and destruction. The strongest unit: very high health and damage, slow.", 8),
];

export const UNIT_BY_KEY = Object.fromEntries(UNITS.map((u) => [u.key, u]));

// What one unit eats per second: { blood, flesh } (demonic units eat half of each)
export function upkeepOf(u) {
	const eats = CLASSES[u.class].eats;
	const each = Math.max(0.02, Math.pow(u.power, 0.85) * UPKEEP_PER_POWER) / eats.length;
	return { blood: eats.includes("blood") ? each : 0, flesh: eats.includes("flesh") ? each : 0 };
}

// What one unit gives every round, in influence
export const influenceOf = (u) => Math.max(0.1, Math.round(u.power * INFLUENCE_PER_POWER * 100) / 100);

// The old war used this table: power per unit
export const UNIT_POWER = Object.fromEntries(UNITS.map((u) => [u.key, u.power]));

// The crypts: where the army lives. Without room you cannot train units.
export const CRYPT_SLOTS = 20;            // room of a new crypt
export const CRYPT_SLOTS_PER_LEVEL = 10;  // extra room per upgrade level
export const cryptRoom = (level) => CRYPT_SLOTS + CRYPT_SLOTS_PER_LEVEL * level;

// What a unit gives when it is sacrificed in a blood extractor: SACRIFICE_PER_POWER per point of power,
// in what the unit eats (a vampire gives blood, a mage flesh, a demon half of each).
export const SACRIFICE_PER_POWER = 6;
export function sacrificeOf(u) {
	const eats = CLASSES[u.class].eats;
	const each = (u.power * SACRIFICE_PER_POWER) / eats.length;
	return { blood: eats.includes("blood") ? each : 0, flesh: eats.includes("flesh") ? each : 0 };
}
