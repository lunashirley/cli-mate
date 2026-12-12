<p align="center">
  <img src=".claude-plugin/icon.png" width="96" height="96" alt="CLI Mate icon: a pixel-art crew member with gold headphones on navy">
</p>

<h1 align="center">CLI Mate</h1>

<p align="center"><b>Bring your colleagues with you.</b><br>
A pixel-art office beside your Claude Code chat that shows what your session and its subagents are doing, and roughly when they will be done.</p>

<p align="center">
  <a href=".claude-plugin/plugin.json"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Flunashirley%2Fcli-mate%2Fmain%2F.claude-plugin%2Fplugin.json&query=%24.version&label=version" alt="Version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/lunashirley/cli-mate" alt="MIT license"></a>
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-16233F" alt="Claude Code plugin">
</p>

<p align="center">
  <a href="#install-cli-mate"><b>Install</b></a> ·
  <a href="#what-you-see">What you see</a> ·
  <a href="#commands">Commands</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#faq">FAQ</a> ·
  <a href="#troubleshooting">Troubleshooting</a>
</p>

<p align="center">
  <img src="docs/demo.gif" width="460" alt="CLI Mate demo: Amara writes code at the main desk while Kenji walks in through the door and starts searching. Petra's test run flashes red, then passes, step 2 of the task list is ticked off with a sparkle on the whiteboard, and Petra heads out of the door.">
</p>

CLI Mate opens a small pixel-art office beside your Claude chat. One of the crew runs your session from the main desk, every subagent Claude calls in walks through the door and takes a desk of its own, and a live log tells you in plain words what is actually happening.

**CLI Mate is a free, open-source Claude Code plugin that turns your session into a live pixel-art office.** It shows the task list with an ETA, how full the context is and how much of your 5-hour and weekly allowance is left, what each subagent is doing, and a plain-language log of every file change, command, permission ask and failed test. It never calls Claude itself, so it costs nothing from your plan, and it makes no network requests.

## Why I built it

Bring your colleagues with you :)) Talking with AI the whole day takes away a bit of humanity, and I wanted to add it back and make everyday tasks more fun.

Then I started noticing that Claude doesn't show me what is really happening in a way I can understand at a glance, without deciphering hard-to-read logs. No more staring at a spinner, wondering whether anything is moving. And knowing how long the session will likely take tells me how long I need to wait, so I can plan better. Now it's all packaged in one panel.

## What it answers

A glance at the pane, no digging through the transcript:

- **Is anything moving?** Who is working, on what, and for how long.
- **What are my subagents doing?** Each gets a desk, a row and a one-click transcript.
- **How long until it's done?** Step times and a "5-10 MIN LEFT" range.
- **Is it stuck or waiting on me?** Amber after three failures in a row; a raised hand on a question or permission prompt.
- **Should I start a fresh session?** Roughly how many messages fit before your fresh-session line.
- **Will I hit my limit?** Your 5-hour and weekly use, and where you land at reset.

## What you see

The pane, top to bottom. These pictures are drawn by the plugin's own code with made-up data.

### Progress with an ETA

<img src="docs/header.png" width="460" alt="The header: Amara writing, a four-step task list with step times, a progress bar and 5-10 MIN LEFT">

The task list Claude is working through, how long each finished step took, and a live clock on the current one. The time left knows that building takes longer than checking, learns how long your steps usually take, and shows a range when it can't be sure. It reads the list from Claude Code's own task tools (`TodoWrite`, the Task tools, `update_plan` and `wrap_up`); with no list, the header shows who is at the desk and what they are doing.

### Context and allowance

<img src="docs/vitals.png" width="460" alt="Context at 42% with marks at 50% and 75%, and the 5-hour and weekly allowance with messages left and reset times">

How full the session is and roughly how many messages fit before a fresh one; your 5-hour and weekly use, when each resets, and the shaded part where you land at reset if you keep going like this. Hover the context gauge to see what fills it. Its marks sit at your fresh-session line (yellow, 50% unless you move it) and at 75% (red). Switch either panel off with `/office features`.

### The office

<img src="docs/office.png" width="460" alt="The pixel office: Amara and Kenji at desks in the front row, Petra testing at the back, a whiteboard flowchart, a window and the plaque reading YOUR LOGO">

Your persona and every subagent at a desk, and you can tell what they are doing from across the room: code scrolling while they write, a magnifier sweeping while they search, a globe while they browse, a bar chart for data lookups, test dots going green, envelopes floating off when they message, a paper plane to the door when they hand work out. A long think gets a thought cloud; a question or a permission prompt gets a raised hand and a "!" bubble until you answer. When something fails, the screen flashes red and smoke puffs up. Every file changed adds a sheet to the paper stack on the desk.

