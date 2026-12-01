# Context

Pi Emphasis changes how an assistant reply is drawn in Pi's terminal. Stored messages, `/copy`, and exports keep the source Markdown.

## Glossary

- **Pill**: `[[Word]]` in a reply, drawn as a rounded chip. Its color and icon come from its word.
- **Word**: the known term a pill starts with, such as Done or Needs you. Matching ignores case and extra spaces.
- **Detail**: text after the word inside the same pill, such as the "12/12" in "Passed 12/12".
- **Tone**: the color group a word belongs to: error, warning, success, danger, mode, owner, or neutral for any unknown word.
- **Synonym**: a word that is displayed as another word, so one state always reads the same (Completed is shown as Done).
- **Label**: a `##` heading, or bold text that opens a line or list item. A known label takes an icon.
- **Lead-in**: a bold word ending in a colon that introduces the action a pill calls for, such as "Check:".
- **Reply guidance**: the rules added to the system prompt as the `reply_style` section, in the terminal interface only.
- **Palette**: the colors taken from the current Pi theme. It is rebuilt when the theme changes.

## Rules and where each lives

The rules live in `index.ts`. Unit tests cover the rules, and the host test loads the extension in Pi.

- Which tone a word has, and which words agents are told to write: `VOCABULARY` (`core` is taught, `also` is only accepted), read by `toneOf`.
- Which icon a pill word has: `PILL_ICONS`.
- Which words are synonyms: `SYNONYMS`.
- Which labels take an icon: `LABEL_ICONS`, applied by `labelIconFor`.
- Which lead-in words take an icon after a pill: `ACTION_ICONS`.
- What the agent is told: `replyGuidance`, whose word lists are read from the tables above.
- How a pill label splits into icon, word and detail: `splitLabel`.
- What is left untouched (fenced code, inline code, explicit links, HTML, escaped markers): Fitch Pi's renderer, or `decorate` on official Pi.

## Border

Fitch Pi parses the reply once, then passes parsed spans to `renderDecorator` for display styling. Pi owns layout, clickable paths, and source selection. The decorator factory rebuilds the palette when Pi invalidates the render, such as after a theme change.

Official Pi uses `decorate` through its Markdown transformer API. This fallback reads the current theme colors, then parses the source to find spans it can style without changing Markdown structure.

Before each run in the terminal interface, the extension adds the reply guidance as one prompt section.
