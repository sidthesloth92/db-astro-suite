import { normalizeHexColor } from './hex-color.util';

describe('normalizeHexColor', () => {
  it('should pass a six-digit hex colour through in lower case', () => {
    expect(normalizeHexColor('#00f3ff')).toBe('#00f3ff');
    expect(normalizeHexColor('#00F3FF')).toBe('#00f3ff');
  });

  it('should strip the whitespace a browser leaves around a custom property', () => {
    expect(normalizeHexColor(' #00f3ff')).toBe('#00f3ff');
    expect(normalizeHexColor('\n  #00f3ff \t')).toBe('#00f3ff');
  });

  it('should expand three-digit shorthand', () => {
    expect(normalizeHexColor('#0fa')).toBe('#00ffaa');
  });

  it('should drop the alpha of an eight-digit hex colour', () => {
    expect(normalizeHexColor('#00f3ff80')).toBe('#00f3ff');
  });

  it('should convert rgb() with comma separators', () => {
    expect(normalizeHexColor('rgb(0, 243, 255)')).toBe('#00f3ff');
  });

  it('should convert rgb() with space separators', () => {
    expect(normalizeHexColor('rgb(0 243 255)')).toBe('#00f3ff');
  });

  it('should convert rgba() and drop its alpha', () => {
    expect(normalizeHexColor('rgba(255, 95, 106, 0.5)')).toBe('#ff5f6a');
    expect(normalizeHexColor('rgb(255 95 106 / 50%)')).toBe('#ff5f6a');
  });

  it('should convert percentage channels', () => {
    expect(normalizeHexColor('rgb(100%, 0%, 50%)')).toBe('#ff0080');
  });

  it('should clamp channels that are out of range', () => {
    expect(normalizeHexColor('rgb(300, 0, 0)')).toBe('#ff0000');
  });

  it('should return null for an empty or missing token', () => {
    expect(normalizeHexColor('')).toBeNull();
    expect(normalizeHexColor('   ')).toBeNull();
  });

  it('should return null for notations it does not understand', () => {
    expect(normalizeHexColor('cyan')).toBeNull();
    expect(normalizeHexColor('hsl(180 100% 50%)')).toBeNull();
    expect(normalizeHexColor('var(--db-color-cyan)')).toBeNull();
    expect(normalizeHexColor('#12345')).toBeNull();
    expect(normalizeHexColor('#gggggg')).toBeNull();
  });
});
