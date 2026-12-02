// Search box: filters the page titles as you type (the list is in search-index.js)
(function () {
	var input = document.getElementById("q"), box = document.getElementById("results");
	if (!input || !window.WIKI_INDEX) return;
	var on = -1;
	function show(list) {
		box.textContent = "";
		list.forEach(function (p) {
			var li = document.createElement("li"), a = document.createElement("a");
			a.href = p.u; a.textContent = p.t;
			var s = document.createElement("small"); s.textContent = p.c; a.appendChild(s);
			li.appendChild(a); box.appendChild(li);
		});
		box.hidden = !list.length; on = -1;
	}
	input.addEventListener("input", function () {
		var q = input.value.trim().toLowerCase();
		if (!q) return show([]);
		var starts = [], has = [];
		window.WIKI_INDEX.forEach(function (p) {
			var t = p.t.toLowerCase();
			if (t.indexOf(q) === 0) starts.push(p); else if (t.indexOf(q) > -1) has.push(p);
		});
		show(starts.concat(has).slice(0, 12));
	});
	input.addEventListener("keydown", function (e) {
		var links = box.querySelectorAll("a");
		if (e.key === "ArrowDown" || e.key === "ArrowUp") {
			e.preventDefault();
			if (!links.length) return;
			if (on >= 0) links[on].classList.remove("on");
			on = (on + (e.key === "ArrowDown" ? 1 : -1) + links.length) % links.length;
			links[on].classList.add("on");
		} else if (e.key === "Enter") {
			var target = links[on >= 0 ? on : 0];
			if (target) location.href = target.href;
		} else if (e.key === "Escape") { show([]); }
	});
	document.addEventListener("click", function (e) { if (!box.contains(e.target) && e.target !== input) show([]); });
	// "/" focuses the search box
	document.addEventListener("keydown", function (e) { if (e.key === "/" && document.activeElement !== input) { e.preventDefault(); input.focus(); } });
})();
