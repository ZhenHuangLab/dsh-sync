# Theme-Independent Web UI for a Git Config Sync Plugin

**Surfaces:** a `settings.section` ("Git Sync") and a `/sync` popupSelect decoration.
**Hard requirement:** adapt to any current/future theme/UI styling of the DeepSeek Harness web client; bind to no single theme.

This document is grounded in the actual shipped contracts of `@deepseek-ai/dsh-client-ui-theme`,
`dsh-client-ui-primitives`, `dsh-client-ui-settings`, `dsh-client-ui-commands`,
`dsh-client-ui-settings-general`, `dsh-client-ui-settings-models`, `dsh-client-ui-permission-presets`
and `docs/web-styling.md`. Every claim below was verified against those packages' type contracts,
bundled CSS, and registration code.

---

## 1. What the harness actually provides (facts the design must honor)

### 1.1 The theme system is a CSS-contract, not a JS runtime you must bind to

- Three layers of custom properties, all defined by the `ui-theme` token sheets on `body`:
  - `--dsw-static-*` — raw palette (mostly identical in light/dark). **Feature code must not use these.**
  - `--dsw-alias-*` — **semantic** tokens: `label-*`, `bg-*`, `border-*`, `interactive-bg-*`,
    `button-*`, `state-*`, `markdown-*`, `tooltip-bg`, `toast-bg`, `scrollbar-*`. These are the
    theme-independent vocabulary.
  - `--dsw-specific-*` — semantic but component-scoped (`sidebar-*`, `menu`, `tip`, `selector`).
    Usable, but prefer the alias layer.
  - Plus platform vars: `--dsw-font-family`, `--ds-font-family-code`, `--ds-ease-in-out`,
    `--ds-transition-duration[-fast|-slow]`, and the scrollbar rebinding pair
    `--dsh-scrollbar-thumb` / `--dsh-scrollbar-thumb-hover` / `--dsh-scrollbar-width`.
- Theming is applied as **DOM attributes**, never through a theme API: `html { color-scheme }` and
  `body[data-ds-dark-theme]`. The `ThemeRuntime` service (in the `ui-theme` client plugin) only
  owns the preference (`light` / `dark` / `system`, resolved via `prefers-color-scheme`) and
  persistence; `ui-layout`'s presenter writes the DOM. A synchronous bootstrap injects the same
  two DOM fields before the shell even loads.
