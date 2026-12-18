# 15. Game lab: agents that play our games

The Playtest Agent (GAM-01) and the Bug Detection Agent (GAM-02) open a game's web build in a real
browser, play it, and report what broke with the steps that led there. This is the first working
piece of the design in [05-game-testing-platform.md](05-game-testing-platform.md).

## What it does

1. A person adds the game in **Setup → Connections → Game**: a title and the play address of a web
   build (itch-style HTML5, Unity WebGL, Godot web, Phaser, anything that runs in Chrome).
2. Work arrives in one of four ways: **Play it now** on the game's page, a GitHub issue that asks
   for a test, a new release of the game's repository, or the routine schedule on the connection.
3. The agent plays, in two ways it can mix:
   - **By hand**: it looks at the screen (a compact description: where the buttons and drawn
     things are, what text is visible, what changed since the last look), then taps, swipes or
     presses keys.
   - **Bots**: a seeded bot plays for a set time. *explorer* tries everything it can see,
     *speedrunner* always takes the first option, *chaos* mashes at random to shake out crashes,
     *idle* does nothing to catch leaks and stalls.
4. While the game runs, instruments record: uncaught exceptions, console errors, failed and
   error-status downloads, page crashes, frozen or blank screens, input that does nothing, frame
   rate, long stalls, memory growth, load time and download size.
5. Each problem is grouped, given a severity (S1 crash or unplayable, S2 broken feature, S3 minor),
   and stored with a screenshot and the moves just before it.
6. **Replay**: the same bot with the same seed plays again. Problems that come back are
   reproducible; that goes in the bug report.

Results show on the game's page in Setup (findings, screenshots, frame rate) and in the agent's
report. Agents are told the limit plainly: the instruments catch crashes, errors, freezes and
slowness, not wrong rules or bad feel. Judging feel needs the agent bridge below or a person.

## Requirements

- **Chrome or Chromium on the API server.** Found automatically in the usual places; otherwise set
  `WORKFORCE_CHROME_BIN`. On Debian/Ubuntu: `apt install chromium`. Without it, GAM-01 and GAM-02
  show "Cannot do the full job yet" on the Team tab and say so instead of guessing.
- Containers that cannot sandbox Chrome: set `WORKFORCE_CHROME_NO_SANDBOX=1`, and only there.
- The play address must be public, unless `WORKFORCE_ALLOW_PRIVATE_TARGETS=true` (local builds).
- Screenshots are kept in `data/playtests/` (`WORKFORCE_PLAYTEST_DIR`).

Each playtest gets a fresh Chrome profile that is deleted afterwards. The game is the only page
the browser may open; nothing is typed into password fields.

## The agent bridge (optional, recommended)

Without help from the game, an agent sees pixels and buttons. With a few lines in the game, it can
read the real state and use real actions, which makes testing far sharper. Add this to a test or
staging build (not required in production):

```js
window.__FIG_AGENT__ = {
  // What is true right now. Keep it small and plain.
  state: () => ({ screen: "level", level: 3, score: 1200, lives: 2, paused: false }),
  // What the player could do right now.
  actions: () => ["jump", "pause", "restart"],
  // Do one of them. Return anything short, or throw on a bad action.
  do: (name, args) => game.agentAction(name, args),
};
```

The lab detects the bridge, includes `state()` in every look, and lets agents call `do()`.

## Tools

| Tool | What it does |
|---|---|
| `list_games` | Games this agent may play, with recent playtests |
| `game_start`, `game_look`, `game_act`, `game_finish` | Play by hand: start, look, act (tap, swipe, key, type, wait, bridge), finish and save |
| `playtest_game` | Let a bot play (persona, seconds, seed, phone/tablet/desktop screen) |
| `replay_playtest` | Same bot and seed again; reports what came back |
| `list_playtests` | Saved playtests, or one in full |

## Limits today

- Web builds only. Native iOS and Android builds need a device farm (docs/05, later phase).
- The agent reads a described screen, not the picture itself. Giving it the screenshot to look at
  (vision) is the next step and needs a model that accepts images.
- One game session per agent at a time; sessions close after a few idle minutes.
