import type { ChoiceOption } from '../api/types';
import { haversineKm, type Point } from './geo';

export type RankedChoice = ChoiceOption & { distance_km: number };

export type ChoiceRanking = {
  measured: RankedChoice[];
  unmeasured: RankedChoice[];
  nearby: number;
  radius_miles: number;
  radius_km: number;
};

/** The published rule: both measures, then 18-week share, DM01 share, distance. */
export function rankChoices(
  options: ChoiceOption[],
  origin: Point,
  radiusMiles: number,
): ChoiceRanking {
  const radiusKm = radiusMiles * 1.609344;
  const nearby: RankedChoice[] = [];
  for (const option of options) {
    if (option.lat === null || option.lon === null) continue;
    const distance = haversineKm(origin, option);
    if (distance <= radiusKm) nearby.push({ ...option, distance_km: distance });
  }

  const nearestNhs = new Map<string, RankedChoice>();
  const independent: RankedChoice[] = [];
  for (const option of nearby) {
    if (option.sector === 'nhs') {
      const found = nearestNhs.get(option.provider_code);
      if (!found || option.distance_km < found.distance_km) {
        nearestNhs.set(option.provider_code, option);
      }
    } else {
      independent.push(option);
    }
  }

  const all = [...nearestNhs.values(), ...independent];
  const measured = all
    .filter(
      (option) =>
        option.rankable !== false &&
        option.rtt_18_weeks !== null &&
        option.diagnostics_6_weeks !== null,
    )
    .sort(
      (left, right) =>
        (right.rtt_18_weeks as number) - (left.rtt_18_weeks as number) ||
        (left.diagnostics_6_weeks as number) - (right.diagnostics_6_weeks as number) ||
        left.distance_km - right.distance_km,
    );
  const unmeasured = all
    .filter(
      (option) =>
        option.rankable === false ||
        option.rtt_18_weeks === null ||
        option.diagnostics_6_weeks === null,
    )
    .sort((left, right) => left.distance_km - right.distance_km);

  return {
    measured,
    unmeasured,
    nearby: nearby.length,
    radius_miles: radiusMiles,
    radius_km: Math.round(radiusKm * 10) / 10,
  };
}

/** Weeks fewer than the nearest NHS option, only from published medians. */
export function weeksSaved(
  independent: ChoiceOption,
  nearestNhs: RankedChoice | null,
): number | null {
  if (!nearestNhs) return null;
  if (independent.median_wait_weeks === null || nearestNhs.median_wait_weeks === null) {
    return null;
  }
  return Math.round((nearestNhs.median_wait_weeks - independent.median_wait_weeks) * 10) / 10;
}
