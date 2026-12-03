import * as Building from './Building.js';
import Farm from './buildings/Farm.js';
import Grass from './terrain/Grass.js';
import Hut from './buildings/Hut.js';
import Mine from './buildings/Mine.js';
import Rock from './terrain/Rock.js';
import Water from './terrain/Water.js';
import Forest from './terrain/Forest.js';
import LumberMill from './buildings/LumberMill.js';
import BloodTemple from './buildings/BloodTemple.js';
import Defence from './buildings/Defence.js';
import FishingPier from './buildings/FishingPier.js';
import Tenement from './buildings/Tenement.js';
import Crypt from './buildings/Crypt.js';
import BloodExtractor, { YIELD, bodiesPerRound } from './buildings/BloodExtractor.js';
import { cryptRoom } from '../army/units.mjs';
import BloodFarm, { ANIMALS, DEFAULT_ANIMAL, farmOutput } from './buildings/BloodFarm.js';
import { analyseTrade, ROAD_TYPES } from '../trade/routes.mjs';
import { UPGRADABLE, MAX_LEVEL, ROOM_PER_LEVEL, outputMultiplier, costFor, effectText } from './BuildingUpgrades.js';

// Tile types of the defences, and what they are called in this.Buildings
const DEFENCE_KEYS = { 10: "WatchTower", 11: "GuardOutpost", 12: "Fort", 27: "PatrolCamp", 28: "CaravanOutpost" };

// Roads on different ground: what each is built on (tile type) and what is left when it is taken up
const PIER_MIN_WATER = 40; // a lake has to be at least this big (tiles) for a fishing pier
const ROAD_BASE = { Road: 0, Bridge: 2, MountainRoad: 3, ForestRoad: 6 };
const ROAD_KEY_FOR_GROUND = { 0: "Road", 2: "Bridge", 3: "MountainRoad", 6: "ForestRoad" };
const GROUND_UNDER_ROAD = { 17: 0, 19: 2, 20: 3, 21: 6 };

// Upkeep: every UPKEEP_ROUNDS rounds each building needs this much (more at higher levels). What cannot be paid for
// falls into disrepair and does nothing until the next payment goes through.
export const UPKEEP_ROUNDS = 6;
const UPKEEP = {
    1: { wood: 2 }, 4: { wood: 3 }, 5: { wood: 3 }, 7: { wood: 3 }, 8: { stone: 5 },
    10: { wood: 3 }, 11: { wood: 5 }, 12: { stone: 6 }, 15: { wood: 5 }, 16: { wood: 8 }, 18: { wood: 6 },
    22: { wood: 4 }, 23: { stone: 6 }, 24: { wood: 8 }, 25: { wood: 10 }, 26: { wood: 10 }, 27: { wood: 2 }, 28: { wood: 8, humanFood: 6 },
    17: { stone: 1 }, 19: { stone: 1, wood: 2 }, 20: { stone: 1 }, 21: { stone: 1 },
};
const UPKEEP_LEVEL_FACTOR = 0.2;

const DEMOLISH_REFUND = 0.7; // share of the building price you get back

export default class Town{
    constructor(townSize, xpRates){
        this.townSize = townSize;
        this.xpRates = xpRates;
        this.mapWidth = 80;
        this.mapHeight = 40;
        this.tileSize = 64; // width and height of one map tile, in pixels
        this.tiles = {
        }
        this.routeBlocks = {}; // direction -> rounds left that highwaymen keep a trade route shut (set by the war)
        this.neglected = new Set(); // tile ids of buildings in disrepair (unpaid upkeep)
        this.extractor = { idle: false, captives: false }; // what the blood extractors drain (chosen in their menu)
        this.farmAnimals = {}; // blood farms: tile id -> animal (no entry = rats)
        this.tileLevels = {}; // upgrade level of the buildings: tile id -> 1..10 (no entry = level 0)
        this.Buildings ={
            Grass: new Grass("grass", "a patch of grass", 0, '../../../src/grass.png'),
            Water: new Water("water", "a patch of water", 0, '../../../src/water.png'),
            Rock: new Rock("Rock", "a patch of rock", 0, '../../../src/rock.png'),
            Cave: new Rock("Cave", "an entrance to the underground", 0, '../../../src/cave.png'),
            WatchTower: new Defence("Watch tower", "warns you before a raid arrives", '../../../src/watchtower.png', { wood: 300, iron: 100, bronze: 0, gold: 0 }, 3, 10),
            GuardOutpost: new Defence("Guard outpost", "turns raids back and weakens raiders", '../../../src/guardoutpost.png', { wood: 1000, iron: 400, bronze: 100, gold: 0 }, 10, 11),
            PatrolCamp: new Defence("Patrol camp", "patrols the land: turns a few raids back and weakens raiders slightly", '../../../src/patrolcamp.png', { wood: 250, iron: 60, bronze: 0, gold: 0 }, 2, 27),
            CaravanOutpost: new Defence("Caravan outpost", "a rest place for caravans on a trade route: more gold", '../../../src/caravan.png', { wood: 2500, iron: 800, bronze: 150, gold: 25 }, 8, 28),
            Fort: new Defence("Fort", "a garrison that protects the buildings around it", '../../../src/fort.png', { wood: 5000, iron: 3000, bronze: 1000, gold: 150 }, 40, 12),
            Tavern: new Defence("Tavern", "a place where every player can meet", '../../../src/tavern.png', { wood: 3000, iron: 1500, bronze: 300, gold: 50 }, 0, 15),
            Mansion: new Defence("Mansion", "your private house, open to visitors", '../../../src/mansion.png', { wood: 20000, iron: 10000, bronze: 3000, gold: 300 }, 0, 16),
            Road: new Defence("Road", "a paved road for trade routes", '../../../src/road.png', { stone: 12, gold: 3 }, 0, 17),
            Bridge: new Defence("Bridge", "a road across water", '../../../src/bridge.png', { stone: 15, wood: 20, gold: 5 }, 0, 19),
            MountainRoad: new Defence("Mountain road", "a road cut through the rock", '../../../src/mountainroad.png', { stone: 25, iron: 10, gold: 6 }, 0, 20),
            ForestRoad: new Defence("Forest road", "a road cleared through the forest", '../../../src/forestroad.png', { stone: 12, gold: 3 }, 0, 21),
            FishingPier: new FishingPier("Fishing pier", "a pier on a big lake that lands fish for human food", '../../../src/fishingpier.png', { wood: 900, iron: 150, bronze: 30, gold: 5 }, 4, 22),
            Bazaar: new Defence("Bazaar", "a market that trades along your roads to the edges of the map", '../../../src/bazaar.png', { wood: 4000, iron: 2000, bronze: 400, gold: 60, stone: 200 }, 0, 18),
            EnemyOutpost: new Rock("Enemy outpost", "a raiding outpost", 0, '../../../src/enemyoutpost.png'),
            Held: new Rock("Held by the enemy", "a building taken by raiders", 0, '../../../src/heldtile.png'),
            Forest: new Forest("Forest", "a forest", 0, '../../../src/forest.png'),
            BloodFarm: new BloodFarm("Blood farm", "a pen of animals that makes blood and flesh", '../../../src/bloodfarm.png', { wood: 1500, iron: 200, bronze: 50, gold: 5 }, 5, 24),
            BloodExtractor: new BloodExtractor("Blood extractor", "drains idle familiars, captives and sacrificed units into blood and flesh", '../../../src/bloodextractor.png', { wood: 800, iron: 150, bronze: 30, gold: 3 }, 3, 26),
            Crypt: new Crypt("Crypt", "where your army lives: units can only be trained with room in a crypt", '../../../src/crypt.png', { wood: 500, iron: 50, bronze: 0, gold: 0 }, 0, 25),
            Tenement: new Tenement("Tenement", "a stone block of flats with room for many familiars", 24, '../../../src/tenement.png', { wood: 600, stone: 400, iron: 60, gold: 5 }),
            Hut: new Hut("Hut", "a small hut", 4, '../../../src/smallHut.png', 100),
            Mine: new Mine("Mine", "a mine", 10, '../../../src/mine.png', 1000, 10),
            Farm: new Farm("Farm", "a farm for human food", 5, '../../../src/farm.png', 500, 5),
            LumberMill: new LumberMill("Lumber Mill", "a lumber mill for wood", 5, '../../../src/lumbermill.png', 600, 5),
            BloodTemple: new BloodTemple("Blood Temple", "A place of worship to thy master", 0, '../../../src/bloodtemple.png', {wood: 10000, iron: 15000, bronze: 5000, gold: 1000}, 40),
        }

        this.buildSound = new Audio('music/sounds/buildSound.mp3');
    }

