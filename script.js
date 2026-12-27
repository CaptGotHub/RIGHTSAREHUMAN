/*
 * Copyrights for Humans, Not Robots
 * Submissions go same-origin to the signing Worker (routed on this domain to
 * the copyrights-for-humans Worker that also serves onlyuno.xyz). Nothing is
 * counted until the person opens the emailed confirmation link. Never present
 * a response as recorded without a successful server response.
 */
const FORM_ENDPOINT = "/api/sign";
const COUNT_ENDPOINT = "/api/count";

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
    // The pending screen has one job: get the recipient to their email.
    // Extras are rendered only on the server-verified certificate page.
    if (out.status === "already_verified") {
      document.getElementById("success-stamp").textContent = "✓ ALREADY CONFIRMED";
      document.getElementById("next-step").textContent = "OPEN YOUR CERTIFICATE";
      document.getElementById("confirmation-instruction").textContent = "Your response already counts. Open the email and click “Open my certificate” to view it.";
    }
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
