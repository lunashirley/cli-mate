# CLI Mate

Bring your colleagues with you :)) This mod opens a small pixel-art office beside your Claude chat. One of the crew runs your session from the main desk, every subagent Claude calls in walks through the door and takes a desk of its own, and a live log tells you in plain words what is actually happening. No more staring at a spinner, wondering whether anything is moving.

Who sits at the main desk changes every session, drawn from a crew of fifteen (Amara, Boris, David, Eliška, Fanda, Filip, Honza, Kenji, Luna, Marta, Ondřej, Pavel, Petr, Petra, Zuzka), never the same face twice in a row. The rest of the crew come through the door as your subagents. Found a favourite? `/office persona <name>` keeps them for good.

## What you get

The pane, top to bottom. The pictures are drawn by the mod's own code with made-up data.

### Progress with an ETA

<img src="docs/header.png" width="460" alt="The header: Amara writing, a four-step task list with step times, a progress bar and 5-10 MIN LEFT">

The task list Claude is working through, how long each finished step took, and a live clock on the current one. The time left knows that building takes longer than checking, learns how long your steps usually take, and shows a range when it can't be sure.

### Context and allowance

<img src="docs/vitals.png" width="460" alt="Context at 42% with marks at 50% and 75%, and the 5-hour and weekly allowance with messages left and reset times">

How full the session is and roughly how many messages fit before a fresh one; your 5-hour and weekly use, when each resets, and the shaded part where you land at reset if you keep going like this. Hover the context gauge to see what fills it. Its marks sit at your fresh-session line (yellow, 50% unless you move it) and at 75% (red). Switch either panel off with `/office features`.

### The office

<img src="docs/office.png" width="460" alt="The pixel office: Amara and Kenji at desks in the front row, Petra testing at the back, a whiteboard flowchart, a window and the plaque reading YOUR LOGO">

Your persona and every subagent at a desk, and you can tell what they are doing from across the room: code scrolling while they write, a magnifier sweeping while they search, a globe while they browse, a bar chart for data lookups, test dots going green, envelopes floating off when they message, a paper plane to the door when they hand work out. A long think gets a thought cloud; a question or a permission prompt gets a raised hand and a "!" bubble until you answer. When something fails, the screen flashes red and smoke puffs up. Every file changed adds a sheet to the paper stack on the desk.

The whiteboard shows the task list as it goes, sparkles when a step is done, and draws what the session is about: a flowchart for code, a map for web research, a chart for data, a page for writing, speech bubbles for a chat. The window follows your clock, from dawn to a starry night. The plaque carries a logo, and `/office sign` puts yours there. The coffee mug drains as the context fills; past the fresh-session line your persona starts yawning (fair, honestly). When the conversation gets compacted, they walk over and wipe the board, and between turns they sit down on the sofa, where someone from the crew drops by.

### The crew

<img src="docs/crew.png" width="460" alt="Crew rows: Amara editing office.ts, Kenji searching, Petra running the plugin tests, each with a timer">

Under every name, a short note in plain words and how long they have been at it. When calls run side by side, the row shows the one still running. Three failures of the same thing in a row turn it amber, as it may be stuck. `Open <agent>` under the rows puts that subagent's transcript in the main view; `Back to <persona>` brings you home.

### Session log

<img src="docs/log.png" width="460" alt="The session log: a prompt, files read, subagents arriving and leaving, a failed test run, a permission ask and the tests passing again">

What happened, newest first and in plain sentences. Failures show red, anything that waited on you amber, and a fix after failures says so. Filter by All, Changes, Commands, Agents or Issues; the latest 12 lines show, "Show all" opens up the rest.

The office shows your current session only. The desktop app and VS Code draw it in full; a plain terminal gets a text version.

## Install

In Claude Code:

```
/plugin marketplace add lunashirley/cli-mate
/plugin install cli-mate@luna-mods
```

In the Claude desktop app, add the same marketplace under Plugins, then add `cli-mate`. If your organization already lists it, it sits under Plugins, Browse.

Coming from pixel-agents? It is the same mod under a new name: install `cli-mate`, then remove `pixel-agents`. Your switches and pinned persona start fresh.

It opens by itself at your first prompt.

## Commands

