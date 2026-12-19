import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import { m } from "@/i18n";
import { createToken, type Module } from "@/infrastructure/di";
import { PluginDataIOError } from "@/infrastructure/host";
import { FakePluginData } from "@/infrastructure/host/testing";
import { AsyncResult } from "@/infrastructure/result";
import { expectErr, expectOk } from "@/infrastructure/result/testing";
import { journalConfigCollection } from "@/journals/config";
import { buildNoteletType, fixedJournal } from "@/journals/testing";
import { testContainer } from "@/testing";

import {
  SliceKeyConflictError,
  MigrationFailedError,
  SettingsSaveError,
  SettingsTooNewError,
  UnregisteredSliceError,
} from "./errors";
import { v4ToV5Migration } from "./legacy/v4-to-v5";
import { v5ToV6Migration } from "./legacy/v5-to-v6";
import { v6ToV7Migration } from "./legacy/v6-to-v7";
import { v7ToV8Migration } from "./legacy/v7-to-v8";
import { v8ToV9Migration } from "./legacy/v8-to-v9";
import { v9ToV10Migration } from "./legacy/v9-to-v10";
import { unreadable } from "./repair";
import {
  defineCollection,
  defineNestedCollection,
  defineSlice,
  type AnyCollectionDefinition,
  type AnySliceDefinition,
  type Migration,
} from "./schema";
import { SettingsService } from "./settings-service";
import { SnapshotService } from "./snapshots/snapshot-service";
import { CollectionDefinitionToken, MigrationToken, SettingsEventsToken, SliceDefinitionToken } from "./tokens";
import { CURRENT_VERSION } from "./version";

const calendarSchema = v.object({
  dow: v.number(),
  global: v.boolean(),
});

const calendarSlice = defineSlice("calendar", calendarSchema, { dow: 1, global: true });

const journalSchema = v.object({ name: v.string() });
const journalCollection = defineCollection("journals", journalSchema, (id) => ({ name: id }));

const petSchema = v.object({
  name: v.pipe(v.string(), v.minLength(1)),
  kind: v.picklist(["cat", "dog"]),
  sound: v.pipe(v.string(), v.minLength(1)),
  toys: v.optional(v.array(v.string()), []),
});

const sounds = { cat: "meow", dog: "woof" } as const;

function storedKind(raw: unknown): "cat" | "dog" {
  return (raw as { kind?: unknown } | null)?.kind === "dog" ? "dog" : "cat";
}

const petDefaults = (id: string, raw: unknown): v.InferOutput<typeof petSchema> => ({
  name: id,
  kind: storedKind(raw),
  sound: sounds[storedKind(raw)],
  toys: [],
});

const petCollection = defineCollection("pets", petSchema, petDefaults);

const treatSchema = v.object({
  label: v.pipe(v.string(), v.minLength(1)),
  crunchy: v.boolean(),
});

const treatDefaults = (id: string): v.InferOutput<typeof treatSchema> => ({ label: id, crunchy: false });

const nestedPetSchema = v.object({
  name: v.pipe(v.string(), v.minLength(1)),
  kind: v.picklist(["cat", "dog"]),
  sound: v.pipe(v.string(), v.minLength(1)),
  treats: v.optional(v.record(v.string(), treatSchema), {}),
});

const nestedPetCollection = defineCollection(
  "pets",
  nestedPetSchema,
  (id, raw) => ({ name: id, kind: storedKind(raw), sound: sounds[storedKind(raw)], treats: {} }),
  { nested: { treats: defineNestedCollection(treatSchema, treatDefaults) } },
);

const checkedTreatSchema = v.pipe(
  v.object({ label: v.pipe(v.string(), v.minLength(1)), crunchy: v.boolean() }),
  v.check((treat) => treat.label !== "forbidden", "label must not be forbidden"),
);

const checkedTreatPetSchema = v.object({
  name: v.pipe(v.string(), v.minLength(1)),
  kind: v.picklist(["cat", "dog"]),
  sound: v.pipe(v.string(), v.minLength(1)),
  treats: v.optional(v.record(v.string(), checkedTreatSchema), {}),
});

const checkedTreatPetCollection = defineCollection(
  "pets",
  checkedTreatPetSchema,
  (id, raw) => ({ name: id, kind: storedKind(raw), sound: sounds[storedKind(raw)], treats: {} }),
  { nested: { treats: defineNestedCollection(checkedTreatSchema, treatDefaults) } },
);

const checkedPetCollection = defineCollection(
  "pets",
  v.pipe(
    petSchema,
    v.check((pet) => pet.name !== pet.sound, "name and sound must differ"),
  ),
  petDefaults,
);

const uniqueToysPetCollection = defineCollection(
  "pets",
  v.object({
    name: v.pipe(v.string(), v.minLength(1)),
    kind: v.picklist(["cat", "dog"]),
    sound: v.pipe(v.string(), v.minLength(1)),
    toys: v.optional(
      v.pipe(
        v.array(v.string()),
        v.check((toys) => new Set(toys).size === toys.length, "toys must be unique"),
      ),
      [],
    ),
  }),
  petDefaults,
);

// A nested repair can produce an entry that is individually valid but collides with a
// sibling field once composed back into the whole item — here a repaired treat's label
// (the nested defaultItem falls back to the entry id) equals the pet's own name.
const clashTreatPetSchema = v.pipe(
  v.object({
    name: v.pipe(v.string(), v.minLength(1)),
    kind: v.picklist(["cat", "dog"]),
    sound: v.pipe(v.string(), v.minLength(1)),
    treats: v.optional(v.record(v.string(), treatSchema), {}),
  }),
  v.check(
    (pet) => Object.values(pet.treats).every((treat) => treat.label !== pet.name),
    "no treat may share the pet's own name",
  ),
);

const clashTreatPetCollection = defineCollection(
  "pets",
  clashTreatPetSchema,
  (id, raw) => ({ name: id, kind: storedKind(raw), sound: sounds[storedKind(raw)], treats: {} }),
  { nested: { treats: defineNestedCollection(treatSchema, treatDefaults) } },
);

// The parent object's own "treats" field is validated against the loose, unchecked treatSchema,
// while the nested collection declares the stricter checkedTreatSchema for repair — a mismatch
// the type system cannot catch (see the `why` comment on CollectionNested in schema.ts). Its
// defaultItem deliberately returns a value the strict schema rejects.
const brokenNestedTreatDefaults = (): v.InferOutput<typeof treatSchema> => ({ label: "forbidden", crunchy: false });

const mismatchedNestedPetSchema = v.object({
  name: v.pipe(v.string(), v.minLength(1)),
  kind: v.picklist(["cat", "dog"]),
  sound: v.pipe(v.string(), v.minLength(1)),
  treats: v.optional(v.record(v.string(), treatSchema), {}),
});

const mismatchedNestedPetCollection = defineCollection(
  "pets",
  mismatchedNestedPetSchema,
  (id, raw) => ({ name: id, kind: storedKind(raw), sound: sounds[storedKind(raw)], treats: {} }),
  { nested: { treats: defineNestedCollection(checkedTreatSchema, brokenNestedTreatDefaults) } },
);

// A container-level check (spanning the whole "treats" record, not one entry) reports an
// issue with no entry id, alongside a genuine per-entry issue, in the same parse.
const treatsNoEmptyLabelsSchema = v.pipe(
  v.record(v.string(), treatSchema),
  v.check((treats) => Object.values(treats).every((treat) => treat.label !== ""), "no treat may have an empty label"),
);

const cappedTreatsPetSchema = v.object({
  name: v.pipe(v.string(), v.minLength(1)),
  kind: v.picklist(["cat", "dog"]),
  sound: v.pipe(v.string(), v.minLength(1)),
  treats: treatsNoEmptyLabelsSchema,
});

const cappedTreatsPetCollection = defineCollection(
  "pets",
  cappedTreatsPetSchema,
  (id, raw) => ({ name: id, kind: storedKind(raw), sound: sounds[storedKind(raw)], treats: {} }),
  { nested: { treats: defineNestedCollection(treatSchema, treatDefaults) } },
);

