# Code blocks

Journals draws six kinds of code block. Type one into any note — or into a journal's template, so every
note gets it — and it renders in reading view and live preview.

::: v-pre

````markdown
```calendar-timeline
mode: month
```
````

A block's options go inside the fence, one per line as `option: value`. Each journal's settings has a
**Supported code blocks** link that lists them with a live preview, and copies a block when you click it.

**A wrong option does not break the block.** An option name the block does not know is listed in a
notice above the block, and a value it does not understand falls back to the default — so a block that
looks right but ignores your option usually has a misspelled value. `true` and `false` must be written
that way; `yes`, `no`, `on` and `off` are read as text. The `journal-tasks` block is the exception: a
value it does not understand shows an error naming the option instead, because a default there would
list different tasks without saying so.

Every block's container carries a class themes and CSS snippets can target: `journal-nav-code-block`,
`journal-timeline-code-block`, `journal-home-code-block`, `journal-notelets-code-block`,
`journal-tasks-code-block`, `journal-routines-code-block`.

## Navigation block — `journal-nav`

````markdown
```journal-nav

```
````

Draws the journal's [navigation block](/navigation-blocks) for the note it sits in —
its lines, segments and arrows are set in the journal's settings, not here. It needs a note connected
to a journal. `calendar-nav` and `interval-nav` are older names for the same block and still work.

| Option     | Values                               | Default                                          |
| ---------- | ------------------------------------ | ------------------------------------------------ |
| `adjacent` | `true`, `false`, `desktop`, `mobile` | the journal's **Show previous and next periods** |

`adjacent: false` shows only the current period and its arrows; `adjacent: true` shows the previous and
next periods where the journal hides them. `adjacent: desktop` shows them on a computer and not on a phone
or tablet, and `adjacent: mobile` the other way round.

````markdown
```journal-nav
adjacent: false
```
````

![A navigation block showing only Monday 15 June 2026, with an arrow on each side](/assets/code-blocks-nav-adjacent-light.png){.light-only}
![A navigation block showing only Monday 15 June 2026, with an arrow on each side](/assets/code-blocks-nav-adjacent-dark.png){.dark-only}

## Timeline — `calendar-timeline`

````markdown
```calendar-timeline

```
````

A calendar grid for the period around the note it sits in. Without `mode`, a daily or weekly note shows
its week, a monthly note its month, a quarterly note its quarter and a yearly note its year. A custom
interval note shows its week, and a note in no journal shows the current week.

| Option           | Values                                            | Default                                           |
| ---------------- | ------------------------------------------------- | ------------------------------------------------- |
| `mode`           | `week`, `month`, `quarter`, `calendar`            | from the note's journal, as above                 |
| `shelf`          | a shelf's name                                    | the shelf of the note's journal, or all journals  |
| `weeks`          | `default`, `left`, `right`, `none`                | `default` — **Default week numbers**              |
| `hiddenWeekdays` | a list of day numbers, `0` Sunday to `6` Saturday | none hidden                                       |
| `before`         | a number of extra periods above                   | `0`; `week` and `month` modes only                |
| `after`          | a number of extra periods below                   | `0`; `week` and `month` modes only                |
| `navigation`     | `true`, `false`                                   | **Default timeline navigation**                   |
| `heading`        | `true`, `false`                                   | **Month heading** in Calendar appearance          |
| `weekdays`       | `true`, `false`                                   | **Weekday header** in Calendar appearance         |
| `outside`        | `interactive`, `inert`, `hidden`                  | **Days outside the month** in Calendar appearance |
| `rows`           | `fit`, `six`                                      | **Month grid** in Calendar appearance             |

`calendar` shows the whole year as twelve months; `quarter` shows three.

The previous and next week alongside the current one:

````markdown
```calendar-timeline
mode: week
before: 1
after: 1
```
````

A month without weekends:

````markdown
```calendar-timeline
mode: month
hiddenWeekdays: [0, 6]
```
````

`heading` and `weekdays` show or hide the headings above each grid and the row of weekday names; a
hidden weekday header stays readable to screen readers. `outside` and `rows` apply to the grids of
`month`, `quarter` and `calendar` modes and do nothing in `week` mode: `outside` chooses whether the
neighboring months' days are clickable (`interactive`), shown with no decorations and no response to
a click or the keyboard (`inert`) or blank (`hidden`), and `rows: six` gives every month six rows,
`fit` only as many as it needs. A value that is not one of those is ignored, so the option follows
Calendar appearance.

A month grid with six rows and no days outside the month:

````markdown
```calendar-timeline
mode: month
rows: six
outside: hidden
```
````

With `navigation: true`, arrows page through periods without opening or creating a note — a week at a
time in `week` mode, a month in `month`, a quarter in `quarter`, a year in `calendar`. A reset control
appears once you have moved, and the block returns to the note's own period whenever Obsidian redraws
it. When the block shows a single grid — `week` or `month` with no `before` or `after` — the arrows sit
beside the grid's own headings, which still open their notes. With `heading: false` there is no heading
to join, so the arrows keep a row of their own.

