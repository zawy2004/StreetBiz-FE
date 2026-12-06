/**
 * Goong JS 1.0.9 (a mapbox-gl v1 fork) crashes the page with "Cannot read properties of null
 * (reading 'point')" when a street-name label that follows a road is drawn on a steeply tilted
 * map: the 3D slot preview, after some rotating and tilting. To lay out the label it places the
 * first and last letters, then assumes the middle ones fit ("we're sure that the rest of the
 * glyphs can be placed") and pushes them unchecked; near the camera plane one comes back null
 * and the next draw reads `.point` from it. MapLibre fixed the same loop by giving up on that
 * label for the frame instead ("try placing the rest", then `return {notEnoughRoom: true}`);
 * this applies that fix to Goong's bundle. Goong has no release with it.
 *
 * Applied both to the dev pre-bundle and to the production build. If an upgraded Goong no longer
 * has the loop, the build stops here rather than ship the crash again unnoticed.
 */
export const GOONG_BUNDLE = /@goongmaps[/\\]goong-js[/\\]dist[/\\]goong-js\.js(\?.*)?$/;
export const GOONG_MIDDLE_GLYPHS =
  /for\(var (\w+)=(\w+)\.glyphStartIndex\+1;\1<(\w+)-1;\1\+\+\)(\w+)\.push\((\w+\([^;]*?getoffsetX\(\1\)[^;]*?)\);/;

export function patchGoongLineLabels() {
  return {
    name: 'streetbiz:patch-goong-line-labels',
    transform(code: string, id: string) {
      if (!GOONG_BUNDLE.test(id)) return null;
      if (code.includes('__sbGlyph')) return null;
      const match = GOONG_MIDDLE_GLYPHS.exec(code);
      if (!match) {
        throw new Error(
          '[streetbiz] Goong JS changed: the line-label glyph loop to patch was not found. ' +
            'Check whether the new version still crashes on tilted 3D maps, then update or drop this patch.',
        );
      }
      const [loop, i, symbol, end, placed, call] = match;
      const fixed =
        `for(var ${i}=${symbol}.glyphStartIndex+1;${i}<${end}-1;${i}++)` +
        `{var __sbGlyph=${call};if(!__sbGlyph)return{notEnoughRoom:!0};${placed}.push(__sbGlyph)}`;
      return { code: code.replace(loop, fixed), map: null };
    },
  };
}