const weekSlice = defineSlice(
  "calendar",
  v.object({
    week: v.object({
      dow: v.optional(v.pipe(v.number(), v.maxValue(6)), 1),
      doy: v.optional(v.number(), 4),
    }),
    global: v.boolean(),
  }),
  { week: { dow: 1, doy: 4 }, global: true },
);

const checkedWeekSlice = defineSlice(
  "calendar",
  v.pipe(
    v.object({
      week: v.object({
        dow: v.optional(v.pipe(v.number(), v.maxValue(6)), 1),
        doy: v.optional(v.number(), 4),
      }),
      global: v.boolean(),
    }),
    v.check((slice) => slice.week.dow !== slice.week.doy, "dow and doy must differ"),
  ),
  { week: { dow: 1, doy: 4 }, global: true },
);

const pendingSlice = defineSlice("pending", v.array(v.object({ path: v.string() })), []);

const boardSchema = v.object({
  name: v.string(),
  lines: v.array(v.array(v.object({ label: v.string(), link: v.optional(v.picklist(["none", "self"]), "none") }))),
});
const boardCollection = defineCollection("boards", boardSchema, (id) => ({ name: id, lines: [] }));

function boardLines(): { label: string; link: string }[][] {
  return [
    [
      { label: "a", link: "self" },
      { label: "b", link: "self" },
    ],
    [
      { label: "c", link: "self" },
      { label: "d", link: "self" },
    ],
  ];
}

// Supplies this file's synthetic slice/collection/migration definitions to testContainer's
// `modules`. A bare testContainer() registers zero slices and zero collections, so these
// deliberately shadow-named keys (`calendar`, `journals`, `pets`) collide with nothing real.
function testSettingsModule(
  options: {
    slices?: readonly AnySliceDefinition[];
    collections?: readonly AnyCollectionDefinition[];
    migrations?: readonly Migration[];
  } = {},
): Module {
  return {
    register(c) {
      const slices = options.slices ?? [calendarSlice];
      for (const slice of slices) {
        c.register(SliceDefinitionToken).useValue(slice);
      }
      const collections = options.collections ?? [journalCollection];
      for (const collection of collections) {
        c.register(CollectionDefinitionToken).useValue(collection);
      }
      const migrations = options.migrations ?? [];
      for (const migration of migrations) {
        c.register(MigrationToken).useValue(migration);
      }
    },
  };
}

// testContainer resolves and initializes its own SettingsService before it ever returns, so
// harness.settings cannot express "before initialize". This registers a second SettingsService
// under a distinct token, sharing the harness's container (and so the same PluginData, slices
// and collections) but never initialized. It must be paired with a non-empty collection: #refresh
// only assigns slices directly, but reads a collection's existing #root entry before writing it
// (`Object.keys(target)`), so a registered collection is what makes an un-guarded reload()/
// replaceStoredData() throw on this un-hydrated instance instead of silently doing nothing —
// with zero collections registered the guard's absence is invisible.
// An initialized service whose data.json has since been replaced by a build one version ahead,
// exactly as a sync client delivers it: the in-memory settings are still this build's own.
async function withNewerDataOnDisk(): ReturnType<typeof testContainer> {
  const harness = await testContainer({
    modules: [testSettingsModule()],
    data: { calendar: { dow: 1, global: true } },
  });
  await harness.data.save({ version: CURRENT_VERSION + 1, calendar: { dow: 1, global: true }, future: "kept" });
  return harness;
}

const secondSettingsServiceToken = createToken<SettingsService>("test.settings.second");

function secondSettingsServiceModule(): Module {
  return {
    register(c) {
      c.register(secondSettingsServiceToken).useClass(SettingsService);
    },
  };
}

