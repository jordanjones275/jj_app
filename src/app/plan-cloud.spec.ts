import { decodePlan } from "./plan-cloud";
import { samplePlans } from "./planner";

describe("Firebase record validation", () => {
  it("uses the actual document ID when decoding data", () => {
    expect(decodePlan("server-id", samplePlans()[0]).id).toBe("server-id");
  });
  it("rejects malformed records instead of displaying unsafe recommendations", () => {
    expect(() => decodePlan("broken", { activityName: "Broken" })).toThrow();
    expect(() => decodePlan("bad", { ...samplePlans()[0], latitude: 999 })).toThrow();
    expect(() => decodePlan("bad", { ...samplePlans()[0], activityName: "x".repeat(81) })).toThrow();
  });
});