The whiteboard shows the task list as it goes, sparkles when a step is done, and draws what the session is about: a flowchart for code, a map for web research, a chart for data, a page for writing, speech bubbles for a chat. The window follows your clock, from dawn to a starry night. The coffee mug drains as the context fills; past the fresh-session line your persona starts yawning (fair, honestly). When the conversation gets compacted, they walk over and wipe the board, and between turns they sit down on the sofa, where someone from the crew drops by. The plaque on the wall takes your own logo or a few words with `/office sign`.

### The crew

<img src="docs/crew.png" width="460" alt="Crew rows: Amara editing office.ts, Kenji searching, Petra running the plugin tests, each with a timer">

Under every name, a short note in plain words and how long they have been at it. When calls run side by side, the row shows the one still running. Three failures of the same thing in a row turn it amber, as it may be stuck. `Open <agent>` under the rows puts that subagent's transcript in the main view; `Back to <persona>` brings you home. The last 12 subagents that finished fold into a **Finished** list.

Who sits at the main desk changes every session, drawn from a crew of fifteen (Amara, Boris, David, Eliška, Fanda, Filip, Honza, Kenji, Luna, Marta, Ondřej, Pavel, Petr, Petra, Zuzka), never the same face twice in a row. The rest of the crew come through the door as your subagents. Found a favourite? `/office persona <name>` keeps them for good.

### Session log

<img src="docs/log.png" width="460" alt="The session log: a prompt, files read, subagents arriving and leaving, a failed test run, a permission ask and the tests passing again">

What happened, newest first and in plain sentences. Failures show red, anything that waited on you amber, and tests passing again after failed runs say so. Filter by All, Changes, Commands, Agents or Issues; the latest 12 lines show, and "Show all" opens up the rest.

### Where it draws

The office shows your current session only. The Claude desktop app and VS Code draw the full pane. A plain terminal gets the same information as text in the pane, plus a one-line task list above the prompt.

## Install CLI Mate

### Before you start

- **Claude Code** with plugins, signed in. Its install, checks and tests were last run on Claude Code 2.1.345.
- For the pixel office: the **Claude desktop app** or **VS Code**. The terminal works too, as text.

### Install with two commands

In a terminal:

```bash
claude plugin marketplace add lunashirley/cli-mate
```

```bash
claude plugin install cli-mate@luna-mods
```

Or inside a Claude Code session:

```
/plugin marketplace add lunashirley/cli-mate
/plugin install cli-mate@luna-mods
```

In the Claude desktop app, add the marketplace `lunashirley/cli-mate` under **Plugins**, then add `cli-mate`. If your organization already lists it, it sits under **Plugins**, **Browse**.

### Check it works

Start a new session and send any message. The office opens by itself at your first prompt, once per session. `/office` shows or hides it any time, and `/cli-mate` opens a short guide where you can ask what something in the office means.

**Put your own logo on the wall.** The plaque shows the ABUGO wordmark by default, and it's easy to swap: `/office sign path/to/logo.png` puts your logo there (PNG, SVG, JPG, GIF or WebP, up to 32 KB), and `/office sign Your words` puts up to 16 characters of text instead. It stays in every session, even if the file moves. `/office sign default` brings ABUGO back.

**Update:** `claude plugin marketplace update luna-mods`, then `claude plugin update cli-mate@luna-mods`, and start a new session. After an update, a one-time notice says what is new.

**Uninstall:** `claude plugin uninstall cli-mate@luna-mods`, or **Plugins**, `cli-mate`, **Remove** in the desktop app.

Coming from pixel-agents? It is the same plugin under a new name: install `cli-mate`, then remove `pixel-agents`. Your switches and pinned persona start fresh.

## Commands

- `/office` shows or hides the office.
- `/office persona` says who runs your office; `/office persona zuzka` keeps someone in every session (accents optional); `/office persona random` goes back to a new face each session.
- `/office sign` says what the plaque shows. `/office sign path/to/logo.png` puts your logo there (PNG, SVG, JPG, GIF or WebP, up to 32 KB; it is kept, so the file can move afterwards); `/office sign Your words` puts up to 16 characters of text instead; `/office sign default` brings back the ABUGO wordmark.
- `/office features` lists the switches; `/office features sofa off` (or `context`, `allowance`; `on`/`off`) flips one; `/office features line 400k` (or `60%`, or `default`) moves the fresh-session line. Choices are kept across sessions.
- `/cli-mate` opens a short guide, so you can ask what something in the office means.

## Privacy

- **It never calls Claude.** CLI Mate draws from what Claude Code already reports to plugins: prompts, tool calls, permission asks, subagents, and the context and usage readings. It adds nothing to your plan's usage.
- **Nothing leaves your computer.** The code makes no network requests. The only file it reads is the logo you name with `/office sign`.
- **What it keeps.** In Claude Code's plugin store: your switches, the fresh-session line, your pinned persona and last session's, the plaque, how long your steps usually take (for the ETA), and which update notice you've seen. The log and the crew live in the session and reset with `/clear`.

## FAQ

### What is CLI Mate?

