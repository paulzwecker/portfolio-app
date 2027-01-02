// Named operations only. The model never chooses a storage path or a persisted ID.
const phaseFields = [
  "phaseName",
  "phaseMinutes",
  "phaseMode",
  "phasePeople",
  "phasePosition",
  "phaseCharge",
  "phaseCheck",
  "shortfall",
  "topUpMinutes",
  "removePhase",
];
export const recipeFields = [
  "recipe",
  "recipeName",
  "recipeOutput",
  "recipeSource",
  "removeRecipe",
  "fillPack",
  "minutesPerContainer",
  "minutesPerSlot",
  "removeFilling",
  "ingredient",
  "amount",
  "basis",
  "removeInput",
  "bottomPaper",
  "phase",
  ...phaseFields,
  "webSpeed",
  "startupScrapM",
  "changeoverScrapM",
  "startupScrapKg",
  "changeoverScrapKg",
  "runLength",
  "rollWidth",
  "rolls",
  "minLength",
  "maxLength",
];
export const matrixFields = [
  "changeFrom",
  "changeTo",
  "changePeople",
  "activity",
  "changeMinutes",
  "timing",
  "afterIdleMinutes",
];
export const destructiveField = (key: string, value: string) =>
  [
    "remove",
    "gateRemove",
    "removeComponent",
    "packRemove",
    "testRemove",
    "removeRecipe",
    "removeFilling",
    "removeInput",
    "removePhase",
  ].includes(key.split("#")[0]) ||
  (["phaseCharge", "phaseCheck", "changeMinutes"].includes(key) &&
    value.trim() === "none") ||
  (key === "usage" && value.trim() === "inherit") ||
  (key === "replenishment" && value.trim() === "no");

export function checkOperation(f: Map<string, string>, creating: boolean) {
  const has = (key: string) => f.has(key);
  const all = (...keys: string[]) => keys.every(has);
  const only = (...keys: string[]) =>
    [...f.keys()].every((k) => keys.includes(k));
  const require = (condition: boolean) => {
    if (!condition) throw Error();
  };
  if (recipeFields.some(has)) {
    const fresh = f.get("recipe") === "new";
    require(!creating && has("recipe") && f.size > 1 && only(...recipeFields));
    if (has("recipeSource")) {
      require(
        !fresh &&
          only("recipe", "recipeSource") &&
          f.get("recipeSource") !== "none",
      );
      return;
    }
    if (has("removeRecipe")) {
      require(
        !fresh &&
          only("recipe", "removeRecipe") &&
          f.get("removeRecipe") === "yes",
      );
      return;
    }
    require(fresh === has("recipeOutput"));
    if (has("removeFilling"))
      require(
        only("recipe", "removeFilling") && f.get("removeFilling") === "yes",
      );
    if (["fillPack", "minutesPerContainer", "minutesPerSlot"].some(has))
      require(
        all("minutesPerContainer", "minutesPerSlot") &&
          only("recipe", "fillPack", "minutesPerContainer", "minutesPerSlot") &&
          (!has("fillPack") || !!f.get("fillPack")?.trim()),
      );
    if (fresh)
      require(
        all("recipeName", "ingredient", "amount", "phaseMinutes") &&
          f.get("recipeOutput") !== "none" &&
          only(
            "recipe",
            "recipeOutput",
            "recipeName",
            "ingredient",
            "amount",
            "phaseMinutes",
          ),
      );
    if (has("ingredient")) {
      const inputs = f
        .get("ingredient")!
        .split(",")
        .map((i) => i.trim());
      require(
        fresh
          ? !inputs.includes(f.get("recipeOutput")!) &&
              inputs.length === f.get("amount")!.split(";").length
          : inputs.length === 1,
      );
      require(
        f.get("ingredient") !== "none" && (has("amount") || has("removeInput")),
      );
      if (has("removeInput"))
        require(
          f.get("removeInput") === "yes" &&
            only("recipe", "ingredient", "removeInput"),
        );
    } else require(!["amount", "basis", "removeInput"].some(has));
    if (!fresh) require(has("phase") === phaseFields.some(has));
    if (has("phase")) {
      if (f.get("phase") === "new") require(all("phaseName", "phaseMinutes"));
      if (has("removePhase"))
        require(
          f.get("removePhase") === "yes" &&
            only("recipe", "phase", "removePhase"),
        );
      require(!all("phaseCharge", "phaseCheck"));
      const link = f.get("phaseCharge") ?? f.get("phaseCheck");
      if (link === "none") require(f.get("phase") !== "new");
      else if (link)
        require(
          f.get("phaseMode") !== "automatic" &&
            Number(f.get("phasePeople") ?? 1) > 0,
        );
      if (has("phaseCheck") && link !== "none")
        require(all("shortfall", "topUpMinutes"));
      else require(!has("shortfall") && !has("topUpMinutes"));
    }
  }
  if (matrixFields.some(has)) {
    require(!creating && only(...matrixFields));
    if (has("timing")) require(has("activity") && only("activity", "timing"));
    else if (!only("afterIdleMinutes"))
      require(
        all(
          "changeFrom",
          "changeTo",
          "changePeople",
          "activity",
          "changeMinutes",
        ),
      );
  }
  for (const [key, choices] of Object.entries({
    phaseMode: ["manual", "continuous", "automatic"],
    basis: ["roll", "m", "m2"],
    activity: ["setup", "cleaning", "film", "paper", "fibre"],
    timing: ["included", "extra", "parallel"],
  }))
    if (has(key)) require(choices.includes(f.get(key)!));
  for (const [key, min, max, integer] of [
    ["amount", 0.000000001, 1e9, false],
    ["phaseMinutes", 0.01, 1e6, false],
    ["phasePeople", 0, 30, true],
    ["phasePosition", 1, 1000000, true],
    ["shortfall", 0, 1e9, false],
    ["topUpMinutes", 1, 10080, true],
    ["minutesPerContainer", 1, 10080, true],
    ["minutesPerSlot", 0, 10080, true],
    ["webSpeed", 0.01, 10000, false],
    ["startupScrapM", 0, 1e6, false],
    ["changeoverScrapM", 0, 1e6, false],
    ["startupScrapKg", 0, 1e6, false],
    ["changeoverScrapKg", 0, 1e6, false],
    ["rolls", 1, 1000, true],
    ["runLength", 0.01, 1e6, false],
    ["rollWidth", 0.01, 1e6, false],
    ["minLength", 0.01, 1e6, false],
    ["maxLength", 0.01, 1e6, false],
    ["changePeople", 1, 30, true],
    ["changeMinutes", 0, 999999, false],
    ["afterIdleMinutes", 1, 10080, true],
  ] as const) {
    const raw = f.get(key);
    if (
      raw === undefined ||
      (raw === "none" &&
        ["changeMinutes", "afterIdleMinutes", "webSpeed"].includes(key))
    )
      continue;
    for (const part of key === "amount" && f.get("recipe") === "new"
      ? raw.split(";")
      : [raw]) {
      const value = Number(part.trim().replace(",", "."));
      if (key.includes("Scrap"))
        require(Math.round(value * 100) / 100 === value);
      require(
        /^\d+(?:[.,]\d+)?$/.test(part.trim()) &&
          value >= min &&
          value <= max &&
          (!integer || Number.isInteger(value)),
      );
    }
  }
}
