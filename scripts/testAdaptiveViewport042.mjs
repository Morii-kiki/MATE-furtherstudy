import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import ts from 'typescript'

const source = fs.readFileSync(new URL('../src/utils/adaptiveViewport.ts', import.meta.url), 'utf8')
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const { resolveAdaptiveViewport: resolve } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`)
test('ordinary phone and expanded fold reflow at content width, no device-name assumptions', () => {
  assert.deepEqual(resolve(390, 844), { left: 0, top: 0, width: 390, height: 844, compact: true, segmented: false })
  assert.equal(resolve(840, 900).compact, true)
  assert.equal(resolve(1024, 768).compact, false)
})
test('short landscape uses compact navigation while a full desktop keeps its sidebar', () => {
  assert.equal(resolve(1200, 420).compact, true)
  assert.equal(resolve(1440, 900).compact, false)
})
test('unit-scale keyboard and address bar track visible height and bounded top offset', () => {
  assert.deepEqual(resolve(390, 844, { height: 350, offsetTop: 20, scale: 1 }), { left: 0, top: 20, width: 390, height: 350, compact: true, segmented: false })
  assert.equal(resolve(390, 844, { height: 350, offsetTop: 900, scale: 1 }).top, 494)
})
test('pinch zoom does not reflow the layout to the smaller visual viewport', () => {
  assert.deepEqual(resolve(1440, 900, { height: 450, offsetTop: 100, scale: 2 }), resolve(1440, 900))
})
test('seamless two-segment fold uses the complete available surface', () => {
  const segments = [{ left: 0, top: 0, width: 420, height: 900 }, { left: 420, top: 0, width: 420, height: 900 }]
  assert.deepEqual(resolve(840, 900, null, segments), resolve(840, 900))
})
test('physical horizontal gap selects a usable segment without placing controls across hinge', () => {
  const segments = [{ left: 0, top: 0, width: 408, height: 900 }, { left: 432, top: 0, width: 408, height: 900 }]
  assert.deepEqual(resolve(840, 900, null, segments), { left: 0, top: 0, width: 408, height: 900, compact: true, segmented: true })
  const right = resolve(1000, 900, null, [{ ...segments[0], width: 350 }, { left: 374, top: 0, width: 626, height: 900 }])
  assert.equal(right.left, 374); assert.equal(right.width, 626)
})
test('vertical hinge and open keyboard retain the unobstructed intersection', () => {
  const segments = [{ left: 0, top: 0, width: 840, height: 400 }, { left: 0, top: 424, width: 840, height: 476 }]
  assert.equal(resolve(840, 900, null, segments).top, 424)
  const keyboard = resolve(840, 900, { height: 100, scale: 1 }, segments)
  assert.equal(keyboard.top, 0); assert.equal(keyboard.height, 100); assert.equal(keyboard.segmented, true)
})
test('missing, malformed or offscreen experimental segments safely fall back', () => {
  assert.deepEqual(resolve(840, 900, null, [{ left: -24, top: 0, width: 408, height: 900 }]), resolve(840, 900))
  assert.equal(resolve(NaN, Infinity).width, 320)
  assert.equal(resolve(NaN, Infinity).height, 640)
})
