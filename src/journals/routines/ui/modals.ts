import { m } from "@/i18n";
import { defineModal } from "@/infrastructure/host/modals";

import RecordRoutinesModal from "./RecordRoutinesModal.vue";

import type { RecordableRoutines } from "../routine-recorder";

export const recordRoutinesModal = defineModal<never>()({
  component: RecordRoutinesModal,
  title: ({ entries }: { entries: readonly RecordableRoutines[] }) => {
    const [only, ...others] = entries;
    return only === undefined || others.length > 0
      ? m.routine_record_title()
      : `${only.target.journalName} · ${only.periodLabel}`;
  },
});