    buyHut(inventory, familiar, document, id){
        if (inventory.items.wood >= this.Buildings.Hut.cost){
            if(this.tiles[id] < 1){
                familiar.addMaxLimit(this.Buildings.Hut.capacity);
                inventory.useWood(this.Buildings.Hut.cost);
                this.Buildings.Hut.ammount++;
                document.getElementById(id).src = String(this.Buildings.Hut.imgsrc);
                this.tiles[id] = 1;
                
            }else if(this.tiles[id] == 1){
                alert("There is already a hut on this land");
            }else if (this.tiles[id] == 2){
                alert("There is water here");
            }
            else if (this.tiles[id] == 3){
                alert("You cannot build a hut here");
            }
            else if (this.tiles[id] == 4){
                alert("There is already a mine here");
            }
            else if (this.tiles[id] == 5){
                alert("There is already a farm here");
            }
            else if (this.tiles[id] == 6){
                alert("There is a forest here");
            }
            else if (this.tiles[id] == 7){
                alert("There is already a lumber mill here");
            }
                else if (this.tiles[id] == 8){
                    alert("There is already a blood temple here");
                }
        }else{
            alert("You dont have enough wood!");
        }
    }

    buyMine(inventory, familiar, document, id){
        if (inventory.items.wood >= this.Buildings.Mine.cost){
            if (familiar.getNotWorking() >= this.Buildings.Mine.workersRequired){
                if(this.tiles[id] < 1){
                    alert("you need to build a mine in a mountain");
                }else if(this.tiles[id] == 1){
                    alert("There is already a hut on this land");
                }else if (this.tiles[id] == 2){
                    alert("There is water here");
                }
                else if (this.tiles[id] == 3){
                    this.Buildings.Mine.ammount++;
                    familiar.addMaxLimit(this.Buildings.Mine.capacity);
                    familiar.notWorking = familiar.notWorking - this.Buildings.Mine.workersRequired;
                    inventory.useWood(this.Buildings.Mine.cost);
                    document.getElementById(id).src = String(this.Buildings.Mine.imgsrc);
                    this.tiles[id] = 4;
                    
                }
                else if (this.tiles[id] == 4){
                    alert("There is already a mine here");
                }
                else if (this.tiles[id] == 5){
                    alert("There is already a farm here");
                }
                else if (this.tiles[id] == 6){
                    alert("There is a forest here");
                }
                else if (this.tiles[id] == 7){
                    alert("There is already a lumber mill here");
                }
                else if (this.tiles[id] == 8){
                    alert("There is already a blood temple here");
                }
            }else{
                alert("you dont have enough familiars.");
            }
        }else{
             alert("You dont have enough wood!");
        }
    }

    buyFarm(inventory, familiar, document, id){
        if (inventory.items.wood >= this.Buildings.Farm.cost){
            if (familiar.getNotWorking() >= this.Buildings.Farm.workersRequired){
                if(this.tiles[id] < 1){
                    this.Buildings.Farm.ammount++;
                    familiar.addMaxLimit(this.Buildings.Farm.capacity);
                    familiar.notWorking = familiar.notWorking - this.Buildings.Farm.workersRequired;
                    inventory.useWood(this.Buildings.Farm.cost);
                    document.getElementById(id).src = String(this.Buildings.Farm.imgsrc);
                    this.tiles[id] = 5;
                }else if(this.tiles[id] == 1){
                    alert("There is already a hut on this land");
                }else if (this.tiles[id] == 2){
                    alert("There is water here");
                }
                else if (this.tiles[id] == 3){
                    alert("There is rock here");
                }
                else if (this.tiles[id] == 4){
                    alert("There is already a mine here");
                }
                else if (this.tiles[id] == 5){
                    alert("there is already a farm here");
                }
                else if (this.tiles[id] == 6){
                    alert("There is a forest here");
                }
                else if (this.tiles[id] == 7){
                    alert("There is already a lumber mill here");
                }
                else if (this.tiles[id] == 8){
                    alert("There is already a blood temple here");
                }
            }
            else{
                alert("you dont have enough familiars.");
            }
        }else{
            alert("You dont have enough wood!");
        }
    }

