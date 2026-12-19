import { defineCodeBlock } from "@/infrastructure/host";

import { routinesBlockKeys, routinesBlockSchema } from "./routines-config";
import RoutinesCodeBlock from "./ui/RoutinesCodeBlock.vue";

export const routinesCodeBlock = defineCodeBlock({
  keys: ["journal-routines"],
  schema: routinesBlockSchema,
  component: RoutinesCodeBlock,
  cssClass: ["journal-routines-code-block"],
  knownKeys: routinesBlockKeys,
});