CLI Mate is a free, open-source (MIT) plugin for Claude Code, Anthropic's coding agent. It draws a live pixel-art office in a pane beside the chat: a persona runs your session, each subagent takes a desk, and a header, a crew list and a session log show progress, an ETA, context fill, allowance use and anything that failed or waits on you.

### Does it use my Claude plan or tokens?

No. It never sends anything to Claude. It only reads what Claude Code already knows about your session, including the context and allowance figures Claude Code reports.

### Does it work in the terminal?

Yes, as text: the pane lists the task line, the context and allowance readings, the crew and the log, and a one-line task list sits above the prompt. The pixel office itself needs the Claude desktop app or VS Code.

### Who are the people in the office?

A made-up crew of fifteen. The names are just a seed for the faces. Each session draws someone new for the main desk, and subagents get the others. Pin one with `/office persona <name>`.

### Can I put my own logo or text on the plaque?

Yes. The plaque shows the ABUGO wordmark by default. `/office sign path/to/logo.png` swaps in your logo (PNG, SVG, JPG, GIF or WebP, up to 32 KB), `/office sign Your words` puts up to 16 characters of text there, and `/office sign default` brings ABUGO back. Your choice stays in every session.

### Can I switch parts off?

Yes. `/office features context off`, `allowance off` or `sofa off`. The choice is kept across sessions, and a later version's new defaults still reach every switch you haven't touched.

### Is it made by Anthropic?

No. It is an independent plugin by Luna Shirley, built with Claude Code. It started out inspired by the Pixel Agents VS Code extension and the savvy-progress mod, and grew its own way from there; the art is drawn from scratch.

## Troubleshooting

| You see | Do this |
|---|---|
| No office pane | Run `/office`, and check `cli-mate` is enabled under **Plugins** (or `claude plugin list`). |
| Text instead of the pixel office | You are in a plain terminal. Open the session in the Claude desktop app or VS Code. |
| "waiting for first reading" under Context | It fills in within about ten seconds, or when the first reply ends. |
| "waiting for first reading" under Allowance | If it never fills in, Claude Code isn't reporting plan limits for your sign-in. Hide the panel with `/office features allowance off`. |
| No ETA in the header | The ETA follows a task list. Claude makes one for longer tasks; ask for a plan to see one. |
| A hook failed | `claude --debug` names the plugin, the event and the reason. |
| `/office sign` says it can't read the file | Check the path, and keep the image under 32 KB; a small PNG or SVG fits. |

Found a bug or have an idea? [Open an issue](https://github.com/lunashirley/cli-mate/issues).

## How it works

CLI Mate is a Claude Code plugin with code hooks in TypeScript (`hooks/hooks.json` loads `hooks/register.tsx`).

- `hooks/register.tsx` listens to the session: turns starting and ending, each tool call, permission checks (including auto mode's own decisions), subagents arriving and leaving, and `/clear`. It reads the context and allowance figures once a second while anyone works and every ten seconds at rest, spots a compaction when the context drops by 20 points or more, and draws the pane and the terminal's task line. It also holds `/office` and its subcommands.
- `hooks/office.ts` draws the office as SVG: the crew and their gear, what each call looks like, walks between door, desk, sofa and whiteboard, the window, the whiteboard and the plaque.
- `hooks/hud.ts` draws the header, the context and allowance panels, the crew rows and the session log.
- `hooks/log.ts` turns calls into plain sentences, folds repeats, reads test results and keeps the filters.
- `hooks/plan.ts` reads the task list off Claude Code's task tools and works out step times, the learned pace and the ETA range.
- `hooks/usage.ts` holds the switches and their defaults, the fresh-session line, messages-left estimates and where an allowance window lands at reset.
- `skills/cli-mate/SKILL.md` is the `/cli-mate` guide; Claude only reads it when you run it.
- `types/index.d.ts` is the shape of the state the plugin keeps per session.

## Develop

1. Work from a local copy, loaded with `claude --plugin-dir <folder>`.
2. Check: `claude plugin validate .` then `claude plugin test .` (38 tests across six files: sprites, the task list, a turn at the desk, subagent visits, calls side by side, permission asks, the log, the ETA, personas, the vitals, the switches, the plaque, compaction).
3. In an open session run `/reload-plugins`; new sessions pick it up anyway.
4. When a stored value's fields change, bump its `shape` tag in `register.tsx` and the `version` in `.claude-plugin/plugin.json`.
5. A new switch goes in `FEATURES` and `DEFAULTS` in `hooks/usage.ts`; bump `NEWS` there so the one-time notice tells people about it. The store keeps only switches a person changed, so a later default still reaches everyone else.

`docs/render.ts` re-draws every picture in this README with the plugin's own drawing code and made-up data: `bun docs/render.ts` (or `stills`, `gif`, `social`). It needs Bun, Edge or Chrome, and ffmpeg for the GIF and the social preview. The GIF is twelve seconds of the office drawn once a second, as the pane redraws, with each frame's CSS animation sought to its moment.

## License

[MIT](LICENSE) © 2026 Luna Shirley. Use it, change it, share it.
