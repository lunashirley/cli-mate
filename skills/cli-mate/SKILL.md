---
name: cli-mate
description: Guide to the CLI Mate office, what everything in it means, its commands, and what to do when it misbehaves. Run /cli-mate to ask about it.
disable-model-invocation: true
---

# CLI Mate

Bring your colleagues with you :)) This mod opens a small pixel-art office beside your Claude chat. One of the crew runs your session from the main desk, every subagent Claude calls in walks through the door and takes a desk of its own, and a live log tells you in plain words what is actually happening. No more staring at a spinner, wondering whether anything is moving.

Who sits at the main desk changes every session, drawn from a crew of fifteen (Amara, Boris, David, Eliška, Fanda, Filip, Honza, Kenji, Luna, Marta, Ondřej, Pavel, Petr, Petra, Zuzka), never the same face twice in a row. The rest of the crew come through the door as your subagents. Found a favourite? `/office persona <name>` keeps them for good.

## What you get

- **The office.** Your persona and every subagent at a desk, and you can tell what they are doing from across the room: code scrolling while they write, a magnifier sweeping while they search, a globe while they browse, a bar chart for data lookups, test dots going green, envelopes floating off when they message, a paper plane to the door when they hand work out. A long think gets a thought cloud; a question or a permission prompt gets a raised hand and a "!" bubble until you answer. When something fails, the screen flashes red and smoke puffs up. Every file changed adds a sheet to the paper stack on the desk.
- **The room.** Quiet-zone desks on grey carpet behind white planters, oak panelling under a terracotta ceiling, and a lounge with a cream sofa. The plaque on the wall carries a logo, and it can carry yours (`/office sign`, below). The whiteboard shows the task list as it goes, sparkles when a step is done, and draws what the session is about: a flowchart for code, a map for web research, a chart for data, a page for writing, speech bubbles for a chat. The window follows your clock, from dawn to a starry night. When the conversation gets compacted, your persona walks over and wipes the board.
- **What each one is up to.** Under every name, a short note in plain words: "Editing hud.ts, file 3 this turn", "Reading register.tsx, 6 looked at so far", "Tests failing (2 failed, 12 passed), working out a fix". When calls run side by side, the desk shows the one still running. Three failures of the same thing in a row turn it amber, as it may be stuck.
- **Progress with an ETA.** The header shows the task list Claude is working through, how long each finished step took, and a live clock on the current one. The time left knows that building takes longer than checking, learns how long your steps usually take, and shows a range when it can't be sure ("4-9 MIN LEFT").
- **Session log.** What happened, newest first and in plain sentences: "Edited office.ts", "Read 6 files: a.ts, b.ts…", "Ran the plugin tests: 14 passed", "Tests pass again (after 2 failed runs)", "Done in 5m 12s, 23 actions, 3 files changed". Failures show red, anything that waited on you amber. Filter by All, Changes, Commands, Agents or Issues; the latest 12 lines show, "Show all" opens up the rest.
- **Context and allowance.** How full the session is and roughly how many messages fit before a fresh one; your 5-hour and weekly use, when each resets, and where you land at reset if you keep going like this. Hover the context gauge to see what fills it. Its marks sit at your fresh-session line (yellow, 50% unless you move it) and at 75% (red).
- **The coffee mug.** It drains as the context window fills. Past the fresh-session line the header recommends a fresh session and your persona starts yawning (fair, honestly).
- **Sofa breaks.** Between turns your persona sits down on the sofa, and after a while someone from the crew drops by, heading out again when the work starts.
- **Open a subagent.** `Open <agent>` under the crew rows puts that subagent's transcript in the main view; `Back to <persona>` brings you home.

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

## Answering questions

When someone runs `/cli-mate`, answer their question from this guide in a few plain sentences. With no question, give a three-line tour (the office, the log with its ETA, the coffee mug) and point to `/office persona` and `/office sign`.
