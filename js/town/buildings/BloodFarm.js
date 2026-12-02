import Defence from "./Defence.js";
import { outputMultiplier } from "../BuildingUpgrades.js";
import formatNumber from "../../formatNumber.js";

const small = (value) => (value < 10 ? String(Math.round(value * 10) / 10) : formatNumber(Math.round(value)));

// What a blood farm can keep. blood and flesh are what ONE farm makes every SECOND; the bigger the animal,
// the more it gives. price: what the animals cost (human food). Change the numbers here to balance it.
export const ANIMALS = {
	rat:  { name: "Rats",  blood: 0.2, flesh: 0.1, price: { humanFood: 100 } },
	goat: { name: "Goats", blood: 1,   flesh: 0.6, price: { humanFood: 1500 } },
	cow:  { name: "Cows",  blood: 4,   flesh: 2.4, price: { humanFood: 12000 } },
	bear: { name: "Bears", blood: 14,  flesh: 8,   price: { humanFood: 80000 } },
};
export const DEFAULT_ANIMAL = "rat";
export const ROUND_SECONDS = 10;

// What a farm with this animal at this upgrade level makes per second: { blood, flesh }
export function farmOutput(animal, level = 0){
	const a = ANIMALS[animal] || ANIMALS[DEFAULT_ANIMAL];
	const multiplier = outputMultiplier(level);
	return { blood: a.blood * multiplier, flesh: a.flesh * multiplier };
}

// A blood farm: a pen of animals that makes blood and flesh all the time.
// (Blood no longer comes from the vampires alone: this is where blood and flesh are produced.)
export default class BloodFarm extends Defence{
	constructor(name, description, imgsrc, cost, workersRequired, tileType){
		super(name, description, imgsrc, cost, workersRequired, tileType);
	}

	// animals: the animal of each working farm and its level: [{ animal, level }]. Runs once per round.
	updateTen(inv, document, updatebox, farms = []){
		let blood = 0, flesh = 0;
		for (const farm of farms){
			const out = farmOutput(farm.animal, farm.level);
			blood += out.blood * ROUND_SECONDS;
			flesh += out.flesh * ROUND_SECONDS;
		}
		if (blood > 0) inv.addBlood(blood);
		if (flesh > 0) inv.addFlesh(flesh);
		if (blood > 0 || flesh > 0){
			updatebox.townUpdatesAdd((farms.length === 1 ? "Your blood farm" : "Your " + farms.length + " blood farms") + " made " + small(blood) + " blood and " + small(flesh) + " flesh.", document);
		}
	}
}
