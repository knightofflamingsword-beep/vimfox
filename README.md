# Vimfox

Vimfox adds keyboard-first, Vim-like navigation to Firefox.

## Install temporarily

1. Download or clone this repository.
2. Open `about:debugging#/runtime/this-firefox` in Firefox.
3. Choose **Load Temporary Add-on…**.
4. Select this repository's `manifest.json`.

A temporary add-on is removed when Firefox restarts. For everyday use, the extension needs to be packaged and signed for distribution.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `h`, `j`, `k`, `l` | Smooth horizontal / vertical scrolling |
| `d`, `u` | Scroll half a viewport down / up with frame-rate-independent easing |
| `gg`, `G` | Go to the top / bottom of the current scroll container |
| `f`, `F` | Show link hints; `F` opens links in a new tab |
| `/`, `?` | Search forward / backward |
| `n`, `N` | Next / previous search match |
| `gi` | Focus the first visible text input |
| `Tab`, `Shift+Tab` after `gi` | Move between visible text inputs |
| `i`, `Esc` | Enter / leave insert mode |
| `J`, `K` | Previous / next tab |
| `H`, `L` | Back / forward in history |
| `Esc` | Close hints/search and clear the current search highlight |

Shortcuts are ignored while typing in regular input, textarea, select, or content-editable fields. Key detection uses physical key codes, so the main shortcuts also work with a non-English keyboard layout.

## Settings

Open **Add-ons and themes → Vimfox → Preferences** (or the extension's options page) to change:

- scroll speed;
- scroll acceleration / smoothing;
- minimum key press duration;
- characters used by link hints.

Settings are stored locally with `browser.storage.local`.

## Compatibility and limitations

- The extension targets Firefox and uses the Firefox `browser.*` WebExtension APIs.
- Link hints and text search traverse open Shadow DOM roots. Closed Shadow DOM is not accessible to extensions.
- Firefox internal pages and other browser-privileged pages do not permit content scripts.
- When the CSS Custom Highlight API is unavailable, Vimfox draws non-selecting overlay highlights instead of changing the page's text selection.
- New-tab link opening is handled by the background script through `browser.tabs.create()`.

## Tests

Requires Node.js 18 or newer. The test suite checks the key-prefix state machine, manifest file references, and JavaScript syntax:

```sh
npm test
```

Firefox add-on ID for signed builds: `{e212ad87-1c76-5657-9dd5-ecdb5615609c}`.
