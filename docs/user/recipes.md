# Recipes

Some of what people keep in a journal is text rather than a value: what they were grateful for, the
best moment of the day, an intention for the week. That needs no feature of its own. It is a few
properties in a journal's template, and the [Dataview](https://blacksmithgu.github.io/obsidian-dataview/) plugin
can read them back: a week's entries in the weekly note, or this day in earlier years.

For a value you want on the calendar, such as a mood or a habit, use a [routine](/routines).

The recipes assume journals named `Daily`, `Weekly`, `Monthly` and `Yearly`. Replace those names with
your own. Each one goes into the note listed under **Templates** in that journal's settings; see
[Templates](/journals#templates).

## Writing it down

Keep each thing you want to find again in a property of the note, next to the ones Journals and your
[routines](/routines) already write there. At the top of the daily template:

```markdown
---
gratitude: []
highlight:
oneline:
---
```

If the template already has properties, add these lines to them. Fill them in and change them in the
note's properties, as you would any other. `gratitude` is a list, so it can hold several entries. The
queries read the properties each time, so a later edit shows up in every note that lists it.

To be asked for one of these when the note is created, use a [question](/questions) that saves its answer
to a property of the same name. The queries work the same.

Text in the body of the note, such as bullets under a heading, is not found by the queries below. Dataview
can also read `gratitude::` lines from the body, but keep each thing in one place: with both, the two are
mixed together and the lists come out wrong.

Daily gratitude can turn into a chore. If it does, put the property in the weekly template instead and
change `Daily` to `Weekly` in the queries.

## Reading it back

::: v-pre

These queries need the Dataview plugin. The dates in them are [variables](/reference/variables), filled
in when the note is created, so each weekly note asks about its own week and not about the last seven
days. Three things follow:

- A note you already have does not get the query from its template. Paste the query into it and replace
  each variable with what it stands for: `date(2026-09-14)` for a date, `"09-14"` for the month and day,
  and the weekly note's path, such as `"Weekly/2026-W38.md"`, for the intention.
- With Obsidian in Arabic, Bengali, Persian, Khmer, Nepali or Tamil, dates can be filled in with that
  language's digits, which Dataview cannot read, so the queries that use a date find nothing. In
  Obsidian 1.16 and later, set **Digits** in Obsidian's **General** settings to `0123456789` before
  creating the note. Earlier versions have no such setting.
- In a custom interval journal, a query keeps the end date it was created with, even if you move the
  interval's end later.

The queries for a week work unchanged in a monthly, quarterly or yearly template. If you renamed the
journal's [date property](/journals#frontmatter), use your name in place of `journal-date`.

[Notelets](/notelets) carry their journal's name and date too, so what you write in them is found as well,
except for the mood, which is about the day. To leave notelets out of another query, add
`AND !journal-notelet` after `journal = "Daily"`; in the random pick, add `&& !page["journal-notelet"]`
after `"Daily"`. If you renamed the [notelet type property](/journals#frontmatter), use your name.

### The week's gratitude

Each entry from the daily notes of the week, next to a link to its day. For highlights, change
`gratitude` to `highlight`. In the weekly template:

````markdown
```dataview
TABLE WITHOUT ID file.link AS "Day", gratitude AS "Gratitude"
WHERE journal = "Daily"
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
FLATTEN gratitude
WHERE gratitude
SORT journal-date ASC
```
````

### Average mood

The average of a [rating or number routine](/routines) stored under `mood`, and how many days it covers.
Days with nothing recorded, or with something other than a number, are left out rather than counted as
zero. In the weekly template:

````markdown
```dataview
TABLE WITHOUT ID round(average(rows.mood), 1) AS "Average mood", length(rows) AS "Days"
WHERE journal = "Daily" AND !journal-notelet
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
  AND typeof(mood) = "number"
GROUP BY journal
```
````

### This week's intention

The `intention` property of the weekly note, shown in every daily note of that week. It appears as soon
as the weekly note has one. In the daily template:

````markdown
```dataview
LIST WITHOUT ID intention
FROM "{{journal_link(Weekly)}}.md"
WHERE intention
```
````

For the month's intention, use `{{journal_link(Monthly)}}` instead, and keep the `.md`.

### This day in earlier years

The `oneline` property of the same date in every year before, newest first. In the daily template:

````markdown
```dataview
TABLE WITHOUT ID file.link AS "Day", oneline AS "One line"
WHERE journal = "Daily"
  AND dateformat(journal-date, "MM-dd") = "{{date:MM-DD}}"
  AND journal-date < date({{date:YYYY-MM-DD}})
  AND oneline
SORT journal-date DESC
```
````

### A random past gratitude

One entry picked from all your daily notes, with a link to its day. It needs **Enable JavaScript queries**
in Dataview's settings, and picks again whenever Dataview refreshes the note. In any template:

````markdown
```dataviewjs
const entries = dv
  .pages()
  .where((page) => page.journal === "Daily" && page.gratitude)
  .flatMap((page) => dv.array(page.gratitude).map((text) => ({ text, link: page.file.link })))
  .where((entry) => entry.text);
const pick = entries[Math.floor(Math.random() * entries.length)];
dv.paragraph(pick ? pick.text : "Nothing yet.");
if (pick) dv.paragraph(pick.link);
```
````

## Whole templates

Starting points to cut down. A short template you fill in beats a long one you skip.

### Daily shutdown

Close the day: see what is still open, decide about it, and name where tomorrow starts, in the
`tomorrow` property. The block
[lists the day's unfinished tasks](/tasks#listing-tasks-in-a-note): those in the note and its notelets,
and those dated that day elsewhere. In the daily template:

````markdown
---
tomorrow:
---

## Shutdown

Still open today:

```journal-tasks
status: open
```
````

What you leave open in the note itself can [roll into tomorrow's note](/tasks#rolling-tasks-forward) by command or by
itself. Keep the steps of the ritual as plain text rather than checkboxes, or they are listed and rolled
like any other task. To see on the calendar which days you did it, add a **Check** [routine](/routines) and
[a decoration for it](/routines#showing-a-routine-on-the-calendar).

### Evening reflection

A few questions about what the day meant, not only what happened. In the daily template:

```markdown
## Evening

### What stayed with me today, and why?

### What did I feel, and what was it about?

### What do I want to remember from this?
```

For a different question each day, take one from a list with
[`{{line_of_year(Prompts/Evening)}}`](/reference/variables#pool-lines).

### Weekly review

What went well, what did not, and what to change, under the week's own mood and highlights. The queries
need Dataview. In the weekly template:

````markdown
---
intention:
---

## Looking back

```dataview
TABLE WITHOUT ID round(average(rows.mood), 1) AS "Average mood", length(rows) AS "Days"
WHERE journal = "Daily" AND !journal-notelet
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
  AND typeof(mood) = "number"
GROUP BY journal
```

```dataview
TABLE WITHOUT ID file.link AS "Day", highlight AS "Highlight"
WHERE journal = "Daily"
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
FLATTEN highlight
WHERE highlight
SORT journal-date ASC
```

## Plus

## Minus

## Next
````

The `intention` property is the one [the daily notes show](#this-week-s-intention).

### Yearly review

The year's highlights by month, then questions about the year behind and the year ahead. The query needs
Dataview. In the yearly template:

````markdown
# {{date:YYYY}}

## Highlights

```dataview
LIST rows.highlight
WHERE journal = "Daily"
  AND journal-date >= date({{start_date:YYYY-MM-DD}})
  AND journal-date <= date({{end_date:YYYY-MM-DD}})
FLATTEN highlight
WHERE highlight
SORT journal-date ASC
GROUP BY dateformat(journal-date, "yyyy-MM")
```

## The year behind

### What am I proud of?

### What was hard, and what helped?

### What do I leave behind?

## The year ahead

### What do I want more of?

### What would make it a good year?
````

### A monthly exercise

Some exercises are worth doing now and then rather than every day. A monthly journal gives them their
rhythm. In the monthly template:

```markdown
# {{date:MMMM YYYY}}

## A good life, some years from now

Imagine that everything has gone as well as it could. Write for fifteen minutes about an ordinary day
in that life.

## One step towards it this month
```

:::
