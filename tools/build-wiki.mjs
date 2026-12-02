// Builds the wiki (wiki/*.html) from the game's own data files, so the numbers cannot drift from the game.
// Run from the game folder:   node tools/build-wiki.mjs
// Hand-written pages are in tools/wiki-pages.mjs.
globalThis.Audio = class {};
import { Wiki } from "./wiki-lib.mjs";
import { UNITS, CLASSES, upkeepOf, influenceOf, sacrificeOf, cryptRoom } from "../js/army/units.mjs";
import * as R from "../js/rules.mjs";
import { FURNITURE_TYPES, BACKGROUNDS } from "../js/tavern/layout.mjs";
import { HELMETS } from "../js/profile/Avatar.js";
import { ANIMALS } from "../js/town/buildings/BloodFarm.js";
import { handWritten } from "./wiki-pages.mjs";

const wiki = new Wiki();
const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString("en-US");
const small = (v) => (v < 10 ? String(Math.round(v * 100) / 100) : fmt(Math.round(v)));
const fileOf = (s) => s.replace(/[^A-Za-z0-9]+/g, "_");
const cost = (c) => Object.entries(c).filter(([, v]) => v > 0).map(([k, v]) => fmt(v) + " " + k).join(", ");
const ctx = { wiki, fmt, small, fileOf, cost, UNITS, CLASSES, upkeepOf, influenceOf, sacrificeOf, cryptRoom, R, FURNITURE_TYPES, BACKGROUNDS, ANIMALS };

// ---------- the pages written by hand (buildings, mechanics, war) ----------
handWritten(ctx);

// ---------- units ----------
const classPage = { mage: "Mages", monstrous: "Monstrous units", vampirical: "Vampirical units", demonic: "Demonic units" };
for (const u of UNITS) {
	const eats = upkeepOf(u), give = sacrificeOf(u);
	const eatText = Object.entries(eats).filter(([, v]) => v > 0).map(([k, v]) => small(v) + " " + k).join(" + ");
	const give2 = Object.entries(give).filter(([, v]) => v > 0).map(([k, v]) => small(v) + " " + k).join(" + ");
	const notes = [];
	if (u.flying) notes.push("While it is in the air it **cannot be hit by melee units**. Only [[Battles|ranged units]] can reach it.");
	if (u.ranged) notes.push("It attacks from a distance and picks the most dangerous enemy group.");
	else if ((u.speed ?? 0) >= 8) notes.push("It is fast: in a fight it slips past the enemy front line and goes for the enemy ranged units first.");
	else notes.push("It is a melee unit: in a fight it goes for the enemy front line first.");
	if (u.support === "healer") notes.push("In battle it heals the most wounded group of your army, about 1% of that group's full health per second per Shaman.");
	if (u.support === "summoner") notes.push("In battle it calls [[Draugr]] and [[Draugr archer]] to fight for you every 4 seconds, up to 4 per Conjurer. They disappear after the fight.");
	wiki.add({
		title: u.name, category: "Units",
		infobox: [["Class", `[[${classPage[u.class]}]]`], ["Health", fmt(u.hp)], ["Attack", fmt(u.attack)], ["Type", (u.ranged ? "Ranged" : "Melee") + (u.flying ? ", flying" : "")], ["Speed", u.speed ?? "none (ranged)"], ["Power", fmt(u.power)], ["Crypt places", u.slots], ["Training cost", cost(u.cost)], ["Eats per second", eatText], ["Influence per round", small(influenceOf(u))], ["Sacrifice gives", give2]],
		intro: u.text,
		body: `## In the army\n${notes.join(" ")}\n\nA ${u.name} takes ${u.slots} ${u.slots === 1 ? "place" : "places"} in your [[Crypt]]. It eats ${eatText} every second, so a [[Blood farm]] or [[Blood extractor]] has to keep the stocks up; a starving unit fights at half strength. It gives ${small(influenceOf(u))} [[Influence]] every round, even while you are away.\n\n## Power\nPower is what the unit is worth in [[Battles]]. It is about a quarter of the square root of health times attack, with a bonus of 20% for ranged units, 30% for flying units and 10% for fast ones.\n\n## Sacrifice\nIn a [[Blood extractor]] a ${u.name} can be sacrificed for ${give2}.`,
	});
}
for (const [key, title] of Object.entries(classPage)) {
	const c = CLASSES[key];
	wiki.add({
		title, category: "Unit classes", listing: false,
		intro: `${title} ${c.text}. ${key === "demonic" ? "Half their food is blood and half is flesh." : ""}`,
		body: `## Units\n${UNITS.filter((u) => u.class === key).map((u) => `- [[${u.name}]]: ${u.text}`).join("\n")}\n\nSee [[Units]] for all units and [[Army]] for how they are trained.`,
	});
}

