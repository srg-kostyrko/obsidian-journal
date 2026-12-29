import { createNanoEvents } from "nanoevents";

import type { Module } from "@/infrastructure/di";
import { CollectionDefinitionToken, SliceDefinitionToken } from "@/settings";

import { journalConfigCollection } from "./config";
import { CreationDateIndex, dayNotesSlice } from "./creation-dates";
import { CycleService } from "./cycle";
import { journalFlowsModule } from "./flows/module";
import { FrontmatterService } from "./frontmatter";
import { JournalsIndex } from "./journals-index";
import { LinkReferenceIndex } from "./link-references";
import { JournalNavigationCommands } from "./navigation-commands";
import { noteletsCoreModule } from "./notelets/module";
import { journalNotesCoreModule, journalNotesStartupModule } from "./notes/module";
import { NumberingService } from "./numbering";
import { promptsModule } from "./prompts/module";
import { JournalsRepository, type JournalsEvents } from "./repository";
import { RoutineCadenceService } from "./routines/cadence-service";
import { RecordRoutinesCommand } from "./routines/record-command";
import { RoutineRecorder } from "./routines/routine-recorder";
import { RoutineValueService } from "./routines/values";
import { TimelineService } from "./timeline";
import { JournalsEventsToken } from "./tokens";
import { journalsUiModule } from "./ui-module";
import { journalUriModule } from "./uri/module";
import { VaultSubscriptionService } from "./vault-subscription";
import { JournalsViewModel } from "./view-model";

export const journalsCoreModule: Module = {
  register(c) {
    c.register(CollectionDefinitionToken).useValue(journalConfigCollection);
    c.register(SliceDefinitionToken).useValue(dayNotesSlice);
    c.register(JournalsIndex).useClass(JournalsIndex);
    c.register(TimelineService).useClass(TimelineService);
    c.register(CycleService).useClass(CycleService);
    c.register(NumberingService).useClass(NumberingService);
    c.register(FrontmatterService).useClass(FrontmatterService);
    c.register(LinkReferenceIndex).useClass(LinkReferenceIndex);
    c.register(CreationDateIndex).useClass(CreationDateIndex);
    c.register(RoutineValueService).useClass(RoutineValueService);
    c.register(RoutineCadenceService).useClass(RoutineCadenceService);
    c.register(RoutineRecorder).useClass(RoutineRecorder);
    c.register(VaultSubscriptionService).useClass(VaultSubscriptionService).eager();
    c.register(JournalsEventsToken).useFactory(() => createNanoEvents<JournalsEvents>());
    c.register(JournalsRepository).useClass(JournalsRepository).eager();
    c.register(JournalsViewModel).useClass(JournalsViewModel).eager();
    journalNotesCoreModule.register(c);
    journalFlowsModule.register(c);
    journalUriModule.register(c);
    promptsModule.register(c);
    noteletsCoreModule.register(c);
  },
};

export const journalsStartupModule: Module = {
  register(c) {
    journalNotesStartupModule.register(c);
    c.register(JournalNavigationCommands).useClass(JournalNavigationCommands).eager();
    c.register(RecordRoutinesCommand).useClass(RecordRoutinesCommand).eager();
  },
};

export const journalsModule: Module = {
  register(c) {
    journalsCoreModule.register(c);
    journalsUiModule.register(c);
    journalsStartupModule.register(c);
  },
};
