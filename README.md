# Usage bar for Claude Code

[Français](README.fr.md)

A mod for the Code tab of the Claude app. Above the prompt, it shows your 5-hour and weekly limits as gauges, with your pace, the reset time and a warning if you'll run out before it.

> The code was written by Claude (Claude Code). The ideas, choices and real-world testing are mine. Shared for anyone who finds it useful.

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
- A color that goes from green to dark red as you get ahead of that mark.
- On the right, the reset time, then "in 5 d 19 h", or "empty Sun 3:00" if at this pace you'll hit the limit first.
- On hover: your pace and when the figures were last read.

## Good to know

- The text is in English, or in French on a French Windows. The bar uses Windows' Bahnschrift font (another font stands in elsewhere).
- The bar only shows up after a conversation's first message: the app doesn't draw it before.
- Offline, it keeps the last figure, greyed out after 3 minutes.

## What leaves your computer

The mod reads your usage from `https://api.anthropic.com/api/oauth/usage`, through Claude Code's own connection (the mod never sees your token). This endpoint is **not documented** by Anthropic: it may change or go away. Its rate limit is strict and shared with Claude Code, so the mod reads it at most once every 50 seconds for all conversations together, and backs off for 5 minutes if refused. Don't lower that delay.

## Check

From the repository's parent folder:

```
claude plugin validate claude-usage-bar
claude plugin test claude-usage-bar
```

## License

MIT
