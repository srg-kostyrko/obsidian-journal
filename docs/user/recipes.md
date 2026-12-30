# Routine recipes

[Routines](/routines) record values: a mood, the hours you slept, whether you went to the gym. These
recipes calculate with them, over a week, a month or a year: averages, totals, counts, and one routine
against another.

They are queries for the [Dataview](https://blacksmithgu.github.io/obsidian-dataview/) plugin, which has to
be installed. They read what your routines already record, so there is nothing extra to write down, and
when you change a value the results change with it.

The recipes use a daily journal named `Daily` with these routines. Replace the names with your own. A property name
with spaces is written with hyphens: `My Mood` becomes `my-mood`.

| Routine | Kind   | Property      |
| ------- | ------ | ------------- |
| Mood    | Rating | `mood`        |
| Sleep   | Number | `sleep-hours` |
| Running | Number | `running`     |
| Gym     | Check  | `gym`         |

::: v-pre

## Using a recipe

Put a recipe in the template of a weekly, monthly, quarterly or yearly journal: the note listed under
**Templates** in [that journal's settings](/journals#templates). The same recipe works in each of them,
because it covers the period of the note it is in.

- **The dates are filled in when the note is created.** `{{start_date:YYYY-MM-DD}}` and
  `{{end_date:YYYY-MM-DD}}` are [variables](/reference/variables). To use a recipe in a note you already
  have, replace them with dates, as in `date(2026-09-14)`. In a custom interval journal, a note keeps the
  dates it was created with, even if its interval moves later.
- **Only the journal's own notes count.** `!journal-notelet` leaves out [notelets](/notelets). If you
  renamed that property or [the date property](/journals#frontmatter), use your names.
- **A day with nothing recorded is left out**, not counted as zero. So is a value of the wrong type, such
  as a mood stored as text. A rating outside its scale does count. An average or total with no days behind
  it shows as a dash and a count as `0`; when there is nothing to list, Dataview says "No results to show".
- **Languages with their own digits:** with Obsidian in Arabic, Bengali, Persian, Khmer, Nepali or Tamil,
  dates can be filled in with digits Dataview cannot read, and the recipe then finds nothing. In Obsidian
  1.16 and later, set **Digits** in Obsidian's **General** settings to `0123456789` before creating the
  note. Earlier versions have no such setting.

## Averages

The average of a rating or a number, over the days it was recorded:

````markdown
```dataview
TABLE WITHOUT ID
  round(average(filter(rows.mood, (value) => typeof(value) = "number")), 1) AS "Mood",
  round(average(filter(rows.sleep-hours, (value) => typeof(value) = "number")), 1) AS "Sleep"
WHERE journal = "Daily" AND !journal-notelet
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
GROUP BY journal
```
````

Each routine is one line of the table; add or remove lines as you need, with a
comma after every line but the last. For the lowest or highest value
instead, replace `average` with `min` or `max`.

## Totals

A number added up, with how many days it comes from:

````markdown
```dataview
TABLE WITHOUT ID
  round(sum(filter(rows.running, (value) => typeof(value) = "number")), 1) AS "Running, km",
  length(filter(rows.running, (value) => typeof(value) = "number")) AS "Days"
WHERE journal = "Daily" AND !journal-notelet
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
GROUP BY journal
```
````

A recorded `0` counts as a day.

## Counts of a check

How many days a check was done, missed or skipped:

````markdown
```dataview
TABLE WITHOUT ID
  length(filter(rows.gym, (value) => value = "done")) AS "Done",
  length(filter(rows.gym, (value) => value = "missed")) AS "Missed",
  length(filter(rows.gym, (value) => value = "skipped")) AS "Skipped"
WHERE journal = "Daily" AND !journal-notelet
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
GROUP BY journal
```
````

Days with no answer are in none of the three. For how a week or month is going against what you planned,
the routine's row already shows it; see
[How often you expect a check](/routines#how-often-you-expect-a-check).

## Month by month

A row for each month, for a yearly note:

````markdown
```dataview
TABLE WITHOUT ID
  month AS "Month",
  round(average(filter(rows.mood, (value) => typeof(value) = "number")), 1) AS "Mood",
  round(average(filter(rows.sleep-hours, (value) => typeof(value) = "number")), 1) AS "Sleep",
  length(filter(rows.gym, (value) => value = "done")) AS "Gym"
WHERE journal = "Daily" AND !journal-notelet
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
GROUP BY dateformat(journal-date, "yyyy-MM") AS month
SORT month ASC
```
````

For a row per week in a monthly or quarterly note, change `"yyyy-MM"` to `"kkkk-'W'WW"` and the heading
`"Month"` to `"Week"`. These are ISO weeks, starting on Monday, and a week that crosses the edge of the
note's period counts only its days inside.

## Best and worst days

The five days with the lowest mood, with links to their notes:

````markdown
```dataview
TABLE WITHOUT ID file.link AS "Day", mood AS "Mood"
WHERE journal = "Daily" AND !journal-notelet
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
  AND typeof(mood) = "number"
SORT mood ASC, journal-date ASC
LIMIT 5
```
````

For the five highest, change `SORT mood ASC` to `SORT mood DESC`.

## One routine against another

The average mood on days you went to the gym and on the other days:

````markdown
```dataview
TABLE WITHOUT ID
  kind AS "Days",
  round(average(rows.mood), 1) AS "Mood",
  length(rows) AS "How many"
WHERE journal = "Daily" AND !journal-notelet
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
  AND typeof(mood) = "number"
GROUP BY choice(gym = "done", "Gym days", "Other days") AS kind
```
````

To split by a number instead, replace `gym = "done"` with
`typeof(sleep-hours) = "number" AND sleep-hours >= 7`, and rename the two groups. A day with no sleep
recorded is then among the other days.

Read the result with care. It shows what happened together, not what caused what: you may go to the gym
because the day is already good. With only a few days in a group, the difference can be chance, which is
why the last column says how many there are.

## Review templates

Templates that start with the numbers and leave room for what they do not say.

### Weekly review

````markdown
## The week in numbers

```dataview
TABLE WITHOUT ID
  round(average(filter(rows.mood, (value) => typeof(value) = "number")), 1) AS "Mood",
  round(average(filter(rows.sleep-hours, (value) => typeof(value) = "number")), 1) AS "Sleep",
  length(filter(rows.gym, (value) => value = "done")) AS "Gym"
WHERE journal = "Daily" AND !journal-notelet
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
GROUP BY journal
```

## What went well

## What did not

## What to change next week
````

### Monthly review

````markdown
## The month in numbers

```dataview
TABLE WITHOUT ID
  round(average(filter(rows.mood, (value) => typeof(value) = "number")), 1) AS "Mood",
  round(average(filter(rows.sleep-hours, (value) => typeof(value) = "number")), 1) AS "Sleep",
  length(filter(rows.gym, (value) => value = "done")) AS "Gym"
WHERE journal = "Daily" AND !journal-notelet
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
GROUP BY journal
```

## The lowest days

```dataview
TABLE WITHOUT ID file.link AS "Day", mood AS "Mood"
WHERE journal = "Daily" AND !journal-notelet
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
  AND typeof(mood) = "number"
SORT mood ASC, journal-date ASC
LIMIT 5
```

## What did those days have in common?

## What to keep, and what to change
````

### Yearly review

````markdown
# {{date:YYYY}}

## Month by month

```dataview
TABLE WITHOUT ID
  month AS "Month",
  round(average(filter(rows.mood, (value) => typeof(value) = "number")), 1) AS "Mood",
  round(average(filter(rows.sleep-hours, (value) => typeof(value) = "number")), 1) AS "Sleep",
  length(filter(rows.gym, (value) => value = "done")) AS "Gym"
WHERE journal = "Daily" AND !journal-notelet
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
GROUP BY dateformat(journal-date, "yyyy-MM") AS month
SORT month ASC
```

## What do the good months share?

## What was hard, and what helped?

## What do I want more of next year?
````

:::
