/* Tiles do Leaflet (Esri gray canvas) — tema escuro/claro, uma só definição. */
import { isLight } from "../theme.js";

export const MAP_ATTRIBUTION = "© OpenStreetMap contributors · Esri, HERE, Garmin";

export function mapTiles(light = isLight()) {
  const base = light ? "World_Light_Gray_Base" : "World_Dark_Gray_Base";
  // os labels acompanham o fundo (sobre o mapa claro, labels escuros)
  const reference = light ? "World_Light_Gray_Reference" : "World_Dark_Gray_Reference";
  return {
    base: `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${base}/MapServer/tile/{z}/{y}/{x}`,
    reference: `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${reference}/MapServer/tile/{z}/{y}/{x}`,
  };
}