// ---------- dungeons and monsters ----------
const lootKinds = [["hair", R.HAIR_NAMES], ["robe", R.ROBE_NAMES]];
for (const d of R.DUNGEONS) {
	const monsters = R.monstersOf(d.id);
	const drops = d.pvp ? "" : `## Drops\nEvery kill rolls separately for each kind of loot (see [[Loot]]).\n\n| Kind | Item |\n| --- | --- |\n| Helmet | [[${R.HELMET_NAMES[d.id]}]] |\n| Hair | [[${R.HAIR_NAMES[d.id]}]] |\n| Robe | [[${R.ROBE_NAMES[d.id]}]] |\n| Shirts | ${R.SHIRT_NAMES.map((n, i) => (i && R.LOOT_TIERS.shirt[i] <= d.id ? `[[${n}]]` : null)).filter(Boolean).join(", ")} |\n| Armour | ${R.ARMOR_NAMES.map((n, i) => (i && R.LOOT_TIERS.armor[i] <= d.id ? `[[${n}]]` : null)).filter(Boolean).join(", ")} |\n| Weapons | ${R.WEAPON_NAMES.map((n, i) => (i && R.LOOT_TIERS.weapon[i] <= d.id ? `[[${n}]]` : null)).filter(Boolean).join(", ")} |\n\nShirts, armour and weapons are picked at random from the ones that can drop in this dungeon or a shallower one.`;
	wiki.add({
		title: d.name, category: "Dungeons", noAuto: false,
		infobox: [["Player level", d.pvp ? `${d.min} and up` : `${d.min} to ${d.max}`], ["Kind", d.pvp ? "Player versus player" : "Monsters"], d.pvp ? null : ["Monsters", monsters.map((m) => `[[${m.name}]]`).join(", ")]],
		intro: d.pvp ? "The Abyss is a player-versus-player level of the [[Underground]]. There are no monsters: the other players are the targets." : `${d.name} is dungeon ${d.id} of the [[Underground]], meant for players of level ${d.min} to ${d.max}.`,
		body: d.pvp ? "A player who is killed loses 2% of their wood, iron, bronze and gold. Nothing drops here, because there are no monsters.\n\nSee [[Attributes]] for what makes a player strong." : `## Monsters\n| Monster | Health | Damage | Speed | Reward per kill |\n| --- | --- | --- | --- | --- |\n${monsters.map((m) => `| [[${m.name}]] | ${fmt(m.hp)} | ${m.damage} | ${m.speed} | ${cost({ wood: m.reward.wood, iron: m.reward.iron, bronze: m.reward.bronze, gold: m.reward.gold })}, ${fmt(m.reward.xp)} influence |`).join("\n")}\n\nA dungeon holds 7 to 10 monsters, and every further monster is a bit tougher than the first.\n\n${drops}`,
	});
	for (const m of monsters) {
		wiki.add({
			title: m.name, category: "Monsters", image: `img/monster_${fileOf(m.name)}.png`, thumb: `img/monster_${fileOf(m.name)}.png`,
			infobox: [["Dungeon", `[[${d.name}]]`], ["Health", fmt(m.hp)], ["Damage", m.damage], ["Speed", m.speed], ["Wood", m.reward.wood], ["Iron", m.reward.iron], m.reward.bronze ? ["Bronze", m.reward.bronze] : null, m.reward.gold ? ["Gold", m.reward.gold] : null, ["Influence", fmt(m.reward.xp)]],
			intro: `The ${m.name} lives in [[${d.name}]] in the [[Underground]].`,
			body: `## Fighting it\nYou fight it with the [[Attributes|claw and fire]] of your character. It has ${fmt(m.hp)} health, hits for ${m.damage} damage (less with high Defence) and moves at speed ${m.speed}.\n\n## Rewards\nEvery kill pays ${cost({ wood: m.reward.wood, iron: m.reward.iron, bronze: m.reward.bronze, gold: m.reward.gold })} and ${fmt(m.reward.xp)} [[Influence]]. It can also drop [[Loot]]: [[${R.HELMET_NAMES[d.id]}]] (1 in 800), and [[${R.HAIR_NAMES[d.id]}]] or [[${R.ROBE_NAMES[d.id]}]] (1 in 600 each).`,
		});
	}
}

