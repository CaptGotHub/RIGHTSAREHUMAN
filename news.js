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

  // Headline list: <ol class="headlines" data-headlines data-cat="" data-limit="40"></ol>
  async function headlines(el) {
    const limit = +el.dataset.limit || 40;
    el.textContent = "Loading headlines…";
    try {
      const items = (await load(el.dataset.cat || "")).slice(0, limit);
      el.textContent = "";
      if (!items.length) { el.textContent = "No headlines right now. Check back soon."; return; }
      for (const it of items) {
        const li = document.createElement("li");
        const meta = document.createElement("span");
        meta.className = "meta";
        meta.textContent = [it.source, fmtDate(it.date)].filter(Boolean).join(" · ");
        li.append(link(it), meta);
        el.append(li);
      }
    } catch {
      el.textContent = "Headlines are unavailable right now. Please try again later.";
    }
  }

  document.querySelectorAll("[data-ticker]").forEach(ticker);
  document.querySelectorAll("[data-headlines]").forEach(headlines);

  // Filter tabs on the news page.
  document.querySelectorAll("[data-news-tab]").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-news-tab]").forEach(b => b.setAttribute("aria-pressed", String(b === btn)));
      const list = document.getElementById("news-list");
      list.dataset.cat = btn.dataset.newsTab;
      headlines(list);
    });
  });
})();