- Built-in themes: exactly two — light (no attribute) and dark (`body[data-ds-dark-theme]`).
  **Third-party themes are an alias-override extension point** (`ui-theme` README: "registering
  one means overriding same-named alias variables; no validation exists that an override set is
  complete").
- The token sheets are always imported by the web shell's `base.css`; the *preference runtime* may
  be absent (remote browser) but the tokens are not. Feature code therefore depends on tokens, not
  on the theme plugin's presence.

**Consequence:** a plugin achieves theme independence by consuming `--dsw-alias-*` (and nothing
else color-related) and by never importing or reading the theme service, never reading
`data-ds-dark-theme`, never calling `matchMedia('(prefers-color-scheme: …)')`, and never writing
theme selectors in its own CSS. All of that is achievable and is the platform's intended mode.

### 1.2 Official UI primitives exist and are the sanctioned chrome

`dsh-client-ui-primitives` ships token-only React components: `Button` (variants `primary` /
`ghost` / `outline` / `toolbar`; sizes `md` 36px capsule / `sm` 28px), `Input` (optional leading
icon), `Menu` (items/separators/labels, `danger` rows, submenus, portal mode), `Modal` (mask,
Escape, aria-labelledby, `headless`), `Pill`, `StateDot` (`done`/`warning`/`ongoing`/`error`,
aria-hidden), `DisclosureRow` (24px controlled disclosure chrome), `Tooltip`, `Toast`,
`HoverCard`, `RiskConfirmation`, content blocks (`TerminalBlock`, `DiffBlock`, `ReadBlock`,
`SearchBlock`, `WebBlock`, `JsonTree`, markdown renderers), and a full icon set (`Icon*16` etc.).
`docs/web-styling.md` is explicit: **CSS Modules + `clsx`, no component library, no Tailwind.**

### 1.3 The two target surfaces are data/chrome separated

**`settings.section`** (contract in `dsh-client-ui-settings`): a `list`-kind, `root`-scope slot.
Registration options: `id` (nav key, drives the shell's `only` filter), `order` (nav position),
`label` (`string | () => string` — a thunk follows locale), `locale` (declares the injected `t`
seat), `inject` (business face factory), optional `store`. Owner props delivered to the component:
`{ close }` only. The shell renders `renderSlot('settings.section', { close }, { only: active })`
inside an 800px panel; sections draw **all** of their own internals. Canonical precedent: the
Models section (`id: 'models'`, `order: 10`, `label: () => t('nav')`, `inject: injected`, locale
namespace `settings.models`), whose content column is: `max-width: 720px`, flex column,
`gap: 12px`, `color: var(--dsw-alias-label-primary)`; title 16px/500/24px; intro 14px/22px
`label-tertiary`; caption notices 12px/18px in `state-warn-label` / `state-success-primary`;
error text 14px/22px `state-error-primary`; action rows flex-end with a `min-width: 120px`
primary button that goes `width: 100%` under `@media (width <= 560px)`. Rows separate with
`border-bottom: 1px solid var(--dsw-alias-border-l2)` (the Appearance-row pattern).

**`/sync` decoration** (contract in `dsh-client-ui-commands`): `ctx.commandUi.decorate({ name,
available, ui: { kind: 'popupSelect', options(session, signal), onSelect(option, session) } })`.
The popup **shell is owned by ui-commands** and self-registers into `conversation.input.overlay`;
the plugin supplies **data only**: `SelectOption[]` with `id`, `label`, `detail?`, `active?`,
`confirmation?` (`title`, `description`, `acknowledgeLabel`, `cancelLabel`, `confirmLabel`). The
shell owns search/filter, keyboard navigation, focus, loading/empty/applying states, the
in-page risk gate, aria (search, listbox, overlay labels — all from the `command` locale), and
token styling. The canonical precedent is the `/permission` decoration: rows carry `label` +
optional `detail` + `active` for the current value + `confirmation` for the dangerous option;
`onSelect` submits a completed command line (`live.command('/permission ' + option.id)`) and
throws on `!result.ok` or `!result.value.matched`. **A decoration never manufactures a menu row:
a `/sync` name with no host catalog entry never fires** — the plugin needs a host `/sync` command
(its own host half) or must `register` a client contribution instead.

### 1.4 Durable per-feature settings

`ctx.settingsScope.bind({ namespace, decode? })` (service provided by `ui-settings`) returns a
reactive `SettingsScope<T>` mirroring one Host namespace: snapshot `{ status: 'loading' |
'ready' | 'unavailable', value, base, user, revision, writable, mode: 'host' | 'memory' }`;
`set(field, value)` / `unset(field)` are revision-fenced queued writes (`settings-conflict` on a
stale revision). `status: 'unavailable'` / `writable: false` (remote browser, memory mode) must
render read-only UI.

---

## 2. What "theme-independent" can realistically mean here

It is a **binding property, not a visual property**. Concretely:

| Claim | Realistic? | Why |
|---|---|---|
| Correct in light and dark | **Yes, automatically** | Alias tokens remap under `body[data-ds-dark-theme]`. |
| Correct under any *future* built-in theme | **Yes, if** it remaps the alias layer (the documented extension contract) | Consuming only `--dsw-alias-*` means the theme does the rest. |
| Correct under a *broken/incomplete* third-party theme | **No, and not your job** | Override sets are unvalidated; mitigate by using only core aliases every complete theme must supply (`label-*`, `bg-layer-*`, `border-l*`, `interactive-*`, `state-*`, `button-*`). |
| No JS dependency on the ui-theme runtime | **Yes, and it is the intended mode** | CSS variables are the only coupling; the preference service and DOM presenter stay out of feature code. |
| Same pixels in every theme | **No — that is the opposite of the goal** | The UI must *differ* per theme; "independent" means the theme owns the difference. |
| Works when the theme plugin is absent | **Yes, gracefully** | Tokens come from shell CSS; missing preference defaults to light. Never gate behavior on theme. |
| OS high-contrast / forced-colors | **Partial** | The shipped sheets contain no `forced-colors` rules; native controls adapt via `color-scheme`, custom chrome follows tokens. Don't depend on forced-colors for correctness. |

**Definition for this plugin:** *the Git Sync UI binds exclusively to the harness semantic
CSS-contract layer (alias tokens + official primitives), never to palette values, literal colors,
theme selectors, or the theme runtime; its behavior, layout, a11y, and motion are theme-agnostic;
and it degrades to a readable, operable surface when a theme is missing or incomplete.*

---

## 3. Strategy evaluation

| Strategy | Verdict | Notes |
|---|---|---|
| **Official UI primitives** | **Primary strategy — required** | `Button`, `Input`, `Menu`, `Modal`, `Pill`, `StateDot`, `DisclosureRow`, `Tooltip`, `Toast`, `RiskConfirmation`. They encapsulate tokens, hover/active/disabled/focus states, and a11y. If a primitive fits, use it; never hand-roll its chrome. |
| **Semantic CSS custom properties** | **Mandatory substrate** | Only `--dsw-alias-*` (+ `--dsw-specific-*` where the role is genuinely component-specific). Never `--dsw-static-*`, never hex/rgb literals. One local custom property per component is allowed **only** for layout-contract values (gaps, widths), never colors. |
| **CSS `color-scheme`** | **Rely on it, don't fight it** | The presenter sets `html { color-scheme }`. Native controls, scrollbars, and form widgets follow the *resolved* theme for free — including OS dark and forced-colors adaptation. The plugin must not set it (theme owner's job) but should prefer native widgets where no primitive exists. |
| **`currentColor`** | **Limited, complementary** | Right for icons/chevrons inheriting text color (primitives already do this). Wrong as a general color scheme: hover fills, borders, and state colors need explicit semantic tokens, not text color. |
| **Native controls** | **Yes, with `color-scheme`** | A checkbox or `<select>` left native inherits theme + high-contrast adaptation automatically. A custom-styled control must reproduce every state with tokens — more code, more risk. Use native unless the primitive exists. |
| **Accessibility** | **Process requirement** | `StateDot` is aria-hidden → pair with text; async outcomes in `aria-live="polite"` regions; destructive/force actions behind confirmation that names the target; keyboard parity for hover-only controls; never `outline: none` without a token-visible replacement. |
| **Responsive layout** | **Layout requirement** | Content column `max-width: 720px`; gap-based flex; stack full-width primary actions under `@media (width <= 560px)` (the platform's own breakpoint style); no fixed px widths on interactive elements beyond the size roles the primitives already provide. |
| **Reduced motion** | **Preserve, don't add** | Motion rides `--ds-ease-in-out` / `--ds-transition-duration*`. Do not add keyframes, literal durations, or autoplaying animation; prefer `StateDot` `ongoing` for in-flight states. |
| **High contrast** | **Token + native strategy** | No `forced-colors` rules ship with the theme sheets, so: state must never rely on color alone (dot + text, checkmarks), focus via outline/border (not box-shadow-only), native widgets for OS-level adaptation. |
| **Slot ownership** | **Structural requirement** | CSS Modules + `clsx`: hashed class names injected as `<style data-plugin-css>` tags — no global selectors, no leakage, no collisions. Render only your registered content; never style or reach into shell chrome. |
| **No dependency on ui-theme runtime** | **Required and achievable** | No import of the theme service, no `matchMedia` scheme reads, no `data-ds-dark-theme` reads in JS, no `body[data-…]` selectors in CSS. Enforce with a lint rule (see §5). |

---

## 4. Design: component layout

### 4.1 Surface A — `settings.section` "Git Sync"

**Registration** (mirrors the Models section exactly):

```ts
// index.ts — browser half
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Git Sync page copy. */
    'settings.gitSync': GitSyncKey;
  }
}

export function apply(ctx: ClientContext): void {
  const settings = ctx.settingsScope.bind({ namespace: 'git-sync', decode: decodeGitSync });
  const controller = new GitSyncStore(ctx, settings);   // store seat: load once, refresh on
                                                        // forwarded invalidations (never on open)
  const injected = () => ({
    controller,
    useSnapshot: bindSnapshotSelector(controller),       // uSES hook
    api: ctx.remote,                                      // typed host remote (gitSync.*)
    t,
  });
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'git-sync',
    order: 20,
    label: () => t('nav'),                                // thunk follows locale
    locale: 'settings.gitSync',
    inject: injected,
  }, SyncSection));
}
```

**Component tree** (all chrome from primitives + alias tokens; CSS module `sync-section.module.css`):

```
SyncSection                      // slot component; renders null until inject face lands
└─ section (flex column, gap 12, max-width 720, color label-primary)
   ├─ h2.title                   16px/500/24px, label-primary
   ├─ p.intro                    14px/22px, label-tertiary
   ├─ SyncStatusRow              StateDot(state) + text 14/22 label-secondary
   │                             (dot aria-hidden; text carries meaning; border-bottom border-l2)
   ├─ repo list
   │  └─ RepoRow (per configured repo)
   │     ├─ name 14px/500 label-primary · path 12px/18px label-tertiary
   │     ├─ StateDot per-repo state + text
   │     └─ actions: Button ghost sm "Sync" / ghost sm "Push" (Menu for advanced)
   ├─ AutoSyncControl             native checkbox + label 14/22 label-primary
   │                             (native widget → color-scheme themes it; label pairs it)
   ├─ DefaultRemoteField          Input (icon) or Menu, labeled
   ├─ SyncActions
   │  ├─ Button primary md "Sync now"   (useInvoke; disabled while pending)
   │  ├─ p.savedNotice 12px/18px state-success-primary  (aria-live="polite")
   │  └─ p.error      14px/22px state-error-primary     (aria-live="polite")
   └─ p.notice (when !writable)  12px/18px state-warn-label  ("writes are process-local")
```

- **Status** = `StateDotState` (`done`/`warning`/`ongoing`/`error`) → maps 1:1 to the four
  semantic states; never a custom color.
- **Writes** go through `scope.set('repos', …)` (revision-fenced). A `settings-conflict`
  surfaces as the inline error with a retry; the section re-renders from pushed invalidations,
  never by polling.
- **Empty state**: intro copy + primary CTA; **error state**: inline error text + retry button.
- **Motion**: `ongoing` dot only; transitions (if any) use `--ds-transition-duration-fast`.
- **Responsive**: actions flex-end → full-width stack under `width <= 560px`.
- `close` owner prop: optional "Sync & close" flow may use it; default flows stay in-panel.

### 4.2 Surface B — `/sync` popup decoration

```ts
ctx.effect(() => command.decorate({
  name: 'sync',
  // Gate on capability presence (like /permission gates on its projection):
  available: (session) => gitSyncAvailable(session),
  ui: {
    kind: 'popupSelect',
    options: (session, signal) => buildSyncOptions(session, signal, t), // plain SelectOption[]
    onSelect: async (option, session) => {
      const live = sessionFor(session);
      if (!live) throw new Error('session not materialized');
      const result = await live.command(`/sync ${option.id}`);   // e.g. pull | push | push-force
      if (!result.ok) throw new Error(`${result.error.code}: ${result.error.message}`);
      if (!result.value.matched) throw new Error('host offers no /sync command');
    },
  },
}), 'git-sync: /sync decoration');
```

**Rows are data only** — this is the theme-independence win, not a limitation:

```
{ id: 'status',     label: t('row.status'),     detail: t('row.status.detail'), active: true }
{ id: 'pull',       label: t('row.pull'),       detail: t('row.pull.detail') }
{ id: 'push',       label: t('row.push'),       detail: t('row.push.detail') }
{ id: 'push-force', label: t('row.pushForce'),
  detail: t('row.pushForce.detail'),
  confirmation: { title, description, acknowledgeLabel, cancelLabel, confirmLabel } }  // shell-owned risk gate
```

The shell supplies the search box, listbox semantics, keyboard model, empty/loading/applying
states, the confirmation gate, and all styling. **The plugin contributes zero CSS and zero custom
DOM for this surface.**

---

## 5. Implementation rules (enforceable)

1. **Tokens only, semantic only.** Every color/typography/border value comes from
   `--dsw-alias-*` (fallback allowed via `var(--x, …)` only for resilience, never to inject a
   literal color). Zero `--dsw-static-*`, zero hex/rgb, zero `currentColor`-as-scheme.
2. **No theme selectors in feature CSS.** No `body[data-ds-dark-theme]`, no `@media
   (prefers-color-scheme)`, no `[data-theme]` — light/dark belong to the theme owner.
3. **CSS Modules + `clsx` only.** Hashed classes, `data-plugin-css` style tags, no global or
   element-type selectors, no selectors escaping your subtree, never style shell chrome.
4. **Prefer primitives.** `Button`/`Input`/`Menu`/`Modal`/`Pill`/`StateDot`/`DisclosureRow`/
   `Tooltip`/`Toast`/`RiskConfirmation` where a role matches; hand-rolled chrome only when no
   primitive exists, and then only from alias tokens.
5. **Native widgets where no primitive exists** (checkbox/select) — let `color-scheme` theme
   them; never repaint them with custom colors.
6. **No ui-theme runtime dependency.** No import of the theme package's client, no
   `matchMedia('(prefers-color-scheme)')`, no reads of `document.body.dataset`, no theme
   branching in JS. Behavior is theme-identical by construction.
7. **Typography via the platform's role pairs** (16/500/24 title · 14/22 body · 12/18 caption ·
   14/22 error · 14/24 intro) — the roles the shipped sections use.
8. **State via semantics only.** `StateDot` states and `state-success|warn|error|business-*`
   tokens; never derive status colors from palette.
9. **Focus & keyboard.** Visible focus on every interactive element; hover-only controls get
   keyboard equivalents; destructive actions are confirmed with the target named in the copy.
10. **Async status is announced.** `aria-live="polite"` regions for sync outcomes; dot state
    always duplicated in text (dot is aria-hidden).
11. **Reduced motion preserved.** No custom keyframes or literal durations; in-flight states
    via `StateDot` `ongoing`; any transition uses `--ds-transition-duration*` + `--ds-ease-in-out`.
12. **Responsive.** `max-width: 720px` content column; gap-based flex; full-width primary
    actions under `@media (width <= 560px)`; no fixed px widths on controls beyond primitive
    size roles (36/28).
13. **Slot ownership.** Register only your `settings.section` entry and your decoration; your
    CSS touches only your own classes; `renderSlot` only for children you actually declared.
14. **Durable writes are fenced.** Render `writable === false` / `status === 'unavailable'` as
    read-only with a warn notice; surface `settings-conflict` inline; never assume write success.
15. **Localization.** All copy through the declared locale namespace (`t` seat); nav label is a
    thunk so locale changes re-render the nav without shell cooperation.
16. **Lint enforcement.** Add stylelint rules: no-hex-color, no-color-literals, no
    `data-ds-dark-theme`/`prefers-color-scheme` selectors in feature CSS; a repo grep guard
    against importing the theme client package from feature code.

---

## 6. Critique: what will actually break you

1. **"Theme-independent" is about binding, not pixels.** Copying a screenshot color into the
   plugin is the one unforgivable act; using `--dsw-static-*` is the second. Both survive review
   unless linted.
2. **The popup is deliberately chrome-less for you.** `SelectOption` has no icon and no custom
   render slot. Don't smuggle visuals into `label`/`detail` (emoji, colored prefixes): it breaks
   screen-reader output and hard-codes a look. The constraint *is* the independence guarantee.
3. **The decoration is hostage to a host `/sync` row.** A decoration never manufactures a menu
   row — no host command, no popup, silently. Ship the host half that registers `/sync`, or
   `register` a client contribution instead and make `available()` honest.
4. **Third-party themes are unvalidated.** A theme that omits an alias you use leaves
   `var()` undefined. Mitigation: use only the core alias families every complete theme must
   remap, and (optionally) `var(--dsw-alias-x, var(--dsw-alias-label-primary))`-style fallbacks —
   never a literal fallback.
5. **`color-scheme` is the presenter's property.** If the theme plugin is absent, `color-scheme`
   may be unset; native widgets then follow the OS. That is acceptable degradation — but never
   compute layout or behavior from `color-scheme`.
6. **No `forced-colors` support ships in the sheets.** High-contrast correctness therefore rests
   on tokens + native controls + non-color state cues. Do not add your own `forced-colors` rules
   (theme-owner territory) unless you also keep the token fallback.
7. **Global styles can still reach you.** A theme's global `input { … }` can restyle your native
   widget; a global `a` color can tint your links. Mitigate with primitives (scoped classes) and
   by giving any raw native element its own class.
8. **Reactivity traps.** Read snapshots through the bound hook (stable reference), refresh on
   pushed invalidations only (never on open), and render `null` until the inject face is ready —
   the Models section pattern. A section that fetches on open wastes a round trip on an
   unopened page.
9. **Don't animate.** The platform's motion tokens already encode the curve and any future
   reduced-motion gating; a custom spinner is the classic theme-independence and a11y leak.
10. **Test the attribute, not the preference.** The cheapest theme-independence test: render
    every surface, toggle `document.body.dataset.dsDarkTheme = ''`/`'true'`, and assert (a) no
    contrast < 4.5:1 on text, (b) no layout shift, (c) identical behavior/aria. Also smoke
    reduced-motion, 320px width, keyboard-only, and `writable:false` snapshots.

---

## 7. Verification checklist

- [ ] Zero hex/rgb/`--dsw-static-*` in feature CSS (lint-enforced).
- [ ] Zero `data-ds-dark-theme` / `prefers-color-scheme` selectors in feature CSS.
- [ ] No import of `@deepseek-ai/dsh-client-ui-theme` client anywhere in the plugin.
- [ ] Section registers `settings.section` with thunk `label`, declared locale, inject face.
- [ ] Section renders `null` pre-inject; refreshes only on forwarded invalidations.
- [ ] All interactive chrome via primitives; checkbox/select left native.
- [ ] `StateDot` + text for every status; `aria-live` for async outcomes; confirmation names
      the target.
- [ ] `!writable` renders read-only + warn notice; `settings-conflict` surfaces inline.
- [ ] Decoration gates on capability; `onSelect` throws on `!ok`/`!matched`; rows carry no
      visuals beyond `label`/`detail`/`active`/`confirmation`.
- [ ] Light/dark attribute-toggle snapshot passes (contrast, layout, behavior).
- [ ] Reduced-motion, 320px, keyboard-only, high-contrast smoke pass.
