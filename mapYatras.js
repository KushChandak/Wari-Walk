// Joins the yatra definitions (stops, km) with the data-driven map geometry.
import { PILGRIMAGES, PILGRIMAGE_IDS } from "./pilgrimages";
import { ROUTES } from "./mapRoutes";
import { PANDHARPUR_MAP } from "./mapDataPandharpur";
import { KEDARNATH_MAP } from "./mapDataKedarnath";
import { CHAR_DHAM_MAP } from "./mapDataCharDham";

const MAPS = { pandharpur: PANDHARPUR_MAP, kedarnath: KEDARNATH_MAP, "char-dham": CHAR_DHAM_MAP };

export function buildMapYatra(id) {
  const y = PILGRIMAGES[id];
  const map = MAPS[id];
  const route = ROUTES[id];
  const mapWp = Object.fromEntries(map.waypoints.map((w) => [w.id, w]));
  const waypoints = route.waypoints.map(([wid, realKm], index) => {
    const m = mapWp[wid] || {};
    const stop = y.stops.find((s) => s.key === "stop." + wid) || {};
    return {
      id: wid, ...m, km: Math.round(realKm * route.scale * 10) / 10, realKm, index,
      name: { en: stop.name?.[1] || wid, mr: stop.name?.[0] || wid },
    };
  });
  return { id, map, waypoints, stops: y.stops, endKm: waypoints[waypoints.length - 1].km, realTotalKm: route.realTotalKm, hasSeasons: id === "char-dham", kmPerStep: y.kmPerStep };
}

export const MAP_YATRAS = Object.fromEntries(PILGRIMAGE_IDS.map((id) => [id, buildMapYatra(id)]));
