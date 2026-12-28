import type { Period } from "@/calendar";

import type { CellAttribution } from "../attribute-cell";
import type { DrawableStyle } from "../config";

export type BreakdownCell =
  | {
      readonly kind: "fixed";
      readonly period: Period;
      readonly attribution: CellAttribution;
      readonly styles: readonly DrawableStyle[];
    }
  | {
      readonly kind: "interval";
      readonly period: Period;
      readonly journalName: string;
      readonly attribution: CellAttribution;
      readonly styles: readonly DrawableStyle[];
    };
