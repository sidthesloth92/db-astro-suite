import { NON_TEXT_INPUT_TYPES } from '../constants/text-entry.constants';

/**
 * True when an event came from somewhere the user types text: a text field,
 * a text area, or editable content. Global shortcuts and paste handling stand
 * aside there, so typing a name never triggers a studio action.
 * @param target The event's target.
 */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) {
    return true;
  }
  if (target instanceof HTMLInputElement) {
    return !NON_TEXT_INPUT_TYPES.includes(target.type);
  }
  return target instanceof HTMLElement && target.isContentEditable;
}