// ---------- loot ----------
const lootPages = [
	["Hair", "hair", R.HAIR_NAMES, "Hair", (i) => i, "Hair style", R.LOOT_CHANCE],
	["Robes", "robes", R.ROBE_NAMES, "Robe", (i) => i, "Clothes (robe)", R.LOOT_CHANCE],
	["Shirts", "shirts", R.SHIRT_NAMES, "Shirt", (i) => R.LOOT_TIERS.shirt[i], "Clothes (shirt)", R.LOOT_CHANCE],
	["Armour", "armour", R.ARMOR_NAMES, "Armour", (i) => R.LOOT_TIERS.armor[i], "Clothes (armour)", R.LOOT_CHANCE],
	["Weapons", "weapons", R.WEAPON_NAMES, "Weapon", (i) => R.LOOT_TIERS.weapon[i], "Weapon", R.LOOT_CHANCE],
];
for (const [cat, folder, names, kind, tier, slot, chance] of lootPages) {
	names.forEach((name, i) => {
		if (!i) return;
		const first = tier(i), fixed = cat === "Hair" || cat === "Robes";
		const dungeon = R.DUNGEONS[first - 1];
		wiki.add({
			title: name, category: cat, image: `img/${folder}_${fileOf(name)}.png`, thumb: `img/${folder}_${fileOf(name)}.png`,
			infobox: [["Kind", `[[${cat}]]`], ["Slot", slot], [fixed ? "Drops in" : "First drops in", `[[${dungeon.name}]]`], ["Chance", "1 in " + Math.round(1 / chance) + " per kill"]],
			intro: `${name} is ${/^[aeiou]/i.test(name) ? "an" : "a"} ${kind.toLowerCase()} you can find in the [[Underground]] and wear on your character.`,
			body: `## How to get it\n${fixed ? `It drops from monsters in [[${dungeon.name}]] only.` : `It can drop from monsters in [[${dungeon.name}]] and every deeper dungeon.`} Every monster kill has a 1 in ${Math.round(1 / chance)} chance of dropping an item of this kind. Items are yours for good.\n\n## Wearing it\nOpen *My character* and pick it in the ${slot.toLowerCase()} row. It also shows on your [[Player pages|player page]].`,
		});
	});
}
for (let i = 1; i < R.HELMET_NAMES.length; i++) {
	const name = R.HELMET_NAMES[i], d = R.DUNGEONS[i - 1];
	wiki.add({
		title: name, category: "Helmets", image: `img/helmets_${fileOf(name)}.png`, thumb: `img/helmets_${fileOf(name)}.png`,
		infobox: [["Kind", "[[Helmets]]"], ["Drops in", `[[${d.name}]]`], ["Chance", "1 in " + Math.round(1 / R.HELMET_CHANCE) + " per kill"]],
		intro: `${name} is a helmet from [[${d.name}]].`,
		body: `## How to get it\nIt drops from monsters in [[${d.name}]] only, with a 1 in ${Math.round(1 / R.HELMET_CHANCE)} chance per kill.\n\n## Wearing it\nPick it in the helmet row of *My character*. Helmets show on your [[Player pages|player page]] portrait and in the [[Underground]].`,
	});
}

// ---------- furniture and backgrounds ----------
const kindTitle = { chair: "Chairs", table: "Tables", fireplace: "Fireplaces", sofa: "Sofas", rare: "Rare furniture" };
for (const t of FURNITURE_TYPES) {
	wiki.add({
		title: t.name, category: kindTitle[t.kind], image: `img/${t.id}.png`, thumb: `img/${t.id}.png`,
		infobox: [["Kind", `[[${kindTitle[t.kind]}]]`], t.price ? ["Trader price", fmt(t.price) + " gold"] : null, ["Found", t.kind === "rare" ? "From the [[Travelling trader]]" : "Dropped by destroyed enemy outposts"]],
		intro: `${t.name} is a piece of furniture for your [[Mansion]].`,
		body: `## Getting it\n${t.kind === "rare" ? `Rare pieces are not dropped by outposts. The [[Travelling trader]] offers them for ${fmt(t.price)} gold, and players can trade them.` : "Common furniture is dropped when you destroy an enemy [[Outposts|outpost]]."}\n\n## Using it\nInside your [[Mansion]], right-click yourself to open your inventory and drop it. A mansion holds up to 80 pieces. Right-click a placed piece to pick it up again.`,
	});
}
for (const b of [{ id: "default", name: "Plain hall", price: 0 }, ...BACKGROUNDS]) {
	wiki.add({
		title: b.name, category: "Backgrounds", image: `img/bg_${b.id}.png`, thumb: `img/bg_${b.id}.png`, pixel: false,
		infobox: [["Kind", "[[Backgrounds]]"], ["Trader price", b.price ? fmt(b.price) + " gold" : "free (the default)"]],
		intro: `${b.name} is a ${b.price ? "background" : "background, the default"} for the walls and floor of your [[Mansion]].`,
		body: `## Getting it\n${b.price ? `The [[Travelling trader]] sells it for ${fmt(b.price)} gold, and players can trade it.` : "Every mansion starts with it."}\n\n## Using it\nThe owner picks the background in the inventory menu (right-click yourself inside the mansion).`,
	});
}

const missing = wiki.render(new URL("../wiki", import.meta.url).pathname, { nav: ctx.nav });
console.log("pages:", wiki.pages.size);
if (missing.length) { console.log("MISSING LINKS:\n" + [...new Set(missing)].join("\n")); process.exitCode = 1; }
const noPage = [...wiki.categories.keys()].filter((c) => !wiki.has(c));
if (noPage.length) { console.log("categories without a page:", noPage); process.exitCode = 1; }
