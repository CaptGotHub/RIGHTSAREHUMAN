// Voices page: comments that confirmed signers chose to make public.
(async () => {
  const status = document.getElementById("voices-status");
  const list = document.getElementById("voices-list");
  try {
    const response = await fetch("/api/comments", { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("comments unavailable");
    const { comments = [] } = await response.json();
    if (!comments.length) {
      status.textContent = "No public comments yet. Yours could be the first.";
      return;
    }
    for (const c of comments) {
      const card = document.createElement("blockquote");
      card.className = "voice";
      const text = document.createElement("p");
      text.textContent = c.comment;
      const who = document.createElement("footer");
      who.textContent = `${c.name} · ${String(c.position || "").split(" — ")[0]}`;
      card.append(text, who);
      list.append(card);
    }
    status.hidden = true;
  } catch {
    status.textContent = "Comments could not be loaded. Please refresh the page to try again.";
  }
})();
