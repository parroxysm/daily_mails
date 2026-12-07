let emails = [];

const runtime = {
  connected: false,
  gmailConfigured: false,
  aiConfigured: false,
  serverAvailable: false,
  analyzed: false,
  aiConsentGranted: false,
  emailAddress: ""
};
let savedIds = [];
try {
  savedIds = (localStorage.getItem("zi-saved-ids") || "").split(",");
} catch (error) {
  console.warn(`Could not read saved emails: ${error.message}`);
}
const state = {
  view: "inbox",
  selectedId: null,
  search: "",
  draftId: null,
  saved: new Set(savedIds.filter(Boolean))
};
const emailList = document.querySelector("#email-list");
const detailContent = document.querySelector("#detail-content");
const emptyState = document.querySelector("#empty-state");
const toast = document.querySelector("#toast");
const themeButton = document.querySelector("#theme-toggle");
const dialog = document.querySelector("#app-dialog");
let toastTimer;

function iconSvg(name, className = "icon") {
  return `<svg class="${className}" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
}

function translateServerMessage(message) {
  if (typeof message !== "string") return String(message ?? "");
  const knownMessages = {
    "Configurează GOOGLE_CLIENT_ID și GOOGLE_CLIENT_SECRET în fișierul .env.": "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your .env file.",
    "Configurează GEMINI_API_KEY în fișierul .env pentru funcțiile AI.": "Set GEMINI_API_KEY in your .env file to enable AI features.",
    "Conectează mai întâi contul Gmail.": "Connect a Gmail account first.",
    "Corpul cererii trebuie să fie JSON valid.": "The request body must be valid JSON.",
    "Google nu a finalizat conectarea. Verifică OAuth și încearcă din nou.": "Google could not complete the connection. Check your OAuth settings and try again.",
    "Sesiunea Gmail a expirat. Deconectează și reconectează contul.": "Your Gmail session expired. Disconnect and reconnect your account.",
    "Conexiunea Gmail a expirat. Reconectează contul.": "Your Gmail connection expired. Reconnect your account.",
    "Gmail nu a putut furniza mesajele. Încearcă din nou.": "Gmail could not load your messages. Try again.",
    "(fără subiect)": "(no subject)",
    "Expeditor necunoscut": "Unknown sender",
    "Cere o analiză AI ca să vezi de ce ar putea conta.": "Run an AI summary to find out why this email may matter.",
    "Modelul AI nu a returnat un răspuns utilizabil.": "The AI model returned no usable response.",
    "Modelul AI a returnat un format neașteptat. Încearcă din nou.": "The AI model returned an unexpected format. Try again.",
    "Gemini a respins cheia API ca nevalidă. Verifică GEMINI_API_KEY în .env.": "Gemini rejected the API key as invalid. Check GEMINI_API_KEY in .env.",
    "Modelul Gemini configurat nu a fost găsit (HTTP 404). Verifică GEMINI_MODEL sau elimină-l pentru a folosi modelul implicit.": "The configured Gemini model was not found (HTTP 404). Check GEMINI_MODEL or remove it to use the default model.",
    "Analiza AI nu a inclus toate e-mailurile. Încearcă din nou.": "The AI analysis did not include every email. Try again.",
    "Inboxul tău nu are e-mailuri noi în ultimele două zile.": "There are no new emails in your inbox from the last two days.",
    "Acest e-mail nu conține text care poate fi analizat.": "This email does not contain any text to analyze.",
    "Modelul AI nu a returnat o schiță utilizabilă.": "The AI model returned no usable draft.",
    "Sesiunea a fost închisă local, dar Google nu a confirmat revocarea accesului.": "The session was closed locally, but Google did not confirm access revocation.",
    "Deschide aplicația folosind adresa localhost indicată.": "Open the app using the localhost address shown.",
    "Originea cererii nu este permisă.": "This request origin is not allowed.",
    "Identificatorul e-mailului nu este valid.": "The email ID is invalid.",
    "Endpoint-ul solicitat nu există.": "The requested endpoint does not exist.",
    "Pagina solicitată nu există.": "The requested page does not exist.",
    "A apărut o eroare neașteptată.": "An unexpected error occurred."
  };
  if (Object.prototype.hasOwnProperty.call(knownMessages, message)) return knownMessages[message];
  if (message.startsWith("Gemini a refuzat accesul (HTTP 403).")) {
    return "Gemini denied access (HTTP 403). Check that the Generative Language API is enabled and that your key restrictions allow access.";
  }
  if (message.startsWith("Limita de utilizare Gemini a fost atinsă (HTTP 429).")) {
    return "The Gemini usage limit was reached (HTTP 429). Check your quota and API availability.";
  }
  if (message.startsWith("Gemini a respins cererea (HTTP ")) {
    return message.replace(/^Gemini a respins cererea/, "Gemini rejected the request").replace(/ Verifică cheia, proiectul și modelul configurat\.$/, " Check your API key, project, and configured model.");
  }
  return message;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function visibleEmails() {
  return emails.filter((email) => {
    const matchesSearch = `${email.sender} ${email.subject} ${email.snippet} ${email.tags.join(" ")}`.toLocaleLowerCase("en-US").includes(state.search.toLocaleLowerCase("en-US"));
    if (!matchesSearch) return false;
    if (state.view === "important") return email.important;
    if (state.view === "reply") return email.needsReply;
    if (state.view === "saved") return state.saved.has(email.id);
    return true;
  });
}

function renderList() {
  const visible = visibleEmails();
  if (!visible.some((email) => email.id === state.selectedId)) {
    state.selectedId = null;
    state.draftId = null;
  }
  emailList.innerHTML = visible.map((email) => {
    const tags = email.tags || [];
    const tagLabels = { "Termen azi": "Due today", "Posibil răspuns": "Reply needed" };
    return `
      <article class="email-card ${email.unread ? "unread" : ""}" data-email-id="${escapeHtml(email.id)}" tabindex="0" role="button" aria-label="Open AI actions for email from ${escapeHtml(email.sender)}, ${escapeHtml(email.subject)}">
        <span class="email-avatar" style="background-color:${escapeHtml(email.color)}">${escapeHtml(email.initials)}</span>
        <div class="email-main">
          <div class="email-meta"><span class="email-sender">${escapeHtml(email.sender)}</span><span class="email-time">${escapeHtml(email.time)}</span></div>
          <p class="email-subject">${escapeHtml(email.subject)}</p>
          <p class="email-snippet">${escapeHtml(email.snippet)}</p>
          <div class="email-tags">${tags.map((tag) => `<span class="email-tag ${tag === "Termen azi" || tag === "Important" ? "priority" : tag === "Calendar" || tag === "Posibil răspuns" ? "reply" : ""}">${escapeHtml(tagLabels[tag] || tag)}</span>`).join("")}</div>
        </div>
        <div class="email-score ${email.score !== null && email.score < 30 ? "low" : ""}">${email.important ? `${iconSvg("star")} ` : ""}${email.score === null ? "—" : escapeHtml(email.score)}<span>${runtime.connected && !runtime.analyzed ? "not analyzed" : "priority"}</span></div>
      </article>
    `;
  }).join("");
  emptyState.hidden = visible.length > 0;
  emailList.hidden = visible.length === 0;
  emptyState.textContent = !runtime.serverAvailable
    ? "The local server is unavailable. Start the app with npm start."
    : !runtime.connected
      ? "Connect Gmail to load your inbox."
      : !emails.length
        ? "There are no recent emails in your inbox."
        : state.view === "saved"
          ? "You haven't saved any emails yet."
          : state.view === "important"
            ? "Run an AI summary to find important emails."
            : state.view === "reply"
              ? "Run an AI summary to find emails that may need a reply."
              : "No emails match your search.";
  emailList.querySelectorAll(".email-card").forEach((card) => {
    const select = () => selectEmail(card.dataset.emailId);
    card.addEventListener("click", select);
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(); }
    });
  });

  const importantCount = emails.filter((email) => email.important).length;
  const replyCount = emails.filter((email) => email.needsReply).length;
  document.querySelector("#inbox-count").textContent = emails.length;
  document.querySelector("#important-count").textContent = importantCount;
  document.querySelector("#reply-count").textContent = replyCount;
}

function renderDetail() {
  const email = emails.find((item) => item.id === state.selectedId && (state.view !== "saved" || state.saved.has(item.id)));
  if (!email) {
    const title = state.view === "saved" ? "Nothing saved yet" : "Choose an email";
    const message = state.view === "saved" ? "Save an email to find it here." : "Choose an email to open its AI actions.";
    detailContent.innerHTML = `<div class="detail-empty"><span>${iconSvg("bookmark")}</span><strong>${title}</strong><p>${message}</p></div>`;
    return;
  }
  const isDrafting = state.draftId === email.id;
  const replyButton = runtime.connected
    ? `<section class="suggestion-block">
        <div class="suggestion-heading">${iconSvg("sparkles")} Suggested reply <span>Gemini · on demand</span></div>
        <p>Ask AI for a draft, then review and edit it here. Nothing is sent.</p>
        <div class="suggestion-actions"><button type="button" id="make-draft">Draft a reply ${iconSvg("reply")}</button></div>
      </section>`
    : "";
  detailContent.innerHTML = `
    <article class="message-reading" aria-label="Email message">
      <h2>${escapeHtml(email.subject || "(no subject)")}</h2>
      <p class="message-reading-meta">${escapeHtml(email.sender)}${email.time ? ` · ${escapeHtml(email.time)}` : ""}</p>
      <div class="message-reading-body">${escapeHtml(email.body || email.snippet || "No readable text is available for this email.")}</div>
    </article>
    <section class="suggestion-block">
      <div class="suggestion-heading">${iconSvg("sparkles")} Why it matters <span>${runtime.analyzed ? "Gemini analysis" : "not analyzed yet"}</span></div>
      <p>${escapeHtml(email.reason || "Run an AI summary to find out why this email may matter.")}</p>
    </section>
    ${isDrafting ? `
      <section class="draft-editor">
        <label for="draft-text">Reply draft · editable</label>
        <textarea id="draft-text" spellcheck="true">${escapeHtml(email.draft)}</textarea>
        <span class="draft-note">Review and edit before copying. The app never sends or saves drafts to Gmail.</span>
        <div class="suggestion-actions"><button type="button" id="copy-draft">Copy draft</button><button type="button" id="close-draft">Close</button></div>
      </section>
    ` : replyButton}
    <button class="detail-secondary-button" type="button" id="save-later">${state.saved.has(email.id) ? `${iconSvg("bookmark")} Saved` : `${iconSvg("bookmark")} Save for later`}</button>
  `;
  document.querySelector("#make-draft")?.addEventListener("click", () => makeDraft(email));
  document.querySelector("#close-draft")?.addEventListener("click", () => { state.draftId = null; renderDetail(); });
  document.querySelector("#copy-draft")?.addEventListener("click", copyDraft);
  document.querySelector("#save-later")?.addEventListener("click", () => toggleSaved(email));
}

function toggleSaved(email) {
  const wasSaved = state.saved.has(email.id);
  wasSaved ? state.saved.delete(email.id) : state.saved.add(email.id);
  try {
    localStorage.setItem("zi-saved-ids", [...state.saved].join(","));
  } catch (error) {
    wasSaved ? state.saved.add(email.id) : state.saved.delete(email.id);
    showToast(`Could not save this preference in your browser: ${error.message}`);
    return;
  }
  renderList();
  renderDetail();
  showToast(wasSaved ? "Removed from Saved." : "Added to Saved.");
}

function selectEmail(id) {
  const email = emails.find((item) => item.id === id);
  if (!email) return;
  state.selectedId = id;
  state.draftId = null;
  email.unread = false;
  document.body.classList.add("email-detail-open");
  renderList();
  renderDetail();
}

async function copyDraft() {
  const text = document.querySelector("#draft-text")?.value;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast("Draft copied. Review it before sending.");
  } catch {
    showToast("Could not copy the draft. Select and copy the text manually.");
  }
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 4200);
}

function applyTheme(theme, persist = false) {
  const selectedTheme = theme === "dark" ? "dark" : "light";
  const isDark = selectedTheme === "dark";
  document.documentElement.dataset.theme = selectedTheme;
  themeButton.innerHTML = iconSvg(isDark ? "sun" : "moon");
  themeButton.setAttribute("aria-label", isDark ? "Enable light theme" : "Enable dark theme");
  themeButton.title = isDark ? "Enable light theme" : "Enable dark theme";
  document.querySelector('meta[name="theme-color"]').content = isDark ? "#10111a" : "#eef0f6";
  if (persist) {
    try {
      localStorage.setItem("zi-theme", selectedTheme);
    } catch (error) {
      showToast(`Could not save the theme in this browser: ${error.message}`);
    }
  }
}

let savedTheme = "light";
try {
  savedTheme = localStorage.getItem("zi-theme") === "dark" ? "dark" : "light";
} catch (error) {
  console.warn(`Could not read the saved theme: ${error.message}`);
}
applyTheme(savedTheme);
themeButton.addEventListener("click", () => {
  applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark", true);
});

async function requestJson(url, options = {}) {
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new Error("Could not reach the local server. Start the app with npm start.");
  }
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The server returned an unexpected response.");
  }
  if (response.status === 401 && runtime.connected) resetInbox();
  if (!response.ok) throw new Error(translateServerMessage(result.error || `Request failed (${response.status}).`));
  return result;
}

function resetInbox() {
  document.body.classList.remove("email-detail-open");
  runtime.connected = false;
  runtime.analyzed = false;
  runtime.aiConsentGranted = false;
  runtime.emailAddress = "";
  emails = [];
  state.view = "inbox";
  state.search = "";
  state.selectedId = null;
  state.draftId = null;
  document.querySelector("#search-input").value = "";
  document.querySelectorAll(".nav-item").forEach((button) => button.classList.toggle("active", button.dataset.view === "inbox"));
  document.querySelector("#current-section").textContent = "Inbox";
  document.querySelector("#inbox-title").textContent = "Inbox";
  document.querySelector("#digest-badge").textContent = "GMAIL NOT CONNECTED";
  document.querySelector("#digest-summary").textContent = "Connect Gmail to see your inbox here.";
  document.querySelector("#digest-time").textContent = "Waiting";
  document.querySelector("#heading-subtitle").textContent = "Your emails, with what matters first.";
  renderDigestHighlights([]);
  renderList();
  renderDetail();
  updateConnectionUI();
}

function updateConnectionUI() {
  const accountName = document.querySelector("#account-name");
  const accountEmail = document.querySelector("#account-email");
  const accountButton = document.querySelector("#account-button");
  const accountAction = document.querySelector("#account-action");
  const connectButton = document.querySelector("#connect-button");
  const connectionStatus = document.querySelector("#connection-status");
  const assistantStatus = document.querySelector(".assistant-status");
  const assistantNote = document.querySelector(".assistant-footer p");
  const sidebarStatus = document.querySelector("#sidebar-status");
  const footerStatus = document.querySelector("#footer-status");
  const analyzeButton = document.querySelector("#analyze-button");

  accountName.textContent = runtime.connected ? "Gmail connected" : "Gmail not connected";
  accountEmail.textContent = runtime.connected ? runtime.emailAddress || "Google account" : "Connect an account";
  accountAction.textContent = runtime.connected ? "⌄" : "↗";
  accountButton.setAttribute("aria-label", runtime.connected ? "Disconnect Gmail" : "Connect Gmail");
  connectionStatus.innerHTML = !runtime.serverAvailable
    ? "<span></span> Local server offline"
    : runtime.connected ? "<span></span> Gmail connected" : "<span></span> Gmail not connected";
  connectButton.innerHTML = runtime.connected
    ? `${iconSvg("refresh")}<span>Refresh inbox</span>`
    : `${iconSvg("plus")}<span>Connect Gmail</span>`;
  assistantStatus.innerHTML = !runtime.serverAvailable
    ? "<i></i> Local server unavailable"
    : runtime.connected ? `<i></i> ${runtime.aiConfigured ? "Gemini ready" : "AI not configured"}` : "<i></i> Connect Gmail to continue";
  assistantNote.textContent = !runtime.serverAvailable
    ? "Start the local server with npm start to use the app."
    : runtime.connected
      ? "Email content is sent to Gemini only when you request a summary or draft."
      : "Gmail access is read-only.";
  sidebarStatus.innerHTML = !runtime.serverAvailable
    ? "<i></i> Local server offline"
    : runtime.connected ? "<i></i> Gmail connected · read-only" : "<i></i> Gmail not connected";
  footerStatus.innerHTML = runtime.connected
    ? "<i></i> Gmail · read-only · AI on demand"
    : runtime.serverAvailable ? "<i></i> Connect Gmail to continue" : "<i></i> Local server unavailable";
  analyzeButton.disabled = !runtime.connected || !runtime.aiConfigured;
}

function colorFor(value) {
  const colors = ["#cc927f", "#8d9fbd", "#a48db5", "#7da18d", "#d4a675", "#bf8fa0", "#71969a", "#b58e6b"];
  let hash = 0;
  for (const character of String(value)) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length];
}

function fromGmail(message) {
  const nameParts = message.sender.trim().split(/\s+/);
  const initials = nameParts.slice(0, 2).map((part) => part[0] || "").join("").toUpperCase() || "?";
  return {
    ...message,
    subject: translateServerMessage(message.subject),
    sender: translateServerMessage(message.sender),
    initials,
    color: colorFor(message.id),
    score: message.score ?? null,
    important: Boolean(message.important),
    needsReply: Boolean(message.needsReply),
    reason: translateServerMessage(message.reason || "Run an AI summary to find out why this email may matter."),
    tags: message.tags || [],
    draft: ""
  };
}

function renderDigestHighlights(highlights) {
  const container = document.querySelector("#digest-highlights");
  if (!highlights.length) {
    const title = !runtime.connected
      ? "Connect Gmail to continue"
      : runtime.analyzed ? "No emails marked important" : "AI analysis is on demand";
    const description = runtime.analyzed ? "Priorities are suggestions. You decide what deserves your attention." : "Request a summary to see what deserves your attention.";
    container.innerHTML = `<div class="highlight-item"><span class="highlight-dot lilac"></span><span><strong>${title}</strong><small>${description}</small></span></div>`;
    return;
  }
  container.innerHTML = highlights.map((item, index) => `
    <button class="highlight-item digest-highlight-button" type="button" data-email-id="${escapeHtml(item.id)}">
      <span class="highlight-dot ${index === 0 ? "coral" : "lilac"}"></span>
      <span><strong>${escapeHtml(translateServerMessage(item.subject))}</strong><small>${escapeHtml(item.sender)} · ${escapeHtml(translateServerMessage(item.reason))}</small></span>
    </button>
  `).join("");
  container.querySelectorAll("[data-email-id]").forEach((button) => button.addEventListener("click", () => selectEmail(button.dataset.emailId)));
}

async function refreshInbox() {
  const button = document.querySelector("#connect-button");
  button.disabled = true;
  button.innerHTML = `${iconSvg("refresh")}<span>Loading inbox…</span>`;
  try {
    const result = await requestJson("/api/emails");
    runtime.analyzed = false;
    runtime.emailAddress = result.emailAddress || runtime.emailAddress;
    emails = result.emails.map(fromGmail);
    state.selectedId = null;
    state.draftId = null;
    document.querySelector("#heading-subtitle").textContent = `${emails.length} recent emails in your inbox. AI analysis starts only when you ask.`;
    document.querySelector("#digest-badge").textContent = "AI ON DEMAND";
    document.querySelector("#digest-summary").textContent = runtime.aiConfigured
      ? "Request an AI summary when you’re ready. Email content reaches Gemini only with your consent."
      : "Your inbox is connected. Configure your Gemini API key to use AI summaries and suggestions.";
    document.querySelector("#digest-time").textContent = "Not analyzed yet";
    renderDigestHighlights([]);
    renderList();
    renderDetail();
    updateConnectionUI();
    showToast(`Inbox loaded: ${emails.length} recent emails.`);
  } catch (error) {
    showToast(error.message);
  } finally {
    button.disabled = false;
    updateConnectionUI();
  }
}

async function makeDraft(email) {
  if (!runtime.connected) {
    showToast("Connect Gmail to request an AI draft.");
    return;
  }
  if (!runtime.aiConfigured) {
    showToast("Set GEMINI_API_KEY in .env to use AI reply suggestions.");
    return;
  }
  if (!await requestAiConsent()) return;
  const button = document.querySelector("#make-draft");
  if (button) { button.disabled = true; button.textContent = "Preparing draft…"; }
  try {
    const result = await requestJson("/api/suggest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: email.id })
    });
    email.draft = result.draft;
    state.draftId = email.id;
    renderDetail();
  } catch (error) {
    showToast(error.message);
    renderDetail();
  }
}

async function analyzeInbox() {
  if (!runtime.connected) {
    showToast("Connect Gmail to analyze your inbox.");
    return;
  }
  if (!runtime.aiConfigured) {
    showToast("Set GEMINI_API_KEY in .env to use AI summaries.");
    return;
  }
  if (!await requestAiConsent()) return;
  const button = document.querySelector("#analyze-button");
  button.disabled = true;
  button.innerHTML = `${iconSvg("sparkles")}<span>Analyzing…</span>`;
  try {
    const result = await requestJson("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}"
    });
    runtime.analyzed = true;
    emails = result.emails.map(fromGmail);
    state.selectedId = emails.some((email) => email.id === state.selectedId) ? state.selectedId : null;
    document.querySelector("#digest-summary").textContent = translateServerMessage(result.summary);
    document.querySelector("#digest-badge").textContent = "GEMINI SUMMARY";
    document.querySelector("#digest-time").textContent = `Analyzed at ${new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit" }).format(new Date())}`;
    document.querySelector("#heading-subtitle").textContent = `${emails.length} emails analyzed. Priorities are recommendations, not decisions.`;
    renderDigestHighlights(result.highlights);
    renderList();
    renderDetail();
    showToast("Summary and priorities updated.");
  } catch (error) {
    showToast(error.message);
  } finally {
    button.disabled = false;
    button.innerHTML = `${iconSvg("sparkles")}<span>Summarize with AI</span>`;
  }
}

