# Design of the diary, version 3

One question per screen: what has to be done now. The nearest intake stands first, close up; everything else is quieter.

## Colour

Tokens live in `src/index.css`. Components use token names only, never hex values. The exceptions are the guide (`src/guide/`), which has one palette for both themes, and the PDF.

| Role | Light | Dark | Token |
|---|---|---|---|
| Ground | `#f2f0eb` | `#12211d` | `--bg` |
| Card, tab bar | `#ffffff` | `#1e3932` | `--surface` |
| Main card on the band | `#ffffff` | `#27493f` | `--lift` |
| Dark band on top | `#1e3932` | `#1e3932` | `--bar` |
| Action, active tab | `#00754a`, white text | `#7fd1ae`, dark text | `--green`, `--on-green` |
| Dose, section title | `#006241` | `#7fd1ae` | `--head` |
| Text, second text | `#212121`, `#5b5b5b` | `#f2f0eb`, `#b4c2bc` | `--ink`, `--soft` |
| Attention | `#7a4b00` on `#faf6ee` | `#e8cd98` on `#3a3220` | `--clay`, `--clay-bg` |
| Mistake, deletion | `#c82014` | `#ffb4a8` | `--red` |

Gold `#cba258` is for drawings only (light on the ribbon, clip of the icon), never for text or buttons. Red appears only for mistakes, deletion and danger. Colour never carries a meaning alone: there is always a word or an icon.

## Type

Manrope for everything, shipped with the app. Sizes: 13, 14, 16, 18, 21, 26, and 42 for the dose. Nothing is smaller than 13. Times and numbers use tabular figures. At most five sizes on one screen.

## Shape and space

Cards have a radius of 12 and one thin shadow, sheets 20. Buttons are pills. The page margin is 16. The main card overlaps the band by 58. No cards inside cards, no coloured side stripes, no gradients in text, no glass, no emoji.

- One filled button per screen, not counting «+». Others have a 1.5 px outline or no outline.
- A target is at least 48 px high; «Готово» is 60.
- Lists are rows with a line between them, not a card for each row.

## Motion

Movement explains what happened; it never decorates. Only `transform` and `opacity`, never `transition: all`, nothing grows from zero.

| What | Time |
|---|---|
| Press | 0.16 s, scale 0.96 |
| Check drawn, mark lands on the ribbon | 0.26 and 0.42 s |
| Sheet | 0.34 s |
| First drawing of a chart | up to 0.5 s |

With «reduce motion» everything becomes a short fade.

## The guide

`src/guide/Guide.tsx`: six scenes, 33 s without a touch. The light goes from morning to night, and the package, the ribbon and the seven dots stay the same objects from scene to scene. Moving actors use transitions, so a touch can turn them round at any moment. Rules: a title of at most eight words and one line under it, «Пропустить» always visible, example data marked «Пример», no real records, no brand on the package, sound off until asked for.

## Night and simple view

`html.night` replaces the colours with warm, dim ones (no blue, no green) and silences the chime. The simple view shows one intake with a dose of 38 px and two buttons of 80 and 64 px; the tab bar is gone until «Обычный вид» is pressed.

## Lessons and preparation

Six lessons in `src/screens/Lessons.tsx`, four beats of 3.2 s each, with a pause, a way back and a repeat. The preparation in `src/ui/StepScene.tsx` keeps one glass through all steps; the picture is chosen by the first action in the words of the card (`src/lib/steps.ts`) and never adds an amount of its own.

## Words

Russian, «вы», short whole sentences. A button says what will happen. An error says what to do. Seller's words are always labelled as the seller's. The app never praises, scolds or counts streaks.

## Checked by tests

`tests/e2e/audit.spec.ts` opens every screen in both themes and measures overflow, text size, target size, contrast (4.5, large text 3) and nameless buttons, and repeats the overflow check with text at 200%.

## Android widget

A white card (dark green in the dark theme) with the time in green, the name in bold and the dose under it. One round button with a check mark appears only when it is time. System font: widgets cannot use Manrope reliably. With the lock on, names are hidden unless the person turns them on.
