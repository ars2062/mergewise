import { autocompletion } from '@codemirror/autocomplete';
import { markdown } from '@codemirror/lang-markdown';
import { unifiedMergeView } from '@codemirror/merge';
import { EditorView } from '@codemirror/view';
import { useComputedColorScheme } from '@mantine/core';
import CodeMirror from '@uiw/react-codemirror';
import { useMemo } from 'react';

import { variableCompletion } from './variable-completion.util';

export type PromptCodeEditorProps = {
  value: string;
  onChange?: (value: string) => void;
  isReadOnly?: boolean;
  /** Shows the value as a diff against this text. */
  compareTo?: string;
  height?: string;
};

/**
 * CodeMirror for prompt templates: markdown, wrapping, `{{variable}}` autocomplete and
 * light/dark theme following Mantine.
 */
export const PromptCodeEditor = (props: PromptCodeEditorProps) => {
  const {
    value,
    onChange,
    isReadOnly = false,
    compareTo,
    height = '420px',
  } = props;
  const colorScheme = useComputedColorScheme('light');
  const extensions = useMemo(
    () => [
      markdown(),
      EditorView.lineWrapping,
      autocompletion({ override: [variableCompletion] }),
      ...(compareTo === undefined
        ? []
        : [unifiedMergeView({ original: compareTo, mergeControls: false })]),
    ],
    [compareTo],
  );

  return (
    <CodeMirror
      value={value}
      onChange={onChange}
      readOnly={isReadOnly}
      editable={!isReadOnly}
      extensions={extensions}
      theme={colorScheme}
      height={height}
      basicSetup={{ foldGutter: false, highlightActiveLine: !isReadOnly }}
      style={{
        border: '1px solid var(--mantine-color-default-border)',
        borderRadius: 'var(--mantine-radius-md)',
        overflow: 'hidden',
        fontSize: 'var(--mantine-font-size-sm)',
      }}
    />
  );
};
