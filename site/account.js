// PixCode account portal: email/password, GitHub and Google sign-in against Supabase.
// Kept dependency-free so the marketing site stays a static Cloudflare Pages deployment.
const SUPABASE_URL = "https://aatqoxfmwnvkgkzjnchx.supabase.co";
const SUPABASE_KEY = "sb_publishable__372Z7W5fFUF2OSBUEHw7Q_7xL1r94S";
const SESSION_KEY = "pixcode.session.v1";
const PKCE_KEY = "pixcode.pkce.v1";
const DESKTOP_STATE_KEY = "pixcode.desktop_state.v1";
const DESKTOP_REDIRECT_KEY = "pixcode.desktop_redirect.v1";
const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const el = (id) => document.getElementById(id);
const ui = {
  signedOut: el("signed-out"),
  signedIn: el("signed-in"),
  form: el("auth-form"),
  email: el("email"),
  password: el("password"),
  submit: el("submit"),
  tabSignIn: el("tab-signin"),
  tabSignUp: el("tab-signup"),
  message: el("message"),
  sessionMessage: el("session-message"),
  accountEmail: el("account-email"),
  accountId: el("account-id"),
  openApp: el("open-app"),
  signOut: el("sign-out"),
  github: el("oauth-github"),
  google: el("oauth-google"),
};

let mode = "signin";

function setMessage(node, text, kind) {
  node.textContent = text || "";
  node.className = "msg" + (kind ? " " + kind : "");
}

function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    if (typeof session?.expiresAt === "number" && session.expiresAt < Date.now()) {
      return session;
    }
    return session;
  } catch {
    return null;
  }
}

function validatedHandoffRedirect(value) {
  if (!value) return null;
  if (value === "pixcode://auth-callback") return value;
  try {
    const url = new URL(value, location.href);
    const localHosts = new Set(["localhost", "127.0.0.1"]);
    const webCallbackPaths = new Set([
      "/remote/v4",
      "/remote/v4/",
      "/share/callback",
      "/cn/share/callback",
    ]);
    if (
      url.protocol === "http:" &&
      localHosts.has(url.hostname) &&
      url.pathname === "/auth/callback"
    ) {
      return url.toString();
    }
    if (
      webCallbackPaths.has(url.pathname) &&
      (url.origin === location.origin || (url.protocol === "http:" && localHosts.has(url.hostname)))
    ) {
      return url.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function captureDesktopHandoff(params) {
  const state = params.get("state");
  if (state) localStorage.setItem(DESKTOP_STATE_KEY, state);
  const redirect = validatedHandoffRedirect(params.get("redirect_to"));
  if (redirect) localStorage.setItem(DESKTOP_REDIRECT_KEY, redirect);
}

function writeSession(session) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

function toSession(payload) {
  if (!payload?.access_token) return null;
  const expiresIn = Number(payload.expires_in) || 3600;
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token || null,
    expiresAt: Date.now() + expiresIn * 1000,
    user: payload.user || null,
  };
}

async function authRequest(path, init) {
  const response = await fetch(SUPABASE_URL + path, {
    ...init,
    headers: {
      apikey: SUPABASE_KEY,
      "content-type": "application/json",
      ...init?.headers,
    },
  });
  const text = await response.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  if (!response.ok) {
    const error = new Error(
      body?.msg || body?.error_description || body?.message || text || "Request failed",
    );
    error.status = response.status;
    throw error;
  }
  return body;
}

async function refreshSession(session) {
  if (!session?.refreshToken) return null;
  try {
    const payload = await authRequest("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      body: JSON.stringify({ refresh_token: session.refreshToken }),
    });
    const next = toSession(payload);
    writeSession(next);
    return next;
  } catch {
    writeSession(null);
    return null;
  }
}

async function currentSession() {
  const session = readSession();
  if (!session) return null;
  if (session.expiresAt > Date.now() + 60_000) return session;
  return refreshSession(session);
}

function randomString(bytes) {
  const data = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(data, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Base64Url(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function startOAuth(provider) {
  const verifier = randomString(48);
  localStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, provider, at: Date.now() }));
  const challenge = await sha256Base64Url(verifier);
  const redirect = new URL("/account", location.href).toString();
  const target = new URL(SUPABASE_URL + "/auth/v1/authorize");
  target.searchParams.set("provider", provider);
  target.searchParams.set("redirect_to", redirect);
  target.searchParams.set("code_challenge", challenge);
  target.searchParams.set("code_challenge_method", "s256");
  location.assign(target.toString());
}

async function completeOAuth(code) {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(PKCE_KEY) || "null");
  } catch {
    stored = null;
  }
  localStorage.removeItem(PKCE_KEY);
  if (!stored?.verifier || Date.now() - stored.at > 10 * 60_000) {
    throw new Error("Sign-in link expired. Start again from this page.");
  }
  const payload = await authRequest("/auth/v1/token?grant_type=pkce", {
    method: "POST",
    body: JSON.stringify({ auth_code: code, code_verifier: stored.verifier }),
  });
  const session = toSession(payload);
  if (!session) throw new Error("Supabase did not return a session.");
  writeSession(session);
  return session;
}

