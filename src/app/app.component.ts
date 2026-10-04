import { Component, NgZone, OnDestroy, OnInit } from "@angular/core";
import { PlanCloud, CloudSnapshot } from "./plan-cloud";
import {
  Forecast,
  LINCOLN,
  Plan,
  Weather,
  localDate,
  newPlan,
  readPlans,
  recommendation,
  validatePlan,
  weatherAt,
} from "./planner";

interface DeviceInfo {
  platform?: string;
  model?: string;
  version?: string;
  cordova?: string;
}
type Runtime = Window & { cordova?: object; device?: DeviceInfo };

@Component({
  selector: "app-root",
  templateUrl: "app.component.html",
  styleUrls: ["app.component.scss"],
  standalone: false,
})
export class AppComponent implements OnInit, OnDestroy {
  view: "home" | "plans" | "details" | "form" = "home";
  filter = "scheduled";
  plans: Plan[] = [];
  selected?: Plan;
  draft = newPlan();
  place = { ...LINCOLN };
  forecasts: Record<string, Forecast | undefined> = {};
  failures: Record<string, string> = {};
  clock = new Date();
  notice = "";
  formError = "";
  storageNotice = "Connecting to Firebase...";
  cloudReady = false;
  connecting = false;
  cloudError = "";
  serverCount = 0;
  lastSynced = "";
  fromCache = false;
  pendingWrites = false;
  legacyPlans: Plan[] = [];
  saving = false;
  online = navigator.onLine;
  loading = false;
  locating = false;
  ready = false;
  device?: DeviceInfo;
  locationStatus = "Not requested. Public sample coordinates are in use.";
  private timer?: ReturnType<typeof setInterval>;
  private refreshQueued = false;
  private runtime = window as Runtime;
  private connectionHandler = () => this.zone.run(() => {
    this.online = navigator.onLine;
    this.updateStorageNotice();
    if (this.online && !this.cloudReady && !this.connecting) void this.connectCloud();
  });
  private readyHandler = () =>
    this.zone.run(() => {
      this.ready = true;
      this.device = this.runtime.device;
    });

