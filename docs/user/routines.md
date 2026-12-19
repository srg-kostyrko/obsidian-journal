# Routines

A routine is a value a journal keeps about each period once its note exists: a mood rating, a "went
to the gym" check, the hours you slept. Each routine is stored as a property in the period note's
frontmatter. Unlike a [question](/questions), a routine is never asked when the note is created.

Routines live in the **Routines** section of a journal's settings page, below **Questions**. Each
row shows the routine's name, its kind and its property name.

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

A **Number** routine also has a **Unit**, such as `h` or `km`. Leave it empty for none.

A **Check** routine has no settings of its own.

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

## Editing a routine

**Edit routine** on a routine's row opens the same settings.

Notes are never rewritten by an edit:

- **Changing the property name** does not move values already in notes. They stay under the old
  property name.
- **Changing the kind or the scale** leaves every value already in a note as it was. Narrow a scale
  that has labels and the labels for points now outside it are kept: widen it back and they return.

## Deleting a routine

**Delete routine** removes the routine from the journal at once, with no confirmation. Its values
stay in your notes, under its property name.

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
