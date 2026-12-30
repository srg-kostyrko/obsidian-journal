export {
  borderSideSchema,
  calendarConditionSchema,
  calendarDecorationSchema,
  colorSchema,
  decorationColorSchema,
  decorationConditionSchema,
  decorationName,
  decorationSchema,
  decorationStyleSchema,
  filterConditionSchema,
  type BorderSide,
  type CalendarDecoration,
  type CalendarDecorationCondition,
  type ColorSettings,
  type DecorationColor,
  type DrawableStyle,
  type FilterCondition,
  type JournalDecoration,
  type JournalDecorationBackground,
  type JournalDecorationBooleanPropertyCondition,
  type JournalDecorationBorder,
  type JournalDecorationColor,
  type JournalDecorationCondition,
  type JournalDecorationCorner,
  type JournalDecorationDateCondition,
  type JournalDecorationHasNoteletCondition,
  type JournalDecorationIcon,
  type JournalDecorationNoteSizeCondition,
  type JournalDecorationNumberPropertyCondition,
  type JournalDecorationOffsetCondition,
  type JournalDecorationPropertyCondition,
  type JournalDecorationRoutineCondition,
  type JournalDecorationShape,
  type JournalDecorationStringPropertyCondition,
  type JournalDecorationStyle,
  type JournalDecorationTagCondition,
  type JournalDecorationTasksCondition,
  type JournalDecorationText,
  type JournalDecorationTitleCondition,
  type JournalDecorationWeekdayCondition,
  type NotePropertyCondition,
  type RampColor,
  type NoteTagCondition,
  type NoteletScope,
} from "./config";
export { DecorationsStore } from "./decorations-store";
export { defaultCondition, defaultDecoration, defaultStyle } from "./defaults";
export {
  DecorationEngine,
  hasOffsetCondition,
  periodMatchesWrite,
  sourceOf,
  type CalendarDecorationBinding,
  type DecorationBinding,
  type DecorationSource,
  type JournalDecorationBinding,
} from "./engine";
export { gatherBindings, type GatherOptions } from "./gather-bindings";
export { DecorationMatchService, type BadgeUnit, type MatchBadge } from "./match-service";
export { decorationsModule } from "./module";
export { describeOwner, type CalendarDecorationOwner, type DecorationOwner } from "./owner";
export { decorationsSlice } from "./settings/slice";
export {
  CellDecorationMapKey,
  createCellDecorationScope,
  defaultCellDecorationScope,
  MarkTextReadKey,
  type CellDecorationRef,
  type CellDecorationScope,
} from "./ui/cell-decoration-map-key";
export { default as CellDecoration } from "./ui/CellDecoration.vue";
export { colorToString } from "./ui/color";
export { default as DecorationPreview } from "./ui/DecorationPreview.vue";
export { useCellDecorations } from "./use-cell-decorations";
export { useCellPadding } from "./use-cell-padding";
export { cellNamesIn, useCellNames } from "./ui/use-cell-names";
export { useDecorationMenuItems } from "./ui/use-decoration-menu-item";
export {
  DecorationLifecycleFlowError,
  toDecorationFlowError,
  UnknownDecorationError,
  UnknownDecorationOwnerError,
  type DecorationLifecycleError,
} from "./errors";
export { attributeCell, type CellAttribution, type PropertyAttribution } from "./attribute-cell";
export { declaredProperties, horizontalReservation, type ExclusiveProperty } from "./resolve-cell";
export { decorationBreakdownModal, decorationCellModal } from "./ui/modals";
export type { BreakdownEntry } from "./ui/breakdown-entry";
