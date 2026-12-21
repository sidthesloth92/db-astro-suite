import { isTextEntryTarget } from './text-entry-target.util';

describe('text-entry-target.util', () => {
  describe('isTextEntryTarget', () => {
    let host: HTMLElement;

    beforeEach(() => {
      host = document.createElement('div');
      document.body.appendChild(host);
    });

    afterEach(() => {
      host.remove();
    });

    /** Builds an attached input of the given type. */
    function input(type: string | null): HTMLInputElement {
      const element = document.createElement('input');
      if (type !== null) {
        element.type = type;
      }
      host.appendChild(element);
      return element;
    }

    it('should treat a text area as a place to type', () => {
      const area = document.createElement('textarea');
      host.appendChild(area);
      expect(isTextEntryTarget(area)).toBeTrue();
    });

    it('should treat text-like inputs as places to type', () => {
      for (const type of [null, 'text', 'search', 'email', 'number', 'password', 'url']) {
        expect(isTextEntryTarget(input(type))).withContext(String(type)).toBeTrue();
      }
    });

    it('should not treat sliders, boxes and buttons as places to type', () => {
      for (const type of ['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file']) {
        expect(isTextEntryTarget(input(type))).withContext(type).toBeFalse();
      }
    });

    it('should treat editable content and anything inside it as a place to type', () => {
      const editable = document.createElement('div');
      editable.contentEditable = 'true';
      const inner = document.createElement('span');
      editable.appendChild(inner);
      host.appendChild(editable);

      expect(isTextEntryTarget(editable)).toBeTrue();
      expect(isTextEntryTarget(inner)).toBeTrue();
    });

    it('should not treat ordinary elements as places to type', () => {
      const button = document.createElement('button');
      host.appendChild(button);
      expect(isTextEntryTarget(button)).toBeFalse();
      expect(isTextEntryTarget(host)).toBeFalse();
    });

    it('should not treat the window, the document or a missing target as places to type', () => {
      expect(isTextEntryTarget(window)).toBeFalse();
      expect(isTextEntryTarget(document)).toBeFalse();
      expect(isTextEntryTarget(null)).toBeFalse();
    });
  });
});
