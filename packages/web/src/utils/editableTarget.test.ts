import { describe, expect, it } from 'vitest';
import { isEditableTarget } from './editableTarget';

function el(html: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = html;
  return host.firstElementChild as HTMLElement;
}

describe('isEditableTarget', () => {
  it('is true for a textarea and the text inputs', () => {
    expect(isEditableTarget(el('<textarea></textarea>'))).toBe(true);
    for (const type of ['text', 'search', 'url', 'email', 'password', 'number']) {
      expect(isEditableTarget(el(`<input type="${type}">`)), type).toBe(true);
    }
    // An input without a type attribute is a text input.
    expect(isEditableTarget(el('<input>'))).toBe(true);
  });

  it('is true for an element inside a contenteditable region', () => {
    const region = el('<div contenteditable="true"><span>hi</span></div>');
    document.body.append(region);
    try {
      // jsdom does not compute isContentEditable; the attribute is what the browser reads.
      Object.defineProperty(region, 'isContentEditable', { value: true });
      expect(isEditableTarget(region.querySelector('span'))).toBe(true);
    } finally {
      region.remove();
    }
  });

  it('is false for inputs that hold no text, and for disabled fields', () => {
    for (const type of ['range', 'checkbox', 'radio', 'button', 'file', 'color']) {
      expect(isEditableTarget(el(`<input type="${type}">`)), type).toBe(false);
    }
    expect(isEditableTarget(el('<textarea disabled></textarea>'))).toBe(false);
    expect(isEditableTarget(el('<input type="text" disabled>'))).toBe(false);
  });

  it('is false for ordinary content and for non-elements', () => {
    expect(isEditableTarget(el('<p>text</p>'))).toBe(false);
    expect(isEditableTarget(el('<img src="/a.png">'))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget(document.createTextNode('x'))).toBe(false);
  });
});