async function render() {
  const session = await currentSession();
  if (!session) {
    ui.signedOut.classList.remove("hidden");
    ui.signedIn.classList.add("hidden");
    return;
  }
  ui.signedOut.classList.add("hidden");
  ui.signedIn.classList.remove("hidden");
  const email = session.user?.email || "Signed in";
  ui.accountEmail.textContent = email;
  ui.accountId.textContent = session.user?.id ? "id " + session.user.id.slice(0, 8) : "";
}

function setMode(next) {
  mode = next;
  const signup = next === "signup";
  ui.tabSignIn.setAttribute("aria-selected", String(!signup));
  ui.tabSignUp.setAttribute("aria-selected", String(signup));
  ui.submit.textContent = signup ? "Create account" : "Sign in";
  ui.password.autocomplete = signup ? "new-password" : "current-password";
  setMessage(ui.message, "");
}

ui.tabSignIn.addEventListener("click", () => setMode("signin"));
ui.tabSignUp.addEventListener("click", () => setMode("signup"));

ui.form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = ui.email.value.trim();
  const password = ui.password.value;
  if (!email || password.length < 8) {
    setMessage(ui.message, "Enter an email and a password of at least 8 characters.", "error");
    return;
  }
  ui.submit.disabled = true;
  setMessage(ui.message, "Working…");
  try {
    if (mode === "signup") {
      const confirmRedirect = encodeURIComponent(new URL("/account", location.href).toString());
      const payload = await authRequest("/auth/v1/signup?redirect_to=" + confirmRedirect, {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      const session = toSession(payload);
      if (session) {
        writeSession(session);
        await render();
        return;
      }
      setMessage(ui.message, "Check your inbox to confirm the address, then sign in.", "ok");
      setMode("signin");
      return;
    }
    const payload = await authRequest("/auth/v1/token?grant_type=password", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    const session = toSession(payload);
    if (!session) throw new Error("Supabase did not return a session.");
    writeSession(session);
    await render();
  } catch (error) {
    const detail = error?.message || "Request failed";
    if (/invalid login credentials/i.test(detail)) {
      setMessage(
        ui.message,
        "Email or password is incorrect. New here? Create an account.",
        "error",
      );
    } else if (/email not confirmed/i.test(detail)) {
      setMessage(ui.message, "Confirm your email first, then sign in.", "error");
    } else {
      setMessage(ui.message, detail, "error");
    }
  } finally {
    ui.submit.disabled = false;
  }
});

ui.github.addEventListener("click", () => void startOAuth("github"));
ui.google.addEventListener("click", () => void startOAuth("google"));

ui.signOut.addEventListener("click", async () => {
  const session = readSession();
  writeSession(null);
  setMessage(ui.sessionMessage, "Signed out.");
  await render();
  if (session?.accessToken) {
    void fetch(SUPABASE_URL + "/auth/v1/logout", {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, authorization: "Bearer " + session.accessToken },
    }).catch(() => {});
  }
});

