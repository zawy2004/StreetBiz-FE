// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

import { GOONG_BUNDLE, patchGoongLineLabels } from '../../build/patch-goong-line-labels';

const bundlePath = path.resolve('node_modules/@goongmaps/goong-js/dist/goong-js.js');
const original = fs.readFileSync(bundlePath, 'utf8');
const plugin = patchGoongLineLabels();
const bailOuts = (code: string) => (code.match(/notEnoughRoom:!0/g) ?? []).length;

describe('Goong line-label patch (3D preview crash "reading \'point\'")', () => {
  it('fixes the installed Goong bundle: a middle letter that cannot be placed drops the label', () => {
    const result = plugin.transform(original, bundlePath);
    expect(result).not.toBeNull();
    const code = result!.code;

    // One more "not enough room" exit than Goong ships: the unchecked loop now checks.
    expect(bailOuts(code)).toBe(bailOuts(original) + 1);
    expect(code).toMatch(
      /\{var __sbGlyph=\w+\(\w+\*\w+\.getoffsetX\(\w+\)[^;]*\);if\(!__sbGlyph\)return\{notEnoughRoom:!0\};\w+\.push\(__sbGlyph\)\}/,
    );
    // The unchecked push is gone, and the bundle is still valid JavaScript.
    expect(code).not.toMatch(/\+\+\)\w+\.push\(\w+\(\w+\*\w+\.getoffsetX/);
    expect(() => new vm.Script(code)).not.toThrow();
  });

  it('only touches the Goong bundle, on Windows and POSIX paths, and only once', () => {
    expect(
      GOONG_BUNDLE.test('D:\\app\\node_modules\\@goongmaps\\goong-js\\dist\\goong-js.js'),
    ).toBe(true);
    expect(GOONG_BUNDLE.test('/app/node_modules/@goongmaps/goong-js/dist/goong-js.js?v=1a2b')).toBe(
      true,
    );
    expect(GOONG_BUNDLE.test('/app/node_modules/@goongmaps/goong-js/dist/goong-js-csp.js')).toBe(
      false,
    );
    expect(plugin.transform(original, '/app/src/main.tsx')).toBeNull();

    const once = plugin.transform(original, bundlePath)!.code;
    expect(plugin.transform(once, bundlePath)).toBeNull();
  });

  it('stops the build if an upgraded Goong no longer has the loop, instead of shipping the crash', () => {
    expect(() => plugin.transform('console.log("goong v2")', bundlePath)).toThrow(
      /Goong JS changed/,
    );
  });
});