- `/office` shows or hides the office.
- `/office sign` says what the plaque shows. `/office sign path/to/logo.png` puts your logo there (PNG, SVG, JPG, GIF or WebP, up to 32 KB; it is kept, so the file can move afterwards); `/office sign Your words` puts up to 16 characters of text instead; `/office sign default` brings back the built-in one.
- `/office features` lists the switches; `/office features sofa off` (or `context`, `allowance`; `on`/`off`) flips one; `/office features line 400k` (or `60%`, or `default`) moves the fresh-session line. Choices are kept across sessions.
- `/office persona` says who runs your office; `/office persona zuzka` keeps someone in every session (accents optional); `/office persona random` goes back to a new face each session.
- `/cli-mate` opens a short guide, so you can ask what something in the office means.

## When it breaks

- Nothing shows: run `/office`, and check the plugin is enabled under Plugins.
- A hook failed: `claude --debug` names the plugin, the event and the reason.
- Remove it: Plugins, `cli-mate`, Remove (or `/plugin uninstall cli-mate@luna-mods`).
- Ideas or bugs: open an issue at https://github.com/lunashirley/cli-mate/issues.

## For maintainers

Built as a Claude Code mod (function hooks, TypeScript). It started out inspired by the Pixel Agents VS Code extension and the savvy-progress mod, and grew its own way from there; the art is drawn from scratch.

| File | What it holds |
| --- | --- |
| `hooks/register.tsx` | Event hooks (turns, tool calls and the calls in flight, permission asks), the pane, the terminal's task line, the context and allowance readings and compaction spotting, the switches (`/office features`, kept in the store as changes from the defaults), `/office persona`, `/office sign` |
| `hooks/office.ts` | Sprites (the crew and their gear, the mug, the built-in plaque), what each call looks like, the persona list, layout, window, whiteboard, plaque and the SVG scene; the mug and yawn against the fresh-session line (pure, no engine calls) |
| `hooks/hud.ts` | The HUD panels: header, context and allowance vitals, crew rows, session log |
| `hooks/usage.ts` | The switches and their defaults, the fresh-session line, messages-left estimates, where an allowance window lands at reset (pure) |
| `hooks/log.ts` | The session log and the crew rows' notes: what each call did, folding runs, test results, step changes, filters, the plain-sentence wording (pure) |
| `hooks/plan.ts` | Reads the task list off the tools that keep it; step kinds, times, the learned pace and the ETA range |
| `skills/cli-mate/SKILL.md` | The `/cli-mate` guide; hidden from Claude unless called |
| `types/index.d.ts` | The shape of the state the mod keeps per session |
| `docs/render.ts` | Draws the README's pictures with the mod's own code (`bun docs/render.ts`; needs Edge or Chrome) |
| `tests/office.test.tsx` | Tests: sprites, task list, a turn at the desk, a subagent's visit, the crew, calls side by side, permission asks |
| `tests/log.test.tsx` | Tests: log folding, wording and filters, step changes and the ETA, the mug threshold, a logged session, opening an agent |
| `tests/persona.test.tsx` | Tests: the random draw over all fifteen, a new face each session, pinning with `/office persona` |
| `tests/insights.test.tsx` | Tests: the vitals on by default, the news once, the line setting, messages-left estimates, the vitals panel and its hover text, the context pips' colours |
| `tests/features.test.tsx` | Tests: the defaults and older stores moving over, nothing above the prompt on the desktop, one office, sofa breaks and the visitor, the plaque |
| `tests/scene.test.tsx` | Tests: activities per call, test results, the crew notes, window and whiteboard, a failing-then-fixed test run, a compaction |

To change it:

1. Work from a local copy, loaded with `claude --plugin-dir <folder>`.
2. Check: `claude plugin validate .` then `claude plugin test .`
3. In an open session run `/reload-plugins`; new sessions pick it up anyway.
4. When a stored value's fields change, bump its `shape` tag in `register.tsx` and the `version` in `.claude-plugin/plugin.json`.
5. A new switch goes in `FEATURES` and `DEFAULTS` in `hooks/usage.ts`; bump `NEWS` there so the one-time notice tells people about it. The store keeps only switches a person changed (`switches`), so a later default still reaches everyone else.

## Licence

MIT, see [LICENSE](LICENSE). Use it, change it, share it.
