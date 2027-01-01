/*
 * Copyrights for Humans, Not Robots: news ticker and headline lists.
 * Headlines come from /api/news (our own news service) and always link out
 * to the original publisher. Text is set with textContent, never innerHTML.
 */
(function () {
  const ENDPOINT = "/api/news";

  function fmtDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    return isNaN(d) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }

  function link(item) {
    const a = document.createElement("a");
    a.href = item.link;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = item.title;
    return a;
  }

  async function load(cat) {
    const r = await fetch(ENDPOINT + (cat ? "?cat=" + cat : ""), { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error("news unavailable");
    return (await r.json()).items || [];
  }

  // Scrolling ticker: <div class="ticker" data-ticker data-cat="law"></div>
  async function ticker(el) {
    try {
      const items = (await load(el.dataset.cat || "")).slice(0, 14);
      if (!items.length) return;
      const track = document.createElement("div");
      track.className = "ticker-track";
      for (const pass of [0, 1]) {            // two copies for a seamless loop
        for (const it of items) {
          const s = document.createElement("span");
          s.className = "ticker-item";
          if (pass) s.setAttribute("aria-hidden", "true");
          const src = document.createElement("b");
          src.textContent = it.source;
          s.append(src, " ", link(it));
          if (pass) s.querySelector("a").tabIndex = -1;
          track.append(s);
        }
      }
      el.append(track);
      el.hidden = false;
    } catch {}
  }

  // Group headlines about the same story, so one big event is a single entry
  // with the other outlets listed under it. Matches on shared title words.
  const STOP = new Set(("a an the of to in on for and or as at by with after over from is are was be it its his her their our your this that " +
    "what how why who will says say said new news just more up out into about amid using use ai artificial intelligence").split(" "));
  function words(title) {
    return new Set(title.toLowerCase()
      .replace(/[’']s\b/g, "")
      .replace(/cyber[\s-]*(attack|threat|security)/g, "cyber $1")
      .replace(/[^a-z0-9 ]+/g, " ").split(/\s+/)
      .filter(w => w.length > 2 && !STOP.has(w) && !/^20\d\d$/.test(w))
      .map(w => w.replace(/ies$/, "y").replace(/(ing|ed|es|s)$/, "").replace(/e$/, "")));
  }
  function sameStory(a, b) {
    let n = 0;
    for (const w of a) if (b.has(w)) n++;
    return n >= 3 && n / Math.min(a.size, b.size) >= 0.5;
  }
  function group(items) {
    const groups = [];
    for (const it of items) {
      const w = words(it.title);
      const hit = groups.find(g => sameStory(g.w, w));
      if (hit) hit.more.push(it); else groups.push({ lead: it, w, more: [] });
    }
    return groups;
  }

  function moreList(items) {
    const ul = document.createElement("ul");
    for (const it of items) {
      const li = document.createElement("li");
      const src = document.createElement("span");
      src.className = "src";
      src.textContent = it.source;
      li.append(link(it), " ", src);
      ul.append(li);
    }
    return ul;
  }

  // "More on this story": the first few links, the rest behind a toggle.
  function moreOn(items) {
    const SHOW = 4;
    const box = document.createElement("div");
    box.className = "more-on";
    const label = document.createElement("span");
    label.className = "more-label";
    label.textContent = "More on this story";
    box.append(label, moreList(items.slice(0, SHOW)));
    if (items.length > SHOW) {
      const d = document.createElement("details");
      const s = document.createElement("summary");
      s.textContent = "Show " + (items.length - SHOW) + " more";
      d.append(s, moreList(items.slice(SHOW)));
      box.append(d);
    }
    return box;
  }

  // Add data-group to gather same-story headlines. Headline list: <ol class="headlines" data-headlines data-cat="" data-limit="40"></ol>
  async function headlines(el) {
    const limit = +el.dataset.limit || 40;
    el.textContent = "Loading headlines…";
    try {
      const items = (await load(el.dataset.cat || "")).slice(0, limit);
      el.textContent = "";
      if (!items.length) { el.textContent = "No headlines right now. Check back soon."; return; }
      const groups = "group" in el.dataset ? group(items) : items.map(lead => ({ lead, more: [] }));
      for (const { lead: it, more } of groups) {
        const li = document.createElement("li");
        const meta = document.createElement("span");
        meta.className = "meta";
        meta.textContent = [it.source, fmtDate(it.date)].filter(Boolean).join(" · ");
        li.append(link(it), meta);
        if (more.length) li.append(moreOn(more));
        el.append(li);
      }
    } catch {
      el.textContent = "Headlines are unavailable right now. Please try again later.";
    }
  }

  // News board: a top story, then a block of small links per subject.
  const SECTIONS = [
    ["law", "CopyTight & Copyright"],
    ["rights", "AI & Human Rights"],
    ["news", "AI & Music Business"],
    ["tech", "Cybersecurity"],
  ];
  const BLOCK = 7;

  function make(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  function smallLinks(groups) {
    const ul = make("ul");
    for (const { lead, more } of groups) {
      const li = make("li");
      li.append(link(lead), " ", make("span", "src", [lead.source, fmtDate(lead.date)].filter(Boolean).join(" · ")));
      if (more.length) {
        const d = make("details");
        d.append(make("summary", "", "+" + more.length + " more on this"), moreList(more));
        li.append(d);
      }
      ul.append(li);
    }
    return ul;
  }

  async function board(el) {
    el.textContent = "Loading headlines…";
    try {
      const groups = group(await load(""));
      el.textContent = "";
      if (!groups.length) { el.textContent = "No headlines right now. Check back soon."; return; }
      // Top story: whatever the most outlets are covering.
      const top = groups.reduce((a, b) => (b.more.length > a.more.length ? b : a));
      if (top.more.length >= 2) {
        const box = make("section", "top-story");
        const h = make("h2");
        h.append(link(top.lead));
        box.append(make("span", "kicker", "Top story"), h,
          make("span", "meta", [top.lead.source, fmtDate(top.lead.date)].filter(Boolean).join(" · ")), moreOn(top.more));
        el.append(box);
      }
      const grid = make("div", "board-grid");
      for (const [cat, title] of SECTIONS) {
        const mine = groups.filter(g => g.lead.cat === cat && !(g === top && top.more.length >= 2));
        if (!mine.length) continue;
        const sec = make("section", "board-block");
        sec.append(make("h3", "", title), smallLinks(mine.slice(0, BLOCK)));
        if (mine.length > BLOCK) {
          const d = make("details", "rest");
          d.append(make("summary", "", "Show " + (mine.length - BLOCK) + " more headlines"), smallLinks(mine.slice(BLOCK)));
          sec.append(d);
        }
        grid.append(sec);
      }
      el.append(grid);
    } catch {
      el.textContent = "Headlines are unavailable right now. Please try again later.";
    }
  }

  document.querySelectorAll("[data-ticker]").forEach(ticker);
  document.querySelectorAll("[data-board]").forEach(board);
  document.querySelectorAll("[data-headlines]:not([hidden])").forEach(headlines);

  // Filter tabs on the news page.
  document.querySelectorAll("[data-news-tab]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-news-tab]").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
      const list = document.getElementById("news-list");
      const all = document.getElementById("news-board");
      const cat = btn.dataset.newsTab;
      if (all) all.hidden = !!cat;
      list.hidden = !!all && !cat;
      if (all && !cat) return;
      list.dataset.cat = cat;
      headlines(list);
    });
  });
})();
