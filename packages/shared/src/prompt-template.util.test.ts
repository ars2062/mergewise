import { describe, expect, it } from 'vitest';

import {
  findUnknownVariables,
  renderTemplate,
} from './prompt-template.util.js';

describe('renderTemplate', () => {
  it('fills variables, with or without spaces, and leaves unknown ones empty', () => {
    expect(
      renderTemplate('Review "{{mr.title}}" in {{ language }}{{nope}}.', {
        'mr.title': 'Add login',
        language: 'English',
      }),
    ).toBe('Review "Add login" in English.');
  });

  it('renders numbers', () => {
    expect(renderTemplate('max {{maxComments}}', { maxComments: 15 })).toBe(
      'max 15',
    );
  });

  it('keeps the if branch for non-empty values and the else branch otherwise', () => {
    const template =
      '{{#if conventions}}Rules:\n{{conventions}}{{else}}No rules.{{/if}}';
    expect(renderTemplate(template, { conventions: 'use pnpm' })).toBe(
      'Rules:\nuse pnpm',
    );
    expect(renderTemplate(template, { conventions: '' })).toBe('No rules.');
    expect(renderTemplate('{{#if x}}yes{{/if}}!', {})).toBe('!');
  });

  it('does not touch code that only looks similar', () => {
    expect(renderTemplate('const a = { b: {c} };', {})).toBe(
      'const a = { b: {c} };',
    );
  });
});

describe('findUnknownVariables', () => {
  it('lists unknown names from variables and if blocks once each', () => {
    const template =
      '{{mr.title}} {{mr.titel}} {{#if skills}}{{skills}}{{else}}-{{/if}} {{mr.titel}}';
    expect(findUnknownVariables(template, ['mr.title'])).toEqual([
      'mr.titel',
      'skills',
    ]);
  });

  it('accepts a template that only uses known names', () => {
    expect(findUnknownVariables('{{#if a}}{{a}}{{/if}}', ['a'])).toEqual([]);
  });
});