  constructor(private zone: NgZone, private cloud: PlanCloud) {}
  ngOnInit(): void {
    document.addEventListener("deviceready", this.readyHandler, false);
    window.addEventListener("online", this.connectionHandler);
    window.addEventListener("offline", this.connectionHandler);
    try {
      const saved = readPlans(localStorage);
      this.legacyPlans = saved ?? [];
    } catch {
      this.notice = "Previous local plans could not be read. Your Firebase plans are separate.";
    }
    this.timer = setInterval(() => (this.clock = new Date()), 1000);
    void this.connectCloud();
    void this.refresh();
  }
  ngOnDestroy(): void {
    document.removeEventListener("deviceready", this.readyHandler);
    window.removeEventListener("online", this.connectionHandler);
    window.removeEventListener("offline", this.connectionHandler);
    this.cloud.stop();
    clearInterval(this.timer);
  }
  async connectCloud(): Promise<void> {
    if (this.connecting) return;
    this.connecting = true;
    this.cloudError = "";
    this.storageNotice = "Connecting to Firebase...";
    try {
      await this.cloud.start(snapshot => this.zone.run(() => this.receiveCloud(snapshot)),
        error => this.zone.run(() => this.cloudFailure(error)));
    } catch (error) { this.cloudFailure(error); }
    finally { this.connecting = false; }
  }
  private receiveCloud(snapshot: CloudSnapshot): void {
    const oldPlaces = new Set(this.plans.map(plan => this.key(plan)));
    this.plans = snapshot.plans;
    if (this.selected) this.selected = this.plans.find(plan => plan.id === this.selected!.id);
    this.cloudReady = true;
    this.cloudError = "";
    this.fromCache = snapshot.fromCache;
    this.pendingWrites = snapshot.pendingWrites;
    if (!snapshot.fromCache && !snapshot.pendingWrites) {
      this.serverCount = snapshot.plans.length;
      this.lastSynced = new Date().toLocaleTimeString();
    }
    this.updateStorageNotice();
    if (this.plans.some(plan => !oldPlaces.has(this.key(plan)))) void this.refresh();
  }
  private cloudFailure(error: unknown): void {
    this.cloudReady = false;
    this.cloudError = error instanceof Error ? error.message : "Firebase could not connect. Please retry.";
    this.storageNotice = "Firebase is unavailable. Reconnect to load and save plans.";
  }
  private updateStorageNotice(): void {
    if (!this.cloudReady) return;
    this.storageNotice = this.pendingWrites
      ? "Saved on this device. Changes are waiting to sync with Firebase."
      : !this.online || this.fromCache
        ? "Showing cached plans. Waiting for a Firebase connection."
        : `Firebase connected · ${this.serverCount} plans retrieved · Synced ${this.lastSynced}`;
  }
  importLocalPlans(): void {
    if (!this.cloudReady || !this.legacyPlans.length || this.saving) return;
    this.saving = true;
    this.notice = "Importing previous local plans into Firebase...";
    void this.cloud.importPlans(this.legacyPlans).then(() => this.zone.run(() => {
      this.legacyPlans = [];
      this.notice = "Previous local plans imported into Firebase.";
    })).catch(error => this.zone.run(() => {
      this.notice = `Import failed: ${error instanceof Error ? error.message : "Please retry."}`;
    })).finally(() => this.zone.run(() => { this.saving = false; }));
  }
  get runtimeStatus(): string {
    if (!this.runtime.cordova)
      return "Web preview: Cordova runtime is not loaded.";
    if (!this.ready) return "Waiting for Cordova deviceready.";
    return this.device
      ? "Device plugin returned runtime information."
      : "Cordova ready; Device plugin is unavailable.";
  }
  get nativeLocation(): boolean {
    return !!this.device?.platform && this.device.platform !== "browser";
  }
  key(place: { latitude: number; longitude: number }): string {
    return `${place.latitude},${place.longitude}`;
  }
  get currentWeather(): Weather | undefined {
    return weatherAt(
      this.forecasts[this.key(this.place)],
      localDate(this.clock),
    );
  }
  get shownPlans(): Plan[] {
    return this.plans
      .filter((plan) => plan.status === this.filter)
      .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));
  }
  get upcoming(): Plan[] {
    return this.plans
      .filter(
        (plan) =>
          plan.status === "scheduled" &&
          new Date(plan.plannedDate) >= this.clock,
      )
      .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate))
      .slice(0, 2);
  }
  weather(plan: Plan): Weather | undefined {
    return weatherAt(this.forecasts[this.key(plan)], plan.plannedDate);
  }
  result(plan: Plan): string {
    return recommendation(plan, this.weather(plan));
  }
  tone(plan: Plan): string {
    return (
      {
        "Good to Go": "good",
        "Use Caution": "caution",
        Reconsider: "poor",
        Unavailable: "neutral",
      } as Record<string, string>
    )[this.result(plan)];
  }
  open(plan: Plan): void {
    this.selected = plan;
    this.view = "details";
    this.notice = "";
  }
  edit(plan?: Plan): void {
    this.draft = plan ? { ...plan } : { ...newPlan(), ...this.place };
    this.formError = "";
    this.view = "form";
    this.notice = "";
  }
  navigate(view: "home" | "plans"): void {
    this.view = view;
    this.notice = "";
  }
  save(): void {
    if (!this.cloudReady) { this.formError = "Connect to Firebase before saving a plan."; return; }
    this.formError = validatePlan(this.draft);
    if (this.formError) return;
    if (
      this.draft.status === "scheduled" &&
      new Date(this.draft.plannedDate).getTime() <= Date.now()
    ) {
      this.formError = "Choose a future time for a scheduled plan.";
      return;
    }
    const plan = {
      ...this.draft,
      id: this.draft.id || crypto.randomUUID(),
      activityName: this.draft.activityName.trim(),
      locationName: this.draft.locationName.trim(),
    };
    const next = this.plans.some((item) => item.id === plan.id)
      ? this.plans.map((item) => (item.id === plan.id ? plan : item))
      : [...this.plans, plan];
    this.persist(plan, next);
    this.filter = plan.status;
    this.view = "plans";
    this.notice = "Plan saved on this device. Syncing with Firebase...";
    void this.refresh();
  }
  complete(): void {
    if (!this.selected || !this.cloudReady) return;
    const updated: Plan = { ...this.selected, status: "completed" };
    this.persist(updated, this.plans.map((plan) => (plan.id === updated.id ? updated : plan)));
    this.selected = updated;
    this.notice = "Plan marked complete. Syncing with Firebase...";
  }
  private persist(plan: Plan, plans: Plan[]): void {
    const previous = this.plans;
    this.plans = plans;
    this.pendingWrites = true;
    this.updateStorageNotice();
    void this.cloud.save(plan).then(() => this.zone.run(() => {
      this.notice = "Plan saved in Firebase.";
    })).catch(error => this.zone.run(() => {
      // The SDK also rolls back rejected writes in its snapshot listener.
      this.plans = previous;
      this.selected = previous.find(item => item.id === plan.id);
      this.notice = `Plan was not saved in Firebase: ${error instanceof Error ? error.message : "Please retry."}`;
      this.pendingWrites = false;
      this.updateStorageNotice();
    }));
  }
  async refresh(): Promise<void> {
    if (this.loading) {
      this.refreshQueued = true;
      return;
    }
    this.loading = true;
    const places = [this.place, ...this.plans];
    await Promise.all(
      [
        ...new Map(places.map((place) => [this.key(place), place])).values(),
      ].map(async (place) => {
        const key = this.key(place);
        const params = new URLSearchParams({
          latitude: String(place.latitude),
          longitude: String(place.longitude),
          hourly: "temperature_2m,precipitation_probability,wind_speed_10m",
          temperature_unit: "fahrenheit",
          wind_speed_unit: "mph",
          timeformat: "unixtime",
          timezone: "auto",
          forecast_days: "7",
        });
        try {
          const response = await fetch(
            `https://api.open-meteo.com/v1/forecast?${params}`,
            { signal: AbortSignal.timeout(15000) },
          );
          if (!response.ok) throw new Error("Forecast request failed");
          const data = await response.json();
          if (!Array.isArray(data.hourly?.time))
            throw new Error("Missing forecast");
          this.forecasts[key] = {
            hours: data.hourly.time,
            temperatures: data.hourly.temperature_2m ?? [],
            rain: data.hourly.precipitation_probability ?? [],
            wind: data.hourly.wind_speed_10m ?? [],
            fetched: new Date().toLocaleTimeString(),
          };
          delete this.failures[key];
        } catch {
          delete this.forecasts[key];
          this.failures[key] =
            "Forecast unavailable. Check your connection and try Refresh.";
        }
      }),
    );
    this.loading = false;
    if (this.refreshQueued) {
      this.refreshQueued = false;
      await this.refresh();
    }
  }
  useLocation(): void {
    if (!this.ready) {
      this.locationStatus =
        "Open the Cordova build and wait for deviceready to use location.";
      return;
    }
    if (!navigator.geolocation) {
      this.locationStatus = "Location is not supported in this runtime.";
      return;
    }
    const target = this.view;
    this.locating = true;
    this.locationStatus = this.nativeLocation
      ? "Requesting device location through Cordova..."
      : "Requesting browser location (not a native GPS test)...";
    navigator.geolocation.getCurrentPosition(
      (position) =>
        this.zone.run(() => {
          const place = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            locationName: this.nativeLocation
              ? "My device location"
              : "My browser location",
          };
          if (target === "form") Object.assign(this.draft, place);
          else this.place = place;
          this.locationStatus = `${this.nativeLocation ? "Device" : "Browser"} location acquired. Accuracy: about ${Math.round(position.coords.accuracy)} meters.`;
          this.locating = false;
          if (target !== "form") void this.refresh();
        }),
      (error) =>
        this.zone.run(() => {
          this.locationStatus =
            error.code === 1
              ? "Location permission denied. The existing coordinates were kept."
              : "Location unavailable or timed out. The existing coordinates were kept.";
          this.locating = false;
        }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }
}
