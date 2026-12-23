import type { ImageAnnotation } from '../models/annotation.models';
import { isUnnamedLyndsAnnotation } from './annotation-lynds.util';

/** A dark nebula known by the given catalogue name; override any field per case. */
function nebula(name: string | undefined, extra: Partial<ImageAnnotation> = {}): ImageAnnotation {
  return {
    id: 'x',
    xPercent: 50,
    yPercent: 50,
    radiusDb: 10,
    label: name ?? 'Nebula',
    name,
    visible: true,
    source: 'local',
    type: 'DNe',
    ...extra,
  };
}

describe('isUnnamedLyndsAnnotation', () => {
  it('should be true for a nebula known only by its dark nebula (LDN) number', () => {
    expect(isUnnamedLyndsAnnotation(nebula('LDN 1360'))).toBeTrue();
  });

  it('should be true for a nebula known only by its bright nebula (LBN) number', () => {
    expect(isUnnamedLyndsAnnotation(nebula('LBN 654', { type: 'HII' }))).toBeTrue();
  });

  it('should read the number in any letter case, with or without a space, blanks around it ignored', () => {
    for (const name of ['ldn 1360', 'Lbn 654', 'LDN1360', 'LBN654', '  LDN 1360  ', 'LDN  12']) {
      expect(isUnnamedLyndsAnnotation(nebula(name))).withContext(JSON.stringify(name)).toBeTrue();
    }
  });

  it('should be false for a Lynds nebula that has a popular name', () => {
    const darkShark = nebula('LDN 1235', { commonName: 'Dark Shark Nebula', label: 'Dark Shark Nebula' });

    expect(isUnnamedLyndsAnnotation(darkShark)).toBeFalse();
  });

  it('should be false for a nebula the catalogue names by an NGC, IC or Sharpless number', () => {
    for (const name of ['NGC 7023', 'IC 5146', 'Sh2-155']) {
      expect(isUnnamedLyndsAnnotation(nebula(name))).withContext(name).toBeFalse();
    }
  });

  it('should be false for such a nebula even when a Lynds number is among its other names', () => {
    const iris = nebula('NGC 7023', { aliases: [{ name: 'NGC 7023' }, { name: 'LBN 487' }] });

    expect(isUnnamedLyndsAnnotation(iris)).toBeFalse();
  });

  it('should go by the catalogue name, never by the label', () => {
    const relabelled = nebula('LDN 1360', { label: 'My dark patch' });
    const lyndsLabel = nebula('NGC 7023', { label: 'LBN 487' });

    expect(isUnnamedLyndsAnnotation(relabelled)).toBeTrue();
    expect(isUnnamedLyndsAnnotation(lyndsLabel)).toBeFalse();
  });

  it('should treat an empty popular name as none', () => {
    expect(isUnnamedLyndsAnnotation(nebula('LDN 1360', { commonName: '' }))).toBeTrue();
  });

  it('should be false for a name that is not a Lynds number', () => {
    for (const name of ['LDN', 'LBN', 'LDN A', 'LBNX 12', 'LN 12', 'Barnard 33', '[L62] LDN 12', 'XLDN 12']) {
      expect(isUnnamedLyndsAnnotation(nebula(name))).withContext(name).toBeFalse();
    }
  });

  it('should be false for an object without a catalogue name', () => {
    expect(isUnnamedLyndsAnnotation(nebula(undefined))).toBeFalse();
    expect(isUnnamedLyndsAnnotation(nebula(''))).toBeFalse();
    expect(isUnnamedLyndsAnnotation(nebula(undefined, { label: 'LDN 1360' }))).toBeFalse();
  });
});
