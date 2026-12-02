// The old vampires (which made blood) were replaced by the army units. Players who still have them get
// every resource they ever spent on them back, once, when the game loads.
const OLD = {
	mosquito: [10], vampireRat: [20], vampireBat: [30], bloodHound: [100], vampireSlave: [400], nightWalker: [1000],
	badabook: [3000], draugr: [10000, { iron: 200, bronze: 50 }], strigoi: [30000, { iron: 600, bronze: 150 }],
	vampireMaster: [1000000, { iron: 5000, bronze: 1000, gold: 140 }], vampireElder: [5000000, { iron: 20000, bronze: 4000, gold: 560 }],
	bloodDemon: [25000000, { iron: 75000, bronze: 16000, gold: 2200 }], bloodLeviathan: [125000000, { iron: 300000, bronze: 64000, gold: 9000 }],
};
const GROWTH = 1.10; // every vampire made the next one of its kind 10% dearer

const price = (base, owned) => Math.ceil(Number((base * Math.pow(GROWTH, owned)).toFixed(6)));

// savegame: the saved object. Returns { blood, iron, bronze, gold } and how many old vampires there were.
export function legacyRefund(savegame) {
	const refund = { blood: 0, iron: 0, bronze: 0, gold: 0 };
	let count = 0;
	for (const [key, [blood, extra = {}]] of Object.entries(OLD)) {
		let n = Number(savegame[key + "Ammount"]);
		if (key === "vampireMaster" && savegame.vampireMasterAmmount === undefined) n = Number(savegame.overloardAmmount);
		if (!Number.isFinite(n) || n < 1) continue;
		n = Math.floor(n);
		count += n;
		for (let i = 0; i < n; i++) {
			refund.blood += price(blood, i);
			for (const kind of ["iron", "bronze", "gold"]) if (extra[kind]) refund[kind] += price(extra[kind], i);
		}
	}
	return { refund, count };
}
