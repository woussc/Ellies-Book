# Fonts

TabCheck bundles two commercial typefaces.

| Role | CSS token | Family | Files |
| :--- | :--- | :--- | :--- |
| Base text | `--font-base` | TT Norms | Regular (400), Medium (500), Bold (700) |
| Hero numbers and headings | `--font-hero` | Montreux Grotesk | Book (300), Regular (400–500), Demibold (600), Bold (700) |

Montreux Grotesk has no Medium cut, so the hero weight of 500 renders Regular.

## Licence

The owner confirmed on 2 Jan 2027 that the licence for these fonts allows public sharing and web use.

These font files are **not** covered by the repository's AGPL-3.0 licence. They stay under their own licence. Anyone who forks or redistributes the repository must check that licence for their own use.

## Where the files live

The font files are plain binary copies. Do not edit, convert or commit other copies.

| Location | Used by |
| :--- | :--- |
| `public/fonts/` | Web and GitHub Pages builds, loaded by `@font-face` in `app/book/tabcheck-tokens.css` |
| `ios/App/App/Fonts/` | iOS bundle |

`scripts/copy-fonts.mjs` copies the files from the local source directory into both places. The source directory is not part of the repository.

## How they load

- `app/book/tabcheck-tokens.css` declares every `@font-face` with `font-display: swap`.
- `--font-hero` and `--font-base` list the family first, then the system fallback stack (`SF Pro`, `Manrope`, `-apple-system`, `sans-serif`). The text shows in the fallback until the font loads.
- `--tc-font-hero` and `--tc-font-base` are aliases of the two tokens above.
- The files are `.otf`, copied as they are. No `.woff2` conversion was done and no converter dependency was added.
