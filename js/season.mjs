// Seasons: when the server's season number changes, everybody's game starts over.
// The server wipes its files (see SEASON in server.js); this clears what is kept in the browser.
// A browser that has not seen the new season yet clears its save the next time it opens the game.

import { CHAT_API_URL } from "./chat/chatConfig.js";

const SEASON_URL = CHAT_API_URL.replace(/\/chat$/, "/season");
const SEASON_KEY = "vampireSeason";
const NOTICE_KEY = "vampireSeasonNotice";
// the game's own choices (sound, crowd size) are kept
const WIPE = ["save", "vampirePlayerId", "vampireChatName", "vampireHelpSeen"];

// Clears the browser's game and remembers the season. Returns true if there was a game to lose.
export function resetForSeason(season) {
	let hadGame = false;
	try {
		hadGame = localStorage.getItem("save") !== null;
		for (const key of WIPE) localStorage.removeItem(key);
		localStorage.setItem(SEASON_KEY, String(season));
		if (hadGame) localStorage.setItem(NOTICE_KEY, String(season));
	} catch { /* storage blocked: nothing was saved anyway */ }
	return hadGame;
}

// Call this before anything reads the save. If the server cannot be reached nothing is touched.
export async function ensureSeason() {
	try {
		const response = await fetch(SEASON_URL, { cache: "no-store", signal: AbortSignal.timeout(5000) });
		if (!response.ok) return false;
		const { season } = await response.json();
		if (!Number.isInteger(season)) return false;
		let stored = "1"; // browsers from before seasons played season 1
		try { stored = localStorage.getItem(SEASON_KEY) || "1"; } catch { /* treated as season 1 */ }
		if (stored === String(season)) return false;
		resetForSeason(season);
		return true;
	} catch {
		return false;
	}
}

// A banner that says a new season has begun (shown once, after a reset)
export function showSeasonNotice(doc = document) {
	let season = null;
	try {
		season = localStorage.getItem(NOTICE_KEY);
		if (season) localStorage.removeItem(NOTICE_KEY);
	} catch { /* no notice */ }
	if (!season) return;
	const bar = doc.createElement("div");
	bar.textContent = `Season ${season} has begun! Everything has been reset, and every vampire starts from the beginning. (click to close)`;
	bar.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:99999;padding:14px 18px;background:#6a0f1f;color:#ffd36a;border-bottom:2px solid #ffd36a;font:20px VT323,monospace;text-align:center;cursor:pointer";
	bar.addEventListener("click", () => bar.remove());
	doc.body.appendChild(bar);
}
