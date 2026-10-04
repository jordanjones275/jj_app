import { NgZone } from "@angular/core";
import { AppComponent } from "./app.component";
import { CloudSnapshot, PlanCloud } from "./plan-cloud";
import { samplePlans } from "./planner";

describe("Firebase planner integration", () => {
  let app: AppComponent;
  let cloud: jasmine.SpyObj<PlanCloud>;
  let update: (snapshot: CloudSnapshot) => void;
  beforeEach(() => {
    cloud = jasmine.createSpyObj("PlanCloud", ["start", "save", "stop", "importPlans"]);
    cloud.start.and.callFake(async (callback) => { update = callback; });
    cloud.save.and.resolveTo();
    cloud.importPlans.and.resolveTo();
    app = new AppComponent(new NgZone({ enableLongStackTrace: false }), cloud);
  });
  afterEach(() => app.ngOnDestroy());
  it("loads server records and reports the confirmed count", async () => {
    await app.connectCloud();
    update({ plans: samplePlans(), fromCache: false, pendingWrites: false });
    expect(app.plans.length).toBe(5);
    expect(app.serverCount).toBe(5);
    expect(app.storageNotice).toContain("5 plans retrieved");
  });
  it("labels cached writes as pending rather than confirmed", async () => {
    await app.connectCloud();
    update({ plans: samplePlans(), fromCache: true, pendingWrites: true });
    expect(app.storageNotice).toContain("waiting to sync");
    expect(app.serverCount).toBe(0);
  });
  it("saves edits through Firebase and preserves the record ID", async () => {
    app.cloudReady = true;
    app.plans = samplePlans();
    app.draft = { ...app.plans[0], activityName: "Edited walk" };
    spyOn(app, "refresh").and.resolveTo();
    app.save();
    expect(cloud.save).toHaveBeenCalledWith(jasmine.objectContaining({ id: "sample-1", activityName: "Edited walk" }));
    await Promise.resolve();
    expect(app.notice).toBe("Plan saved in Firebase.");
  });
  it("rolls back rejected cloud writes and explains the failure", async () => {
    app.cloudReady = true;
    app.plans = samplePlans();
    app.draft = { ...app.plans[0], activityName: "Changed name" };
    cloud.save.and.rejectWith(new Error("Permission denied"));
    spyOn(app, "refresh").and.resolveTo();
    app.save();
    await Promise.resolve(); await Promise.resolve();
    expect(app.plans[0].activityName).toBe("Morning Walk");
    expect(app.notice).toContain("not saved in Firebase");
  });
  it("blocks saves before Firebase is connected", () => {
    app.draft = samplePlans()[0];
    app.save();
    expect(cloud.save).not.toHaveBeenCalled();
    expect(app.formError).toContain("Connect to Firebase");
  });
  it("rejects past times and out-of-range limits before writing", () => {
    app.cloudReady = true;
    app.draft = { ...samplePlans()[0], plannedDate: "2020-01-01T07:00" };
    app.save();
    expect(app.formError).toContain("future time");
    app.draft = { ...samplePlans()[0], maxRainChance: 101 };
    app.save();
    expect(cloud.save).not.toHaveBeenCalled();
  });
  it("stores completed status in Firebase", () => {
    app.cloudReady = true;
    app.plans = samplePlans();
    app.selected = app.plans[0];
    app.complete();
    expect(cloud.save).toHaveBeenCalledWith(jasmine.objectContaining({ id: "sample-1", status: "completed" }));
  });
  it("retains earlier local plans without automatically uploading them", () => {
    spyOn(Storage.prototype, "getItem").and.returnValue(JSON.stringify(samplePlans()));
    spyOn(app, "connectCloud").and.resolveTo();
    spyOn(app, "refresh").and.resolveTo();
    app.ngOnInit();
    expect(app.legacyPlans.length).toBe(5);
    expect(cloud.importPlans).not.toHaveBeenCalled();
    expect(app.plans.length).toBe(0);
  });
  it("queues new coordinates during an active forecast refresh", async () => {
    let resolveFirst!: (response: Response) => void;
    const payload = () => new Response(JSON.stringify({ hourly: { time: [1], temperature_2m: [70], precipitation_probability: [0], wind_speed_10m: [5] } }));
    const fetchSpy = spyOn(window, "fetch").and.returnValues(new Promise<Response>(resolve => resolveFirst = resolve), Promise.resolve(payload()), Promise.resolve(payload()));
    const first = app.refresh();
    app.plans = [{ ...samplePlans()[0], latitude: 41, longitude: -97 }];
    await app.refresh();
    resolveFirst(payload());
    await first;
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(app.forecasts["41,-97"]).toBeDefined();
  });
});
