import { describe, expect, it } from "vitest";

import { buildCheck, buildRating } from "./testing";
import { withRoutine } from "./with-routine";

describe("withRoutine", () => {
  const renamed = buildRating({ frontmatterKey: "feeling", formerKeys: ["mood"] });

  it("appends a routine with a new id", () => {
    expect(withRoutine([buildRating()], buildCheck())).toEqual([buildRating(), buildCheck()]);
  });

  it("remembers the old property on a rename", () => {
    expect(withRoutine([buildRating(), buildCheck()], buildRating({ frontmatterKey: "feeling" }))).toEqual([
      renamed,
      buildCheck(),
    ]);
  });

  it("keeps former names when only the display name changes", () => {
    expect(withRoutine([renamed], buildRating({ name: "Feeling", frontmatterKey: "feeling" }))).toEqual([
      { ...renamed, name: "Feeling" },
    ]);
  });

  it("drops a name from its own former names on renaming back", () => {
    expect(withRoutine([renamed], buildRating())).toEqual([buildRating({ formerKeys: ["feeling"] })]);
  });

  it("takes a former name away from the routine that held it", () => {
    const [mood, gym] = withRoutine([renamed], buildCheck({ frontmatterKey: "mood" }));

    expect(mood).toEqual(buildRating({ frontmatterKey: "feeling" }));
    expect(mood).not.toHaveProperty("formerKeys");
    expect(gym).toEqual(buildCheck({ frontmatterKey: "mood" }));
  });
});
