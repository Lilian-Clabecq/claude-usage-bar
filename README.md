# Usage bar for Claude Code

[Français](README.fr.md)

A mod for the Code tab of the Claude app. Above the prompt, it shows your 5-hour and weekly limits as gauges, with your pace, the reset time and a warning if you'll run out before it.

> The code was written by Claude (Claude Code). The ideas, choices and testing are mine. I'm sharing it for anyone who's interested.

![The bar above the prompt](docs/screenshot-en.png)

## Install

In a terminal:

```
claude plugin marketplace add Lilian-Clabecq/claude-usage-bar
claude plugin install barre-usage@claude-usage-bar
```

The bar shows up with your next message, even in a conversation that's already open.

Update:

```
claude plugin marketplace update claude-usage-bar
claude plugin update barre-usage@claude-usage-bar
```

## What it shows

- **5h** and **Week**: the percentage used, and a gauge where elapsed time is hatched up to a mark (where you would be at a steady pace).
- A color that goes from green to red as you get ahead of that mark.
- On the right, the reset time, then "in 5 d 19 h", or "empty Sun 3:00" if at this pace you'll hit the limit first.
- On hover: your pace and when the figures were last read.

## Screenshots

**Under the pace**: all good, in green.

![Under the pace](docs/under-pace-en.png)

**Right on the pace**: in yellow.

![Right on the pace](docs/on-pace-en.png)

**Ahead of the pace**: orange then red, the excess is striped and the time you'll run out shows up.

![Ahead of the pace](docs/over-pace-en.png)

**Limit reached**: red until the reset.

![Limit reached](docs/limit-reached-en.png)

**Figures out of date** (offline): greyed out, with their age.

![Figures out of date](docs/stale-en.png)

**In light theme**:

![Under the pace, light theme](docs/under-pace-light-en.png)
![Right on the pace, light theme](docs/on-pace-light-en.png)
![Ahead of the pace, light theme](docs/over-pace-light-en.png)
![Limit reached, light theme](docs/limit-reached-light-en.png)
![Figures out of date, light theme](docs/stale-light-en.png)

**In English then in French**, with the same figures:

![The bar in English](docs/language-en.png)
![The bar in French](docs/language-fr.png)

## Good to know

- The text is in French if Windows is in French, in English otherwise. The bar uses Windows' Bahnschrift font.
- The bar only shows up after a conversation's first message: the app doesn't draw it before.
- Offline, it keeps the last figure, greyed out after 3 minutes.

## What leaves your computer

The mod reads your usage from `https://api.anthropic.com/api/oauth/usage`, through Claude Code's own connection (the mod never sees your token). This is the address I found, but Anthropic could change it one day or remove it. Its rate limit is strict and shared with Claude Code, so the mod reads it at most once every 50 seconds for all conversations together, and backs off for 5 minutes if refused. Don't lower that delay.

## License

MIT