function requestAiConsent() {
  if (runtime.aiConsentGranted) return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    const cancelButton = document.querySelector("#dialog-cancel");
    const confirmButton = document.querySelector("#dialog-confirm");
    const finish = (allowed) => {
      if (settled) return;
      settled = true;
      confirmButton.removeEventListener("click", onConfirm);
      cancelButton.removeEventListener("click", onCancel);
      dialog.removeEventListener("close", onClose);
      dialog.dataset.consent = "no";
      if (dialog.open) dialog.close();
      resolve(allowed);
    };
    const onConfirm = () => {
      runtime.aiConsentGranted = true;
      finish(true);
    };
    const onCancel = () => finish(false);
    const onClose = () => finish(false);

    dialog.dataset.consent = "yes";
    document.querySelector("#dialog-title").textContent = "Your email content will be sent to Gemini.";
    document.querySelector("#dialog-copy").textContent = "If you continue, the email text needed for a summary or reply draft will be sent to Google Gemini using your API key. The app keeps your Gmail token only in local server memory. Suggestions can be edited here and are never sent.";
    confirmButton.textContent = "Allow AI analysis";
    cancelButton.hidden = false;
    confirmButton.addEventListener("click", onConfirm);
    cancelButton.addEventListener("click", onCancel);
    dialog.addEventListener("close", onClose);
    dialog.showModal();
  });
}

