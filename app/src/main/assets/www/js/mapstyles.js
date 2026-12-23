// Amtliche Karten, die nur in ihrem Gebiet Bilder haben (Deutschland, NRW): außerhalb liegt automatisch eine andere Karte darunter.

// Rechtecke [Süd, West, Nord, Ost], die sicher ganz im Gebiet liegen: dort lädt die Karte darunter keine Kacheln
export const DE_IN = [[47.81, 8.51, 54.32, 12.08], [50.83, 12.08, 54.35, 14.05], [49.19, 7.23, 53.92, 8.32], [49.45, 6.53, 51.86, 7.23], [47.75, 12.08, 49.39, 12.73], [47.78, 8.32, 52.63, 8.51], [54.32, 8.16, 54.79, 9.99], [51.06, 14.05, 52.62, 14.52]];
export const NRW_IN = [[50.93, 6.22, 51.85, 8.45], [51.85, 6.82, 52.05, 9.20], [50.63, 6.15, 50.93, 7.35], [51.51, 8.45, 51.85, 9.31], [52.05, 8.48, 52.40, 8.99], [52.05, 6.98, 52.24, 7.91], [50.37, 6.36, 50.63, 6.77], [52.24, 7.48, 52.37, 7.94]];
const within = (b, rects) => rects.some((r) => b.getSouth() >= r[0] && b.getWest() >= r[1] && b.getNorth() <= r[2] && b.getEast() <= r[3]);

/** Karte darunter: überspringt Kacheln, die ganz von der amtlichen Karte verdeckt sind (erst ab deren kleinster Zoomstufe) */
export function underLayer(L, url, opts, rects, from = 0) {
  const T = L.TileLayer.extend({
    _isValidTile(c) { return L.TileLayer.prototype._isValidTile.call(this, c) && !(c.z >= from && within(this._tileCoordsToBounds(c), rects)); },
  });
  return new T(url, opts);
}

/** Luftbilder NRW: im Land als JPEG (klein); an der Grenze als PNG, weil JPEG dort schwarze Flächen hätte */
export function nrwPhoto(L, opts) {
  const T = L.TileLayer.WMS.extend({
    getTileUrl(c) {
      const jpg = within(this._tileCoordsToBounds(c), NRW_IN);
      this.wmsParams.format = jpg ? 'image/jpeg' : 'image/png';
      return L.TileLayer.WMS.prototype.getTileUrl.call(this, c);
    },
  });
  return new T('https://www.wms.nrw.de/geobasis/wms_nw_dop', { layers: 'nw_dop_rgb', styles: '', format: 'image/jpeg', transparent: true, version: '1.3.0', tileSize: 512, detectRetina: true, ...opts });
}
/** Gestern (Weltzeit): das Bild von heute ist tagsüber noch lückenhaft */
export const nasaDay = (now = Date.now()) => new Date(now - 86400000).toISOString().slice(0, 10);
export const nasaUrl = () => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_CorrectedReflectance_TrueColor/default/${nasaDay()}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`;
