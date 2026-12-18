// Sign-in, the forced first password change, and the account menu.
// The password goes to the API once and is never kept by this page; the session is an HttpOnly cookie.

import { api, ApiError } from "../api";
import { store } from "../store";
import { attempt, h, toast } from "./dom";
import { figMark, icon } from "./icons";

const MIN_PASSWORD = 12;

let gate: HTMLElement | null = null;

function showGate(content: HTMLElement): void {
  gate?.remove();
  gate = h("div", { class: "gate", role: "dialog", "aria-modal": "true", "aria-labelledby": "gate-title" }, content);
  document.body.append(gate);
  document.body.classList.add("gated");
}

export function hideGate(): void {
  gate?.remove();
  gate = null;
  document.body.classList.remove("gated");
}

function errorLine(): HTMLElement {
  return h("p", { class: "form-error", role: "alert", "aria-live": "assertive" });
}

/** The sign-in screen. Resolves the page by reloading, so every part of the office starts from a clean state. */
export function showSignIn(): void {
  if (gate?.dataset.kind === "signin") return;
  store.stop();
  const email = h("input", { type: "email", name: "email", autocomplete: "username", required: true, placeholder: "you@yesfig.com", id: "signin-email", inputmode: "email", autocapitalize: "none", spellcheck: "false" });
  const password = h("input", { type: "password", name: "password", autocomplete: "current-password", required: true, id: "signin-password" });
  const error = errorLine();
  const button = h("button", { class: "btn primary", type: "submit" }, "Sign in");
  const form = h(
    "form",
    {
      class: "gate-card",
      onsubmit: (e: Event) => {
        e.preventDefault();
        error.textContent = "";
        button.setAttribute("disabled", "");
        api
          .login(email.value.trim(), password.value)
          .then(() => location.reload())
          .catch((err: unknown) => {
            button.removeAttribute("disabled");
            password.value = "";
            password.focus();
            error.textContent =
              err instanceof ApiError && err.status === 429
                ? "Too many attempts. Wait a few minutes, then try again."
                : err instanceof ApiError && err.status === 401
                  ? "That email and password do not match an account."
                  : `Could not sign in: ${err instanceof Error ? err.message : String(err)}`;
          });
      },
    },
    h("div", { class: "gate-brand" }, figMark(40), h("h1", { id: "gate-title" }, "YesFig Office")),
    h("p", { class: "hint" }, "Sign in to see the team, approve their work and manage what the office can read."),
    h("label", { for: "signin-email" }, "Email"),
    email,
    h("label", { for: "signin-password" }, "Password"),
    password,
    error,
    button,
    h("p", { class: "meta" }, "No account? Ask someone who already has one to add you in Setup → People."),
  );
  showGate(form);
  gate!.dataset.kind = "signin";
  email.focus();
}

function passwordFields(prefix: string) {
  const next = h("input", { type: "password", autocomplete: "new-password", required: true, minlength: MIN_PASSWORD, id: `${prefix}-new` });
  const again = h("input", { type: "password", autocomplete: "new-password", required: true, minlength: MIN_PASSWORD, id: `${prefix}-again` });
  const check = (): string => {
    if (next.value.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters. A few unrelated words work well.`;
    if (next.value !== again.value) return "The two new passwords are not the same.";
    return "";
  };
  return { next, again, check };
}

/** Shown when the account still has the temporary password someone else created. Nothing else works until it is changed. */
export function showPasswordChange(): void {
  if (gate?.dataset.kind === "password") return;
  const current = h("input", { type: "password", autocomplete: "current-password", required: true, id: "first-current" });
  const { next, again, check } = passwordFields("first");
  const error = errorLine();
  const form = h(
    "form",
    {
      class: "gate-card",
      onsubmit: (e: Event) => {
        e.preventDefault();
        const problem = check();
        if (problem) return void (error.textContent = problem);
        api
          .changePassword(current.value, next.value)
          .then(() => location.reload())
          .catch((err: unknown) => (error.textContent = err instanceof Error ? err.message : String(err)));
      },
    },
    h("div", { class: "gate-brand" }, figMark(40), h("h1", { id: "gate-title" }, "Choose your own password")),
    h("p", { class: "hint" }, "You signed in with a temporary password. Replace it now; the temporary one stops working."),
    h("label", { for: "first-current" }, "Temporary password"),
    current,
    h("label", { for: "first-new" }, "New password"),
    next,
    h("label", { for: "first-again" }, "New password again"),
    again,
    error,
    h("button", { class: "btn primary", type: "submit" }, "Save and continue"),
    h("button", { class: "btn ghost", type: "button", onclick: () => void signOut() }, "Sign out"),
  );
  showGate(form);
  gate!.dataset.kind = "password";
  current.focus();
}

export async function signOut(): Promise<void> {
  store.stop();
  await api.logout().catch(() => undefined);
  location.reload();
}

function changePasswordDialog(): void {
  const current = h("input", { type: "password", autocomplete: "current-password", required: true, id: "cp-current" });
  const { next, again, check } = passwordFields("cp");
  const error = errorLine();
  const dialog = h("dialog", { class: "sheet", "aria-labelledby": "cp-title" });
  dialog.append(
    h(
      "form",
      {
        class: "stack",
        onsubmit: (e: Event) => {
          e.preventDefault();
          const problem = check();
          if (problem) return void (error.textContent = problem);
          api
            .changePassword(current.value, next.value)
            .then(() => {
              dialog.close();
              toast("Password changed. Other devices were signed out.");
            })
            .catch((err: unknown) => (error.textContent = err instanceof Error ? err.message : String(err)));
        },
      },
      h("h2", { id: "cp-title" }, "Change password"),
      h("label", { for: "cp-current" }, "Current password"),
      current,
      h("label", { for: "cp-new" }, "New password"),
      next,
      h("label", { for: "cp-again" }, "New password again"),
      again,
      error,
      h("div", { class: "actions" }, h("button", { class: "btn primary", type: "submit" }, "Change password"), h("button", { class: "btn quiet", type: "button", onclick: () => dialog.close() }, "Cancel")),
    ),
  );
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

/** The round button in the top bar: who is signed in, with password and sign-out. */
export function accountButton(): HTMLElement | null {
  const u = store.user;
  if (!u) return null;
  const menu = h("div", { class: "menu", id: "account-menu", popover: "auto" });
  menu.append(
    h("div", { class: "menu-head" }, h("b", {}, u.name), h("span", { class: "meta" }, u.email)),
    h("button", { class: "menu-item", onclick: () => (menu.hidePopover(), changePasswordDialog()) }, icon("key", 16), "Change password"),
    h("button", { class: "menu-item", onclick: () => void attempt(signOut) }, icon("out", 16), "Sign out"),
  );
  const initial = (u.name || u.email).trim().charAt(0).toUpperCase() || "?";
  const wrap = h("div", { class: "account" }, h("button", { class: "account-btn", popovertarget: "account-menu", "aria-label": `Account: ${u.name}`, title: u.name }, initial), menu);
  return wrap;
}

