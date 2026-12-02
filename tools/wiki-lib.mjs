// A tiny wiki engine: pages are registered with a title, a category, an infobox and a body written with
// [[Page title]] / [[Page title|label]] links. render() turns everything into static HTML files.
// Titles that appear in the text of other pages are linked automatically.
import fs from "node:fs";
import path from "node:path";

export const slugOf = (title) => title.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export class Wiki {
	constructor() { this.pages = new Map(); this.links = new Map(); this.categories = new Map(); this.missing = []; }

	// page: { title, category, body, infobox: [[label, value]...], image, caption, intro, noAuto }
	add(page) {
		if (this.pages.has(page.title)) throw new Error("duplicate page: " + page.title);
		page.slug = page.title === "Main page" ? "index" : slugOf(page.title);
		for (const p of this.pages.values()) if (p.slug === page.slug) throw new Error("slug clash: " + page.title + " / " + p.title);
		this.pages.set(page.title, page);
		if (page.category) {
			if (!this.categories.has(page.category)) this.categories.set(page.category, []);
			this.categories.get(page.category).push(page.title);
		}
		return page;
	}
	has(title) { return this.pages.has(title); }

	// [[Title]] and [[Title|label]] -> <a>
	link(from, text) {
		return text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, title, label) => {
			title = title.trim();
			if (!this.pages.has(title)) { this.missing.push(from + " -> " + title); return esc(label || title); }
			this.noteLink(from, title);
			return `<a href="${this.pages.get(title).slug}.html">${esc(label || title)}</a>`;
		});
	}
	noteLink(from, to) {
		if (from === to) return;
		if (!this.links.has(to)) this.links.set(to, new Set());
		this.links.get(to).add(from);
	}

	// Links page titles that appear in plain text (outside of tags and anchors). all: every occurrence, else the first
	autolink(from, html, all, done = new Set()) {
		const titles = [...this.pages.keys()].filter((t) => t.length >= 3 && t !== from && !this.pages.get(t).noAuto).sort((a, b) => b.length - a.length);
		if (!this.autoRe) this.autoRe = new RegExp("(?<![\\w>])(" + titles.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/&/g, "&amp;")).join("|") + ")(?![\\w])", "g");
		const re = new RegExp(this.autoRe.source, "g");
		// split into tags / anchors / text
		const parts = html.split(/(<a\b[^>]*>.*?<\/a>|<[^>]+>)/gs);
		return parts.map((part) => {
			if (part.startsWith("<")) return part;
			return part.replace(re, (m) => {
				const title = m.replace(/&amp;/g, "&");
				if (!this.pages.has(title) || title === from) return m;
				if (!all && done.has(title)) return m;
				done.add(title);
				this.noteLink(from, title);
				return `<a href="${this.pages.get(title).slug}.html">${m}</a>`;
			});
		}).join("");
	}

	// the body: lines of markdown-lite -> html
	markup(from, body) {
		const out = [];
		let list = null, table = null;
		const flush = () => {
			if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${this.inline(from, i)}</li>`).join("")}</${list.tag}>`); list = null; }
			if (table) { out.push(this.renderTable(from, table)); table = null; }
		};
		for (const raw of body.split("\n")) {
			const line = raw.trimEnd();
			if (!line.trim()) { flush(); continue; }
			let m;
			if ((m = /^(#{2,4}) (.+)$/.exec(line))) { flush(); const n = m[1].length; out.push(`<h${n} id="${slugOf(m[2])}">${esc(m[2])}</h${n}>`); continue; }
			if (line.startsWith("|")) {
				const cells = line.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
				if (cells.every((c) => /^-+$/.test(c))) continue;
				if (!table) table = { head: cells, rows: [] }; else table.rows.push(cells);
				continue;
			}
			if ((m = /^- (.+)$/.exec(line))) { if (table) flush(); if (!list || list.tag !== "ul") { flush(); list = { tag: "ul", items: [] }; } list.items.push(m[1]); continue; }
			if ((m = /^\d+\. (.+)$/.exec(line))) { if (!list || list.tag !== "ol") { flush(); list = { tag: "ol", items: [] }; } list.items.push(m[1]); continue; }
			if (line.startsWith("<")) { flush(); out.push(line); continue; }
			flush();
			out.push(`<p>${this.inline(from, line)}</p>`);
		}
		flush();
		return out.join("\n");
	}
	inline(from, text, all = false) {
		const anchors = [], done = new Set();
		let t = text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, title, label) => {
			title = title.trim();
			if (!this.pages.has(title)) { this.missing.push(from + " -> " + title); return esc(label || title); }
			this.noteLink(from, title);
			done.add(title);
			anchors.push(`<a href="${this.pages.get(title).slug}.html">${esc(label || title)}</a>`);
			return `\u0000${anchors.length - 1}\u0000`;
		});
		t = esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>");
		t = this.autolink(from, t, all, done);
		return t.replace(/\u0000(\d+)\u0000/g, (_, i) => anchors[i]);
	}
	renderTable(from, t) {
		const head = `<tr>${t.head.map((c) => `<th>${this.inline(from, c, true)}</th>`).join("")}</tr>`;
		const rows = t.rows.map((r) => `<tr>${r.map((c) => `<td>${this.inline(from, c, true)}</td>`).join("")}</tr>`).join("");
		return `<div class="table-wrap"><table class="wikitable">${head}${rows}</table></div>`;
	}

	render(dir, { nav, siteTitle = "BLOOD & EARTH Wiki" } = {}) {
		fs.mkdirSync(dir, { recursive: true });
		// pass 1: bodies (this notes all links)
		for (const p of this.pages.values()) {
			p.html = this.markup(p.title, p.body || "");
			p.introHtml = p.intro ? `<p class="lead">${this.inline(p.title, p.intro)}</p>` : "";
			p.infoHtml = p.infobox ? this.infobox(p) : "";
		}
		for (const p of this.pages.values()) {
			const cat = p.category ? `<div class="cats">Category: ${[p.category].map((c) => this.has(c) ? `<a href="${this.pages.get(c).slug}.html">${esc(c)}</a>` : esc(c)).join(", ")}</div>` : "";
			const back = [...(this.links.get(p.title) || [])].sort();
			const what = back.length ? `<details class="whatlinks"><summary>What links here (${back.length})</summary><ul>${back.map((t) => `<li><a href="${this.pages.get(t).slug}.html">${esc(t)}</a></li>`).join("")}</ul></details>` : "";
			const listing = this.categories.has(p.title) && p.listing !== false ? this.listing(p) : "";
			const html = this.layout(p, nav, `${p.infoHtml}${p.introHtml}${p.html}${listing}${what}${cat}`, siteTitle);
			fs.writeFileSync(path.join(dir, p.slug + ".html"), html);
		}
		const index = [...this.pages.values()].map((p) => ({ t: p.title, c: p.category || "", u: p.slug + ".html" }));
		fs.mkdirSync(path.join(dir, "js"), { recursive: true });
		fs.writeFileSync(path.join(dir, "js", "search-index.js"), "window.WIKI_INDEX = " + JSON.stringify(index) + ";\n");
		return this.missing;
	}

	infobox(p) {
		const rows = p.infobox.filter(Boolean).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${this.inline(p.title, String(v), true)}</td></tr>`).join("");
		const img = p.image ? `<div class="infoimg"><img src="${p.image}" alt="${esc(p.title)}" class="${p.pixel === false ? "" : "pixel"}"></div>` : "";
		return `<aside class="infobox"><div class="infotitle">${esc(p.title)}</div>${img}${p.caption ? `<div class="infocap">${this.inline(p.title, p.caption)}</div>` : ""}<table>${rows}</table></aside>`;
	}

	// category page: thumbnails + names of the pages in it
	listing(p) {
		const items = this.categories.get(p.title).map((t) => this.pages.get(t));
		return `<h2>Pages in this category</h2><ul class="grid">${items.map((q) => `<li><a href="${q.slug}.html">${q.thumb ? `<img src="${q.thumb}" alt="" class="pixel">` : '<span class="nothumb"></span>'}<span>${esc(q.title)}</span></a></li>`).join("")}</ul>`;
	}

	layout(p, nav, content, siteTitle) {
		const side = nav.map((g) => `<div class="navgroup"><h3>${esc(g.title)}</h3><ul>${g.links.map((t) => this.pages.has(t) ? `<li><a href="${this.pages.get(t).slug}.html"${t === p.title ? ' class="here"' : ""}>${esc(t)}</a></li>` : "").join("")}</ul></div>`).join("");
		return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)} - ${esc(siteTitle)}</title>
<meta name="description" content="${esc((p.intro || p.title).replace(/\[\[|\]\]/g, "").slice(0, 160))}">
<link rel="stylesheet" href="../css/tokens.css"><link rel="stylesheet" href="css/wiki.css">
<link href="https://fonts.googleapis.com/css2?family=Press+Start+2P&family=VT323&display=swap" rel="stylesheet">
</head><body>
<header class="wtop"><a class="wbrand" href="index.html">BLOOD &amp; EARTH <span>Wiki</span></a>
<div class="wsearch"><input id="q" type="search" placeholder="Search the wiki" autocomplete="off" aria-label="Search the wiki"><ul id="results" hidden></ul></div>
<a class="wplay" href="../play.html">Play the game</a></header>
<div class="wrap"><nav class="side">${side}</nav>
<main><h1>${esc(p.title)}</h1>${content}</main></div>
<footer class="wfoot">BLOOD &amp; EARTH Wiki &middot; <a href="../index.html">Game home</a> &middot; <a href="../play.html">Play</a></footer>
<script src="js/search-index.js"></script><script src="js/wiki.js"></script>
</body></html>`;
	}
}