function showPrivacyDialog() {
  dialog.dataset.consent = "no";
  document.querySelector("#dialog-title").textContent = "Nothing is sent without your approval.";
  document.querySelector("#dialog-copy").textContent = "Gmail access is read-only. Email content is sent to Google Gemini only when you request a summary or reply suggestion. Drafts remain editable here; the app never sends messages or creates drafts in Gmail.";
  document.querySelector("#dialog-confirm").textContent = "Got it";
  document.querySelector("#dialog-cancel").hidden = true;
  dialog.showModal();
}

async function disconnectGmail() {
  if (!window.confirm("Disconnect Gmail and revoke the app’s access?")) return;
  try {
    await requestJson("/api/disconnect", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    resetInbox();
    showToast("Gmail disconnected.");
  } catch (error) {
    showToast(error.message);
  }
}

function setView(view) {
  document.body.classList.remove("email-detail-open");
  state.view = view;
  state.selectedId = null;
  state.draftId = null;
  document.querySelectorAll(".nav-item").forEach((button) => button.classList.toggle("active", button.dataset.view === view));
  const names = { inbox: "Inbox", important: "Important", reply: "Reply", saved: "Saved" };
  document.querySelector("#current-section").textContent = names[view];
  document.querySelector("#inbox-title").textContent = names[view];
  document.querySelector("#list-caption").textContent = view === "important" ? "Emails that may need your attention." : view === "reply" ? "Emails you may want to reply to." : view === "saved" ? "Emails you’ve chosen to keep close." : "Your emails, with what matters first.";
  renderList();
  renderDetail();
}

document.querySelectorAll(".nav-item").forEach((button) => button.addEventListener("click", () => setView(button.dataset.view)));
document.querySelector("#search-input").addEventListener("input", (event) => { state.search = event.target.value.trim(); renderList(); renderDetail(); });
document.querySelector("#search-input").addEventListener("keydown", (event) => { if (event.key === "Escape") { event.target.value = ""; state.search = ""; renderList(); renderDetail(); } });
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && document.body.classList.contains("email-detail-open")) {
    document.body.classList.remove("email-detail-open");
    return;
  }
  if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
    event.preventDefault();
    document.querySelector("#search-input").focus();
  }
});
document.querySelector("#privacy-button").addEventListener("click", showPrivacyDialog);
document.querySelector("#detail-close").addEventListener("click", () => document.body.classList.remove("email-detail-open"));
document.querySelector("#dialog-confirm").addEventListener("click", () => { if (dialog.open && dialog.dataset.consent !== "yes") dialog.close(); });
document.querySelector("#dialog-cancel").addEventListener("click", () => { if (dialog.open && dialog.dataset.consent !== "yes") dialog.close(); });
document.querySelector("#analyze-button").addEventListener("click", analyzeInbox);
document.querySelector("#connect-button").addEventListener("click", async () => {
  if (runtime.connected) {
    await refreshInbox();
    return;
  }
  if (!runtime.serverAvailable) { showToast("Start the local server with npm start."); return; }
  if (!runtime.gmailConfigured) { showToast("Set up Google OAuth credentials in your local .env file."); return; }
  window.location.assign("/auth/google");
});
document.querySelector("#account-button").addEventListener("click", () => {
  if (runtime.connected) disconnectGmail();
  else document.querySelector("#connect-button").click();
});
const today = new Date();
const dateLabel = new Intl.DateTimeFormat("en-US", { weekday: "long", day: "numeric", month: "long" }).format(today);
document.querySelector("#today-label").textContent = dateLabel.toLocaleUpperCase("en-US");
const hour = today.getHours();
document.querySelector("#greeting").innerHTML = `${hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"} <span aria-hidden="true">${iconSvg(hour < 18 ? "sun" : "moon")}</span>`;
renderList();
renderDetail();
updateConnectionUI();