![Week timeline](/assets/code-blocks-timeline-week-light.png){.light-only}
![Week timeline](/assets/code-blocks-timeline-week-dark.png){.dark-only}

![Month timeline](/assets/code-blocks-timeline-month-light.png){.light-only}
![Month timeline](/assets/code-blocks-timeline-month-dark.png){.dark-only}

## Links to today's notes — `journals-home`

````markdown
```journals-home

```
````

A row of links to the current notes: "Today", "This week" and so on. Useful on a dashboard note.

| Option      | Values                                                        | Default                                          |
| ----------- | ------------------------------------------------------------- | ------------------------------------------------ |
| `show`      | a list of `day`, `week`, `month`, `quarter`, `year`, `custom` | `[day]`                                          |
| `separator` | text between links                                            | `" • "`                                          |
| `scale`     | a number; `2` makes the links twice as big                    | `1`                                              |
| `shelf`     | a shelf's name                                                | the shelf of the note's journal, or all journals |

- Each of `day` … `year` adds one link, shown when a journal of that length is in scope. With more than
  one such journal, clicking asks which.
- `custom` adds one link per custom interval journal in scope, labelled with its current interval
  note's name.
- A `shelf` naming a shelf that does not exist shows no links.

````markdown
```journals-home
show:
  - day
  - week
  - month
  - custom
scale: 1.5
separator: " | "
shelf: work
```
````

In a vault with daily and weekly journals but no monthly one, `show: [day, week, month]` draws two links:

![Two links, "Today" and "This week", separated by a dot](/assets/code-blocks-home-light.png){.light-only}
![Two links, "Today" and "This week", separated by a dot](/assets/code-blocks-home-dark.png){.dark-only}

## Notelets — `journal-notelets`

````markdown
```journal-notelets

```
````

Lists the [notelets](/notelets) of the period the note belongs to, grouped by type, with **New
notelet**. It works in a period note and in a notelet alike. In a note connected to no journal it lists nothing and says so — see
[Troubleshooting](/troubleshooting).

| Option  | Values                                    | Default                   |
| ------- | ----------------------------------------- | ------------------------- |
| `types` | a list of notelet type names, or one name | every type of the journal |

````markdown
```journal-notelets
types:
  - Meeting
  - Retro
```
````

## Tasks — `journal-tasks`

````markdown
```journal-tasks

```
````

Lists the [tasks](/tasks#listing-tasks-in-a-note) of the period the note belongs to, with a checkbox on
each row that ticks the task in its own note — [task notes](/tasks#task-notes) dated in the period
included. It needs a note connected to a journal; in one connected
to none it lists nothing and says so.

| Option       | Values                                                                | Default            |
| ------------ | --------------------------------------------------------------------- | ------------------ |
| `provider`   | a list of provider ids, or one id                                     | every one          |
| `source`     | `note`, `notelets`, `both`                                            | `both`             |
| `depth`      | `literal`, `rollup`                                                   | `literal`          |
| `status`     | `open`, `done`, `all`, or a status name such as `on-hold` — or a list | `open`             |
| `heading`    | a list of headings, or one heading                                    | none               |
| `tag`        | a list of tags, or one tag                                            | none               |
| `sort`       | `document`, `status`, `due`, `scheduled`, `start`, `done`, `created`  | `document`         |
| `date`       | `scheduled-or-due`, `due`, `scheduled`, `start`, `done`, `created`    | `scheduled-or-due` |
| `conditions` | a list of full-form conditions, for what the keys above cannot say    | none               |

`depth: rollup` widens the listing to every other journal in the host's shelf — or every journal, when
the host is on no shelf — whose periods overlap this one, so a monthly note can list its days' tasks
alongside its own, and a week that spans two months appears in both. `status`, `heading` and `tag` are
each shorthand for one condition; the owning journal's own **Listing filter** contributes more. See
[Tasks](/tasks#a-journal-s-own-listing-filter) for how the two combine. `date` names which of a task
note's, or a dated checkbox line's, dates places it in the period; see [Tasks](/tasks#which-date-places-a-task-note).

The period's checkbox tasks, and the task notes due in it — not those only scheduled in it:

````markdown
```journal-tasks
date: due
```
````

Everything still open under one heading, earliest due first, and tasks with no due date last:

````markdown
```journal-tasks
heading: Tasks
sort: due
```
````

## Routines — `journal-routines`

````markdown
```journal-routines

```
````

Lists the [routines](/routines#recording-a-routine) of the journal the note belongs to, each with its
recorded value, and records a value into the note's frontmatter when you select a row. It needs a note
connected to a journal; in a note connected to none, and in a [notelet](/notelets), it says "Note is not
connected to a journal". A journal with no routines says so.

| Option     | Values                                | Default                      |
| ---------- | ------------------------------------- | ---------------------------- |
| `layout`   | `rows`, `inline`                      | `rows`                       |
| `routines` | a list of property names, or one name | every routine of the journal |

A property name that leads to no routine is listed as unknown rather than dropped, and one listed twice is
shown once. One you have since [renamed](/routines#editing-a-routine) still leads to its routine.

````markdown
```journal-routines
layout: inline
routines:
  - mood
  - sleep-hours
```
````

:::
