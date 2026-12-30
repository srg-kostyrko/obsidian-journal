# Routines

A routine is a value a journal keeps about each period once its note exists: a mood rating, a "went
to the gym" check, the hours you slept. Each routine is stored as a property in the period note's
frontmatter. Unlike a [question](/questions), a routine is never asked when the note is created: you
record it afterwards, from the note itself with the [`journal-routines` block](#recording-a-routine), from
a view with the [Routines view block](#recording-from-a-view), or
[from a calendar cell or by command](#recording-from-a-calendar).

To calculate with what you recorded, such as a month's average mood, see [Routine recipes](/recipes).

Routines live in the **Routines** section of a journal's settings page, below **Questions**. Each
row shows the routine's name, its kind and its property name.

## Recording a routine

Put a `journal-routines` block in a period note to list the journal's routines and record their
values there:

````markdown
```journal-routines
layout: rows
routines:
  - mood
  - sleep-hours
```
````

Each routine shows its name and its recorded value, or **Set** when the note has none. Select the row
to open its control:

- A **Rating** shows one button per point of the scale, labelled with the point's label if it has
  one and with its number otherwise.
- A **Check** shows **Done** and **Missed**, and **Skipped** too when it has an
  [expectation](#how-often-you-expect-a-check).
- A **Number** shows a field, followed by the unit if the routine has one. Press Enter to save
  the number, or move focus away from the field after changing it. Where the keyboard offers only a
  comma, `7,5` is read as 7.5; a comma next to a point (`1,000.5`) or two commas are not numbers.
  Anything that is not a number keeps the field open and marks it as invalid.

Choosing a button saves the value and closes the control. The current value's button is highlighted.
Press Escape to close the control without saving. **Clear** appears once the note has a value for the
routine, and removes the property from the note's frontmatter; emptying a **Number** field and
saving does the same.

The block has two options:

- `layout` — `rows` lists one routine per line; `inline` flows them side by side and opens a
  routine's control on a line of its own. `rows` is the default.
- `routines` — the property names of the routines to show, in the order given. Leave it out to show
  every routine of the journal, in the order of the journal's settings. A property name listed twice
  is shown once.

`routines` is matched by property name, not by routine name. A block that names a property you have
since [renamed](#editing-a-routine) still shows its routine and records under the new property,
unless another routine now uses the old name: then the block shows that one. A name that leads
to none of the journal's routines, such as a deleted one's, appears as "Unknown routine: " followed by
that name. A journal with no routines shows a note saying so, unless the block names properties, which
are then listed as unknown.

The block needs a note that a journal manages. In any other note, in a [notelet](/notelets) and in a
template file, it reads "Note is not connected to a journal" and records nothing.

A value that is not what the routine records is shown as it is, in red, rather than hidden: a
number outside a rating's scale, a text under a **Number**, or anything other than `done`,
`missed` or `skipped` under a **Check**. Nothing is converted, so a stored `"4"` under a rating stays text. The
control still opens, and choosing a value or **Clear** replaces it.

The note's properties are the only place a value lives, so several blocks, in one note or in
different ones, always agree, and a value you edit in the properties panel appears in the block.

### Recording from a view {#recording-from-a-view}

A [view's](/views) **Routines** block records the same rows without a note open. It follows the
view's selected date, and each journal in its scope shows its routines for its own period containing
that date: the day, the week of a weekly journal, or the interval of a custom one. The routines of
each journal sit in a group; the journal's name appears above a group only when more than one group
shows, and a period label such as a week or an interval appears whenever the period is longer than
the selected day. See [The Routines block](/views#routines) for its three options.

Pressing a row on a period with no note opens its control as usual and creates nothing. The note is
created when you choose a value, the way opening it from a calendar does: the journal's creation
confirmation if it is on, its questions and its templates all apply, and the value is saved once the
note exists. Cancelling the creation saves nothing. While the note is being created the rows do not
respond. Outside the journal's timeline a note cannot be created,
so the rows are read-only there.

### Recording from a calendar or by command {#recording-from-a-calendar}

Right-click a period and choose **Record…** to open its routines in a dialog, without opening the
note. The item is on:

- the cells of a calendar, in a [view](/views) or a [timeline block](/reference/code-blocks), week
  numbers and month, quarter and year headings included, except days outside the month that do not
  open a note;
- a toolbar's [period buttons](/views#toolbar);
- the segments of a [navigation block](/navigation-blocks), and of the rows in a
  [custom intervals list](/views#custom-intervals), that link to a period. In a default interval row
  that is the line with the journal's name and number; the line with its dates links nowhere, so it
  has no **Record…**.

**Record…** covers the journals the cell opens. A day cell offers the routines of your daily journals
and a week number those of your weekly ones, so a weekly routine is not recorded from a day. When
several journals share the cell, each gets a group of its own. The item is missing when none of those
journals has a routine, and when the period has no note and lies outside the journal's timeline.

The **Record routines** command opens the same dialog for the note you have open. When that is not a
journal's period note, or its journal has no routines, it opens today's routines instead: every
journal that has any, on every shelf, each for its own period containing today.

The dialog stays open while you record one routine after another; each value is saved as you choose
it. A period with no note gets one when you choose its first value, through the same confirmation,
questions and templates as in a view, and the note is not opened. Press Escape to close an open row,
and again to close the dialog.

## Adding a routine

**Add routine** opens:

- **Name** — what the routine is called. It can't be empty.
- **Property name** — the property its values are stored under. It suggests the properties your
  vault already has as you type. It can't be empty.
- **Kind** — **Rating**, **Check** or **Number**. **Rating** is chosen for a new routine.

A **Rating** routine also has:

- **Scale starts at** and **Scale ends at** — whole numbers. The scale must end higher than it
  starts and can have at most 10 points, so `1` to `5`, `0` to `9` and `-2` to `2` all work, while
  `0` to `10` does not. A new routine starts at `1` to `5`.
- One row per point of the scale, for an optional label for that point — `Low` for `1`, `Great` for
  `5`. Leave a point's label empty to have none.

A **Number** routine also has a **Unit**, such as `h` or `km`, which can stay empty, and a **Goal**: a
value to reach or to stay within. See [Setting a goal for a number](#number-goal).

A **Check** routine on a daily journal also has **Expected**: how often you mean to do it. See
[How often you expect a check](#how-often-you-expect-a-check).

A property name can't be one that another routine of the journal, one of its questions, one of its
[numbering digits](/journals#sequential-numbers), a question or the number property of one of its
[notelet types](/notelets), or one of the journal's own [properties](/journals#frontmatter) —
`journal`, its date properties and its notelet type property — already uses. `journal-notelet-index`
is never available, even on a journal with no notelet types: it is the number property every new
notelet type starts with. The same holds the
other way round: a question, digit, notelet type's question or number property, or date property
can't take a routine's property name.

::: warning Update every device first
An earlier Journals cannot read the settings this version saves: it shows a notice that your
settings were saved by a newer version, and does not start until it is updated. Update Journals on
each device that syncs this vault before adding a routine.
:::

### When Obsidian already types the property

Obsidian gives each property one type across the whole vault. A **Rating** or **Number** routine
records numbers, so its property should be a number property; a **Check** routine's should be a
text property. If Obsidian already treats the property name as some other type, the editor warns
under **Property name**. The routine still saves — rename the property, or change its type in
Obsidian, if the warning is not what you meant.

## How often you expect a check {#how-often-you-expect-a-check}

On a daily journal, a **Check** routine can say how often you mean to do it. Set **Expected** in the
routine's settings to:

- **No expectation** — the default. The routine only records.
- **Times a week** — with **Times** from 1 to 7.
- **Times a month** — with **Times** from 1 to 28, so that February can reach it.
- **On certain days** — with the **Days** of the week it is due.

Wherever the routine is recorded, its row then shows how the week or month is going, such as
`Week: 2 of 3`. It is the week or month of the row's own day, so an older note shows its own. A week
is the one your calendar shows, from the same first day.

An expectation also adds **Skipped** beside **Done** and **Missed**, stored as `skipped`, for a day you
excuse yourself from. A skipped day never counts as done. It lowers the goal only when fewer days
than the goal are left unskipped:

| Expected                     | The week so far                | The row shows   |
| ---------------------------- | ------------------------------ | --------------- |
| 3 times a week               | 2 done, 1 skipped              | `Week: 2 of 3`  |
| 3 times a week               | 4 done                         | `Week: 4 of 3`  |
| 7 times a week               | 5 done, 1 skipped, 1 missed    | `Week: 5 of 6`  |
| On Monday, Wednesday, Friday | Monday done, Wednesday skipped | `Week: 1 of 2`  |
| Any                          | every day that counts skipped  | `Week: skipped` |

- A missed day, a day you recorded nothing on and a day with no note all count as not done.
- **On certain days** looks only at the days it is due. What you record on the others is kept, and not
  counted.
- Days outside the journal's [timeline](/journals) are left out, like skipped ones.

There is no limit on skipping and no switch to pause a routine: for a holiday, choose **Skipped** on
each of its days. The count is worked out from your notes each time it is shown and is not saved
anywhere. Going back to **No expectation** removes the count. Days you skipped still read **Skipped**, and it is no longer offered on any other day.

To see on the calendar which weeks or months went to plan, give the journal a decoration on the
[routine's goal](/decorations#routine-goal).

## Setting a goal for a number {#number-goal}

A **Number** routine, on a journal of any kind, can say what you are aiming for. Set **Goal** in the
routine's settings to:

- **No goal** — the default. The routine only records.
- **At least** — with a **Goal value** above 0, such as 8 glasses of water.
- **At most** — with a **Goal value** of 0 or more, such as 2 coffees.

Wherever the routine is recorded, its row then shows the goal, such as `Goal: at least 8`. It is there
before you record anything, and nothing in the row says whether the goal was met. A
[decoration](/decorations#number-goal) can mark that on the calendar:

| Goal       | Recorded         | The goal is |
| ---------- | ---------------- | ----------- |
| At least 8 | 8 or more        | met         |
| At least 8 | above 0, under 8 | partly met  |
| At least 8 | 0 or less        | neither     |
| At most 2  | 2 or less        | met         |
| At most 2  | above 2          | neither     |
| Either     | nothing          | neither     |

A period you recorded nothing for never counts as staying within an **At most** goal. Record `0` when
you mean none.

A goal is about one period's own value. Values of single days are not added up over a week or a
month: for 20 km a week, put the number on a weekly journal and record the total there.

## Converting a choice question {#converting-a-choice-question}

::: v-pre

If a journal has been asking a **Choice** [question](/questions) about each period, such as a mood, you
can turn it into a **Rating** routine and keep what you recorded. **Convert to routine** on the
question's row, in the **Questions** section of the journal's settings page, opens a dialog with:

- **Name** — filled in with the question's text.
- **Property name** — the question's own property, which the routine keeps. You can [change
  it](#editing-a-routine) afterwards.
- **Scale starts at** and **Scale ends at** — filled in to fit the choices, from `1`.
- One row per choice, to pick the point it becomes. Choices are given points in the order they are
  listed, so check them if your list runs from best to worst. Every choice needs a point, and
  several can share one, which a question with more than 10 choices needs. Each point is labelled with
  the names of its choices.

Below, the dialog says what converting will do, and updates as you change the points. **Convert** then:

- rewrites the answer in the journal's period notes, from the choice's value to its point. If some
  notes can't be written, a notice says how many, and they keep their text;
- replaces the question with the routine. New notes no longer ask it: [record the
  value](#recording-a-routine) once the note exists;
- keeps the journal's decorations working where the routine has an exact equivalent. A [Frontmatter
  property](/decorations#frontmatter-property) condition on the period note's property that **equals** a
  choice's value becomes a [routine condition](/decorations#routine) for its point.

There is no undo, and some things are left for you:

- **Answers that match no choice**, such as one typed by hand, stay as they are. The dialog lists
  them. The routine shows such a value as one it doesn't record until you set another.
- **Whole numbers already on the scale** also stay as they are, and count as recorded. The dialog says
  how many notes have one. If converting was interrupted, those are the answers already converted, so
  choose the same points when you convert again.
- **Other conditions that compare the text** no longer match a converted note, because it holds a
  number now. That goes for **does not equal** and **contains**, for **equals** a choice that shares its
  point with another, and for conditions that also look at notelets or match when **None** does. The dialog lists the
  decorations that have one; rebuild them with **Check routine**. **exists** and **does not exist** go on
  working.
- **Templates** that use the question's variable, such as `{{mood}}`, write it into new notes as
  plain text. Remove it from them.
- **Dataview queries** and anything else outside Journals that compares the old text needs the
  number instead.
- **Another journal** that stores text under the same property keeps its text, and so do
  [notelets](/notelets).

If you gave the property the type **Text** in Obsidian yourself, [change it to
**Number**](#when-obsidian-already-types-the-property). Like adding a routine, converting needs [every
device on this version](#adding-a-routine) first.

A question can't be converted when its answer is not saved to a property, when the answer is used in
the note name or folder, or when something else already uses its property, as listed under [Adding a
routine](#adding-a-routine). The dialog then says why. The questions of a notelet type can't be
converted.

:::

## Showing a routine on the calendar {#showing-a-routine-on-the-calendar}

**Create calendar decoration** on a routine's row opens a new [decoration](/decorations) already
filled in and named after the routine. A **Check** puts a small circle on each period it is done, and
a **Number** [writes its value](/decorations#text) on each period it is recorded. A **Rating** colors the background of each period it is
recorded, [from the lowest point's color to the highest's](/decorations#ramp). A **Number** with an **At least** goal can be
[colored by how far it got](/decorations#ramp) too, if you change the color. Change what you like and choose **Create**;
closing the dialog adds nothing. The decoration is an ordinary one, listed under **Journal
decorations**, and later changes to the routine's name do not rename it. On a custom interval journal it marks the interval in
interval lists and navigation blocks, not a day in a calendar; see [Routine](/decorations#routine).

To mark only some ratings, use a [routine condition](/decorations#routine) such as Mood **At least**
`4`.

## Editing a routine

**Edit routine** on a routine's row opens the same settings.

- **Changing the property name** moves the values already recorded to the new property, in every
  period note of the journal. [Blocks](#recording-a-routine) that name the old property keep working,
  and their text is not changed. A note that already has a value under the new property
  keeps both properties as they are, and the routine shows the new one's value. [Notelets](/notelets) are not touched.
- **Changing the kind or the scale** leaves every value already in a note as it was. Narrow a scale
  that has labels and the labels for points now outside it are kept: widen it back and they return.

Two places keep the old property name until you change them yourself: a template that has the property
among its own properties goes on adding it to new notes, and a
[Frontmatter property](/decorations#frontmatter-property) decoration condition goes on checking it.

## Deleting a routine

**Delete routine** removes the routine from the journal. Its values stay in your notes, under its
property name.

If one of the journal's decorations uses the routine, a dialog first says what happens to it:

- A [routine condition](/decorations#routine) on it goes. A decoration that applies when all its
  conditions are fulfilled is removed whole, and so is one with no other condition; one that applies
  when any condition is fulfilled only loses that condition.
- A style [colored by it](/decorations#ramp) goes too, and a decoration left with no style is removed.
  A border colored per side loses only the sides the routine colored.
- A [text](/decorations#text) showing its value goes as well. A text that only takes its color from the
  routine stays, in the default color.

When no decoration uses the routine, it is deleted at once.

Routine values also stay when a journal lets go of a note:

- **Disconnect**, and connecting a note to a different journal, remove the journal's properties but
  leave routine values in place. See [Connect note to a journal](/notes#connect-note-to-a-journal).
- Deleting a journal with **Clear journal data** removes its properties from its notes but leaves
  routine values in place. See [Renaming, cloning and deleting](/journals#renaming-cloning-and-deleting).

## Cloning a journal

A [cloned journal](/journals#renaming-cloning-and-deleting) gets the same routines as the journal it
was copied from. Editing or deleting a routine in one afterwards leaves the other's alone.

## Examples

### A mood rating on a property the vault already uses as text

A vault with a note whose frontmatter is `mood: great`, so Obsidian treats `mood` as a text property.
On a daily journal, **Add routine** with:

| Field         | Value  |
| ------------- | ------ |
| Name          | Mood   |
| Kind          | Rating |
| Property name | `mood` |

The editor warns under **Property name** that Obsidian already treats "mood" as text. Saving still
adds the routine; the Routines section lists Mood, Rating and `mood`.

### Recording today's mood and sleep

With a **Rating** routine named Mood on property `mood`, and a **Number** routine named Sleep on
property `sleep-hours` with unit `h`, put this in the daily note template:

````markdown
```journal-routines
routines:
  - mood
  - sleep-hours
```
````

In a new note both rows read **Set**. Selecting Mood and choosing `4` saves `mood: 4` in the note's
frontmatter. Typing `7.5` into Sleep and pressing Enter saves `sleep-hours: 7.5`, shown as `7.5 h`.

### Training three times a week

On a daily journal, a **Check** routine named Gym on property `gym`, with **Expected** set to **Times a
week** and **Times** to `3`. Tuesday's note has `gym: done`. In Wednesday's note, this block shows Gym
with **Set** and `Week: 1 of 3`:

````markdown
```journal-routines
routines: [gym]
```
````

Choosing **Skipped** there saves `gym: skipped` and leaves the count at `Week: 1 of 3`. Changing
Tuesday's note to `gym: missed` turns it to `Week: 0 of 3`.

For something you want to avoid, name the routine after what you want to record as done, such as
Stayed off social media.

### Drinking eight glasses of water

On a daily journal, a **Number** routine named Water on property `water` with unit `glasses`, and
**Goal** set to **At least** with `8` as its **Goal value**. In a note with `water: 6`, this block shows
Water with `6 glasses` and `Goal: at least 8`:

````markdown
```journal-routines
routines: [water]
```
````

To see on the calendar which days got there, see
[Days that reached a number](/decorations#days-that-reached-a-number).

### Turning a mood question into a rating

A daily journal asks a **Choice** question saved under `mood`, with the choices Great (`great`), Good
(`good`) and Awful (`awful`), and has two decorations: "Great days", when `mood` equals `great`, and
"Bearable days", when `mood` does not equal `awful`. One note has `mood: great`; another has `mood: meh`, typed
by hand.

In **Convert to routine**, set Great to `3` and Awful to `1`, and leave Good at `2`. The dialog says one
note will be rewritten, that `meh` matches no choice, that one decoration will check the routine, and
that "Bearable days" needs your attention. After **Convert** the first note has `mood: 3` and is still
colored by "Great days", but "Bearable days" no longer marks it. The second note still has `mood: meh`.
To mark bearable days again, change that decoration's condition to **Check routine**, **At least** `2`.