async function initialize() {
  try {
    const status = await requestJson("/api/status");
    runtime.serverAvailable = true;
    runtime.connected = status.connected;
    runtime.gmailConfigured = status.gmailConfigured;
    runtime.aiConfigured = status.aiConfigured;
    updateConnectionUI();
    if (runtime.connected) {
      await refreshInbox();
    } else {
      document.querySelector("#digest-badge").textContent = runtime.serverAvailable ? "GMAIL NOT CONNECTED" : "SERVER UNAVAILABLE";
      document.querySelector("#digest-summary").textContent = runtime.serverAvailable
        ? "Connect Gmail to see your inbox here."
        : "Start the local server with npm start to continue.";
      document.querySelector("#digest-time").textContent = "Waiting";
      renderDigestHighlights([]);
      renderList();
      renderDetail();
    }
  } catch (error) {
    runtime.serverAvailable = false;
    updateConnectionUI();
    document.querySelector("#digest-badge").textContent = "SERVER UNAVAILABLE";
    document.querySelector("#digest-summary").textContent = "Start the local server with npm start to continue.";
    document.querySelector("#digest-time").textContent = "Waiting";
    renderDigestHighlights([]);
    renderList();
    renderDetail();
    if (location.protocol !== "file:") showToast(error.message);
  }
  const query = new URLSearchParams(location.search);
  if (query.has("connected")) showToast("Gmail connected. The app has read-only access.");
  if (query.has("error")) showToast("Gmail connection failed. Check your OAuth settings and try again.");
  if (query.has("connected") || query.has("error")) history.replaceState(null, "", "/");
}

initialize();

if ("serviceWorker" in navigator && ["https:", "http:"].includes(location.protocol)) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((error) => console.warn("Could not register the service worker:", error));
  });
}
