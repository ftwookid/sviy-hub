---
paths:
  - "app/**/*.tsx"
  - "components/**/*.tsx"
  - "app/globals.css"
  - "tailwind.config.ts"
---

# UI rules — every screen

The app is used on a phone (Ivan's is 430×932). Vertical space is the scarcest
thing: about 700px decides whether a number is seen. Ivan has asked for these
rules ~25 times; reading them is not applying them.

## The gate — answer before writing layout and again before committing

1. More than two top-level cards? Related blocks go in **one** card split by
   `border-t`, not a stack of cards.
2. Does every row use its full width? Content hugging the left 10% of a full-width
   card is the most-named failure. Numbers go in a divided strip across the row.
3. Is a permanent row spent on navigation? A full-width segmented bar for two
   tabs is 48px of tax on every visit; rare destinations are a small header
   control or a stage you drill into (with a back arrow).
4. Can the screen's answer be read without scrolling on 390×700?
5. Entry forms, history and setup collapse; what the page exists to show never does.
6. Measured at 390 and 430 with a screenshot read back (see Verifying).

A screen failing any of these is not finished; "polish later" is not allowed.

## Space and navigation

- Count visits, not features: the most frequent action costs one tap and no
  navigation. Let state talk (an input until today's value exists, then the value).
- One row of navigation per level; never two segmented rows stacked. If both a
  "who" and a "what" switch are needed, they share a line.
- No heading repeating the tab you are on; nothing stated twice.
- Stats go in a divided strip (`StatStrip` + `Stat` in
  `components/health/primitives.tsx`), not a grid of cards.
- No reserved-but-empty rows; a sub-label that is blank half the time does not
  hold its space.
- Two honest items beat three padded ones.
- Shrinking chrome is the last move, after the structure is right.
- A control that changes what you see shows the options (a list with a tick),
  never a blind toggle that cycles.
- No prose verdicts anywhere: show figures, never tell the reader what to conclude.
- `PageHeader` row is always 44px; its bottom gap belongs to the header. Health's
  `DetailHeader` takes the same slot at the same height.

## Touch, forms and motion

- Tap targets ≥ 44px. A small visible control gets a transparent hit area
  (padding + equal negative margin); its one child is what is painted, and
  `.focus-ring-child` puts the focus ring on the child. A `hover:bg-*` on the
  whole hit area is wrong.
- Form controls are never under 16px on a phone (iOS zooms and never zooms back).
  The floor is one rule in `globals.css` keyed on `pointer: coarse`; do not fight
  it. `input-display` opts a deliberately larger field out. Never use
  `maximum-scale=1`.
- In a form inside a scrolling panel, nothing the user must reach goes below the
  field being typed in (the iOS keyboard covers it): actions go above the field
  (`FormHeader` pattern). From `sm` one row is fine, via `order`.
- Dates use `DateField`, never a bare `<input type="date">`.
- Destructive actions go through `ConfirmDialog` (variant `destructive`, red at
  rest) naming what will be lost. A delete that is already the second step inside
  an opened edit form needs no dialog.
- Motion: nothing scales. Press is `opacity: 0.72`; colour changes use
  `transition-colors duration-200 ease-out`; panels fade and move a few px
  (`.sheet-panel`, `.slide-over-panel`, `.popover-panel`, off under reduced
  motion). No hover lift — deepen the shadow instead. Only exception: the
  `MobileTabBar` selection pill's squash-and-stretch. It licenses nothing else.

## Overlays

- Every overlay calls `useScrollLock` (ref-counted; `position: fixed` on body,
  which is what iOS honours). Pass "is this overlay on screen", not the
  `useEscapeKey` flag (that goes false mid-save).
- Scrollers built with `overflow-*-auto` utilities get `overscroll-behavior:
  contain` from `globals.css`; one built another way must set it itself.
- A `fixed` overlay rendered inside `.slide-over-panel` or `.sheet-panel` must be
  portalled to `body` (the panel's animation leaves a transform that becomes the
  containing block).
- `ConfirmDialog`'s backdrop stops the click so it never closes the panel behind it.
- Full height is `.min-h-viewport` (dvh), never `min-h-screen`/`100vh` (iOS adds
  a phantom ~99px and Safari restores a scrolled-away header on reload).

## Type scale — never write `text-[…px]`

Tokens in `tailwind.config.ts`, named for what a thing is:
`micro` 10 (smallest, uppercase only) · `caption` 11 (uppercase captions, badges)
· `meta` 12 (secondary note on a row) · `list` 13 (dense list rows) · `body` 14
(running text, buttons, a block's total) · `label` 15 (form controls, block
heading inside a card) · `subhead` 17 (card title and its total) · `figure` 19
(standalone number in a tile) · `figure-lg` 22 (the number a card exists to show)
· `display-sm` 26 (panel titles, weigh-in field) · `display` 30 (page title) ·
`display-lg` 34 (page title from `sm`).

If none fits, add a named step here once; never a thirteenth arbitrary size.
`body` stays 16px as the root. Line-height is not paired with the tokens yet —
if that pass is done, do it one surface at a time, measured.

Weight: 400 `font-normal` for reading text, 500 `font-medium` for labels,
captions, buttons, chips, 600 `font-semibold` for every h1/h2/h3 and every figure
at `figure` size and up. Nothing above 600. Instrument Sans is loaded as the
variable axis (no `weight` list), otherwise 600/700 silently render as 500.

## Verifying a UI change

Never hand back an unrendered UI change. Render it in Chromium and measure:

- Install playwright to a temp prefix (`npm i playwright --prefix <tmp>`; the
  browsers on this PC are already in `%LOCALAPPDATA%\ms-playwright`), run
  `npm run dev`, then `NODE_PATH=<tmp>/node_modules node scripts/verify-ui.mjs
  <urls> --selectors "<css>" --widths 390,430,768,1280`. Emulate touch
  (`isMobile`/`hasTouch`) so `pointer: coarse` rules apply. Read the screenshots back.
- Anything with a responsive class is measured at both widths, and the check
  reads computed colour as well as size (a nonexistent class still renders text).
- Anything interactive goes through `--states` (rest/hover/press/focus: hit area
  vs painted box).
- Charts: assert the marks agree with the data (one row/dot/figure per month, the
  polyline passes within 2px of every dot, nothing clipped, no sideways scroll).
- Playwright's `page.click()` scrolls first; use `element.click()` inside
  `page.evaluate` when scroll position is being measured.
- Behind auth with no session: a temporary route under `app/` rendering the real
  components with mock props proves geometry — delete it before committing.
- With real data: from a throwaway script in the repo root, read `.env.local`,
  service-role `auth.admin.generateLink({type:"magiclink", email})`, anon
  `auth.verifyOtp({token_hash, type:"magiclink"})`, write
  `{key:"sb-<ref>-auth-token", session}` to `public/devsession.local.json`, load it
  into `localStorage` in the page. Delete the script and the JSON immediately
  (live refresh token). Never type a password.