    buyLumberMill(inventory, familiar, document, id){
        if (inventory.items.wood >= this.Buildings.LumberMill.cost){
            if (familiar.getNotWorking() >= this.Buildings.LumberMill.workersRequired){
                if(this.tiles[id] < 1){
                    alert("This is not grassland");
                }else if(this.tiles[id] == 1){
                    alert("There is already a hut on this land");
                }else if (this.tiles[id] == 2){
                    alert("There is water here");
                }
                else if (this.tiles[id] == 3){
                    alert("There is rock here");
                }
                else if (this.tiles[id] == 4){
                    alert("There is already a mine here");
                }
                else if (this.tiles[id] == 5){
                    alert("there is already a farm here");
                }
                else if (this.tiles[id] == 6){
                    this.Buildings.LumberMill.ammount++;
                    familiar.addMaxLimit(this.Buildings.LumberMill.capacity);
                    familiar.notWorking = familiar.notWorking - this.Buildings.LumberMill.workersRequired;
                    inventory.useWood(this.Buildings.LumberMill.cost);
                    document.getElementById(id).src = String(this.Buildings.LumberMill.imgsrc);
                    this.tiles[id] = 7;
                }
                else if (this.tiles[id] == 7){
                    alert("There is already a lumber mill here");
                }
                else if (this.tiles[id] == 8){
                    alert("There is already a blood temple here");
                }
            }else{
                alert("you dont have enough familiars.");
            }
        }else{
             alert("You dont have enough wood!");
        }
    }



    // The temple is built on grassland and costs wood, iron, bronze and gold.
    buyBloodTemple(inventory, familiar, document, id){
        const temple = this.Buildings.BloodTemple;
        const cost = temple.cost;
        const missing = [];
        for (const [item, price] of Object.entries(cost)){
            if (inventory.items[item] < price) missing.push(item);
        }
        if (missing.length){
            alert("You dont have enough " + missing.join(", ") + "!");
            return;
        }
        if (familiar.getNotWorking() < temple.workersRequired){
            alert("you dont have enough familiars.");
            return;
        }
        const tile = this.tiles[id];
        if (tile < 1){
            temple.ammount++;
            familiar.addMaxLimit(temple.capacity);
            familiar.notWorking = familiar.notWorking - temple.workersRequired;
            for (const [item, price] of Object.entries(cost)) inventory.items[item] -= price;
            document.getElementById(id).src = String(temple.imgsrc);
            this.tiles[id] = 8;
            return;
        }
        alert({
            1: "There is already a hut on this land",
            2: "There is water here",
            3: "There is rock here",
            4: "There is already a mine here",
            5: "There is already a farm here",
            6: "There is a forest here",
            7: "There is already a lumber mill here",
            8: "There is already a blood temple here",
        }[tile] || "You can only build a blood temple on grassland");
    }

    //getTiles(){
      //  return this.tiles;
    //}

    createTiles(document){
        let table = document.getElementById("map");
        table.style.setProperty("--map-cols", this.mapWidth);
        let current = 0;
        for (let a = 0; a < this.mapHeight; a++){
            let t = document.createElement('tr');
            table.appendChild(t);
            for (let i = 0; i < this.mapWidth; i++){
                let g = document.createElement('td');
                g.setAttribute("width", this.tileSize);
                g.setAttribute("height", this.tileSize);
                let id = "tile"+current;
                this.tiles["tile"+current] = 0;
                current++;
                t.appendChild(g);
                let image = document.createElement('img');
                image.setAttribute("id", id);
                image.setAttribute("width", this.tileSize);
                image.setAttribute("height", this.tileSize);
                image.setAttribute("class", "tile");
                g.appendChild(image);
            }
        }
    }

