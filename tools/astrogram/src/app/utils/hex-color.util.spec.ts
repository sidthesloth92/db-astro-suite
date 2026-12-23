import { normalizeHexColor } from './hex-color.util';

describe('normalizeHexColor', () => {
  it('should pass a six-digit hex colour through in lower case', () => {
    expect(normalizeHexColor('#abcdef')).toBe('#abcdef');
    expect(normalizeHexColor('#ABCDEF')).toBe('#abcdef');
  });

  it('should strip the whitespace a browser leaves around a custom property', () => {
    expect(normalizeHexColor(' #123456')).toBe('#123456');
    expect(normalizeHexColor('\n  #123456 \t')).toBe('#123456');
  });

  it('should expand three-digit shorthand', () => {
    expect(normalizeHexColor('#0fa')).toBe('#00ffaa');
  });

  it('should drop the alpha of an eight-digit hex colour', () => {
    expect(normalizeHexColor('#12345680')).toBe('#123456');
  });

  it('should convert rgb() with comma separators', () => {
    expect(normalizeHexColor('rgb(18, 52, 86)')).toBe('#123456');
  });

  it('should convert rgb() with space separators', () => {
    expect(normalizeHexColor('rgb(18 52 86)')).toBe('#123456');
  });

  it('should convert rgba() and drop its alpha', () => {
    expect(normalizeHexColor('rgba(171, 205, 239, 0.5)')).toBe('#abcdef');
    expect(normalizeHexColor('rgb(171 205 239 / 50%)')).toBe('#abcdef');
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