describe("SettingsService", () => {
  describe("initialize — happy path", () => {
    it("hydrates a slice from a stored root", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: 0, global: false } },
      });
      expect(harness.settings.getSlice(calendarSlice).state.dow).toBe(0);
      expect(harness.settings.getSlice(calendarSlice).state.global).toBe(false);
    });

    it("starts a fresh install with defaults when no data exists", async () => {
      const harness = await testContainer({ modules: [testSettingsModule()] });
      expect(harness.settings.getSlice(calendarSlice).state.dow).toBe(1);
    });

    it("treats a missing root version as 0 and runs migrations up to current", async () => {
      const bumpToCurrent: Migration = {
        fromVersion: 0,
        toVersion: CURRENT_VERSION,
        migrate: (r) => ({ ...r, calendar: { dow: 5, global: true } }),
      };
      const harness = await testContainer({
        modules: [testSettingsModule({ migrations: [bumpToCurrent] })],
        data: { version: 0, calendar: { dow: 0, global: false } },
      });
      expect(harness.settings.getSlice(calendarSlice).state.dow).toBe(5);
    });
  });

  describe("initialize — slice validation fallback", () => {
    it("falls back to defaults when a stored slice fails validation", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: "not-a-number" } },
        allow: { dataRepair: true },
      });
      expect(harness.settings.getSlice(calendarSlice).state.dow).toBe(1);
    });

    it("repairs a deep slice field and keeps its siblings", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [weekSlice], collections: [] })],
        data: { calendar: { week: { dow: 9, doy: 7 }, global: false } },
        allow: { dataRepair: true },
      });

      expect(harness.settings.getSlice(weekSlice).state).toEqual({ week: { dow: 1, doy: 7 }, global: false });
      const repairs = harness.logs.records.filter((record) => record.message === "slice fields reset to defaults");
      expect(repairs).toHaveLength(1);
      expect(repairs[0]?.fields).toMatchObject({ sliceKey: "calendar", fields: ["week.dow"] });
    });

    it("resets only the top-level field the issues name when the deep repair still fails a slice-wide check", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [checkedWeekSlice], collections: [] })],
        data: { calendar: { week: { dow: 9, doy: 1 }, global: false } },
        allow: { dataRepair: true },
      });

      expect(harness.settings.getSlice(checkedWeekSlice).state).toEqual({ week: { dow: 1, doy: 4 }, global: false });
      const repair = harness.logs.records.find((record) => record.message === "slice fields reset to defaults");
      expect(repair?.fields).toMatchObject({ sliceKey: "calendar", fields: ["week"] });
    });

    it("resets the whole slice when the stored value is not an object", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [weekSlice], collections: [] })],
        data: { calendar: "nonsense" },
        allow: { dataRepair: true },
      });

      expect(harness.settings.getSlice(weekSlice).state).toEqual({ week: { dow: 1, doy: 4 }, global: true });
      expect(harness.logs.records.map((record) => record.message)).toContain("slice reset to defaults");
    });

    it("drops one bad entry of a list-rooted slice and keeps the others", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [pendingSlice], collections: [] })],
        data: { pending: [{ path: "a" }, { path: 5 }, { path: "c" }] },
        allow: { dataRepair: true },
      });

      expect(harness.settings.getSlice(pendingSlice).state).toEqual([{ path: "a" }, { path: "c" }]);
    });
  });

  // These fixtures are already at CURRENT_VERSION and register no migration: a stored version
  // below it would fail runMigrations, and initialize would return Err before hydrating — which
  // surfaces as an undefined collection record rather than a migration error. Hence expectOk.
  describe("initialize — collection entry repair", () => {
    it("repairs a deep collection field and keeps its siblings", async () => {
      const stored = boardLines();
      stored[1][0].link = "future";
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [boardCollection] })],
        data: { boards: { main: { name: "Main", lines: stored } } },
        allow: { dataRepair: true },
      });

      const expected = boardLines();
      expected[1][0].link = "none";
      expect(harness.settings.recordOf(boardCollection).main).toEqual({ name: "Main", lines: expected });
      const repair = harness.logs.records.find(
        (record) => record.message === "collection entry fields reset to defaults",
      );
      expect(repair?.fields).toMatchObject({ sliceKey: "boards/main", fields: ["lines.1.0.link"] });
    });

    it("keeps the fields that validate and repairs only the ones that do not", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [petCollection] })],
        data: { pets: { Rex: { name: "Rex", kind: "dog", sound: "", toys: ["ball"] } } },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(petCollection).Rex).toEqual({
        name: "Rex",
        kind: "dog",
        sound: "woof",
        toys: ["ball"],
      });
    });

    // "keeps the fields that validate..." above tells the whole-reset and field-substitution paths
    // apart; sound derives only from kind, so this pins just that the stored kind reaches defaultItem.
    it("passes the stored kind through to the collection's defaultItem", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [petCollection] })],
        data: { pets: { Rex: { name: "Rex", kind: "dog", sound: "" } } },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(petCollection).Rex.sound).toBe("woof");
    });

    it("falls back to the whole default when the entry is not an object", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [petCollection] })],
        data: { pets: { Rex: "not an entry" } },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(petCollection).Rex).toEqual({
        name: "Rex",
        kind: "cat",
        sound: "meow",
        toys: [],
      });
    });

    it("falls back to the whole default when the failure names no field", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [checkedPetCollection] })],
        data: { pets: { Rex: { name: "woof", kind: "dog", sound: "woof", toys: ["ball"] } } },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(checkedPetCollection).Rex).toEqual({
        name: "Rex",
        kind: "dog",
        sound: "woof",
        toys: [],
      });
    });

    it("repairs one field of one nested entry, leaving its siblings alone", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [nestedPetCollection] })],
        data: {
          pets: {
            Rex: {
              name: "Rex",
              kind: "dog",
              sound: "woof",
              treats: { t1: { label: "", crunchy: true }, t2: { label: "Bone", crunchy: false } },
            },
          },
        },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(nestedPetCollection).Rex).toEqual({
        name: "Rex",
        kind: "dog",
        sound: "woof",
        treats: { t1: { label: "t1", crunchy: true }, t2: { label: "Bone", crunchy: false } },
      });
    });

    it("resets a nested entry whose issue names no field, keeping its siblings", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [checkedTreatPetCollection] })],
        data: {
          pets: {
            Rex: {
              name: "Rex",
              kind: "dog",
              sound: "woof",
              treats: { t1: { label: "forbidden", crunchy: true }, t2: { label: "Bone", crunchy: false } },
            },
          },
        },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(checkedTreatPetCollection).Rex).toEqual({
        name: "Rex",
        kind: "dog",
        sound: "woof",
        treats: { t1: { label: "t1", crunchy: false }, t2: { label: "Bone", crunchy: false } },
      });
    });

    it.each([
      ["a string", "nonsense"],
      ["null", null],
      ["a non-empty array", [{ label: "", crunchy: true }]],
    ])("resets a nested field stored as %s without touching the rest of the item", async (_label, stored) => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [nestedPetCollection] })],
        data: { pets: { Rex: { name: "Rex", kind: "dog", sound: "woof", treats: stored } } },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(nestedPetCollection).Rex).toEqual({
        name: "Rex",
        kind: "dog",
        sound: "woof",
        treats: {},
      });
    });

    it("names the repaired nested entry and field in the warning", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [nestedPetCollection] })],
        data: {
          pets: {
            Rex: {
              name: "Rex",
              kind: "dog",
              sound: "woof",
              treats: { t1: { label: "", crunchy: true } },
            },
          },
        },
        allow: { dataRepair: true },
      });

      const resets = harness.logs.records.filter(
        (record) => record.message === "collection entry fields reset to defaults",
      );
      expect(resets).toHaveLength(1);
      expect(resets[0]?.fields).toMatchObject({ fields: ["treats.t1.label"] });
    });

    it("repairs both bad fields of one nested entry, leaving the other entry alone", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [nestedPetCollection] })],
        data: {
          pets: {
            Rex: {
              name: "Rex",
              kind: "dog",
              sound: "woof",
              treats: { t1: { label: "", crunchy: "x" }, t2: { label: "Bone", crunchy: false } },
            },
          },
        },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(nestedPetCollection).Rex).toEqual({
        name: "Rex",
        kind: "dog",
        sound: "woof",
        treats: { t1: { label: "t1", crunchy: false }, t2: { label: "Bone", crunchy: false } },
      });

      // Both bad fields land under the same nested key ("treats") and the same entry ("t1"),
      // so a merge line that drops the second issue instead of accumulating it still converges
      // on the same final value here (t1 falls back to its whole-entry default either way) — the
      // dropped issue only shows up in what gets reported as repaired.
      const resets = harness.logs.records.filter(
        (record) => record.message === "collection entry fields reset to defaults",
      );
      expect(resets).toHaveLength(1);
      expect(resets[0]?.fields).toMatchObject({ fields: ["treats.t1.label", "treats.t1.crunchy"] });
    });

    it("retries with the whole nested field reset when a partial nested repair still fails an item-level check", async () => {
      // sound is customized away from what defaultItem would derive from kind ("woof"), so a
      // whole-entity reset (the pre-fix behavior when the final safeParse fails) is distinguishable
      // from the correct whole-*field* reset, which must leave it untouched.
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [clashTreatPetCollection] })],
        data: {
          pets: {
            Rex: { name: "Rex", kind: "dog", sound: "arf", treats: { Rex: { label: "", crunchy: true } } },
          },
        },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(clashTreatPetCollection).Rex).toEqual({
        name: "Rex",
        kind: "dog",
        sound: "arf",
        treats: {},
      });
    });

    it("drops the nested entry rather than write an entry fallback default that fails its own schema, keeping its siblings", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [mismatchedNestedPetCollection] })],
        data: {
          pets: {
            Rex: {
              name: "Rex",
              kind: "dog",
              sound: "woof",
              treats: { t1: { label: "Bone", crunchy: false }, t2: { label: "", crunchy: false } },
            },
          },
        },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(mismatchedNestedPetCollection).Rex).toEqual({
        name: "Rex",
        kind: "dog",
        sound: "woof",
        treats: { t1: { label: "Bone", crunchy: false } },
      });
    });

    it("resets the whole nested field when one of its issues names no entry, even alongside a repairable entry", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [cappedTreatsPetCollection] })],
        data: {
          pets: {
            Rex: {
              name: "Rex",
              kind: "dog",
              sound: "woof",
              treats: { t1: { label: "", crunchy: true }, t2: { label: "Bone", crunchy: false } },
            },
          },
        },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(cappedTreatsPetCollection).Rex).toEqual({
        name: "Rex",
        kind: "dog",
        sound: "woof",
        treats: {},
      });
    });

    it("drops only the unreadable items of a list field, keeping the rest of it", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [petCollection] })],
        data: { pets: { Rex: { name: "Rex", kind: "dog", sound: "woof", toys: ["ball", 7, "rope"] } } },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(petCollection).Rex.toys).toEqual(["ball", "rope"]);
    });

    it("names each dropped item in the warning", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [petCollection] })],
        data: { pets: { Rex: { name: "Rex", kind: "dog", sound: "woof", toys: ["ball", 7, "rope"] } } },
        allow: { dataRepair: true },
      });

      const reset = harness.logs.records.find(
        (record) => record.message === "collection entry fields reset to defaults",
      );
      expect(reset?.fields).toMatchObject({ fields: ["toys.1"] });
    });

    it("resets the whole list when what is left after dropping still fails", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [uniqueToysPetCollection] })],
        data: { pets: { Rex: { name: "Rex", kind: "dog", sound: "woof", toys: ["ball", 7, "ball"] } } },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(uniqueToysPetCollection).Rex).toEqual({
        name: "Rex",
        kind: "dog",
        sound: "woof",
        toys: [],
      });
    });
  });

  // A v2 vault whose journals cleared the date format loaded every journal as a *day*
  // journal named after the original, so the calendar offered five daily journals on a
  // day click and week, month, quarter and year went inert.
  describe("initialize — a journal keeps its kind when one field fails", () => {
    const weekly = {
      name: "Journal weekly",
      write: { type: "week" },
      timeline: { start: "", end: { kind: "never" } },
      dateFormat: "",
      frontmatter: {
        dateField: "journal-date",
        startDateField: "journal-start-date",
        endDateField: "journal-end-date",
        addStartDate: true,
        addEndDate: true,
      },
      numbering: { enabled: false, anchorDate: "", allowBefore: false, sources: [] },
      nameTemplate: "{{date:YYYY-[W]ww}}",
      folder: "02 - Journal/Weekly",
      templates: ["99 - Meta/Templates/Weekly Note Template.md"],
    };

    // Two independent mechanisms produce this: repairCollectionEntry substitutes only the failing
    // dateFormat, and journalConfigCollection's defaultItem re-derives the write type from the raw
    // entry. Neither alone reddens this test — it pins the user-visible outcome, not a mechanism.
    it("loads a weekly journal whose date format was cleared as weekly, not daily", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [journalConfigCollection] })],
        data: { journals: { "Journal weekly": weekly } },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(journalConfigCollection)["Journal weekly"].write).toEqual({ type: "week" });
    });

    it("repairs the date format from its own write type", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [journalConfigCollection] })],
        data: { journals: { "Journal weekly": weekly } },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(journalConfigCollection)["Journal weekly"].dateFormat).toBe("YYYY-[W]w");
    });

    it("keeps the folder, name template and templates the user configured", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [journalConfigCollection] })],
        data: { journals: { "Journal weekly": weekly } },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(journalConfigCollection)["Journal weekly"]).toMatchObject({
        nameTemplate: "{{date:YYYY-[W]ww}}",
        folder: "02 - Journal/Weekly",
        templates: ["99 - Meta/Templates/Weekly Note Template.md"],
      });
    });
  });

  describe("initialize — a question of a type this version does not know", () => {
    const known = { variable: "mood", question: "Mood?", type: "text", frontmatterKey: "mood", required: false };
    const later = { variable: "energy", question: "Energy?", type: "text", frontmatterKey: "energy", required: false };
    const unknown = { variable: "who", question: "Who?", type: "from-a-newer-version", frontmatterKey: "who" };

    it("drops that question and keeps the journal's others", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [journalConfigCollection] })],
        data: { journals: { daily: { ...fixedJournal("daily", { type: "day" }), prompts: [known, unknown, later] } } },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(journalConfigCollection).daily.prompts.map((prompt) => prompt.variable)).toEqual(
        ["mood", "energy"],
      );
    });

    it("drops that question from a notelet type and keeps the type's others", async () => {
      const type = { ...buildNoteletType({ id: "nt_1" as never, name: "Standup" }), prompts: [known, unknown, later] };
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [journalConfigCollection] })],
        data: { journals: { daily: { ...fixedJournal("daily", { type: "day" }), notelets: { nt_1: type } } } },
        allow: { dataRepair: true },
      });

      const stored = harness.settings.recordOf(journalConfigCollection).daily.notelets.nt_1;
      expect(stored?.name).toBe("Standup");
      expect(stored?.prompts.map((prompt) => prompt.variable)).toEqual(["mood", "energy"]);
    });

    it("resets a notelet type's prompts, not the type itself, when dropping the question leaves two questions with one variable", async () => {
      // folder is not part of the failing "prompts" field: a whole-entry fallback (resetting to
      // defaultItem) would lose it just as surely as it would lose the sibling type below, since
      // defaultItem only carries the name forward from the raw value.
      const type = {
        ...buildNoteletType({ id: "nt_1" as never, name: "Standup", folder: "Notes/Standups" }),
        prompts: [known, unknown, { ...later, variable: "mood" }],
      };
      const sibling = buildNoteletType({ id: "nt_2" as never, name: "Retro" });
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [journalConfigCollection] })],
        data: {
          journals: { daily: { ...fixedJournal("daily", { type: "day" }), notelets: { nt_1: type, nt_2: sibling } } },
        },
        allow: { dataRepair: true },
      });

      const notelets = harness.settings.recordOf(journalConfigCollection).daily.notelets;
      expect(notelets.nt_1).toMatchObject({ name: "Standup", folder: "Notes/Standups", prompts: [] });
      expect(notelets.nt_2?.name).toBe("Retro");
    });

    it("resets the list when dropping the question leaves two questions with one variable", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [journalConfigCollection] })],
        data: {
          journals: {
            daily: {
              ...fixedJournal("daily", { type: "day" }),
              prompts: [known, unknown, { ...later, variable: "mood" }],
            },
          },
        },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(journalConfigCollection).daily.prompts).toEqual([]);
    });
  });

  describe("initialize — failures", () => {
    it("returns SliceKeyConflictError when two slices share a key", async () => {
      const dup = defineSlice("calendar", calendarSchema, { dow: 1, global: true });
      await expect(
        testContainer({ modules: [testSettingsModule({ slices: [calendarSlice, dup] })] }),
      ).rejects.toBeInstanceOf(SliceKeyConflictError);
    });

    it("returns MigrationFailedError when the version cannot reach current", async () => {
      await expect(
        testContainer({ modules: [testSettingsModule({ migrations: [] })], data: { version: 1 } }),
      ).rejects.toBeInstanceOf(MigrationFailedError);
    });
  });

  describe("initialize — snapshot before migration", () => {
    const bump: Migration = {
      fromVersion: CURRENT_VERSION - 1,
      toVersion: CURRENT_VERSION,
      migrate: (raw) => ({ ...raw, migrated: true }),
    };

    it("writes the pre-migration data when the stored version is behind", async () => {
      const raw = { version: CURRENT_VERSION - 1, calendar: { dow: 5, global: false } };
      const harness = await testContainer({ modules: [testSettingsModule({ migrations: [bump] })], data: raw });

      const names = [...harness.data.files.keys()];
      expect(names).toHaveLength(1);
      expect(JSON.parse(harness.data.files.get(names[0]) ?? "")).toEqual(raw);
    });

    it("writes nothing when the stored version is already current", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: 5, global: false } },
      });

      expect([...harness.data.files.keys()]).toEqual([]);
    });

    it("writes nothing on a fresh install with no stored data", async () => {
      const harness = await testContainer({ modules: [testSettingsModule()] });

      expect([...harness.data.files.keys()]).toEqual([]);
    });

    it("still loads when the snapshot cannot be written", async () => {
      const data = new FakePluginData({ version: CURRENT_VERSION - 1, calendar: { dow: 5, global: false } });
      vi.spyOn(data, "writeFile").mockReturnValueOnce(
        AsyncResult.err(new PluginDataIOError("write-file", new Error("disk full"))),
      );

      const harness = await testContainer({ modules: [testSettingsModule({ migrations: [bump] })], pluginData: data });

      expect(harness.settings.getSlice(calendarSlice).state.dow).toBe(5);
    });

    it("writes no second snapshot on a later boot over the same unchanged stored data", async () => {
      // initialize() never flushes the migrated result back to data.json, so a user who
      // upgrades and never touches a setting re-enters #loadAndMigrate with the same
      // pre-migration raw on every subsequent launch. The FakePluginData instance is
      // reused across two SettingsService builds to stand in for that: same stored bytes,
      // same version, a fresh in-memory service each time — exactly a second boot.
      //
      // The clock is advanced between boots so the two writes would land under distinct
      // timestamped filenames if the guard were absent — same-second collisions already
      // dedupe by accident, which would make this pass whether or not the fix is present.
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-08-16T10:20:30.000Z"));
      const raw = { version: CURRENT_VERSION - 1, calendar: { dow: 5, global: false } };
      const data = new FakePluginData(raw);
      await testContainer({ modules: [testSettingsModule({ migrations: [bump] })], pluginData: data });
      expect([...data.files.keys()]).toHaveLength(1);

      vi.setSystemTime(new Date("2026-08-16T10:25:00.000Z"));
      await testContainer({ modules: [testSettingsModule({ migrations: [bump] })], pluginData: data });

      expect([...data.files.keys()]).toHaveLength(1);
      vi.useRealTimers();
    });
  });

  describe("getSlice", () => {
    it("throws UnregisteredSliceError for a slice that was never bound", async () => {
      const ghost = defineSlice("ghost", v.object({}), {});
      const harness = await testContainer({ modules: [testSettingsModule()] });
      expect(() => harness.settings.getSlice(ghost)).toThrow(UnregisteredSliceError);
    });
  });

  describe("recordOf", () => {
    it("returns the reactive Record for a registered collection", async () => {
      const harness = await testContainer({ modules: [testSettingsModule({ collections: [journalCollection] })] });
      const record = harness.settings.recordOf(journalCollection);
      expect(record).toEqual({});
    });

    it("returns the same reference across calls", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [], collections: [journalCollection] })],
      });
      const first = harness.settings.recordOf(journalCollection);
      const second = harness.settings.recordOf(journalCollection);
      expect(first).toBe(second);
    });

    it("reflects mutations made to the record", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [], collections: [journalCollection] })],
      });
      const record = harness.settings.recordOf(journalCollection);
      record.alpha = { name: "alpha" };
      expect(harness.settings.recordOf(journalCollection).alpha).toEqual({ name: "alpha" });
    });

    it("throws UnregisteredSliceError when the collection key is not registered", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [], collections: [journalCollection] })],
      });
      const other = defineCollection("ghost", v.object({}), () => ({}));
      expect(() => harness.settings.recordOf(other)).toThrow(UnregisteredSliceError);
    });
  });

  describe("collection seed-on-absent", () => {
    const seededCollection = defineCollection("seeded", journalSchema, (id) => ({ name: id }), {
      seed: () => ({ alpha: { name: "seeded-alpha" } }),
    });

    it("seeds a collection when its key is absent from stored data", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [], collections: [seededCollection] })],
        data: {},
      });
      expect(harness.settings.recordOf(seededCollection)).toEqual({ alpha: { name: "seeded-alpha" } });
    });

    it("does not seed when the collection key is present but empty", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [], collections: [seededCollection] })],
        data: { seeded: {} },
      });
      expect(harness.settings.recordOf(seededCollection)).toEqual({});
    });
  });

  describe("collection value validation", () => {
    it.each([
      ["string", "nonsense"],
      ["null", null],
      ["array", []],
    ])("names a discarded collection value's stored shape as %s", async (shape, stored) => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [], collections: [journalCollection] })],
        data: { journals: stored },
        allow: { dataRepair: true },
      });

      expect(
        harness.logs.records.filter(
          (record) => record.message === "collection discarded; stored value is not an object",
        ),
      ).toEqual([expect.objectContaining({ fields: { sliceKey: "journals", stored: shape } })]);
    });

    it("discards a stored collection value that is not an object", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [], collections: [journalCollection] })],
        data: { journals: "nonsense" },
        allow: { dataRepair: true },
      });

      expect(harness.settings.recordOf(journalCollection)).toEqual({});
    });

    it("stays silent when a collection key is absent from stored data", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [], collections: [journalCollection] })],
        data: {},
      });

      expect(harness.logs.records.filter((record) => record.level === "warn")).toEqual([]);
    });
  });

  describe("reload", () => {
    it("returns ok and does nothing before initialize", async () => {
      const harness = await testContainer({ modules: [testSettingsModule(), secondSettingsServiceModule()] });
      const second = harness.resolve(secondSettingsServiceToken);
      const reload = await second.reload();
      expectOk(reload);
    });

    it("applies externally changed slice values to in-memory state", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: 0, global: false } },
      });
      await harness.data.save({ version: CURRENT_VERSION, calendar: { dow: 6, global: true } });
      const reload = await harness.settings.reload();
      expectOk(reload);
      expect(harness.settings.getSlice(calendarSlice).state.dow).toBe(6);
    });

    it("repairs a deep field on reload as on boot", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ collections: [boardCollection] })],
        data: { boards: { main: { name: "Main", lines: boardLines() } } },
        allow: { dataRepair: true },
      });
      const record = harness.settings.recordOf(boardCollection);
      const stored = boardLines();
      stored[0][1].link = "future";
      await harness.data.save({ version: CURRENT_VERSION, boards: { main: { name: "Main", lines: stored } } });

      expectOk(await harness.settings.reload());

      const expected = boardLines();
      expected[0][1].link = "none";
      expect(record.main).toEqual({ name: "Main", lines: expected });
    });

    it("applies externally added collection entries through the recordOf reference", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [], collections: [journalCollection] })],
        data: { journals: { a: { name: "a" } } },
      });
      const record = harness.settings.recordOf(journalCollection);
      await harness.data.save({ version: CURRENT_VERSION, journals: { a: { name: "a-renamed" }, b: { name: "b" } } });
      await harness.settings.reload();
      expect(record.a).toEqual({ name: "a-renamed" });
      expect(record.b).toEqual({ name: "b" });
    });

    it("removes collection entries deleted on another device through the recordOf reference", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [], collections: [journalCollection] })],
        data: { journals: { a: { name: "a" }, b: { name: "b" } } },
      });
      const record = harness.settings.recordOf(journalCollection);
      await harness.data.save({ version: CURRENT_VERSION, journals: { a: { name: "a" } } });
      await harness.settings.reload();
      expect(record.b).toBeUndefined();
    });

    it("propagates a migration failure as an error", async () => {
      const harness = await testContainer({ modules: [testSettingsModule({ migrations: [] })], data: {} });
      await harness.data.save({ version: 1 });
      const reload = await harness.settings.reload();
      expectErr(reload);
      expect(reload.error).toBeInstanceOf(MigrationFailedError);
    });

    it("emits reloaded so event-driven subsystems can re-derive", async () => {
      const harness = await testContainer({ modules: [testSettingsModule()], data: {} });
      const events = harness.resolve(SettingsEventsToken);
      const listener = vi.fn();
      events.on("reloaded", listener);
      await harness.data.save({ version: CURRENT_VERSION, calendar: { dow: 3, global: true } });
      await harness.settings.reload();
      expect(listener).toHaveBeenCalledTimes(1);
    });
  });

  describe("reload — no save echo", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("does not write back to disk when refreshing from an external change", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: 0, global: false } },
      });
      await harness.data.save({ version: CURRENT_VERSION, calendar: { dow: 2, global: true } });
      const saveSpy = vi.spyOn(harness.data, "save");
      const reload = await harness.settings.reload();
      expectOk(reload);
      await vi.advanceTimersByTimeAsync(300);
      expect(saveSpy).not.toHaveBeenCalled();
    });
  });

  describe("debounced save", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    // An unreadable value is a wrapper in memory only, so that no version has to read it from disk.
    it("writes a value it could not read back as it was stored, not as the wrapper holding it", async () => {
      const ruleSlice = defineSlice(
        "rules",
        v.object({ conditions: v.array(v.unknown()), touched: v.optional(v.boolean(), false) }),
        { conditions: [], touched: false },
      );
      const stored = { type: "tag", condition: "lack", tags: ["#w"] };
      const harness = await testContainer({
        modules: [testSettingsModule({ slices: [ruleSlice] })],
        data: { rules: { conditions: [unreadable(stored)] } },
      });
      const saveSpy = vi.spyOn(harness.data, "save");

      harness.settings.getSlice(ruleSlice).state.touched = true;
      await vi.advanceTimersByTimeAsync(300);

      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect((saveSpy.mock.calls[0][0] as { rules: unknown }).rules).toEqual({ conditions: [stored], touched: true });
    });

    it("coalesces multiple mutations within the debounce window into one save", async () => {
      const harness = await testContainer({ modules: [testSettingsModule()], data: {} });
      const saveSpy = vi.spyOn(harness.data, "save");
      const slice = harness.settings.getSlice(calendarSlice);
      slice.state.dow = 2;
      slice.state.dow = 3;
      slice.state.dow = 4;
      await vi.advanceTimersByTimeAsync(300);
      expect(saveSpy).toHaveBeenCalledTimes(1);
      expect((saveSpy.mock.calls[0][0] as { calendar: { dow: number } }).calendar.dow).toBe(4);
    });

    it("does not save during the debounce window", async () => {
      const harness = await testContainer({ modules: [testSettingsModule()], data: {} });
      const saveSpy = vi.spyOn(harness.data, "save");
      harness.settings.getSlice(calendarSlice).state.dow = 2;
      await vi.advanceTimersByTimeAsync(100);
      expect(saveSpy).not.toHaveBeenCalled();
    });
  });

  describe("save failure", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("keeps state in memory when save fails", async () => {
      const harness = await testContainer({ modules: [testSettingsModule()], data: {} });
      vi.spyOn(harness.data, "save").mockReturnValue(AsyncResult.err(new PluginDataIOError("save", new Error("disk"))));
      harness.settings.getSlice(calendarSlice).state.dow = 7;
      await vi.advanceTimersByTimeAsync(300);
      await vi.runAllTimersAsync();
      expect(harness.settings.getSlice(calendarSlice).state.dow).toBe(7);
    });
  });

  describe("replaceStoredData", () => {
    it("writes the replacement and re-hydrates from it", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: 1, global: true } },
      });

      expectOk(
        await harness.settings.replaceStoredData({ version: CURRENT_VERSION, calendar: { dow: 6, global: false } }),
      );

      expect(harness.settings.getSlice(calendarSlice).state.dow).toBe(6);
      const stored = await harness.data.load();
      expectOk(stored);
      expect(stored.value).toEqual({ version: CURRENT_VERSION, calendar: { dow: 6, global: false } });
    });

    it("leaves data.json untouched when the replacement cannot be migrated", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: 1, global: true } },
      });

      const replaced = await harness.settings.replaceStoredData({ version: 99 });

      expectErr(replaced);
      expect(replaced.error).toBeInstanceOf(SettingsTooNewError);
      const stored = await harness.data.load();
      expectOk(stored);
      expect(stored.value).toEqual({ version: CURRENT_VERSION, calendar: { dow: 1, global: true } });
      expect(harness.settings.getSlice(calendarSlice).state.dow).toBe(1);
    });

    it("flushes a pending save before the replacement, with no third save once the old timer would have fired", async () => {
      vi.useFakeTimers();
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: 1, global: true } },
      });
      const saveSpy = vi.spyOn(harness.data, "save");
      harness.settings.getSlice(calendarSlice).state = { dow: 3, global: true };
      await nextTick();

      expectOk(
        await harness.settings.replaceStoredData({ version: CURRENT_VERSION, calendar: { dow: 6, global: false } }),
      );
      vi.advanceTimersByTime(1000);
      await Promise.resolve();

      // #flush() reads the live #root, so a stale timer firing after replaceStoredData finishes
      // would just re-save the already-correct state — asserting the restored dow alone can't
      // tell a cancelled timer from one that fired harmlessly. The call count is what actually
      // distinguishes them: one save for the pending edit (flushed by #snapshotCurrent before it
      // builds the pre-restore snapshot) and one for the replacement itself, with the timer gone
      // by then so advancing the clock adds no third.
      expect(saveSpy).toHaveBeenCalledTimes(2);
      expect(harness.settings.getSlice(calendarSlice).state.dow).toBe(6);
      vi.useRealTimers();
    });

    it("leaves the watcher armed when the write fails, so a later mutation still schedules a save", async () => {
      vi.useFakeTimers();
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: 1, global: true } },
      });
      const saveSpy = vi
        .spyOn(harness.data, "save")
        .mockReturnValueOnce(AsyncResult.err(new PluginDataIOError("save", new Error("disk full"))));

      const replaced = await harness.settings.replaceStoredData({
        version: CURRENT_VERSION,
        calendar: { dow: 6, global: false },
      });
      expectErr(replaced);
      expect(replaced.error).toBeInstanceOf(SettingsSaveError);

      harness.settings.getSlice(calendarSlice).state.dow = 9;
      await vi.advanceTimersByTimeAsync(300);

      expect(saveSpy).toHaveBeenCalledTimes(2);
      vi.useRealTimers();
    });

    it("emits reloaded so event-driven subsystems re-derive", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: 1, global: true } },
      });
      const events = harness.resolve(SettingsEventsToken);
      let reloaded = 0;
      events.on("reloaded", () => (reloaded += 1));

      await harness.settings.replaceStoredData({ version: CURRENT_VERSION, calendar: { dow: 6, global: false } });

      expect(reloaded).toBe(1);
    });

    it("does nothing before initialize", async () => {
      const harness = await testContainer({ modules: [testSettingsModule(), secondSettingsServiceModule()] });
      const second = harness.resolve(secondSettingsServiceToken);

      expectOk(await second.replaceStoredData({ version: CURRENT_VERSION }));

      const stored = await harness.data.load();
      expectOk(stored);
      expect(stored.value).toBeUndefined();
    });

    it("saves a behind-current payload byte-for-byte, not the object the validation pass mutated in place", async () => {
      const harness = await testContainer({
        modules: [
          testSettingsModule({
            collections: [],
            migrations: [
              v4ToV5Migration,
              v5ToV6Migration,
              v6ToV7Migration,
              v7ToV8Migration,
              v8ToV9Migration,
              v9ToV10Migration,
            ],
          }),
        ],
        data: { calendar: { dow: 1, global: true } },
      });

      const legacyPayload = {
        version: 4,
        calendar: { dow: 1, global: true },
        journals: {
          daily: { navBlock: { rows: [{ kind: "shift", shift: -1 }] } },
        },
      };
      let savedPayload: unknown;
      const originalSave = harness.data.save.bind(harness.data);
      vi.spyOn(harness.data, "save").mockImplementation((payload: unknown) => {
        savedPayload = JSON.parse(JSON.stringify(payload));
        return originalSave(payload);
      });

      expectOk(await harness.settings.replaceStoredData(legacyPayload));

      const stored = savedPayload as { version: number; journals: { daily: { navBlock: unknown } } };
      expect(stored.version).toBe(4);
      expect(stored.journals.daily.navBlock).toEqual({ rows: [{ kind: "shift", shift: -1 }] });
    });

    it("snapshots the current data.json before a restore overwrites it", async () => {
      const data = new FakePluginData({ version: CURRENT_VERSION, journals: { daily: { name: "daily" } } });
      const harness = await testContainer({ pluginData: data });
      const snapshots = harness.resolve(SnapshotService);

      expectOk(await harness.settings.replaceStoredData({ version: CURRENT_VERSION, journals: {} }));

      const listed = await snapshots.list();
      expectOk(listed);
      const preRestore = listed.value.filter((info) => info.reason === "pre-restore");
      expect(preRestore).toHaveLength(1);
      const contents = await snapshots.read(preRestore.at(0)?.name ?? "");
      expectOk(contents);
      expect(contents.value.journals).toEqual({ daily: { name: "daily" } });
    });

    it("includes a settings change made immediately before the restore, ahead of the debounced save", async () => {
      vi.useFakeTimers();
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: 1, global: true } },
      });
      const snapshots = harness.resolve(SnapshotService);
      harness.settings.getSlice(calendarSlice).state.dow = 9;
      await nextTick();

      expectOk(
        await harness.settings.replaceStoredData({ version: CURRENT_VERSION, calendar: { dow: 6, global: false } }),
      );

      const listed = await snapshots.list();
      expectOk(listed);
      const preRestore = listed.value.filter((info) => info.reason === "pre-restore");
      const contents = await snapshots.read(preRestore.at(0)?.name ?? "");
      expectOk(contents);
      expect(contents.value.calendar).toEqual({ dow: 9, global: true });
      vi.useRealTimers();
    });

    it("keeps only the three most recent pre-restore snapshots", async () => {
      // Advance the clock a full second between restores: stampOf truncates to whole
      // seconds, so four restores issued back-to-back on the real clock would collide
      // onto one filename and this would pass with prune() never called.
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-08-17T00:00:00.000Z"));
      const data = new FakePluginData({ version: CURRENT_VERSION });
      const harness = await testContainer({ pluginData: data });
      const snapshots = harness.resolve(SnapshotService);

      for (let i = 0; i < 4; i++) {
        vi.setSystemTime(new Date(Date.now() + 1000));
        expectOk(await harness.settings.replaceStoredData({ version: CURRENT_VERSION, marker: i }));
      }

      const listed = await snapshots.list();
      expectOk(listed);
      expect(listed.value.filter((info) => info.reason === "pre-restore")).toHaveLength(3);
      vi.useRealTimers();
    });

    it("still restores when the pre-restore snapshot cannot be written", async () => {
      const data = new FakePluginData({ version: CURRENT_VERSION });
      const harness = await testContainer({ pluginData: data });
      const snapshots = harness.resolve(SnapshotService);
      vi.spyOn(snapshots, "writePreRestore").mockReturnValueOnce(
        AsyncResult.err(new PluginDataIOError("write-file", { message: "disk full" })),
      );

      expectOk(await harness.settings.replaceStoredData({ version: CURRENT_VERSION, marker: "restored" }));
    });

    it("snapshots the current data.json before an import", async () => {
      const data = new FakePluginData({ version: CURRENT_VERSION, journals: { daily: { name: "daily" } } });
      const harness = await testContainer({ pluginData: data });
      const snapshots = harness.resolve(SnapshotService);

      expect(await harness.settings.snapshotBeforeImport()).toBe(true);

      const listed = await snapshots.list();
      expectOk(listed);
      const preImport = listed.value.filter((info) => info.reason === "pre-import");
      expect(preImport).toHaveLength(1);
      const contents = await snapshots.read(preImport.at(0)?.name ?? "");
      expectOk(contents);
      expect(contents.value.journals).toEqual({ daily: { name: "daily" } });
    });

    it("includes a settings change made immediately before the import snapshot, ahead of the debounced save", async () => {
      vi.useFakeTimers();
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: 1, global: true } },
      });
      const snapshots = harness.resolve(SnapshotService);
      harness.settings.getSlice(calendarSlice).state.dow = 9;
      await nextTick();

      expect(await harness.settings.snapshotBeforeImport()).toBe(true);

      const listed = await snapshots.list();
      expectOk(listed);
      const preImport = listed.value.filter((info) => info.reason === "pre-import");
      const contents = await snapshots.read(preImport.at(0)?.name ?? "");
      expectOk(contents);
      expect(contents.value.calendar).toEqual({ dow: 9, global: true });
      vi.useRealTimers();
    });

    it("keeps only the three most recent pre-import snapshots", async () => {
      // A full second apart: stampOf truncates to whole seconds, so back-to-back imports would share
      // one filename and this would pass with prune() never called.
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-09-15T00:00:00.000Z"));
      const harness = await testContainer({ pluginData: new FakePluginData({ version: CURRENT_VERSION }) });
      const snapshots = harness.resolve(SnapshotService);

      for (let i = 0; i < 4; i++) {
        vi.setSystemTime(new Date(Date.now() + 1000));
        await harness.settings.snapshotBeforeImport();
      }

      const listed = await snapshots.list();
      expectOk(listed);
      expect(listed.value.filter((info) => info.reason === "pre-import")).toHaveLength(3);
      vi.useRealTimers();
    });

    it("reports an import snapshot it could not write", async () => {
      const harness = await testContainer({ pluginData: new FakePluginData({ version: CURRENT_VERSION }) });
      vi.spyOn(harness.resolve(SnapshotService), "writePreImport").mockReturnValueOnce(
        AsyncResult.err(new PluginDataIOError("write-file", { message: "disk full" })),
      );

      expect(await harness.settings.snapshotBeforeImport()).toBe(false);
    });
  });

  // The stale-instance overwrite: a device still running this build when a newer one's data.json
  // syncs in must stop writing settings until it restarts, or its next save puts the old shape
  // back over the newer file and every value only the newer shape can express is lost.
  describe("settings saved by a newer version", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("reports a reload against newer settings as settings this build is behind", async () => {
      const harness = await withNewerDataOnDisk();

      const reload = await harness.settings.reload();

      expectErr(reload);
      expect(reload.error).toBeInstanceOf(SettingsTooNewError);
    });

    it("stops saving for the rest of the session once a reload has seen them", async () => {
      const harness = await withNewerDataOnDisk();
      await harness.settings.reload();
      const saveSpy = vi.spyOn(harness.data, "save");

      harness.settings.getSlice(calendarSlice).state.dow = 4;
      await vi.advanceTimersByTimeAsync(300);

      expect(saveSpy).not.toHaveBeenCalled();
    });

    // The reload path depends on Obsidian noticing the file changed, which is not guaranteed for
    // every sync client. The check inside the save itself is what makes the protection hold when
    // no reload ever ran.
    it("refuses a save against newer settings no reload ever reported", async () => {
      const harness = await withNewerDataOnDisk();

      harness.settings.getSlice(calendarSlice).state.dow = 4;
      await vi.advanceTimersByTimeAsync(300);

      const stored = await harness.data.load();
      expectOk(stored);
      expect(stored.value).toEqual({
        version: CURRENT_VERSION + 1,
        calendar: { dow: 1, global: true },
        future: "kept",
      });
    });

    it("tells the user the changes they are making now are discarded", async () => {
      const harness = await withNewerDataOnDisk();

      harness.settings.getSlice(calendarSlice).state.dow = 4;
      await vi.advanceTimersByTimeAsync(300);

      expect(harness.notices.messages).toEqual([m.settings_too_new_notice()]);
    });

    it("exposes the lock so the settings UI can warn before any edit is made", async () => {
      const harness = await withNewerDataOnDisk();
      expect(harness.settings.lockedByNewerVersion.value).toBe(false);

      await harness.settings.reload();

      expect(harness.settings.lockedByNewerVersion.value).toBe(true);
    });

    it("refuses a snapshot restore while locked, leaving the newer settings on disk", async () => {
      const harness = await withNewerDataOnDisk();
      await harness.settings.reload();

      const replaced = await harness.settings.replaceStoredData({ version: CURRENT_VERSION, calendar: { dow: 9 } });

      expectErr(replaced);
      const stored = await harness.data.load();
      expectOk(stored);
      expect(stored.value).toEqual({
        version: CURRENT_VERSION + 1,
        calendar: { dow: 1, global: true },
        future: "kept",
      });
    });

    // A read that fails says nothing about the version on disk. Refusing every save on it would
    // break saving outright on a transient error, which is worse than the overwrite guarded here.
    it("still saves when data.json cannot be read to check its version", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: 1, global: true } },
      });
      vi.spyOn(harness.data, "load").mockReturnValueOnce(
        AsyncResult.err(new PluginDataIOError("load", new Error("busy"))),
      );
      const saveSpy = vi.spyOn(harness.data, "save");

      harness.settings.getSlice(calendarSlice).state.dow = 4;
      await vi.advanceTimersByTimeAsync(300);

      expect(saveSpy).toHaveBeenCalledTimes(1);
    });

    // Restore trusting only the latch would reopen the hole the save guard exists to close: the
    // latch is set by reload(), and reload only runs when the host reports the external change.
    it("refuses a restore against newer settings no reload ever reported", async () => {
      const harness = await withNewerDataOnDisk();

      const replaced = await harness.settings.replaceStoredData({ version: CURRENT_VERSION, calendar: { dow: 9 } });

      expectErr(replaced);
      expect(replaced.error).toBeInstanceOf(SettingsTooNewError);
      const stored = await harness.data.load();
      expectOk(stored);
      expect(stored.value).toEqual({
        version: CURRENT_VERSION + 1,
        calendar: { dow: 1, global: true },
        future: "kept",
      });
    });

    it("writes no pre-restore snapshot for a restore it refuses", async () => {
      const harness = await withNewerDataOnDisk();

      await harness.settings.replaceStoredData({ version: CURRENT_VERSION, calendar: { dow: 9 } });

      const listed = await harness.resolve(SnapshotService).list();
      expectOk(listed);
      expect(listed.value).toEqual([]);
    });

    it("refuses to snapshot for an import while locked", async () => {
      const harness = await withNewerDataOnDisk();
      await harness.settings.reload();

      expect(await harness.settings.snapshotBeforeImport()).toBe(false);
    });

    // A snapshot written by a newer plugin and restored after a downgrade fails the same version
    // check, but it is a rejected input the user handed us — not evidence that data.json on disk
    // is ahead of this build. Locking the session on it would strand a user who merely clicked
    // the wrong row in Maintenance.
    it("does not lock the session when the snapshot offered for restore is the newer one", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule()],
        data: { calendar: { dow: 1, global: true } },
      });

      const replaced = await harness.settings.replaceStoredData({ version: CURRENT_VERSION + 1 });

      expectErr(replaced);
      expect(harness.settings.lockedByNewerVersion.value).toBe(false);
      const saveSpy = vi.spyOn(harness.data, "save");
      harness.settings.getSlice(calendarSlice).state.dow = 4;
      await vi.advanceTimersByTimeAsync(300);
      expect(saveSpy).toHaveBeenCalledTimes(1);
    });
  });

  // The other side of the same sync window: this build is the newer one, and the older device's
  // save has just landed on top of our settings. Our own state survives only in memory, so it is
  // what has to be snapshotted — the incoming older data is on disk and migrates forward anyway.
  describe("settings replaced by an older version", () => {
    const bump: Migration = {
      fromVersion: CURRENT_VERSION - 1,
      toVersion: CURRENT_VERSION,
      migrate: (raw) => ({ ...raw, migrated: true }),
    };

    async function olderDataArrives(): ReturnType<typeof testContainer> {
      const harness = await testContainer({
        modules: [testSettingsModule({ migrations: [bump] })],
        data: { version: CURRENT_VERSION, calendar: { dow: 3, global: true } },
      });
      await harness.data.save({ version: CURRENT_VERSION - 1, calendar: { dow: 0, global: false } });
      return harness;
    }

    it("snapshots the settings this device held before the older data replaced them", async () => {
      const harness = await olderDataArrives();

      expectOk(await harness.settings.reload());

      const snapshots = harness.resolve(SnapshotService);
      const listed = await snapshots.list();
      expectOk(listed);
      const downgrade = listed.value.filter((info) => info.reason === "pre-downgrade");
      expect(downgrade).toHaveLength(1);
      const contents = await snapshots.read(downgrade.at(0)?.name ?? "");
      expectOk(contents);
      expect(contents.value.calendar).toEqual({ dow: 3, global: true });
      expect(contents.value.version).toBe(CURRENT_VERSION);
    });

    it("writes no migration snapshot for the same load", async () => {
      const harness = await olderDataArrives();

      await harness.settings.reload();

      const listed = await harness.resolve(SnapshotService).list();
      expectOk(listed);
      expect(listed.value.filter((info) => info.reason === "migration")).toEqual([]);
    });

    it("applies the older data as the live settings, migrated forward", async () => {
      const harness = await olderDataArrives();

      await harness.settings.reload();

      expect(harness.settings.getSlice(calendarSlice).state.dow).toBe(0);
    });

    it("tells the user their settings were replaced and a backup was kept", async () => {
      const harness = await olderDataArrives();

      await harness.settings.reload();

      expect(harness.notices.messages).toEqual([m.settings_replaced_by_older()]);
    });

    // The notice promises a backup the user can restore, so it must not appear when none was
    // written — and a snapshot that cannot be written must not stop the settings refreshing.
    it("says nothing and still applies the older data when the snapshot cannot be written", async () => {
      const harness = await olderDataArrives();
      vi.spyOn(harness.resolve(SnapshotService), "writePreDowngrade").mockReturnValueOnce(
        AsyncResult.err(new PluginDataIOError("write-file", new Error("disk full"))),
      );

      expectOk(await harness.settings.reload());

      expect(harness.notices.messages).toEqual([]);
      expect(harness.settings.getSlice(calendarSlice).state.dow).toBe(0);
    });

    it("keeps only the three most recent pre-downgrade snapshots", async () => {
      // A full second apart: stampOf truncates to whole seconds, so back-to-back arrivals would
      // share one filename and this would pass with prune() never called.
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-09-18T00:00:00.000Z"));
      const harness = await olderDataArrives();

      for (let i = 0; i < 4; i++) {
        vi.setSystemTime(new Date(Date.now() + 1000));
        await harness.data.save({ version: CURRENT_VERSION - 1, calendar: { dow: i, global: false } });
        await harness.settings.reload();
      }

      const listed = await harness.resolve(SnapshotService).list();
      expectOk(listed);
      expect(listed.value.filter((info) => info.reason === "pre-downgrade")).toHaveLength(3);
      vi.useRealTimers();
    });

    // "Changed since the last load" has to mean changed since the last time we knew what was on
    // disk, and our own save is one of those times. Comparing against the bytes booted from
    // instead makes the one sequence that matters — upgrade, save, then the old device syncs the
    // pre-upgrade file back — read as unchanged, so the recovery snapshot is skipped in exactly
    // the case it was added for.
    it("snapshots when the older data arriving is the file this device booted from", async () => {
      vi.useFakeTimers();
      const raw = { version: CURRENT_VERSION - 1, calendar: { dow: 5, global: false } };
      const harness = await testContainer({
        modules: [testSettingsModule({ migrations: [bump] })],
        pluginData: new FakePluginData(raw),
      });
      harness.settings.getSlice(calendarSlice).state.dow = 7;
      await vi.advanceTimersByTimeAsync(300);

      await harness.data.save(raw);
      await harness.settings.reload();

      const listed = await harness.resolve(SnapshotService).list();
      expectOk(listed);
      expect(listed.value.filter((info) => info.reason === "pre-downgrade")).toHaveLength(1);
      vi.useRealTimers();
    });

    it("takes no pre-downgrade snapshot at boot, where behind-version data is an ordinary upgrade", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ migrations: [bump] })],
        data: { version: CURRENT_VERSION - 1, calendar: { dow: 5, global: false } },
      });

      const listed = await harness.resolve(SnapshotService).list();
      expectOk(listed);
      expect(listed.value.map((info) => info.reason)).toEqual(["migration"]);
    });

    it("takes no pre-downgrade snapshot when the user restores an older snapshot on purpose", async () => {
      const harness = await testContainer({
        modules: [testSettingsModule({ migrations: [bump] })],
        data: { version: CURRENT_VERSION, calendar: { dow: 3, global: true } },
      });

      expectOk(await harness.settings.replaceStoredData({ version: CURRENT_VERSION - 1, calendar: { dow: 0 } }));

      const listed = await harness.resolve(SnapshotService).list();
      expectOk(listed);
      expect(listed.value.filter((info) => info.reason === "pre-downgrade")).toEqual([]);
    });
  });

  describe("dispose", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("cancels a pending save so it does not fire after dispose", async () => {
      const harness = await testContainer({ modules: [testSettingsModule()], data: {} });
      const saveSpy = vi.spyOn(harness.data, "save");
      harness.settings.getSlice(calendarSlice).state.dow = 9;
      harness.settings[Symbol.dispose]();
      await vi.advanceTimersByTimeAsync(500);
      expect(saveSpy).not.toHaveBeenCalled();
    });

    it("stops reacting to mutations after dispose", async () => {
      const harness = await testContainer({ modules: [testSettingsModule()], data: {} });
      const saveSpy = vi.spyOn(harness.data, "save");
      harness.settings[Symbol.dispose]();
      harness.settings.getSlice(calendarSlice).state.dow = 9;
      await vi.advanceTimersByTimeAsync(500);
      expect(saveSpy).not.toHaveBeenCalled();
    });
  });
});