    // Natural-looking terrain for a new map: smooth noise makes big lakes, mountain ranges and
    // forests instead of single random tiles. The shares stay the same as before: about 17% water,
    // 9% mountains and 22% forest, the rest is grass for buildings.
    newTileMap(document){
        this.tileLevels = {};
        this.farmAnimals = {};
        const width = this.mapWidth;
        const height = this.mapHeight;
        const count = width * height;

        const height_ = this.smoothNoise(width, height);   // low = water, high = mountains
        const wetness = this.smoothNoise(width, height);   // high = forest

        // Where the thresholds lie follows from the shares, so every map has similar amounts
        const WATER = 0.17, ROCK = 0.09, FOREST = 0.22;
        const order = (values) => values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]).map((pair) => pair[1]);
        const byHeight = order(height_);

        const type = new Array(count).fill(0);
        for (let i = 0; i < Math.round(count * WATER); i++) type[byHeight[i]] = 2;                 // lakes in the lowest ground
        for (let i = 0; i < Math.round(count * ROCK); i++) type[byHeight[count - 1 - i]] = 3;      // mountains on the highest

        const dry = order(wetness).reverse().filter((i) => type[i] === 0);                         // wettest grass first
        for (let i = 0; i < Math.round(count * FOREST) && i < dry.length; i++) type[dry[i]] = 6;

        // Tidy up: a tile surrounded by something else joins its surroundings (no single stray tiles)
        for (let pass = 0; pass < 2; pass++){
            const next = type.slice();
            for (let y = 0; y < height; y++){
                for (let x = 0; x < width; x++){
                    const around = {};
                    let neighbours = 0;
                    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]){
                        const nx = x + dx, ny = y + dy;
                        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
                        const t = type[ny * width + nx];
                        around[t] = (around[t] || 0) + 1;
                        neighbours++;
                    }
                    const me = type[y * width + x];
                    if ((around[me] || 0) === 0 && neighbours > 2){
                        next[y * width + x] = Number(Object.keys(around).sort((a, b) => around[b] - around[a])[0]);
                    }
                }
            }
            for (let i = 0; i < count; i++) type[i] = next[i];
        }

        for (let i = 0; i < count; i++) this.tiles["tile" + i] = type[i];
    }

    // Smooth random landscape: random values on a coarse grid, blended together at three
    // sizes (big shapes plus finer detail). Returns one number per tile, row by row.
    smoothNoise(width, height){
        const layers = [{ size: 10, weight: 1 }, { size: 5, weight: 0.5 }, { size: 2.5, weight: 0.25 }];
        const values = new Array(width * height).fill(0);
        for (const { size, weight } of layers){
            const gridW = Math.ceil(width / size) + 2;
            const gridH = Math.ceil(height / size) + 2;
            const grid = Array.from({ length: gridW * gridH }, () => Math.random());
            const smooth = (t) => t * t * (3 - 2 * t);
            for (let y = 0; y < height; y++){
                for (let x = 0; x < width; x++){
                    const gx = x / size, gy = y / size;
                    const x0 = Math.floor(gx), y0 = Math.floor(gy);
                    const tx = smooth(gx - x0), ty = smooth(gy - y0);
                    const at = (cx, cy) => grid[cy * gridW + cx];
                    const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
                    const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
                    values[y * width + x] += (top * (1 - ty) + bottom * ty) * weight;
                }
            }
        }
        return values;
    }

    getRandomInt(min, max){
        min = Math.ceil(min);
        max = Math.floor(max);
        return Math.floor(Math.random() * (max - min) + min);
    }

    // Which picture belongs to which tile type
    tileImage(type){
        const B = this.Buildings;
        if (type < 1) return B.Grass.imgsrc;
        return {
            1: B.Hut,
            2: B.Water,
            3: B.Rock,
            4: B.Mine,
            5: B.Farm,
            6: B.Forest,
            7: B.LumberMill,
            8: B.BloodTemple,
            9: B.Cave,
            10: B.WatchTower,
            11: B.GuardOutpost,
            12: B.Fort,
            13: B.EnemyOutpost,
            14: B.Held,
            15: B.Tavern,
            16: B.Mansion,
            17: B.Road,
            18: B.Bazaar,
            19: B.Bridge,
            20: B.MountainRoad,
            21: B.ForestRoad,
            22: B.FishingPier,
            23: B.Tenement,
            24: B.BloodFarm,
            25: B.Crypt,
            26: B.BloodExtractor,
            27: B.PatrolCamp,
            28: B.CaravanOutpost,
        }[type]?.imgsrc;
    }

    updateTileImages(document){
        for (let name in this.tiles){
            const src = this.tileImage(this.tiles[name]);
            const image = document.getElementById(name);
            if (src && image.getAttribute("src") !== String(src)) image.src = String(src);
            // buildings in disrepair are shown grey with a red dashed edge
            const broken = this.neglected.has(name);
            if (image.classList.contains("neglected") !== broken){
                image.classList.toggle("neglected", broken);
                if (broken){ const cost = this.upkeepOf(name); image.title = "In disrepair: needs " + (cost ? Object.keys(cost).map((k) => cost[k] + " " + k).join(" and ") : "upkeep"); }
                else image.removeAttribute("title");
            }
            // hovering a working building shows what it costs to keep up
            if (!broken){
                const up = this.upkeepText(name);
                const key = this.buildingKey(name) || ({ 15: "Tavern", 16: "Mansion", 17: "Road", 18: "Bazaar", 19: "Bridge", 20: "MountainRoad", 21: "ForestRoad" })[this.tiles[name]];
                const text = up && key ? this.Buildings[key].name + " - upkeep: " + up : "";
                if (text && image.title !== text) image.title = text;
                else if (!text && image.title && !image.title.startsWith("In disrepair")) image.removeAttribute("title");
            }
            // the level badge on upgraded buildings (drawn by CSS from data-level)
            const cell = image.parentElement;
            const level = String(this.tileLevels[name] || 0);
            if (cell && (cell.dataset.level || "0") !== level){
                if (level === "0") delete cell.dataset.level;
                else cell.dataset.level = level;
            }
        }
    }

    // Puts a saved map onto the current map. Works when the map size has changed since
    // the save was made: every saved tile keeps its row and column, and tiles that did
    // not exist before keep the random terrain that is already there.
    // savedWidth: how many tiles wide the saved map was (the old map was 40 wide).
    loadTiles(saved, savedWidth = 40){
        if (!saved || typeof saved !== "object" || !(savedWidth > 0)) return;
        for (const [name, type] of Object.entries(saved)){
            const match = /^tile(\d+)$/.exec(name);
            if (!match || !Number.isInteger(type) || type < 0 || type > 28) continue;
            const index = Number(match[1]);
            const row = Math.floor(index / savedWidth);
            const col = index % savedWidth;
            if (row >= this.mapHeight || col >= this.mapWidth) continue;
            this.tiles["tile" + (row * this.mapWidth + col)] = type;
        }
    }

    // ---------- Upgrading buildings ----------

    // The upgradable building on a tile ("Farm", "Mine", ...), or null
    // The entrance to the underground (tile type 9): every map has exactly one. Maps made before
    // the cave existed get it on a bare rock tile, preferably one next to open ground.
    ensureCave(document){
        const width = this.mapWidth, height = this.mapHeight, count = width * height;
        const caves = [];
        for (let i = 0; i < count; i++) if (this.tiles["tile" + i] === 9) caves.push(i);
        let spot = caves[0];
        for (const extra of caves.slice(1)) this.tiles["tile" + extra] = 3;
        if (spot === undefined){
            const open = (i) => i >= 0 && i < count && this.tiles["tile" + i] === 0;
            const rocks = [];
            for (let i = 0; i < count; i++){
                if (this.tiles["tile" + i] !== 3) continue;
                const x = i % width;
                const near = (x > 0 && open(i - 1)) || (x < width - 1 && open(i + 1)) || open(i - width) || open(i + width);
                rocks.push({ i, near, d: Math.abs(x - width / 2) + Math.abs(Math.floor(i / width) - height / 2) });
            }
            rocks.sort((a, b) => (b.near - a.near) || (a.d - b.d));
            spot = rocks.length ? rocks[0].i : Math.floor(count / 2) + Math.floor(width / 2);
            this.tiles["tile" + spot] = 9;
            delete this.tileLevels["tile" + spot];
        }
        if (document) this.updateTileImages(document);
        return spot;
    }

    // The key in this.Buildings of what stands on a tile: upgradable buildings and defences
    buildingKey(tileId){
        return UPGRADABLE[this.tiles[tileId]] || DEFENCE_KEYS[this.tiles[tileId]] || null;
    }

    // Builds a defence (key: WatchTower, GuardOutpost, Fort) or the tavern on a patch of grass
    buyDefence(key, inventory, familiar, document, id, level = 99){
        const building = this.Buildings[key];
        if (key === "Mansion"){
            if (level < 5){ alert("You need level 5 to buy a mansion."); return false; }
            if (Object.values(this.tiles).includes(16)){ alert("You already have a mansion."); return false; }
        }
        if (key === "Tavern" && Object.values(this.tiles).includes(15)){
            alert("You already have a tavern.");
            return false;
        }
        // a defence can also stand right on a road tile: that protects the trade route the most
        const onRoad = ROAD_TYPES.includes(this.tiles[id]) && ["WatchTower", "GuardOutpost", "Fort", "PatrolCamp", "CaravanOutpost"].includes(key);
        const ground = key in ROAD_BASE ? ROAD_BASE[key] : 0;
        if (key === "Bazaar" && Object.values(this.tiles).includes(18)){
            alert("You already have a bazaar.");
            return false;
        }
        if (key === "FishingPier"){
            const problem = this.pierProblem(id);
            if (problem){ alert(problem); return false; }
        } else if (this.tiles[id] !== ground && !onRoad){
            alert(key in ROAD_BASE ? "A " + building.name.toLowerCase() + " has to be built on " + ["grass", "", "water", "rock", "", "", "forest"][ground] + "." : "A " + building.name.toLowerCase() + " has to be built on open grass.");
            return false;
        }
        const missing = Object.keys(building.cost).filter((item) => building.cost[item] > 0 && inventory.items[item] < building.cost[item]);
        if (missing.length){
            alert("You dont have enough " + missing.join(", ") + "!");
            return false;
        }
        if (familiar.getNotWorking() < building.workersRequired){
            alert("you dont have enough familiars.");
            return false;
        }
        for (const item of Object.keys(building.cost)) inventory.items[item] -= building.cost[item];
        familiar.notWorking -= building.workersRequired;
        if (building.capacity) familiar.addMaxLimit(building.capacity); // a tenement has room for familiars
        building.ammount++;
        this.tiles[id] = building.tileType;
        document.getElementById(id).src = String(building.imgsrc);
        return true;
    }

    // How many tiles of water (and bridges and piers over it) are joined to this tile
    waterBodySize(id){
        const W = this.mapWidth, H = this.mapHeight;
        const isWater = (i) => [2, 19, 22].includes(this.tiles["tile" + i]);
        const start = Number(id.slice(4));
        if (!isWater(start)) return 0;
        const seen = new Set([start]), queue = [start];
        while (queue.length){
            const c = queue.pop(), x = c % W, y = Math.floor(c / W);
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]){
                const nx = x + dx, ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                const k = ny * W + nx;
                if (!seen.has(k) && isWater(k)){ seen.add(k); queue.push(k); }
            }
        }
        return seen.size;
    }

    // Why a fishing pier cannot be built here (null when it can): on water, at the shore or joined to another pier, in a big lake
    pierProblem(id){
        if (this.tiles[id] !== 2) return "A fishing pier has to be built on water.";
        const W = this.mapWidth, H = this.mapHeight;
        const n = Number(id.slice(4)), x = n % W, y = Math.floor(n / W);
        const touches = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H) return false;
            const t = this.tiles["tile" + (ny * W + nx)];
            return t === 22 || (t !== 2 && t !== 19);
        });
        if (!touches) return "A fishing pier has to start at the shore (or continue an existing pier).";
        if (this.waterBodySize(id) < PIER_MIN_WATER) return "This water is too small to fish in. A pier needs a lake or sea of at least " + PIER_MIN_WATER + " tiles.";
        return null;
    }

    // Builds the right kind of road for the ground under the clicked tile
    buyRoad(inventory, familiar, document, id){
        const key = ROAD_KEY_FOR_GROUND[this.tiles[id]];
        if (!key){
            alert("Roads can be built on grass, forest, rock and water.");
            return false;
        }
        return this.buyDefence(key, inventory, familiar, document, id);
    }

    canBuildRoadOn(id){
        return this.tiles[id] in ROAD_KEY_FOR_GROUND;
    }

    // Trade routes of the bazaar (see js/trade/routes.mjs)
    tradeReport(){
        const at = (x, y) => this.tiles["tile" + (y * this.mapWidth + x)] || 0;
        return analyseTrade(at, this.mapWidth, this.mapHeight, (x, y) => this.neglected.has("tile" + (y * this.mapWidth + x)), this.routeBlocks);
    }

    // ---------- Upkeep ----------
    upkeepOf(id){
        const base = UPKEEP[this.tiles[id]];
        if (!base) return null;
        const factor = 1 + UPKEEP_LEVEL_FACTOR * (this.tileLevels[id] || 0);
        const cost = {};
        for (const kind of Object.keys(base)) cost[kind] = Math.ceil(base[kind] * factor);
        return cost;
    }

    // Pays the upkeep of everything on the map. Buildings first, road tiles last. What you cannot pay for
    // stops working (this.neglected) until a later payment works. Returns what happened, for the update log.
    payUpkeep(inventory){
        const ids = Object.keys(this.tiles).filter((id) => UPKEEP[this.tiles[id]]);
        ids.sort((a, b) => (ROAD_TYPES.includes(this.tiles[a]) ? 1 : 0) - (ROAD_TYPES.includes(this.tiles[b]) ? 1 : 0));
        const paid = {}, missing = {};
        const before = this.neglected;
        const now = new Set();
        let fixed = 0;
        for (const id of ids){
            const cost = this.upkeepOf(id);
            if (Object.keys(cost).every((kind) => inventory.items[kind] >= cost[kind])){
                for (const kind of Object.keys(cost)){ inventory.items[kind] -= cost[kind]; paid[kind] = (paid[kind] || 0) + cost[kind]; }
                if (before.has(id)) fixed++;
            } else {
                now.add(id);
                for (const kind of Object.keys(cost)) if (inventory.items[kind] < cost[kind]) missing[kind] = true;
            }
        }
        this.neglected = now;
        return { paid, neglected: now.size, fixed, missing: Object.keys(missing) };
    }

    // The levels of the buildings of one type that are in working order (for production)
    activeLevelsOf(type){
        const levels = [];
        for (const id in this.tiles){
            if (this.tiles[id] === type && !this.neglected.has(id)) levels.push(this.tileLevels[id] || 0);
        }
        return levels;
    }

    // "3 wood per minute" for what a building costs to keep up (empty text when it costs nothing)
    upkeepText(id){
        const cost = this.upkeepOf(id);
        if (!cost) return "";
        return Object.keys(cost).map((k) => cost[k].toLocaleString("en-US") + " " + k).join(" and ") + " per minute";
    }

    // What a building earns, as lines of text per minute (a round is 10 seconds, so 6 rounds), for the info
    // in the building menus. Expected values: the real catch varies from round to round.
    incomeLines(id){
        const type = this.tiles[id];
        const key = this.buildingKey(id);
        if (!key) return [];
        const b = this.Buildings[key];
        const level = this.levelOf(id);
        const gain = (b.gain || 1) * outputMultiplier(level);
        const avg = (lo, hi) => (Math.ceil(lo) + Math.floor(hi) - 1) / 2; // the mean of getRandomInt(lo, hi)
        const perMinute = (v) => (Math.round(v * 6 * 10) / 10).toLocaleString("en-US");
        const lines = [];
        if (type === 5) lines.push("about " + perMinute(0.5 * avg(10 * gain, 30 * gain)) + " human food");
        else if (type === 7) lines.push("about " + perMinute(0.5 * avg(10 * gain, 30 * gain)) + " wood");
        else if (type === 22) lines.push("about " + perMinute(0.55 * avg(12 * gain, 33 * gain)) + " human food");
        else if (type === 4){
            lines.push("about " + perMinute(0.301 * avg(10 * gain, 30 * gain)) + " iron");
            lines.push("about " + perMinute(0.251 * avg(6 * gain, 20 * gain)) + " stone");
            lines.push("about " + perMinute(0.101 * avg(5 * gain, 20 * gain)) + " bronze");
            lines.push("about " + perMinute(0.026 * avg(2 * gain, 12 * gain)) + " gold");
        } else if (type === 25 || type === 26){
            // crypts and extractors earn nothing: what they give is already shown in the "Now" line of the menu
        } else if (type === 24){
            const out = farmOutput(this.animalOf(id), level);
            lines.push(ANIMALS[this.animalOf(id)].name.toLowerCase() + ": " + (Math.round(out.blood * 60 * 10) / 10).toLocaleString("en-US") + " blood and " + (Math.round(out.flesh * 60 * 10) / 10).toLocaleString("en-US") + " flesh");
        } else if (type === 1 || type === 23){
            const p = b.birthPercent / 100;
            lines.push("a new familiar about every " + (Math.round(1 / p / 6 * 10) / 10) + " minutes (when there is room)");
        } else if (type === 8){
            lines.push(effectText("BloodTemple", level) + "; each blessing costs 10% of your blood");
        }
        return lines;
    }

    isNeglected(id){
        return this.neglected.has(id);
    }

    // Takes a road tile away (the ground comes back) and gives back part of its price
    removeRoad(id, inventory, document){
        const type = this.tiles[id];
        if (!ROAD_TYPES.includes(type)) return false;
        const cost = this.Buildings[ROAD_KEY_FOR_GROUND[GROUND_UNDER_ROAD[type]]].cost;
        for (const kind of Object.keys(cost)) inventory.items[kind] += Math.floor(cost[kind] * DEMOLISH_REFUND);
        this.tiles[id] = GROUND_UNDER_ROAD[type];
        this.neglected.delete(id);
        if (document) this.updateTileImages(document);
        return true;
    }

    upgradeKey(tileId){
        return UPGRADABLE[this.tiles[tileId]] || null;
    }

    levelOf(tileId){
        return this.tileLevels[tileId] || 0;
    }

    // The levels of all buildings of one tile type, in map order
    levelsOf(type){
        const levels = [];
        for (const id in this.tiles){
            if (this.tiles[id] === type) levels.push(this.tileLevels[id] || 0);
        }
        return levels;
    }

    // Everything the upgrade menu shows about a tile
    upgradeInfo(tileId, inventory, familiar){
        const key = this.upgradeKey(tileId);
        if (!key) return null;
        const level = this.levelOf(tileId);
        const atMax = level >= MAX_LEVEL;
        const info = {
            tileId, key, level, max: MAX_LEVEL, atMax,
            name: this.Buildings[key].name,
            now: effectText(key, level),
            income: this.incomeLines(tileId),
            upkeep: this.upkeepText(tileId),
            neglected: this.neglected.has(tileId),
            next: atMax ? null : effectText(key, level + 1),
            costs: [], canAfford: false,
        };
        if (atMax) return info;

        const price = costFor(key, level);
        const have = {
            wood: inventory.items.wood, iron: inventory.items.iron, bronze: inventory.items.bronze,
            gold: inventory.items.gold, blood: inventory.items.blood, familiars: familiar.getNotWorking(),
        };
        const labels = { wood: "wood", iron: "iron", bronze: "bronze", gold: "gold", blood: "blood", familiars: "free familiars" };
        for (const kind of Object.keys(labels)){
            if (price[kind] > 0) info.costs.push({ kind, label: labels[kind], need: price[kind], have: have[kind], short: have[kind] < price[kind] });
        }
        info.canAfford = info.costs.every((cost) => !cost.short);
        return info;
    }

    // Buys the next level. Returns { ok, message }.
    upgradeTile(tileId, inventory, familiar, updatebox, document){
        const info = this.upgradeInfo(tileId, inventory, familiar);
        if (!info) return { ok: false, message: "There is nothing to upgrade here." };
        if (info.atMax) return { ok: false, message: "This building is fully upgraded." };
        if (!info.canAfford){
            const missing = info.costs.filter((cost) => cost.short).map((cost) => cost.label);
            return { ok: false, message: "You do not have enough " + missing.join(", ") + "." };
        }
        const price = {};
        for (const cost of info.costs) price[cost.kind] = cost.need;
        inventory.useWood(price.wood || 0);
        inventory.useIron(price.iron || 0);
        inventory.useBronze(price.bronze || 0);
        inventory.useGold(price.gold || 0);
        inventory.useBlood(price.blood || 0);
        familiar.notWorking -= price.familiars || 0; // these familiars now work on the upgrade
        const level = info.level + 1;
        this.tileLevels[tileId] = level;
        if (ROOM_PER_LEVEL[info.key]) familiar.addMaxLimit(ROOM_PER_LEVEL[info.key]);
        if (updatebox) updatebox.townUpdatesAdd("Your " + info.name.toLowerCase() + " was upgraded to level " + level + ".", document);
        return { ok: true, message: info.name + " upgraded to level " + level + "." };
    }

    // ---------- Demolishing buildings ----------
    // Demolishing gives back 70% of the building's price (not of the upgrades). The workers and the
    // familiars that were busy upgrading become free again, and the room the building gave is gone.
    // A mine leaves bare rock and a lumber mill leaves forest, as that is what they were built on.
    demolishInfo(tileId, familiar){
        const key = this.buildingKey(tileId);
        if (!key) return null;
        const building = this.Buildings[key];
        const level = this.levelOf(tileId);
        const price = typeof building.cost === "object" ? building.cost : { wood: building.cost };
        const refunds = [];
        for (const kind of Object.keys(price)){
            const amount = Math.floor(price[kind] * DEMOLISH_REFUND);
            if (amount > 0) refunds.push({ kind, label: kind, amount });
        }
        let upgradeFamiliars = 0;
        for (let i = 0; i < level; i++) upgradeFamiliars += costFor(key, i).familiars;
        const freed = (building.workersRequired || 0) + upgradeFamiliars;
        const room = (building.capacity || 0) + (ROOM_PER_LEVEL[key] ? level * ROOM_PER_LEVEL[key] : 0);
        const roomAfter = familiar.getMaxLimit() - room;
        const info = {
            tileId, key, name: building.name, level, refunds, freed, room, roomAfter,
            leaves: { Mine: 3, LumberMill: 6, FishingPier: 2 }[key] ?? 0,
            blocked: null,
        };
        if (key === "Crypt" && this.armySlots){
            let others = 0;
            for (const id in this.tiles) if (id !== tileId && this.tiles[id] === 25 && !this.neglected.has(id)) others += cryptRoom(this.tileLevels[id] || 0);
            if (this.armySlots() > others) info.blocked = "Your army takes " + this.armySlots() + " places, but without this crypt there would be room for only " + others + ". Make room first.";
        }
        if (roomAfter < familiar.ammount){
            info.blocked = "You have " + familiar.ammount + " familiars, but without this building there would be room for only "
                + roomAfter + ". Free up room first.";
        }
        return info;
    }

    // Returns { ok, message }
    demolishTile(tileId, inventory, familiar, updatebox, document){
        const info = this.demolishInfo(tileId, familiar);
        if (!info) return { ok: false, message: "There is nothing to demolish here." };
        if (info.blocked) return { ok: false, message: info.blocked };
        for (const refund of info.refunds) inventory.items[refund.kind] += refund.amount;
        familiar.notWorking += info.freed;
        familiar.addMaxLimit(-info.room);
        this.Buildings[info.key].ammount = Math.max(0, this.Buildings[info.key].ammount - 1);
        delete this.tileLevels[tileId];
        delete this.farmAnimals[tileId];
        this.tiles[tileId] = info.leaves;
        this.updateTileImages(document);
        const back = info.refunds.map((refund) => refund.amount + " " + refund.label).join(", ");
        const message = "You demolished your " + info.name.toLowerCase() + (back ? " and recovered " + back + "." : ".");
        if (updatebox) updatebox.townUpdatesAdd(message, document);
        return { ok: true, message };
    }

    // ---------- The army's room ----------
    // The places the working crypts give (big units take several places each)
    armyCapacity(){
        let room = 0;
        for (const id in this.tiles) if (this.tiles[id] === 25 && !this.neglected.has(id)) room += cryptRoom(this.tileLevels[id] || 0);
        return room;
    }

    // What the blood farms make per second together: { blood, flesh }
    farmRates(){
        const total = { blood: 0, flesh: 0 };
        for (const id in this.tiles){
            if (this.tiles[id] !== 24 || this.neglected.has(id)) continue;
            const out = farmOutput(this.animalOf(id), this.tileLevels[id] || 0);
            total.blood += out.blood;
            total.flesh += out.flesh;
        }
        return total;
    }

    // ---------- Blood extractors ----------
    // How many extractors work, and how many bodies they handle every round together
    extractorCount(){
        let n = 0;
        for (const id in this.tiles) if (this.tiles[id] === 26 && !this.neglected.has(id)) n++;
        return n;
    }
    extractorBodies(){
        let n = 0;
        for (const id in this.tiles) if (this.tiles[id] === 26 && !this.neglected.has(id)) n += bodiesPerRound(this.tileLevels[id] || 0);
        return n;
    }
    // What the extractor menu shows (null on any other tile)
    extractorInfo(id){
        if (this.tiles[id] !== 26) return null;
        return {
            bodies: this.extractorBodies(), working: this.extractorCount(),
            options: [
                { key: "idle", on: this.extractor.idle, label: "Drain idle familiars", text: YIELD.familiar.blood + " blood and " + YIELD.familiar.flesh + " flesh each. The familiar dies." },
                { key: "captives", on: this.extractor.captives, label: "Drain captives", text: "Captives of destroyed outposts give " + YIELD.captive.blood + " blood and " + YIELD.captive.flesh + " flesh each, instead of going free." },
            ],
            note: "Units of your army can be sacrificed one by one in the Army pop-up.",
        };
    }
    setExtractor(key, on){
        if (!(key in this.extractor)) return { ok: false, message: "Unknown setting." };
        this.extractor[key] = Boolean(on);
        return { ok: true, message: on ? "The extractors will drain them." : "The extractors leave them alone." };
    }
    // Once per round: drains idle familiars (if chosen)
    runExtractors(inv, document, updatebox, familiar){
        if (!this.extractor.idle) return;
        const n = Math.min(this.extractorBodies(), familiar.notWorking, familiar.ammount);
        if (n <= 0) return;
        familiar.ammount -= n;
        familiar.notWorking -= n;
        inv.addBlood(n * YIELD.familiar.blood);
        inv.addFlesh(n * YIELD.familiar.flesh);
        if (updatebox) updatebox.townUpdatesAdd("Your blood extractors drained " + n + (n === 1 ? " idle familiar" : " idle familiars") + " into " + n * YIELD.familiar.blood + " blood and " + n * YIELD.familiar.flesh + " flesh.", document);
    }

    // ---------- Blood farm animals ----------
    animalOf(id){
        return ANIMALS[this.farmAnimals[id]] ? this.farmAnimals[id] : DEFAULT_ANIMAL;
    }

    // What the animal menu of a blood farm shows (null on any other tile)
    animalInfo(id, inventory){
        if (this.tiles[id] !== 24) return null;
        const level = this.levelOf(id);
        const current = this.animalOf(id);
        return {
            tileId: id, current,
            options: Object.entries(ANIMALS).map(([key, animal]) => {
                const out = farmOutput(key, level);
                const price = Object.entries(animal.price).map(([kind, need]) => ({ kind, label: kind === "humanFood" ? "human food" : kind, need, have: inventory.items[kind] || 0, short: (inventory.items[kind] || 0) < need }));
                return { key, name: animal.name, blood: out.blood, flesh: out.flesh, price, current: key === current, canAfford: price.every((p) => !p.short) };
            }),
        };
    }

    // Changes the animal of a farm (the new animals are paid for; the old ones are not paid back). Returns { ok, message }.
    setAnimal(id, key, inventory, updatebox, document){
        if (this.tiles[id] !== 24) return { ok: false, message: "There is no blood farm here." };
        const animal = ANIMALS[key];
        if (!animal) return { ok: false, message: "Unknown animal." };
        if (this.animalOf(id) === key) return { ok: false, message: "This farm already keeps " + animal.name.toLowerCase() + "." };
        const missing = Object.keys(animal.price).filter((kind) => (inventory.items[kind] || 0) < animal.price[kind]);
        if (missing.length) return { ok: false, message: "You do not have enough " + missing.map((k) => k === "humanFood" ? "human food" : k).join(", ") + "." };
        for (const kind of Object.keys(animal.price)) inventory.items[kind] -= animal.price[kind];
        this.farmAnimals[id] = key;
        if (updatebox) updatebox.townUpdatesAdd("A blood farm now keeps " + animal.name.toLowerCase() + ".", document);
        return { ok: true, message: "The farm now keeps " + animal.name.toLowerCase() + "." };
    }

    // Puts the saved animals onto the map (same row/column handling as loadTileLevels)
    loadFarmAnimals(saved, savedWidth = 40){
        this.farmAnimals = {};
        if (!saved || typeof saved !== "object" || !(savedWidth > 0)) return;
        for (const [name, animal] of Object.entries(saved)){
            const match = /^tile(\d+)$/.exec(name);
            if (!match || !ANIMALS[animal]) continue;
            const index = Number(match[1]);
            const row = Math.floor(index / savedWidth), col = index % savedWidth;
            if (row >= this.mapHeight || col >= this.mapWidth) continue;
            const id = "tile" + (row * this.mapWidth + col);
            if (this.tiles[id] === 24) this.farmAnimals[id] = animal;
        }
    }

    // Puts saved levels onto the map (same row/column handling as loadTiles)
    loadTileLevels(saved, savedWidth = 40){
        this.tileLevels = {};
        if (!saved || typeof saved !== "object" || !(savedWidth > 0)) return;
        for (const [name, savedLevel] of Object.entries(saved)){
            const match = /^tile(\d+)$/.exec(name);
            if (!match || !Number.isInteger(savedLevel) || savedLevel < 1) continue;
            const level = Math.min(savedLevel, MAX_LEVEL); // saves from the time of 10 levels keep the new top level
            const index = Number(match[1]);
            const row = Math.floor(index / savedWidth);
            const col = index % savedWidth;
            if (row >= this.mapHeight || col >= this.mapWidth) continue;
            const id = "tile" + (row * this.mapWidth + col);
            if (this.upgradeKey(id)) this.tileLevels[id] = level;
        }
    }

    update(document){
        this.updateTileImages(document);

        
    }

    updateTen(inv, document, updatebox, familiar){
        // buildings in disrepair produce nothing
        const run = (building, type, fn) => {
            const levels = this.activeLevelsOf(type);
            const all = building.ammount;
            building.ammount = levels.length;
            try { fn(levels); } finally { building.ammount = all; }
        };
        run(this.Buildings.Hut, 1, () => this.Buildings.Hut.updateTen(familiar, updatebox));
        run(this.Buildings.Tenement, 23, () => this.Buildings.Tenement.updateTen(familiar, updatebox));
        run(this.Buildings.Mine, 4, (levels) => this.Buildings.Mine.updateTen(inv, document, updatebox, levels));
        run(this.Buildings.Farm, 5, (levels) => this.Buildings.Farm.updateTen(inv, document, updatebox, levels));
        run(this.Buildings.FishingPier, 22, (levels) => this.Buildings.FishingPier.updateTen(inv, document, updatebox, levels));
        // blood farms: each works with its own animal
        {
            const farms = [];
            for (const id in this.tiles) if (this.tiles[id] === 24 && !this.neglected.has(id)) farms.push({ animal: this.animalOf(id), level: this.tileLevels[id] || 0 });
            this.Buildings.BloodFarm.updateTen(inv, document, updatebox, farms);
        }
        this.runExtractors(inv, document, updatebox, familiar);
        run(this.Buildings.LumberMill, 7, (levels) => this.Buildings.LumberMill.updateTen(inv, document, updatebox, levels));
    }

    // Influence multiplier of this round (the Blood Temple's blessing).
    // Call once per round, before the house counts the influence.
    // A new blessing consumes part of the player's blood (inventory).
    influenceMultiplier(document, updatebox, inventory){
        const temple = this.Buildings.BloodTemple;
        const levels = this.activeLevelsOf(8);
        const all = temple.ammount;
        temple.ammount = levels.length;
        try { return temple.updateTen(document, updatebox, inventory, levels); } finally { temple.ammount = all; }
    }

    // newGrid(document){
    //     for (i = 0; i < this.gridSize; i++){
    //         document.getElementById("tile1").src = ;
            
    //     }
    // }

}