# Bases Milestone Roadmap

Bases Milestone Roadmap reads start and due date frontmatter properties from your Markdown notes, draws a horizontal milestone timeline inside Obsidian, computes schedule slack, flags overdue or at-risk items, and exports Markdown roadmap summaries.

## What it does

- Opens an interactive horizontal roadmap modal with status, project group, and keyword filters.
- Computes remaining schedule slack against the current date with a configurable at-risk window.
- Normalizes single-date milestones, swapped start/due ranges, malformed YAML dates, and Unicode note paths.
- Exports Markdown roadmap tables with ASCII timeline bars and overdue triage lists.
- Runs on both desktop and mobile vaults with no external runtime dependencies.

## Commands

| Command | Action |
| --- | --- |
| Open milestone roadmap | Scans matching vault notes and opens the interactive timeline modal. |
| Export milestone roadmap to Markdown | Writes a Markdown roadmap summary to the configured export note path. |
| Insert overdue milestones into active note | Appends an overdue and at-risk triage list to the active Markdown note. |

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| Start date property | `start_date` | Frontmatter key used for milestone start dates. |
| Due date property | `due_date` | Frontmatter key used for milestone due dates. |
| Status property | `status` | Frontmatter key checked for completed status values. |
| Group property | `project` | Frontmatter key used to group milestones. |
| Completed status values | `done, completed, shipped, closed` | Comma-separated values treated as finished. |
| At-risk threshold (days) | `3` | Remaining days at or below which active items are marked at risk. |
| Include completed milestones | Enabled | Controls whether completed items appear in the modal and exports. |
| Export note path | `Milestone Roadmap.md` | Vault file path written by the export command. |
| Folder filter | Empty | Optional folder prefix to limit which notes are scanned. |

## Frontmatter example

```yaml
---
project: Q3 Launch
start_date: 2026-07-01
due_date: 2026-07-18
status: in-progress
---
```

## Development

```bash
npm run build
npm test
npm run lint
npm run verify
```

## Companion Starter Vaults

- Try the free [Obsidian Bases Lite Starter Vault ($0)](https://voidvera.com/starter-vaults/void-vera-bases-lite-free-v1.0.0.zip) with ready-to-use `.base` views and CSS presets.
- Pair this plugin with the [Obsidian Bases Command OS Vault ($29)](https://voidvera.com/starter-vaults/) or get all 15 verified Starter Vaults ($79 once) at [voidvera.com/starter-vaults](https://voidvera.com/starter-vaults/).
- Install verified beta releases via BRAT at [voidvera.com/brat/](https://voidvera.com/brat/).
- Convert Dataview queries locally in your browser with zero uploads at [voidvera.com/tools/dataview-to-bases/](https://voidvera.com/tools/dataview-to-bases/).
- Request $249 University Lab or $490 50-seat Department Net-30 PO/invoice packets at [voidvera.com/academic-lab/invoice/](https://voidvera.com/academic-lab/invoice/).
