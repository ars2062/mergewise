import { describe, expect, it } from 'vitest';

import {
  autofillBlock,
  fillDescription,
  fillTitle,
  refreshDescription,
} from './autofill.util.js';

describe('fillTitle', () => {
  it('replaces a marker-only title and keeps the Draft: prefix', () => {
    expect(
      fillTitle('Draft: ai-auto-subject', 'ai-auto-subject', 'feat: add login'),
    ).toBe('Draft: feat: add login');
    expect(fillTitle('ai-auto-subject', 'ai-auto-subject', 'fix: retry')).toBe(
      'fix: retry',
    );
  });

  it('replaces only the marker inside other text', () => {
    expect(
      fillTitle('PAY-12 ai-auto-subject', 'ai-auto-subject', 'feat: refunds'),
    ).toBe('PAY-12 feat: refunds');
  });

  it('cleans what the model wrote', () => {
    expect(
      fillTitle(
        'Draft: ai-auto-subject',
        'ai-auto-subject',
        '  Draft: feat: add login.\nmore',
      ),
    ).toBe('Draft: feat: add login');
  });
});

describe('fillDescription', () => {
  it('replaces the marker with a marked block and keeps the rest', () => {
    const result = fillDescription(
      'Closes #4.\n\nai-auto-description\n\nScreenshots below.',
      'ai-auto-description',
      'Adds login.',
      'abcdef1234',
    );
    expect(result).toBe(
      `Closes #4.\n\n${autofillBlock('Adds login.', 'abcdef1234')}\n\nScreenshots below.`,
    );
    expect(result).toMatch(
      /<!-- ai-autofill:v1 sha=abcdef12 hash=[0-9a-f]{12} -->/,
    );
  });
});

describe('refreshDescription', () => {
  const block = autofillBlock('Old text.', 'aaaaaaaa');

  it('replaces an untouched block', () => {
    expect(
      refreshDescription(`Intro.\n\n${block}`, 'New text.', 'bbbbbbbb'),
    ).toEqual({
      description: `Intro.\n\n${autofillBlock('New text.', 'bbbbbbbb')}`,
    });
  });

  it('refuses to overwrite a block someone edited', () => {
    const edited = block.replace('Old text.', 'Old text, fixed by hand.');
    expect(refreshDescription(edited, 'New text.', 'bbbbbbbb')).toEqual({
      isEditedByHand: true,
    });
  });

  it('appends a block when there is none', () => {
    expect(refreshDescription('Intro.', 'New.', 'cccccccc')).toEqual({
      description: `Intro.\n\n${autofillBlock('New.', 'cccccccc')}`,
    });
    expect(refreshDescription('', 'New.', 'cccccccc')).toEqual({
      description: autofillBlock('New.', 'cccccccc'),
    });
  });
});
