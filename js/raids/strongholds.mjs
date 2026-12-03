// The faction strongholds: every faction has a home that you march into, stage by stage.
// Pure numbers, no page. Clearing stages pays well and weakens that faction's raids.
import { FACTIONS, STRENGTH_FLOOR_LEVEL, baseStrength, loot } from "./rules.mjs";

export const UNLOCK_LEVEL = STRENGTH_FLOOR_LEVEL + 1;
export const STAGE_MULT = [1.3, 1.9, 2.8, 4, 6];       // strength of each stage compared with a normal outpost of that level
export const CLEAR_GROWTH = 0.25;                       // every full clear makes the next round of the stronghold this much stronger
export const RAID_WEAKEN = 0.92;                        // each cleared stage cuts the strength of that faction's outposts by 8%
export const FINAL_DELAY_ROUNDS = 30;                   // a cleared stronghold also delays that faction's next raids by 5 minutes

export const STAGES = {
	bandits: ["The ambush camp on the Ashen Road", "The palisade", "The stolen goods warehouse", "The barracks", "The Warlord's keep"],
	nest: ["The bone-strewn tunnels", "The spitting pits", "The brood chamber", "The brute den", "The Gnarlmaw itself"],
	clan: ["The moonlit gatehouse", "The shadow garden", "The blood library", "The elder crypt", "The throne of the Pale Moon"],
};

// { stage: next stage to fight (0..4), clears: full clears so far }
export const freshStronghold = () => ({ stage: 0, clears: 0 });

export function stageStrength(faction, stage, clears, level) {
	const f = FACTIONS[faction];
	return baseStrength(Math.max(level, STRENGTH_FLOOR_LEVEL)) * f.mult * STAGE_MULT[stage] * (1 + CLEAR_GROWTH * clears);
}

// What a won stage gives: the usual loot (a bit less), plus blood and flesh. The last stage pays double.
export function stageLoot(strength, stage, level = STRENGTH_FLOOR_LEVEL) {
	const last = stage === STAGE_MULT.length - 1;
	const m = (last ? 1.2 : 0.6);
	const base = loot(strength, level);
	const out = {};
	for (const k of Object.keys(base)) out[k] = Math.round(base[k] * m);
	out.blood = Math.round(strength * (last ? 8 : 4));
	out.flesh = Math.round(strength * (last ? 6 : 3));
	return out;
}