ui.openApp.addEventListener("click", async () => {
  const session = await currentSession();
  if (!session) {
    setMessage(ui.sessionMessage, "Sign in again to continue.", "error");
    await render();
    return;
  }
  const params = new URLSearchParams({
    access_token: session.accessToken,
    refresh_token: session.refreshToken || "",
    expires_in: String(Math.max(0, Math.round((session.expiresAt - Date.now()) / 1000))),
    token_type: "bearer",
  });
  const desktopState = localStorage.getItem(DESKTOP_STATE_KEY);
  const desktopRedirect = validatedHandoffRedirect(localStorage.getItem(DESKTOP_REDIRECT_KEY));
  if (!desktopState && !desktopRedirect) {
    setMessage(
      ui.sessionMessage,
      "Open the PixCode app and choose Sign in there — it will bring you back here to connect.",
      "error",
    );
    return;
  }
  if (desktopState) params.set("state", desktopState);
  const target = desktopRedirect || "pixcode://auth-callback";
  localStorage.removeItem(DESKTOP_STATE_KEY);
  localStorage.removeItem(DESKTOP_REDIRECT_KEY);
  const separator = target.startsWith("http://") || target.startsWith("https://") ? "?" : "#";
  location.assign(target + separator + params.toString());
  setMessage(
    ui.sessionMessage,
    "Opening PixCode… if nothing happens, make sure the desktop app is installed.",
    "ok",
  );
});

async function completeHashSession(hashParams) {
  const accessToken = hashParams.get("access_token");
  if (!accessToken) return false;
  const expiresIn = Number(hashParams.get("expires_in")) || 3600;
  let user = null;
  try {
    user = await authRequest("/auth/v1/user", {
      method: "GET",
      headers: { authorization: "Bearer " + accessToken },
    });
  } catch {
    user = null;
  }
  writeSession({
    accessToken,
    refreshToken: hashParams.get("refresh_token") || null,
    expiresAt: Date.now() + expiresIn * 1000,
    user,
  });
  return true;
}

async function boot() {
  const params = new URLSearchParams(location.search);
  captureDesktopHandoff(params);
  if (params.get("mode") === "signup") setMode("signup");
  const hashParams = new URLSearchParams(location.hash.replace(/^#/, ""));
  const code = params.get("code");
  const errorDescription =
    params.get("error_description") ||
    params.get("error") ||
    hashParams.get("error_description") ||
    hashParams.get("error");
  if (errorDescription) {
    setMessage(ui.message, errorDescription, "error");
    history.replaceState(null, "", location.pathname);
  } else if (await completeHashSession(hashParams)) {
    setMessage(ui.sessionMessage, "Signed in.", "ok");
    history.replaceState(null, "", location.pathname);
  } else if (code) {
    try {
      await completeOAuth(code);
      setMessage(ui.sessionMessage, "Signed in.", "ok");
    } catch (error) {
      setMessage(ui.message, error?.message || "Sign-in failed.", "error");
    }
    history.replaceState(null, "", location.pathname);
  }
  await render();
  const hasHandoff =
    localStorage.getItem(DESKTOP_STATE_KEY) || localStorage.getItem(DESKTOP_REDIRECT_KEY);
  if (hasHandoff && (await currentSession()) && !sessionStorage.getItem("pixcode.handoff_tried")) {
    sessionStorage.setItem("pixcode.handoff_tried", "1");
    setMessage(ui.sessionMessage, "Signed in — returning you to PixCode…", "ok");
    setTimeout(() => ui.openApp.click(), 600);
  }
}

setInterval(() => {
  const session = readSession();
  if (session && Date.now() - session.expiresAt > SESSION_MAX_AGE_MS) writeSession(null);
}, 60 * 60_000);

void boot();
