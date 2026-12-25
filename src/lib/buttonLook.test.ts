import { describe, expect, it } from 'vitest';
import { buttonLook, DEFAULT_BUTTON_COLOR, isButtonEffect, isButtonStyle, normalizeHex } from './buttonLook';

describe('own button look (Story Flow)', () => {
  it('no style, or a style this build does not know, leaves the scene design in charge', () => {
    expect(buttonLook(undefined, '#ff0000')).toBeNull();
    expect(buttonLook('neon', '#ff0000')).toBeNull();
    expect(isButtonStyle('neon')).toBe(false);
    expect(isButtonEffect('confetti')).toBe(false);
  });

  it('solid fills with the colour and picks a readable text colour', () => {
    expect(buttonLook('solid', '#2563EB')).toMatchObject({ background: '#2563EB', text: '#FFFFFF' });
    expect(buttonLook('solid', '#F5F5F5')!.text).toBe('#0B0B0F');
  });

  it('outline keeps a dark surface; glass is translucent and blurred', () => {
    expect(buttonLook('outline', '#DB2777')).toMatchObject({ border: '1.5px solid #DB2777', text: '#FFFFFF' });
    const glass = buttonLook('glass', '#16A34A')!;
    expect(glass.backdropFilter).toContain('blur');
    expect(glass.background).toContain('rgba(22, 163, 74');
  });

  it('a missing or malformed colour falls back to the default blue', () => {
    expect(buttonLook('solid', 'blue')!.background).toBe(DEFAULT_BUTTON_COLOR);
    expect(buttonLook('solid', undefined)!.background).toBe(DEFAULT_BUTTON_COLOR);
  });

  it('borders scale with the frame', () => {
    expect(buttonLook('outline', '#2563EB', 2)!.border).toBe('3px solid #2563EB');
  });

  it('hex input is normalised', () => {
    expect(normalizeHex('2563eb')).toBe('#2563EB');
    expect(normalizeHex('#f0a')).toBe('#FF00AA');
    expect(normalizeHex('blue')).toBeNull();
  });
});
