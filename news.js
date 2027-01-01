/*
 * Copyrights for Humans, Not Robots: news ticker and headline lists.
 * Headlines come from /api/news (our own news service) and always link out
 * to the original publisher. Text is set with textContent, never innerHTML.
 */
(function () {
  // Always the newswire this script came from, so CopyTightSound can show the same top story.
  const HOME = document.currentScript ? new URL(document.currentScript.src).origin : "";
  const ENDPOINT = HOME + "/api/news";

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

  // Moving top story: openly licensed photographs by named people, matched to the
  // subject of the story. Never the news outlet's own photo.
  // [path on Wikimedia, file name, photographer, license, what it shows]
  const PHOTOS = {
    virginia: ["9/9c", "Virginia_State_Capitol_Building_2.jpg", "Skip Plitt - C'ville Photography", "CC BY-SA 3.0", "Virginia State Capitol, Richmond"],
    servers: ["5/5d", "BalticServers_data_center.jpg", "BalticServers.com", "CC BY-SA 3.0", "Racks of servers glowing blue in a data center"],
    hall: ["b/b5", "Pleiades_supercomputer_racks_3.jpg", "Oleg Alexandrov", "CC BY-SA 4.0", "Rows of supercomputer racks"],
    library: ["a/a8", "LOC_Main_Reading_Room_Highsmith.jpg", "Carol M. Highsmith", "Public domain", "Main Reading Room, Library of Congress"],
    congress: ["6/64", "Capitol_at_Dusk_2.jpg", "Martin Falbisoner", "CC BY-SA 3.0", "United States Capitol at dusk"],
    court: ["d/da", "Panorama_of_United_States_Supreme_Court_Building_at_Dusk.jpg", "Joe Ravi", "CC BY-SA 3.0", "United States Supreme Court at dusk"],
    un: ["e/e8", "United_Nations_General_Assembly_Hall_(3).jpg", "Basil D Soufi", "CC BY-SA 3.0", "United Nations General Assembly Hall"],
    hands: ["b/b7", "HUMAN-AI.jpg", "JSkourr", "CC BY-SA 4.0", "A human hand reaching toward a robotic hand"],
    concert: ["8/85", "Beach-Please-2022-crowd-stage-lights-night-performance.jpg", "PinkBeachPlanet", "CC BY-SA 4.0", "Concert crowd under stage lights"],
    studio: ["2/2a", "Neve_81_Series_Mixing_Console.jpg", "Cashlee69", "CC BY-SA 4.0", "Mixing console in a recording studio"],
  };
  // First match wins the opening shot; later matches fill the remaining ones.
  const SUBJECTS = [
    [/(^|[^t] )virginia/i, ["virginia"]],
    [/cyber|hack|breach|ransomware/i, ["servers", "hall"]],
    [/supreme court|\bcourt|judge|lawsuit|\bsue[sd]?\b|ruling/i, ["court"]],
    [/congress|senat|house (bill|panel|hearing)|lawmaker|president|trump|federal/i, ["congress"]],
    [/copyright|author|librar/i, ["library"]],
    [/human rights|united nations|\bUN\b/i, ["un"]],
    [/music|song|artist|album|singer|spotify|suno|concert|band\b/i, ["concert", "studio"]],
    [/\bA\.?I\b|artificial intelligence|robot|chatbot/i, ["hands"]],
  ];
  const SHOTS = 3, SHOT_MS = 7000;
  const LICENSES = {
    "CC BY-SA 3.0": "https://creativecommons.org/licenses/by-sa/3.0/",
    "CC BY-SA 4.0": "https://creativecommons.org/licenses/by-sa/4.0/",
  };

  // Reads every headline on the story: a subject counts if most outlets mention it.
  function pickShots(top) {
    const titles = [top.lead, ...top.more].map(i => i.title);
    const keys = SUBJECTS.filter(([re]) => titles.filter(t => re.test(t)).length * 2 > titles.length).flatMap(([, k]) => k);
    return [...new Set([...keys, "library", "congress", "hands"])].slice(0, SHOTS);
  }

  function outLink(href, text) {
    const a = make("a", "", text);
    a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer";
    return a;
  }

  function hero(top) {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const box = make("div", "hero"), stage = make("div", "hero-stage"), credit = make("p", "hero-credit");
    const shots = [];
    let at = -1, timer = 0;

    function show(i) {
      at = i;
      shots.forEach((s, n) => s.img.classList.toggle("on", n === i));
      const [, file, who, license, what] = shots[i].photo;
      credit.textContent = "";
      credit.append("File photo: " + what + ". ", outLink("https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(file), who), " · ",
        LICENSES[license] ? outLink(LICENSES[license], license) : license, " · cropped");
    }
    function play(on) {
      clearInterval(timer);
      box.classList.toggle("paused", !on);
      btn.textContent = on ? "Pause" : "Play";
      btn.setAttribute("aria-label", on ? "Pause the moving photos" : "Play the moving photos");
      if (on) timer = setInterval(() => shots.length > 1 && show((at + 1) % shots.length), SHOT_MS);
    }
    const btn = make("button", "hero-btn");
    btn.type = "button";
    btn.addEventListener("click", () => play(box.classList.contains("paused")));

    // A photo joins the sequence only once it has loaded, so a missing one is never seen.
    const wanted = pickShots(top).map(k => PHOTOS[k]);
    wanted.forEach((photo, order) => {
      const img = make("img", "shot shot-" + order);
      img.alt = "";
      img.decoding = "async";
      img.addEventListener("load", () => {
        shots.push({ img, photo, order });
        shots.sort((a, b) => a.order - b.order);
        stage.append(img);
        if (at < 0 || (order === 0 && at > 0)) requestAnimationFrame(() => show(shots.findIndex(s => s.img === img)));
        else at = shots.findIndex(s => s.img.classList.contains("on"));
      });
      const name = encodeURIComponent(photo[1]);
      img.src = "https://thumb.wikimedia.org/wikipedia/commons/thumb/" + photo[0] + "/" + name + "/1280px-" + name;
    });

    const words = make("div", "hero-words"), h = make("h2");
    h.append(link(top.lead));
    words.append(make("span", "kicker", top.more.length >= 2 ? "Top story" : "Latest"), h, make("span", "meta", [top.lead.source, fmtDate(top.lead.date)].filter(Boolean).join(" · ")));
    box.append(stage, words, btn);
    play(!still);
    const wrap = make("div");
    wrap.append(box, credit);
    return wrap;
  }

  // Top story: whatever the most outlets are covering, or the newest if nothing stands out.
  const topOf = groups => groups.reduce((a, b) => (b.more.length > a.more.length ? b : a));

  // Just the moving top story, for other pages: <div data-top-story>fallback</div>
  async function topStory(el) {
    try {
      const groups = group(await load(""));
      if (!groups.length) return;                // keep the fallback already on the page
      const top = topOf(groups), all = make("a", "all-news", "See all the headlines");
      all.href = HOME + "/news";
      el.textContent = "";
      el.append(hero(top));
      if (top.more.length) el.append(moreOn(top.more.slice(0, 4)));
      el.append(all);
    } catch {}
  }

  async function board(el) {
    el.textContent = "Loading headlines…";
    try {
      const groups = group(await load(""));
      el.textContent = "";
      if (!groups.length) { el.textContent = "No headlines right now. Check back soon."; return; }
      const top = topOf(groups);
      const box = make("section", "top-story");
      box.append(hero(top));
      if (top.more.length) box.append(moreOn(top.more));
      el.append(box);
      const grid = make("div", "board-grid");
      for (const [cat, title] of SECTIONS) {
        const mine = groups.filter(g => g.lead.cat === cat && g !== top);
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
  document.querySelectorAll("[data-top-story]").forEach(topStory);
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
