# Decorations

::: v-pre

A decoration changes how a date looks wherever it is drawn — in a calendar, a navigation block, an
interval list, a toolbar's period buttons — when the conditions you set are met. Use one to see at a
glance which days have a note, which ones you worked out, which sprints are still open.

A decoration is two lists: **conditions**, which decide whether it applies, and **styles**, which
decide what it paints. **When to decorate** joins the conditions: **Decorate when all conditions are
fulfilled** or **Decorate when any condition is fulfilled**. A decoration with no conditions never
applies.

| You want to…                                         | Go to                                                                            |
| ---------------------------------------------------- | -------------------------------------------------------------------------------- |
| Decorate every calendar, or every journal on a shelf | [Where decorations live](#where-decorations-live)                                |
| Color days by a property, a tag or the title         | [Frontmatter property](#frontmatter-property), [Title and tags](#title-and-tags) |
| Mark days by a routine you recorded                  | [Routine](#routine)                                                              |
| Mark weeks or months a routine went to plan          | [A check's goal](#routine-goal)                                                  |
| Mark periods a number reached its goal               | [A number's goal](#number-goal)                                                  |
| Write a recorded value in the cell                   | [Text from a routine](#text)                                                     |
| Show how much you wrote                              | [Note size](#note-size)                                                          |
| Mark dates other notes link to, or that have no note | [Linked from notes](#linked), [Has note](#has-note)                              |
| Mark days you created notes on                       | [Notes created](#created)                                                        |
| Choose what a decoration paints                      | [Styles](#styles)                                                                |
| Say which date a mark stands for                     | [Naming a decoration](#name)                                                     |
| See more than three marks in a cell                  | [Marks shown per position](#marks-shown-per-position)                            |
| Find out why a date looks the way it does            | [Finding out why](#finding-out-why-a-date-looks-the-way-it-does)                 |

## Where decorations live {#where-decorations-live}

| Section                  | Found on                   | Applies to                                                                        | Conditions                    |
| ------------------------ | -------------------------- | --------------------------------------------------------------------------------- | ----------------------------- |
| **Calendar decorations** | the main settings page     | day cells in every calendar, whatever journals are shown                          | date and weekday only         |
| **Shelf decorations**    | a [shelf](/shelves)'s page | day cells while this shelf is shown, whatever journals it holds                   | date and weekday only         |
| **Journal decorations**  | a journal's settings page  | the journal's own periods, and weeks or months by a [check's goal](#routine-goal) | all of them, by period length |

A calendar showing **All journals** draws every shelf's decorations. Calendar decorations are the
vault-wide layer, and the rest of this page calls them vault-wide.

A new journal already marks the periods that have a note: it starts with one journal decoration,
**Check if note exists**, drawn as a small circle in the theme's accent color at the bottom center —
or, for a custom interval journal, as an accent-colored border on the left. Edit or delete it like any
other.

## Conditions

Which conditions a journal decoration offers depends on the journal's period:

| Condition                              | Daily | Weekly, monthly, quarterly, annually | Custom intervals |
| -------------------------------------- | :---: | :----------------------------------: | :--------------: |
| **Check title**, **Check tags**        |   ✓   |                  ✓                   |        ✓         |
| **Check frontmatter property**         |   ✓   |                  ✓                   |        ✓         |
| **Check routine**                      |   ✓   |                  ✓                   |        ✓         |
| **Check if note exists**               |   ✓   |                  ✓                   |        ✓         |
| **Check links to this date**           |   ✓   |                  ✓                   |        ✓         |
| **Check notes created in this period** |   ✓   |                  ✓                   |        ✓         |
| **Check note size**                    |   ✓   |                  ✓                   |        ✓         |
| **Check tasks**                        |   ✓   |                  ✓                   |        ✓         |
| **Check if a notelet exists**          |   ✓   |                  ✓                   |        ✓         |
| **Check date**, **Check weekday**      |   ✓   |                                      |                  |
| **Check interval offset**              |       |                                      |        ✓         |

**Check routine** is offered once the journal has a [routine](/routines).

A condition about a note — title, tags, a property, a routine, its size — needs the note to exist. On a date with
no note it does not match, except where noted below. **Check if note exists** set to **Missing** is made for dates with no note,
**Check links to this date** counts links whether the note exists or not, and **Check notes created in
this period** counts other notes, never the period notes of any of your journals. **Check tags** and
**Check frontmatter property** [look in notelets](#looking-in-notelets) when **Look in** is set to
**Notelets only** or **Note and notelets**, so a date with no note but a matching notelet can match.
**Check tasks** is the other exception: with **Look in** set to
**Notelets only** or **Note and notelets**, a date with only a notelet can match, and a date with only a [task
note](/tasks#task-notes), or a [dated checkbox line](/tasks#dated-lines-from-anywhere-in-the-vault)
from anywhere in the vault, dated on it can match whatever **Look in** says, provided the journal
[shows](/tasks#which-dated-lines-a-journal-shows) it. **None** matches a date
that has a note or notelet it looks in, or a task note or dated checkbox line the journal shows dated on it, where no
counted task has the chosen status.

### Title and tags

Match by **contains**, **starts with** or **ends with**, ignoring case. For tags, the `#` is optional on
both sides: `work` matches `#work` and `#workout` with **starts with**.

#### Looking in notelets {#looking-in-notelets}

A **Tag** or **Frontmatter property** condition can look at a period's [notelets](/notelets) instead of, or as
well as, its own note. Three settings sit beside the condition:

- **Which notes** is **Any**, **All** or **None**. **Any** matches when at least one note looked in matches,
  **All** when there is at least one and every one matches, and **None** when there is at least one and none
  matches.
- **Look in** is **Note only**, **Notelets only** or **Note and notelets**. **Note only**, the default, is how
  these conditions always worked.
- With notelets included, **Notelet types** limits the search to the types you pick; pick none to look at
  notelets of any type.

When there is nothing to look in, the condition never matches, whichever of the three you chose: a day with no
note does not match **None**, and a day with no Meeting notelet does not match **All** · **Notelets only** ·
Meeting. Conditions made before this setting existed stay on **Any** · **Note only**.

For example, a **Tag** condition for `decision`, set to **All** · **Notelets only** with **Notelet types**
Meeting, marks a day only when it has at least one Meeting and every Meeting carries the tag. Set to **Any**, it
marks a day when one Meeting does, and set to **None**, a day with Meetings where none does.

### Frontmatter property

Name the property, and the condition offers the comparisons that fit its type. The type comes from
Obsidian's own property types, so set it in Obsidian first; a property Obsidian has not seen is
treated as text.

| Property type     | Comparisons                                                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Text, list        | **exists**, **does not exist**, **equals**, **does not equal**, **contains**, **does not contain**, **starts with**, **ends with** |
| Number            | **exists**, **does not exist**, **equals**, **does not equal**, `<`, `<=`, `>`, `>=`                                               |
| Date, date & time | **exists**, **does not exist**, **on**, **not on**, **before**, **on or before**, **after**, **on or after**                       |
| Checkbox          | **exists**, **does not exist**, **is true**, **is false**                                                                          |

- **equals** and **does not equal** on text are exact; the others ignore case. A list property
  matches when any of its items does.
- A note without the property matches **does not equal**, **does not contain** and, on a date,
  **not on** — there is no value to break them — and nothing else except **does not exist**.
- Date & time properties compare by the day; the time is ignored. A value that is there but is not a
  date matches only **exists** — every comparison fails, **not on** included.

**Checkboxes.** A ticked checkbox is **is true**, an unticked one is **is false**, and a note without
the property at all is **does not exist**. A property added to a note but never ticked holds no value
yet, so it matches **exists** but neither **is true** nor **is false**.

Example: [A workout checkbox](#a-workout-checkbox).

A property condition can look in notelets too, with the same settings as a tag condition: see
[Looking in notelets](#looking-in-notelets).

### Routine {#routine}

**Check routine** compares what a period's note records for one of the journal's
[routines](/routines). Pick the **Routine**, then a comparison; which ones are offered depends on the
routine's kind:

| Kind   | Comparisons                                                                                                                                          |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rating | **Recorded**, **Not recorded**, **Is**, **At least**, **At most**                                                                                    |
| Number | the same, and [**Goal met**](#number-goal) when it has a goal, with **Goal partly met** when that is **At least**                                    |
| Check  | **Recorded**, **Not recorded**, **Done**, **Missed**, **Skipped**, and [**Goal met**, **Goal partly met**](#routine-goal) when it has an expectation |

- For a rating you pick a point of its scale, shown with its label if it has one. For a number you type the
  value, and the routine's unit stands beside it.
- **Recorded** matches any answer to a check, a [skipped](/routines#how-often-you-expect-a-check) day
  included.
- **Not recorded** needs the note: it matches a period whose note lacks the property or has it empty, and
  never a period with no note. To mark those, use [**Check if note exists**](#has-note) set to **Missing**.
- A value that is not what the routine records — a text under a number, a number outside a rating's scale —
  counts as neither recorded nor not recorded, so no comparison matches it.

The condition follows the routine, not its property name, so renaming the routine or its property keeps the
decoration working. A comparison the routine can no longer answer, such as a rating point outside a scale you
narrowed, never matches, and the editor says so. [Deleting the routine](/routines#deleting-a-routine)
removes the condition, and the whole decoration when it needs all its conditions or has no other.

On a custom interval journal the note is the interval's, so the decoration is drawn on the interval in
interval lists and navigation blocks. To mark a day in a calendar's grid, add an
[interval offset](#interval-offset).

The **Routines** section of a journal's settings can [fill in such a decoration for
you](/routines#showing-a-routine-on-the-calendar).

#### A check's goal {#routine-goal}

On a daily journal, a **Check** routine that says [how often you expect it](/routines#how-often-you-expect-a-check) has a
goal for each week or month, and two more comparisons:

- **Goal met** — the period has as many done days as its goal asks for.
- **Goal partly met** — at least one day is done, and the goal is not reached yet.

They use the count the routine's own row shows, where a skipped day can lower the goal but is never a
done one. A period with nothing done, or with every day that counts skipped, matches neither. A past week that stopped at 2 of 3 looks the same as
this week at 2 of 3: nothing marks a week as failed.

A goal is about a whole week or month, so the decoration is drawn there and not on days: on the week
number for a goal set by the week or by certain days, and on the month's heading for one set by the
month. The journal is still the daily one, and you need no weekly or monthly journal. Pointing at the
week number or heading shows the count, such as "Gym: 2 of 3", under the decoration's
[name](#name) if it has one.

- The marks are drawn in calendars, in timelines and on a toolbar's period buttons, which show no
  count. Navigation blocks and interval lists do not draw them.
- With week numbers hidden, a weekly goal shows only on the toolbar's week button. With the month's
  heading hidden, as in the Calendar view the plugin starts with, a monthly goal shows only on the
  toolbar's month button.
- Every other condition is about a day, so it never holds on a week number or a month's heading. Under
  **Decorate when any condition is fulfilled**, **Goal met** and **Done** together mark the week and
  each done day. Under **Decorate when all conditions are fulfilled** they never match, and neither do
  a weekly and a monthly goal together; the editor says so. A [number's goal](#number-goal) counts as a
  condition about a day here.
- Setting the routine back to **No expectation** stops the decoration from matching. It is kept, and
  matches again once the routine has an expectation.

#### A number's goal {#number-goal}

A **Number** routine with a [goal](/routines#number-goal) also offers:

- **Goal met** — the period's value reaches an **At least** goal, or stays within an **At most** one.
- **Goal partly met** — the value is above 0 and has not reached the goal. Only an **At least** goal
  offers it.

They follow the goal, so changing it in the routine's settings moves the marks. A period with nothing
recorded matches neither, and a value over an **At most** goal is not marked in any way.

Unlike a check's, a number's goal is about one period of its own journal, so the decoration is drawn
where the journal's others are: on days for a daily journal, on week numbers for a weekly one, and in
navigation blocks and interval lists too. It combines with other conditions, such as **Check weekday**.
Pointing at the cell shows the decoration's [name](#name), without the value.

If the routine loses its goal, or **Goal partly met** is left on a goal changed to **At most**, the
condition never matches and the editor says so.

### Note size

**Unit** — **Words** or **Characters** — compared with `<`, `<=`, `>` or `>=`. The count is the one
Obsidian shows in its status bar: frontmatter is not counted, everything else is. Add two note-size
conditions to one decoration to match a band, such as at least 250 and fewer than 1000 words.

Example: [Word-count bands](#word-count-bands).

### Has note {#has-note}

**Check if note exists** has one setting, **Note**: **Exists** matches a period that has a note,
**Missing** one that does not. **Missing** on its own marks every date of the journal's timeline
that has no note; it is more useful beside another condition, such as a **Check weekday** for the
days you mean to write, or [**Check links to this date**](#linked).

On a custom interval journal's day cells, both forms look at the note of the interval the day falls
in. So **Check interval offset** with **Check if note exists** marks that day of every interval that
has a note.

### Linked from notes {#linked}

**Check links to this date** matches a period that at least **Minimum number of linking notes**
other notes link to. It counts notes, not links: a planning note that mentions a date ten times is
one. A note linking to itself does not count, and a link to one of the period's
[notelets](/notelets) does not count toward the period: only links to its own note do.

A link counts when:

- it leads to the journal's note for the period, once that note exists; or
- the note does not exist yet, and the link's text is exactly the name the journal would give it —
  `[[2026-10-05]]` — or its full path without `.md` — `[[Journal/Daily/2026-10-05]]`.

Once the note exists, a link that does not lead to it no longer counts. If you
[connected](/notes#connect-note-to-a-journal) `Trip.md` to 5 October, `[[2026-10-05]]` in another
note leads nowhere and counts for no period; disconnect `Trip.md` and it counts again.

Links in the body, embeds — `![[2026-10-05]]` — and links in properties — `due: "[[2026-10-05]]"`
— all count. A heading or display text after the name changes nothing: `[[2026-10-05#Tasks]]` and
`[[2026-10-05|Monday]]` count, and so does a link text ending in `.md`. A weekly journal counts links
to its own week's note, not links to the days inside it.

The condition is offered in journal decorations only — calendar and shelf decorations have no
journal to name the note — and, like every journal decoration, marks only dates inside the
journal's timeline.

A link to a note that does not exist yet counts only when the text alone names the period:

- **Questions and clock time.** If the note name uses a [question](/questions)'s answer or `{{time}}`,
  nothing can say which period a link names until the note exists, so such links never count. If
  only the folder uses one, the bare name still counts and the full path does not.
- **Partial paths.** `[[Daily/2026-10-05]]` counts for no journal: use the bare name or the full path.
  A name that does not tell the date on its own — the year in the folder, the month and day in the
  name — counts only as the full path.
- **Two journals, one name.** A bare name that two journals would both give a note counts for
  neither. Its full path still counts.
- **Letter case.** Before the note exists the text must match the name exactly, capitals included.
  Once it exists, Obsidian's own link matching decides, and that ignores case.
- **Links a template writes.** A link a template writes counts like a link you typed. A daily
  template holding `[[{{date+1d:YYYY-MM-DD}}]]` therefore marks the day after every note it creates.
  To step to the next day without writing a link, use a [navigation block](/navigation-blocks).

Example: [Dates linked to but not written](#dates-linked-to-but-not-written).

### Notes created {#created}

**Check notes created in this period** matches a period in which at least **Minimum number of created
notes** notes were created. Leave it at 1 to mark every day you started a new note.

Any note in the vault counts, wherever it is, and so do [notelets](/notelets). The notes of your
journals do not — the daily, weekly or other note a journal keeps for a period, including a note you
[connected](/notes#connect-note-to-a-journal) to one. So writing your daily note alone does not mark
the day. To mark those days as well, set the decoration to **Decorate when any condition is
fulfilled** and add **Check if note exists** beside it.

A weekly, monthly, quarterly or annual cell counts the notes created on any day of its period, and a
custom interval counts the notes created on any day of the interval. The count covers the whole vault,
not just the journal, so two journals with this condition both mark the same day; like every journal
decoration, it marks only dates inside the journal's timeline.

A note's creation date is the one [Notes by date](/views#notes-by-date) uses: its **Creation date
property** — `created` unless you changed it — and, without a valid value there, the file's creation
time, or failing that its last modification time. Syncing or copying a vault can reset file creation
times, which moves those notes to the day of the sync, so set the property if you rely on this mark.

To see which notes marked a day, week, month, quarter or year cell, add a **Notes by date** block to a
view, set its **Period** to match the cell, turn on **Hide journal notes** and select the cell's date
in the view: the block lists the notes created in the period around the selected date, which are
exactly the notes this condition counts. A custom interval has no matching **Period**, so the block
cannot show an interval's notes.

Example: [Days you created notes on](#days-you-created-notes-on).

### Tasks

**Check tasks** asks a question about the tasks a period holds. Left at **As in listing** with no
**Narrow further** rows, it asks the same question that period's
[task listing](/tasks#listing-tasks-in-a-note) answers, so a decoration that lights a day and a
listing that shows nothing for it cannot disagree. An explicit **Status** replaces the journal's own
**Status** condition, and **Narrow further** replaces its conditions of the same type, so either can
make the dot and the listing answer differently: **Any** · **Done** lights a day whose only task is done
while the default listing shows nothing.

For a custom interval, the question covers the whole interval, including when an **Interval offset**
condition places the decoration on one of its days. Tasks dated before that day but inside the interval
still count; tasks in the following interval do not.

The **Check tasks** condition is one row that reads as a sentence:

- **Which tasks** — **Any** matches when at least one task has the status. **All** matches when the
  period has at least one task and every one of them has the status; a period with no tasks never
  matches. **None** matches when the period has a note or notelet it looks in, or a task note the
  journal [shows](/tasks#which-task-notes-a-journal-shows) or a dated checkbox line it
  [shows](/tasks#which-dated-lines-a-journal-shows) dated in it, and
  no task has the status — so a note with no tasks matches, a day whose only task note or dated line
  is done matches **None** · **Open**, and a date with nothing at all does not.
- **Status** — **As in listing**, **Open**, **Done** or **All**. **Open** is To-do, In progress and On
  hold; **Done** is Done and Cancelled; **All** is any status. **As in listing** asks whatever
  the journal's own task listing asks: its **Status** condition if the [journal's listing
  filter](/tasks#a-journal-s-own-listing-filter) has one, Open if it does not. Edit that filter and
  every dot that follows it changes meaning with it. A dated checkbox line from another journal's
  note answers to _that_ journal's whole listing filter instead, status included, the way the
  listing shows it: on a weekly journal that shows every status, a dot set to **As in listing**
  still does not take a done line from a daily note as a match when the daily journal's filter
  shows only open tasks.
- **Look in** — **Note only**, **Notelets only** or **Note and notelets**, which is the default. With
  notelets only, a date can match without a period note.
- **Task date** — which of a [task note](/tasks#task-notes)'s dates places it in the period: **Scheduled
  or due date**, the default, or one of **Due date**, **Scheduled date**, **Start date**, **Done date**
  and **Created date**. It also picks which date of a dated checkbox line places it.

Task notes and dated checkbox lines count toward the question alongside the period's checkbox
tasks, so a dot can light a day that has no note at all: one task note scheduled on it, or one
`- [ ] Ship it 📅 2026-10-30` line in a project note due on it, is enough for **Any** · **Open**. Only
the task notes and dated lines the cell's journal shows count
([task notes](/tasks#which-task-notes-a-journal-shows), [dated lines](/tasks#which-dated-lines-a-journal-shows)).
**Look in** does not narrow either — a task note is neither the period's note nor one of its notelets,
and a dated line counts by its date wherever it sits.

**Narrow further** counts only the tasks that match its **Heading** and **Tag** conditions, with an
and/or control for combining them. The journal's own listing filter always applies as well: a
**Heading** or **Tag** condition you add here replaces the journal's conditions of that type, the
journal's other conditions still apply, and the control decides how they combine. The question is then
asked of the tasks that remain. A journal whose filter keeps only tasks under `## Tasks` therefore
ignores an unticked habit under `## Habits` when **All** · **Done** is asked. Under **Or**, the journal's
conditions join yours rather than limiting them, which is how a **Tasks** view block with the **Or**
mode behaves too. Task notes are filtered the way [a listing filters them](/tasks#filters-and-task-notes):
a **Tag** condition here matches a task note's own tags, a **Heading** condition does not apply to one,
and of the journal's own filter only its **Status** condition reaches them.

Not a task items are excluded entirely and never supply the "at least one task" that **All** needs.
Rolled over tasks are neither open nor done: they never satisfy **Open** or **Done**, but they are
still counted, so a period holding one alongside done tasks does not match **All** · **Done**.

Which checkbox items count as tasks at all, and which status each checkbox marker reads as, are set on
the [Tasks](/tasks) settings block. By default a plain `[ ]` is To-do, `[x]`/`[X]` is Done, `[/]` is In
progress and `[-]` is Cancelled; any other marker — a theme's `[>]`, say — reads as To-do, which is
open, unless you add it to the status map yourself.

A decoration can carry more than one **Check tasks** condition, so "some task is open" and "no task is
done" can sit side by side.

#### Upgrading from earlier versions

Versions before this one had two conditions, **Check if note has open tasks** and **Check if all tasks
are completed**. On upgrade they become **Check tasks** rows with the status written out: **Any** ·
**Open** and **All** · **Done**, both looking in **Note and notelets**. Your decorations are not
otherwise touched, but several things change on days you already decorate:

- Tasks are now read through the journal's listing filter, so on a journal that has one, some dots go
  dark.
- Notelets are read too, so some dots light that did not.
- [Dated checkbox lines](/tasks#dated-lines-from-anywhere-in-the-vault) from anywhere in the vault
  count too: a journal shows every dated line by default, so a line in a project note due on a day can
  light that day's dot with nothing turned on.
- Markers are read through the [status map](/tasks#status-symbols). Any marker other than a space used
  to count as completed; now `[/]` reads as In progress and a marker the map does not name — a theme's
  `[>]`, say — reads as To-do, both open, so a day holding one no longer matches **All** · **Done**.
- A [rolled-over](/tasks#copy-and-the-rolled-marker) task is neither open nor done.

### Has notelet

Matches a period with at least one [notelet](/notelets). Pick **Notelet types** to count only those;
pick none to count a notelet of any type.

Deleting a notelet type changes the decorations that name it. A condition whose only listed types are
deleted can no longer match. In a decoration set to **Decorate when all conditions are fulfilled** the whole decoration is removed,
and in one set to **Decorate when any condition is fulfilled** just that condition, or the whole decoration if it was the last one; a Tag or Frontmatter property condition set to **Note and notelets** falls back
to **Note only**. The delete dialog lists the decorations it will remove before you confirm, and cloning a
journal applies the same rule to the copy.

### Date and weekday

**Check date** takes a **Day**, a **Month** and a **Year**, each of which can be **Any day**, **Any
month** or **Any year** — 25 December of any year, or every day of March 2026. **Check weekday** takes a
set of **Weekdays**.

**Day** can also name a day whose date moves. **Last day** is the month's final day, whichever of the
28th to the 31st that is. Under **Weekday of month**, pick **1st**, **2nd**, **3rd**, **4th**, **5th** or
**Last**, then a **Weekday** in the list that appears beside it. With **Month** left at **Any month**
that is a monthly rhythm — the last Friday of every month; with a month chosen it is a holiday-style
date — the 4th Thursday of November. A 5th weekday that a month does not have marks nothing in that
month; **Last** always finds the final one. Holidays computed from Easter cannot be expressed this way.

### Interval offset

For custom intervals: **Count from** **From start** or **From end**, and a **Day** — for example, day 1
from the start matches the interval's first day, and day 3 from the end matches the third-from-last
day. A decoration with an offset condition appears on day cells in calendars; the interval's other
decorations mark the interval in interval lists.

With **Decorate when all conditions are fulfilled**, the offset chooses the day to decorate. Title, tag, property, routine,
note-presence and note-size conditions read the containing interval's note; notelet and task conditions read that
interval's notelets and tasks. They work on any offset day, including when the interval's end has
been changed.

With **Decorate when any condition is fulfilled**, each condition can match independently. For example, **Interval offset** day 2
or **Has note** decorates every day of an interval that has a note, and only day 2 of an interval
without a note.

### Repeating a condition

Title, tag, property, date, offset, links, tasks and note-size conditions can be added more than once.
Weekday, has note and has notelet can appear once each: a second copy could not say anything the
first does not.

## Styles

**Add style** on the decoration's canvas:

- **Background** — click the cell to add one.
- **Color** — the date's text; click the number to set it.
- **Border** — click the outline to add one. **Border mode** is **Linked** (one border all round)
  or **Per side**, each side with a **Width**, a **Style** — **Solid**, **Dashed**, **Dotted**,
  **Groove**, **Double** — and a color.
- **Shape** — a square, circle or triangle in one of nine positions, sized relative to the font size:
  1 means the same size as a letter.
- **Icon** — any Obsidian icon, in one of nine positions, sized the same way.
- **Text** — a value recorded in a routine, such as `💧6`, in one of eight positions. See
  [Text from a routine](#text).
- **Corner** — a triangle in a corner; click a corner to add one.

Every color can be transparent, a theme color, or a custom color, and in a journal with a rating
routine, or a number with an **At least** goal, it can also [follow the value](#ramp). Besides the interface colors, the
theme colors include the theme's palette — red, orange, yellow, green, cyan, blue, purple and pink —
which follow the theme and switch with light and dark mode.

A shape or icon in a left or right position, or a text beside the date, keeps clear of the date by reserving room on both sides
of every cell in the calendar, week numbers included: about the mark's size plus a small gap. Every
decoration the calendar can draw counts, even while no cell shows it. The columns do not shrink below
that, so in a narrow pane a large mark at the side pushes the last column out of view. A timeline
fits fewer months on each row instead, and a [custom day label](/views#label) is cut off. Make the
mark smaller, move it to the center column — above, on or below the date — which reserves no width,
or widen the pane. A mark in a top or bottom position reserves height the same way, which can make
the rows taller; a text there reserves height only.

### Text from a routine {#text}

**Text** writes what you recorded into the cell. It is offered in a journal's own decorations once the
journal has a [routine](/routines) of any kind. Click a position to add one; the center is left out,
because a text there would cover the date. Then pick the **Routine** and write the **Text**, mixing your
own characters with these variables:

| Variable    | Rating                           | Number                          | Check                   |
| ----------- | -------------------------------- | ------------------------------- | ----------------------- |
| `{{value}}` | the point, such as `4`           | the number                      | Done, Missed or Skipped |
| `{{label}}` | the point's label, or its number | the number                      | the same as `{{value}}` |
| `{{unit}}`  | nothing                          | the unit                        | nothing                 |
| `{{goal}}`  | nothing                          | the goal's value, if it has one | nothing                 |
| `{{name}}`  | the routine's name               | the routine's name              | the routine's name      |

A new text starts as `{{label}}` for a rating, `{{value}} {{unit}}` for a number and `{{value}}` for a
check. The editor lists what each variable gives for the routine you picked and shows the whole text
beneath the field, filled with a sample: a rating's highest point, a number's goal or 12, a check's Done.
Variables take no format or shift here, and one that is not in the table has to be fixed before you can
save.

- **How much fits.** A cell in the sidebar has room for about six characters, or two short values side
  by side. A longer text is cut with an ellipsis; it never widens the cell. To the left or right of the
  date there is room for about one emoji.
- **In narrow calendars** says what a [narrow calendar](/views#narrow-calendars) shows instead:
  **Same text**, **Different text** — a shorter one of its own — or **Hidden**.
- **Nothing recorded, nothing written.** A period with no note, no value, or a value the routine does not
  record gets no text. A recorded 0 is a value and shows. The decoration's other styles are drawn as usual.
- **Color.** A text can be [colored by a routine](#ramp) too, even by another one. When that routine has
  no value for the period, the text is drawn in the default color instead of disappearing.
- **One value per decoration.** To show several, make a decoration for each.

A [check's goal](#routine-goal) marks a week or month, which has no value of its own, so a text in such a
decoration is not drawn there. [Deleting the routine](/routines#deleting-a-routine) removes the text.

Example: [Several values in one cell](#several-values-in-one-cell).

### Coloring by a routine {#ramp}

**By routine**, in the list of color kinds, colors each period by where its value falls on a scale. For
a **Rating** [routine](/routines) that is the rating's own scale. For a **Number** with an **At least**
[goal](/routines#number-goal) it runs from 0 to the goal: a value past the goal keeps the **Highest**
color, and one below 0 the **Lowest**. It is offered in a journal's own decorations once the journal has
such a routine, for every style that has a color.

- Pick the routine, then the **Lowest** and **Highest** colors; each is shown with the scale's end it
  stands for. Values in between are blends of the two, and the row of swatches shows the color each
  point of a rating gets, or five steps on the way to a number's goal.
- **Add middle color** puts a third color halfway along the scale, so the lower half blends from
  **Lowest** to **Middle** and the upper half from **Middle** to **Highest**.
- A period with no note, no value, or a value outside a rating's scale gets nothing from that style, except
  that a [text](#text) falls back to the default color. The
  decoration's other styles are drawn as usual, and so are the other sides of a border colored per side.
- The color is only what a match looks like. The decoration's conditions still decide which periods
  it applies to.

The colors follow the routine: change the scale or the goal and every period is recolored. If the routine
no longer has either, or its goal becomes **At most**, the style is no longer drawn and the editor says so.
[Deleting the routine](/routines#deleting-a-routine) removes the styles it colors.

Previews in settings have no note to read, so they show the **Highest** color. On a device whose web
view cannot blend colors, each value gets the nearest of the colors you picked.

Example: [Mood from faint to strong](#mood-from-faint-to-strong).

## Naming a decoration {#name}

**Name** at the top of the decoration editor is optional. Use it when a decoration stands for one
thing — a birthday, a release, a deadline — so its mark says what it is:

- **Calendars.** Point at a decorated day and the tooltip reads the date followed by the names of
  every named decoration on it: "May 12, 2026 · Release day". A screen reader hears the same. A
  decoration counts whether or not its marks made it into the cell — behind another decoration's
  background, or past the [marks shown per position](#marks-shown-per-position) — but not where a
  [routine color](#ramp) leaves it nothing to draw.
- **Navigation blocks.** A segment with **Add decorations** on shows the names as its tooltip; with
  **Decorate whole block** on, every segment carries the block's names too.
- **Settings and the breakdown.** The name heads the decoration's row, and **Explain decorations**
  shows it next to the owner. The conditions stay listed under it.

A decoration with a [text](#text) adds the recorded value in full, whatever the cell has room for:
"Water: 6 glasses". It reads the decoration's name, or the routine's when it has none, and a text hidden in
narrow calendars is still there.

An unnamed decoration adds nothing to a tooltip, except for such a value and for the count of a
[check's goal](#routine-goal). On mobile there is no pointer to hover with, so the
names show only through **Explain decorations**. A toolbar's period buttons do not show names.

## When several decorations apply

Decorations are applied vault-wide first, then the shelf's, then the journal's.

- **Background, text color, each border side, each corner** hold one value. The most specific
  decoration wins: a journal's background beats a shelf's, which beats a vault-wide one. A transparent
  color still counts, so a journal can clear what a shelf painted. A border side that is not shown
  does not count, so a decoration drawing only a left border leaves another decoration's top border in
  place.
- **Shapes, icons and texts** never replace each other; they collect in their position.

### Marks shown per position

**Marks shown per position**, on the main settings page, caps how many shapes, icons and texts each of a
cell's nine positions draws, collapsing the rest into a badge you can hover to see them all. 3 by
default, or **Unlimited**. The badge reads `+N` and takes one of the places, so a cap of 3 shows two
marks and `+N`. The marks kept are the most specific ones — the journal's before the shelf's, the
shelf's before vault-wide. The cap changes only what is drawn, never what matched.

Example: [A shelf color and a crowded cell](#a-shelf-color-and-a-crowded-cell).

## Finding out why a date looks the way it does

- **Match badge.** Each decoration in a settings list says how often it matched recently: "Matched 3
  of the last 90 days", or "Matched nothing in the last 26 weeks". The window is 90 days, 26 weeks,
  12 months, 8 quarters, 5 years or 20 intervals, counted back from today — or forward, for a journal
  that has not started. A period where a [routine color](#ramp), or a
  [text](#text) with no value, leaves the decoration nothing to draw is not counted. A decoration made only of [checks' goals](#routine-goal) over the same length of period
  counts the weeks or months it can mark, though its journal is daily. A note-size decoration shows no count — working it out would mean reading every
  note in the window — but still says "No notes yet" when the window holds no notes at all.
- **Explain decorations.** Right-click a decorated cell — in a calendar, a navigation block, or a
  toolbar's period buttons — and choose **Explain decorations**. The **Decoration breakdown** lists,
  property by property, which decoration painted each background, border and mark, and which ones it
  overrode.
- **Inspect a date.** From any decorations section, **Inspect a date** takes a **Date** and a **Shelf
  in view** and shows everything decorating that date across all three sections, or says that nothing
  does.

If a decoration's settings can't be changed at all — fields that do not respond — another plugin may
be interfering. See [Troubleshooting](/troubleshooting).

## Examples

### A workout checkbox

Set `workout` to the **Checkbox** type in Obsidian, then give the daily journal two decorations:

| Decoration | Condition                                               | Style                  |
| ---------- | ------------------------------------------------------- | ---------------------- |
| 1          | **Check frontmatter property** — `workout` **is true**  | a green **Background** |
| 2          | **Check frontmatter property** — `workout` **is false** | a grey **Background**  |

| The note's `workout`                                                           | The day's cell |
| ------------------------------------------------------------------------------ | -------------- |
| `true`                                                                         | green          |
| `false`                                                                        | grey           |
| no `workout` property                                                          | not decorated  |
| added with Obsidian's **Add property** and never ticked — it writes `workout:` | not decorated  |

### Mood from faint to strong

The daily journal has a **Rating** routine named Mood, from 1 to 5. **Create calendar decoration** on
its row fills in one decoration:

| Condition                              | Style                                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------ |
| **Check routine** — Mood, **Recorded** | a **Background** colored **By routine**, from the border color to the theme's accent |

| The note's `mood` | The day's cell          |
| ----------------- | ----------------------- |
| `1`               | the **Lowest** color    |
| `3`               | halfway between the two |
| `5`               | the **Highest** color   |
| no `mood`, or `9` | not decorated           |

![Days shaded from faint to the accent color by their rating, with the unrated days left plain](/assets/decorations-rating-light.png){.light-only}
![Days shaded from faint to the accent color by their rating, with the unrated days left plain](/assets/decorations-rating-dark.png){.dark-only}

### Several values in one cell

The daily journal has three routines: Water, a **Number** with the **Unit** `glasses`; Sleep, a **Number**;
and Mood, a **Rating** from 1 to 5 whose points 4 and 5 are labeled `🙂` and `😄`. Each has a decoration of
its own:

| Decoration | Condition                               | Style                                                                         |
| ---------- | --------------------------------------- | ----------------------------------------------------------------------------- |
| 1          | **Check routine** — Water, **Recorded** | a **Text** at the bottom right, `💧{{value}}`, **Hidden** in narrow calendars |
| 2          | **Check routine** — Sleep, **Recorded** | a **Text** at the top right, `{{value}} h`                                    |
| 3          | **Check routine** — Mood, **Recorded**  | a **Text** at the bottom left, `{{label}}`                                    |

| The note                            | The day's cell          | In a narrow calendar | Pointing at it adds                              |
| ----------------------------------- | ----------------------- | -------------------- | ------------------------------------------------ |
| `water: 6`, `sleep: 7.5`, `mood: 4` | `7.5 h`, `🙂` and `💧6` | `7.5 h` and `🙂`     | `Water: 6 glasses, Sleep: 7.5, and Mood: 4 (🙂)` |
| `water: 0`                          | `💧0`                   | not decorated        | `Water: 0 glasses`                               |
| none of them                        | not decorated           | not decorated        | nothing                                          |

![Days with hours of sleep at the top right, a smiley at the bottom left and a droplet with a number at the bottom right](/assets/decorations-text-light.png){.light-only}
![Days with hours of sleep at the top right, a smiley at the bottom left and a droplet with a number at the bottom right](/assets/decorations-text-dark.png){.dark-only}

The same days in the sidebar, narrow enough to hide the water:

![Narrow calendar days with hours of sleep at the top right and a smiley at the bottom left](/assets/decorations-text-narrow-light.png){.light-only}
![Narrow calendar days with hours of sleep at the top right and a smiley at the bottom left](/assets/decorations-text-narrow-dark.png){.dark-only}

### Weeks that went to plan

The daily journal has a **Check** routine named Gym, with **Expected** set to **Times a week** and
**Times** to `3`. **Create calendar decoration** on its row fills in a decoration named Gym,
with a circle in the theme's success color for **Done**. Make two from it: change the comparison of the
first to **Goal met**, and of the second to **Goal partly met** with a fainter color:

| Decoration | Condition                                    | Style                                       |
| ---------- | -------------------------------------------- | ------------------------------------------- |
| 1          | **Check routine** — Gym, **Goal met**        | a **Shape** in the theme's success color    |
| 2          | **Check routine** — Gym, **Goal partly met** | a **Shape** in the theme's faint text color |

| Days done in the week | The week number    | Pointing at it shows |
| --------------------- | ------------------ | -------------------- |
| 0                     | not decorated      | the week alone       |
| 2                     | the faint circle   | `Gym: 2 of 3`        |
| 3                     | the success circle | `Gym: 3 of 3`        |

### Days that reached a number

The daily journal has a **Number** routine named Water, with **Goal** set to **At least** and `8`. Two
decorations check it, each with a color of its own:

| Decoration | Condition                                      | Style                                       |
| ---------- | ---------------------------------------------- | ------------------------------------------- |
| 1          | **Check routine** — Water, **Goal met**        | a **Shape** in the theme's success color    |
| 2          | **Check routine** — Water, **Goal partly met** | a **Shape** in the theme's faint text color |

| The note's `water` | The day's cell     |
| ------------------ | ------------------ |
| `6`                | the faint circle   |
| `8`                | the success circle |
| no `water`         | not decorated      |

### Word-count bands

The five-decoration row of dots from
[Coming from Calendar](/guides/from-calendar#word-count-dots), at the bottom center, and one more
decoration with two note-size conditions — **Words** `>=` 250 and **Words** `<` 1000 — drawing a dot at
the top left:

| Words | Row of dots, cap of 3 | Row of dots, **Unlimited** | Band dot |
| ----- | --------------------- | -------------------------- | -------- |
| 100   | 1                     | 1                          | —        |
| 600   | 2                     | 2                          | ✓        |
| 800   | 3                     | 3                          | ✓        |
| 1300  | 2 and `+3`            | 5                          | —        |

![Days with one, two and three dots in a row, a band dot above two of them, and a +3 badge on the longest note](/assets/decorations-word-count-light.png){.light-only}
![Days with one, two and three dots in a row, a band dot above two of them, and a +3 badge on the longest note](/assets/decorations-word-count-dark.png){.dark-only}

### Dates linked to but not written

A daily journal with one decoration, set to **Decorate when all conditions are fulfilled**:

- **Check links to this date**, **Minimum number of linking notes** 1
- **Check if note exists**, **Note** **Missing**
- style: a red **Corner** at the top left

A note `plan.md` reading `Ship it on [[2026-11-20]].` puts the mark on 20 November. Click the day to
create its note and the mark goes away: the link now leads to a note that exists.

### Days you created notes on

A daily journal with a **Meeting** notelet type and one decoration:

- **Check notes created in this period**, **Minimum number of created notes** 1
- style: a red **Corner** at the top left

Beside the calendar, a **Notes by date** block with **Period** **Month** and **Hide journal notes** on.

| Note                             | What it is                           | `created`    | Its day's cell | Listed |
| -------------------------------- | ------------------------------------ | ------------ | -------------- | ------ |
| `Ideas.md`                       | a plain note                         | `2026-11-09` | corner         | ✓      |
| `notelets/2026-11-11 Meeting.md` | a **Meeting** notelet of 11 November | `2026-11-11` | corner         | ✓      |
| `2026-11-13.md`                  | the daily note of 13 November        | `2026-11-13` | not decorated  |        |

9 and 11 November get the corner and 13 November does not: its only note is the journal's own. The
block lists `Ideas` and `2026-11-11 Meeting`, and not `2026-11-13`.

### A shelf color and a crowded cell

A daily journal on a shelf. The shelf has a decoration painting every day blue; the journal has one
painting every day rust, and seventeen more drawing marks — five circles at the top right and twelve
squares at the bottom left. With **Marks shown per position** at 3:

- every day is rust — the journal's background beats the shelf's;
- the top right shows two circles and `+3`, the bottom left two squares and `+10`.

![Days painted rust, each with two circles and a +3 badge at the top right and two squares and a +10 badge at the bottom left](/assets/decorations-cap-light.png){.light-only}
![Days painted rust, each with two circles and a +3 badge at the top right and two squares and a +10 badge at the bottom left](/assets/decorations-cap-dark.png){.dark-only}

:::
