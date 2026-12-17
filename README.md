# MDSeeker

[![Version](https://img.shields.io/badge/version-0.2.0-blue.svg)](https://github.com/devson/mdseeker)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078d4.svg)](https://microsoft.com/windows)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

**MDSeeker** is a blazing-fast, lightweight, Windows-first **Markdown & JSON viewer and live editor** engineered with **Rust**, **Tauri 2**, and **React 19**. It delivers a clean Windows 11 Fluent-inspired workspace with real-time split preview, interactive JSON graph/tree visualization, multi-document tabs, and atomic file saving.

---

## Key Features

- **Live View + Edit with Real-Time Split Preview**: Edit Markdown and JSON in **CodeMirror 6** with instant side-by-side preview, synchronized scrolling, and race-safe live AST updates.
- **Interactive JSON Graph & Tree Visualizer**: Inspect raw `.json` files with a pan-and-zoom node-graph canvas, collapsible tree view, color swatches, Format/Minify tools, and graceful invalid-JSON error banners.
- **Rich Markdown Rendering**: Full CommonMark & GFM support with Rust `syntect` syntax highlighting, **Mermaid** diagrams, **KaTeX** math (`$...$` / `$$...$$`), local image resolution, and an auto-updating **Outline Sidebar**.
- **Atomic Safe Saving & Unsaved Protection**: Fast crash-safe atomic file writes (`Ctrl+S` / `Ctrl+Shift+S`), dirty tab indicators (`•`), and Save/Discard/Cancel prompts on close.
- **Multi-Document Tabs & Unified Search**: Open multiple `.md`, `.markdown`, and `.json` tabs with drag reordering, duplicate detection, and unified `Ctrl+F` search (Match Case, Whole Word, Regex).
- **Windows 11 Fluent Design**: Mica/Acrylic-inspired surfaces, Light/Dark/System themes, and customizable reader & editor typography.
- **Native Windows Integration**: Distinct Explorer file icons for Markdown and JSON, single-instance forwarding, drag-and-drop, and Reveal in File Explorer.

---

## Supported File Formats

- `.md` (Standard Markdown / CommonMark / GitHub Flavored Markdown)
- `.markdown` (Extended Markdown)
- `.json` (JSON Source Editor, Interactive Tree View & Visual Node-Graph)

---

## System Requirements

- **Operating System**: Windows 11 or Windows 10 (version 1809 or higher, 64-bit x64).
- **Runtime**: Microsoft Edge WebView2 Runtime (pre-installed on Windows 11 and modern Windows 10).

---

## Installation

### Installer (Recommended)
1. Download the latest `MDSeeker_0.2.0_x64-setup.exe` from the [Releases](https://github.com/devson/mdseeker/releases) page.
2. Run the setup wizard. MDSeeker installs to your user profile (`%LOCALAPPDATA%\Programs\MDSeeker`) without requiring administrator privileges.
3. Launch MDSeeker from your Start menu or desktop shortcut.

### File Association Setup
To set MDSeeker as your default Markdown or JSON viewer/editor:
1. Right-click any `.md` or `.json` file in Windows File Explorer.
2. Select **Open with** -> **Choose another app**.
3. Select **MDSeeker** and check **Always use this app**.

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+O` | Open Markdown or JSON File Dialog |
| `Ctrl+S` / `Ctrl+Shift+S` | Save / Save As |
| `Alt+1` / `Alt+2` / `Alt+3` | Reading (Visual) / Source / Split Mode |
| `Ctrl+E` | Cycle View Mode |
| `Ctrl+F` | Find in Document or Source |
| `Ctrl+W` / `Ctrl+Shift+W` | Close Active Tab / Close All Tabs |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / Previous Document Tab |
| `Ctrl+1` – `Ctrl+9` | Switch to Tab 1–9 |
| `Ctrl+B` | Toggle Outline Sidebar |
| `Ctrl+,` | Open Application Settings |

---

## Technology Stack

- **Backend**: Rust 2021, Tauri 2, `pulldown-cmark`, `syntect`, `serde_json`, `tauri-plugin-single-instance`, `tauri-plugin-dialog`, `tauri-plugin-opener`
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS 4, Zustand
- **Components**: CodeMirror 6 (`@codemirror/lang-markdown`, `@codemirror/lang-json`), Mermaid, KaTeX, Lucide Icons, DOMPurify
- **Packaging**: NSIS Windows Installer

---

## Building from Source

### Prerequisites
- Node.js 20+ and `pnpm` 9+
- Rust 1.77+ with the `x86_64-pc-windows-msvc` target
- Microsoft Visual Studio C++ Build Tools with Windows SDK

### Build Commands
```bash
# Clone the repository
git clone https://github.com/devson/mdseeker.git
cd mdseeker

# Install dependencies
pnpm install

# Run frontend tests
pnpm test

# Run backend Rust tests
cargo test --manifest-path src-tauri/Cargo.toml

# Run development mode
pnpm tauri dev

# Open with a test file
pnpm tauri dev -- README.md

# Build frontend bundle
pnpm build

# Compile release package and NSIS installer
pnpm tauri build --bundles nsis
```

---

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
