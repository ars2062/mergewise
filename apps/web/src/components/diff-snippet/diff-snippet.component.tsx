import { Box, Code } from '@mantine/core';

export type DiffSnippetProps = {
  /** Unified diff lines, each starting with `+`, `-` or a space. */
  diff: string;
};

const LINE_COLORS: Record<string, string> = {
  '+': 'var(--mantine-color-green-light)',
  '-': 'var(--mantine-color-red-light)',
};

/**
 * A few diff lines with added and removed lines tinted.
 */
export const DiffSnippet = (props: DiffSnippetProps) => {
  const { diff } = props;
  return (
    <Code block p={0} style={{ overflowX: 'auto' }}>
      {diff.split('\n').map((line, index) => (
        <Box
          key={index}
          component="span"
          display="block"
          px="xs"
          style={{ background: LINE_COLORS[line[0]], whiteSpace: 'pre' }}
        >
          {line || ' '}
        </Box>
      ))}
    </Code>
  );
};
