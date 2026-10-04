export interface Plan {
  id: string;
  activityName: string;
  locationName: string;
  plannedDate: string;
  latitude: number;
  longitude: number;
  maxRainChance: number;
  minTemperature: number;
  status: "scheduled" | "completed";
}
export interface Weather {
  temperature: number;
  rain: number;
  wind: number;
}
export interface Forecast {
  hours: number[];
  temperatures: (number | null)[];
  rain: (number | null)[];
  wind: (number | null)[];
  fetched: string;
}
export const STORAGE_KEY = "weather-window-plans-v1";
export const LINCOLN = {
  locationName: "Lincoln, Nebraska (public sample)",
  latitude: 40.8136,
  longitude: -96.7026,
};
export function localDate(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function newPlan(day = 1): Plan {
  const date = new Date();
  date.setDate(date.getDate() + day);
  date.setHours(16, 0, 0, 0);
  return {
    id: "",
    activityName: "",
    ...LINCOLN,
    plannedDate: localDate(date),
    maxRainChance: 40,
    minTemperature: 60,
    status: "scheduled",
  };
}
export function samplePlans(): Plan[] {
  return [
    "Morning Walk",
    "Soccer Practice",
    "Garden Work",
    "Weekend Hike",
    "Family Cookout",
  ].map((name, index) => {
    const plan = newPlan(index + 1);
    const date = new Date(plan.plannedDate);
    date.setHours([7, 17, 16, 9, 18][index], index === 1 ? 30 : 0);
    return {
      ...plan,
      id: `sample-${index + 1}`,
      activityName: name,
      plannedDate: localDate(date),
    };
  });
}
export function validatePlan(plan: Plan): string {
  if (
    typeof plan.activityName !== "string" ||
    typeof plan.locationName !== "string" ||
    !plan.activityName.trim() ||
    !plan.locationName.trim()
  )
    return "Enter an activity and a location name.";
  if (plan.activityName.trim().length > 80 || plan.locationName.trim().length > 100)
    return "Use at most 80 characters for the activity and 100 for the location.";
  if (
    typeof plan.plannedDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(plan.plannedDate) ||
    !Number.isFinite(new Date(plan.plannedDate).getTime()) ||
    localDate(new Date(plan.plannedDate)) !== plan.plannedDate
  )
    return "Choose a valid date and time.";
  if (
    !Number.isFinite(plan.latitude) ||
    plan.latitude < -90 ||
    plan.latitude > 90
  )
    return "Latitude must be between -90 and 90.";
  if (
    !Number.isFinite(plan.longitude) ||
    plan.longitude < -180 ||
    plan.longitude > 180
  )
    return "Longitude must be between -180 and 180.";
  if (
    !Number.isFinite(plan.maxRainChance) ||
    plan.maxRainChance < 0 ||
    plan.maxRainChance > 100
  )
    return "Rain limit must be between 0 and 100 percent.";
  if (
    !Number.isFinite(plan.minTemperature) ||
    plan.minTemperature < -100 ||
    plan.minTemperature > 150
  )
    return "Minimum temperature must be between -100 and 150°F.";
  if (!["scheduled", "completed"].includes(plan.status))
    return "Choose a valid plan status.";
  return "";
}
export function weatherAt(
  forecast: Forecast | undefined,
  date: string,
): Weather | undefined {
  const seconds = new Date(date).getTime() / 1000;
  const i =
    forecast?.hours.findIndex(
      (hour) => hour <= seconds && seconds < hour + 3600,
    ) ?? -1;
  if (!forecast || i < 0) return undefined;
  const values = [forecast.temperatures[i], forecast.rain[i], forecast.wind[i]];
  if (
    !values.every(
      (value) => typeof value === "number" && Number.isFinite(value),
    )
  )
    return undefined;
  return {
    temperature: values[0] as number,
    rain: values[1] as number,
    wind: values[2] as number,
  };
}
export function recommendation(
  plan: Plan,
  weather: Weather | undefined,
): string {
  if (!weather) return "Unavailable";
  if (
    weather.rain > plan.maxRainChance ||
    weather.temperature < plan.minTemperature
  )
    return "Reconsider";
  if (
    weather.rain >= plan.maxRainChance - 10 ||
    weather.temperature <= plan.minTemperature + 5
  )
    return "Use Caution";
  return "Good to Go";
}
export function readPlans(
  storage: Pick<Storage, "getItem">,
): Plan[] | undefined {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return undefined;
  const plans: unknown = JSON.parse(raw);
  if (
    !Array.isArray(plans) ||
    !plans.every(
      (plan) => plan && typeof plan.id === "string" && !validatePlan(plan),
    )
  ) {
    throw new Error("Saved plans could not be read.");
  }
  return plans;
}
export function writePlans(
  storage: Pick<Storage, "setItem">,
  plans: Plan[],
): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(plans));
}
