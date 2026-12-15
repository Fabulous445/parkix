import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeGostChars,
  formatGostPlate,
  parseGostPlate,
} from '../src/utils/plateFormatter'

describe('GOST Vehicle License Plate Formatter & Parser', () => {
  describe('normalizeGostChars', () => {
    it('should transliterate Latin homoglyphs to Cyrillic uppercase', () => {
      assert.equal(normalizeGostChars('a b e k m h o p c t y x'), 'А В Е К М Н О Р С Т У Х')
      assert.equal(normalizeGostChars('A B E K M H O P C T Y X'), 'А В Е К М Н О Р С Т У Х')
    })

    it('should keep Cyrillic characters unchanged', () => {
      assert.equal(normalizeGostChars('а в е к м н о р с т у х'), 'А В Е К М Н О Р С Т У Х')
      assert.equal(normalizeGostChars('А В Е К М Н О Р С Т У Х'), 'А В Е К М Н О Р С Т У Х')
    })
  })

  describe('formatGostPlate auto-spacing and strict slot mask', () => {
    it('should format continuous Cyrillic input without manual spaces', () => {
      assert.equal(formatGostPlate('а777мр97'), 'А 777 МР 97')
      assert.equal(formatGostPlate('а777мр197'), 'А 777 МР 197')
    })

    it('should format continuous Latin input with transliteration', () => {
      assert.equal(formatGostPlate('a777mp97'), 'А 777 МР 97')
      assert.equal(formatGostPlate('o123oo777'), 'О 123 ОО 777')
    })

    it('should reject invalid repeated letters where digits are expected (e.g. pppppppppp -> Р)', () => {
      assert.equal(formatGostPlate('pppppppppp'), 'Р')
      assert.equal(formatGostPlate('рррррррррр'), 'Р')
    })

    it('should reject digits before first letter', () => {
      assert.equal(formatGostPlate('777'), '')
      assert.equal(formatGostPlate('1234'), '')
    })

    it('should handle already spaced or mixed spacing correctly', () => {
      assert.equal(formatGostPlate('А 777 МР 97'), 'А 777 МР 97')
      assert.equal(formatGostPlate('А 777 МР97'), 'А 777 МР 97')
      assert.equal(formatGostPlate('  а  777мр 97  '), 'А 777 МР 97')
    })

    it('should format partial keystrokes during progressive typing', () => {
      assert.equal(formatGostPlate('а'), 'А')
      assert.equal(formatGostPlate('а7'), 'А 7')
      assert.equal(formatGostPlate('а77'), 'А 77')
      assert.equal(formatGostPlate('а777'), 'А 777')
      assert.equal(formatGostPlate('а777м'), 'А 777 М')
      assert.equal(formatGostPlate('а777мр'), 'А 777 МР')
      assert.equal(formatGostPlate('а777мр9'), 'А 777 МР 9')
      assert.equal(formatGostPlate('а777мр97'), 'А 777 МР 97')
    })

    it('should reject extra characters beyond region limit', () => {
      assert.equal(formatGostPlate('а777мр197999'), 'А 777 МР 197')
    })

    it('should return empty string for empty or non-alphanumeric input', () => {
      assert.equal(formatGostPlate(''), '')
      assert.equal(formatGostPlate('   '), '')
      assert.equal(formatGostPlate('---'), '')
    })
  })

  describe('parseGostPlate visual badge separation', () => {
    it('should extract main series and region cleanly for standard plates', () => {
      const res = parseGostPlate('А 777 МР 97')
      assert.equal(res.main, 'А 777 МР')
      assert.equal(res.region, '97')
    })

    it('should extract 3-digit region correctly', () => {
      const res = parseGostPlate('О 123 ОО 777')
      assert.equal(res.main, 'О 123 ОО')
      assert.equal(res.region, '777')
    })

    it('should never leak series letters into region box even without spaces', () => {
      const res = parseGostPlate('А 777 МР97')
      assert.equal(res.main, 'А 777 МР')
      assert.equal(res.region, '97')
    })

    it('should parse continuous input correctly', () => {
      const res = parseGostPlate('а777мр97')
      assert.equal(res.main, 'А 777 МР')
      assert.equal(res.region, '97')
    })

    it('should show -- in region box when region has not been typed yet', () => {
      assert.deepEqual(parseGostPlate('А 777 МР'), { main: 'А 777 МР', region: '--' })
      assert.deepEqual(parseGostPlate('А 777'), { main: 'А 777', region: '--' })
      assert.deepEqual(parseGostPlate('А'), { main: 'А', region: '--' })
      assert.deepEqual(parseGostPlate('pppppppppp'), { main: 'Р', region: '--' })
    })

    it('should provide default fallback for empty input', () => {
      assert.deepEqual(parseGostPlate(''), { main: 'А 777 АА', region: '77' })
    })
  })
})
