import { describe, expect, it } from 'vitest';

import { parseRepoPrompt, resolvePromptTemplate } from './prompt-layer.util.js';

describe('resolvePromptTemplate', () => {
  it('uses the default when there are no layers', () => {
    expect(resolvePromptTemplate('DEFAULT', [])).toEqual({
      template: 'DEFAULT',
      sources: ['default'],
    });
  });

  it('appends layers in order, lowest first', () => {
    expect(
      resolvePromptTemplate('DEFAULT', [
        { source: 'global', mode: 'append', body: 'G' },
        { source: 'project', mode: 'append', body: 'P' },
      ]),
    ).toEqual({
      template: 'DEFAULT\n\nG\n\nP',
      sources: ['default', 'global', 'project'],
    });
  });

  it('lets a replace layer drop everything below it', () => {
    expect(
      resolvePromptTemplate('DEFAULT', [
        { source: 'global', mode: 'append', body: 'G' },
        { source: 'project', mode: 'replace', body: 'P' },
        { source: 'repo', mode: 'append', body: 'R' },
      ]),
    ).toEqual({ template: 'P\n\nR', sources: ['project', 'repo'] });
  });

  it('skips layers without a body (reset to default)', () => {
    expect(
      resolvePromptTemplate('DEFAULT', [
        { source: 'global', mode: 'replace', body: null },
      ]),
    ).toEqual({ template: 'DEFAULT', sources: ['default'] });
  });
});

describe('parseRepoPrompt', () => {
  it('appends by default', () => {
    expect(parseRepoPrompt('Also check i18n keys.\n')).toEqual({
      mode: 'append',
      body: 'Also check i18n keys.',
    });
  });

  it('reads the mode from front matter', () => {
    expect(
      parseRepoPrompt('---\nmode: replace\n---\n\nOnly look at SQL.\n'),
    ).toEqual({ mode: 'replace', body: 'Only look at SQL.' });
    expect(parseRepoPrompt('---\r\nmode: append\r\n---\r\nX')).toEqual({
      mode: 'append',
      body: 'X',
    });
  });

  it('treats an empty file as no layer', () => {
    expect(parseRepoPrompt('---\nmode: replace\n---\n  \n')).toBeNull();
  });
});
