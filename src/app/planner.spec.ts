import {
  Forecast,
  Plan,
  localDate,
  newPlan,
  readPlans,
  recommendation,
  samplePlans,
  validatePlan,
  weatherAt,
  writePlans,
} from "./planner";

describe("Weather planning rules", () => {
  const plan = {
    ...newPlan(),
    activityName: "Walk",
    maxRainChance: 40,
    minTemperature: 60,
  };
  it("recommends good conditions away from both limits", () => {
    expect(recommendation(plan, { temperature: 70, rain: 10, wind: 8 })).toBe(
      "Good to Go",
    );
  });
  it("uses caution at the rain boundary", () => {
    expect(recommendation(plan, { temperature: 70, rain: 40, wind: 8 })).toBe(
      "Use Caution",
    );
  });
  it("reconsiders when rain is above the limit", () => {
    expect(recommendation(plan, { temperature: 70, rain: 41, wind: 8 })).toBe(
      "Reconsider",
    );
  });
  it("uses caution at the temperature boundary", () => {
    expect(recommendation(plan, { temperature: 60, rain: 10, wind: 8 })).toBe(
      "Use Caution",
    );
  });
  it("reconsiders when temperature is below the limit", () => {
    expect(recommendation(plan, { temperature: 59, rain: 10, wind: 8 })).toBe(
      "Reconsider",
    );
  });
  it("never invents a recommendation for missing weather", () => {
    expect(recommendation(plan, undefined)).toBe("Unavailable");
  });
  it("finds the containing hour using absolute timestamps", () => {
    const start = new Date("2026-09-23T12:00:00Z").getTime() / 1000;
    const forecast: Forecast = {
      hours: [start, start + 3600],
      temperatures: [65, 70],
      rain: [20, 5],
      wind: [8, 9],
      fetched: "",
    };
    expect(weatherAt(forecast, "2026-09-23T07:30:00-05:00")?.temperature).toBe(
      65,
    );
    expect(weatherAt(forecast, "2026-09-23T08:00:00-05:00")?.temperature).toBe(
      70,
    );
    expect(weatherAt(forecast, "2026-09-24T08:00:00-05:00")).toBeUndefined();
  });
  it("rejects null weather rather than interpreting it as zero", () => {
    const date = new Date();
    const forecast: Forecast = {
      hours: [date.getTime() / 1000 - 60],
      temperatures: [null],
      rain: [0],
      wind: [5],
      fetched: "",
    };
    expect(weatherAt(forecast, localDate(date))).toBeUndefined();
  });
  it("validates coordinates, limits, and required names", () => {
    expect(validatePlan(plan)).toBe("");
    for (const invalid of [
      { latitude: 91 },
      { longitude: -181 },
      { maxRainChance: 101 },
      { minTemperature: NaN },
      { activityName: " " },
      { plannedDate: "invalid" },
    ]) {
      expect(validatePlan({ ...plan, ...invalid })).not.toBe("");
    }
  });
  it("creates five distinct future sample plans", () => {
    const samples = samplePlans();
    expect(new Set(samples.map((p) => p.id)).size).toBe(5);
    expect(
      samples.every((p) => new Date(p.plannedDate).getTime() > Date.now()),
    ).toBeTrue();
    expect(new Date(samples[0].plannedDate).getHours()).toBe(7);
  });
  it("round trips saved plans and completion state", () => {
    let saved = "";
    const storage = {
      getItem: () => saved,
      setItem: (_key: string, value: string) => {
        saved = value;
      },
    };
    const completed: Plan = { ...plan, id: "a", status: "completed" };
    writePlans(storage, [completed]);
    expect(readPlans(storage)).toEqual([completed]);
  });
  it("handles absent, corrupt, and malformed saved data distinctly", () => {
    expect(readPlans({ getItem: () => null })).toBeUndefined();
    expect(() => readPlans({ getItem: () => "broken" })).toThrow();
    expect(() => readPlans({ getItem: () => '[{"id":"bad"}]' })).toThrow();
  });
});
