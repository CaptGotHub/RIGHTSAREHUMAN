/*
 * Copyrights for Humans, Not Robots
 * Submissions go same-origin to the signing Worker (routed on this domain to
 * the copyrights-for-humans Worker that also serves onlyuno.xyz). Nothing is
 * counted until the person opens the emailed confirmation link. Never present
 * a response as recorded without a successful server response.
 */
const FORM_ENDPOINT = "/api/sign";
const COUNT_ENDPOINT = "/api/count";
const SHARE_URL = "https://rightsforhumansnotrobots.org/";

const form = document.getElementById("proclamation");
const errorEl = document.getElementById("error");
const signButton = document.getElementById("signBtn");

// Cloudflare Turnstile: an invisible human check that only asks for a click when needed.
const TS_SITEKEY = "0x4AAAAAAHA5ZtYECC-nzo5e";
let tsWidget = null;
window.onTsLoad = () => {
  try { tsWidget = turnstile.render("#ts", { sitekey: TS_SITEKEY, theme: "light", appearance: "interaction-only", action: "sign" }); } catch {}
};
(() => {
  const s = document.createElement("script");
  s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTsLoad&render=explicit";
  s.async = true; s.defer = true;
  document.head.append(s);
})();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorEl.textContent = "";
  errorEl.style.display = "none";

  const data = Object.fromEntries(new FormData(form).entries());
  data.agree = true; // Consent is given by sealing; see the notice above the button.
  data.human = true; // Stated above the Seal button; Turnstile does the actual human check.
  data.confirmation_only = !document.getElementById("updates_opt_in").checked;
  data.updates_opt_in = document.getElementById("updates_opt_in").checked;
  data.motivation = document.querySelector('input[name="motivation"]:checked')?.value || "";
  data.profession = document.getElementById("profession").value.trim();
  data.stance = document.querySelector('input[name="stance"]:checked')?.value || "";
  data.join_movement = data.stance === "for";
  // Public sharing is offered later, on the certificate page linked from the thank-you email.
  data.publish_opinion = false;
  data.opinion_text = "";


  if (data.website) return;
  if (!data.stance) return fail("Please select For or Against.");
  if (!data.name || data.name.trim().length < 2) return fail("Please add your name. Proclamations need signatures.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email || "")) return fail("Please enter a valid email address.");

  if (!FORM_ENDPOINT) return fail("Signing is not available right now. Nothing was recorded.");
  data.ts_token = (window.turnstile && tsWidget !== null) ? (turnstile.getResponse(tsWidget) || "") : "";
  if (window.turnstile && tsWidget !== null && !data.ts_token) return fail("One moment: finishing the quick human check. Please press Seal It again in a few seconds.");

  signButton.disabled = true;
  signButton.setAttribute("aria-busy", "true");
  signButton.textContent = "Sending…";
  try {
    const response = await fetch(FORM_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(data)
    });
    const out = await response.json().catch(() => ({}));
    if (!response.ok || !out.ok) throw new Error(out.error || "We couldn't submit your response. Nothing was recorded. Please try again later.");
    document.getElementById("form-body").hidden = true;
    document.getElementById("sentTo").textContent = data.email.trim();
    document.getElementById("thanksName").textContent = "Thank you, " + data.name.trim().split(/\s+/)[0];
    document.getElementById("success").classList.add("show");
    document.getElementById("after-sign").hidden = false; // news, support and allies appear only after signing
    document.getElementById("success").scrollIntoView({ behavior: "smooth", block: "center" });
    document.getElementById("success").focus({ preventScroll: true });
  } catch (error) {
    fail(error && error.message && !/fetch|network/i.test(error.message) ? error.message : "We couldn't reach the signing service. Nothing was recorded. Please try again later.");
    signButton.disabled = false;
    signButton.removeAttribute("aria-busy");
    signButton.innerHTML = "Seal It<span>✦ COPYRIGHTS FOR HUMANS ✦</span>";
    if (window.turnstile && tsWidget !== null) { try { turnstile.reset(tsWidget); } catch {} }
  }
});

function fail(message) {
  errorEl.textContent = message;
  errorEl.style.display = "block";
  errorEl.scrollIntoView({ behavior: "smooth", block: "center" });
  errorEl.focus({ preventScroll: true });
}

document.getElementById("copyLink").addEventListener("click", async (event) => {
  try {
    await navigator.clipboard.writeText(SHARE_URL);
    event.currentTarget.textContent = "Copied!";
  } catch {
    event.currentTarget.textContent = SHARE_URL;
  }
});

document.getElementById("shareBtn").addEventListener("click", async () => {
  const shareData = {
    title: "Copyrights for Humans",
    text: "What do you think about protecting human rights and clarifying human personhood?",
    url: SHARE_URL
  };
  if (navigator.share) {
    try { await navigator.share(shareData); } catch { /* User cancelled sharing. */ }
  } else {
    const intent = "https://twitter.com/intent/tweet?text=" +
      encodeURIComponent(shareData.text) + "&url=" + encodeURIComponent(SHARE_URL);
    window.open(intent, "_blank", "noopener,noreferrer");
  }
});

async function loadCount() {
  try {
    const response = await fetch(COUNT_ENDPOINT, { headers: { "Accept": "application/json" } });
    if (!response.ok) return;
    const d = await response.json();
    if (typeof d.movement !== "number" || d.total_responses < 1) return;
    document.getElementById("t-for").textContent = d.movement.toLocaleString();
    document.getElementById("t-against").textContent = d.against.toLocaleString();
    document.getElementById("tally").hidden = false;
  } catch { /* Count is optional. */ }
}
loadCount();

// Voices: comments people chose to share publicly from their certificate page.
(async () => {
  try {
    const r = await fetch("/api/comments", { headers: { Accept: "application/json" } });
    if (!r.ok) return;
    const { comments = [] } = await r.json();
    if (!comments.length) return;
    const list = document.getElementById("voices-list");
    for (const c of comments.slice(0, 30)) {
      const card = document.createElement("blockquote");
      card.className = "voice";
      const p = document.createElement("p"); p.textContent = c.comment;
      const who = document.createElement("footer");
      who.textContent = `${c.name} · ${String(c.position || "").split(" — ")[0]}`;
      card.append(p, who); list.append(card);
    }
    document.getElementById("voices").hidden = false;
  } catch {}
})();
