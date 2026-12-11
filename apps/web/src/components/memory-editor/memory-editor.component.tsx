import {
  Button,
  Group,
  Stack,
  TagsInput,
  Textarea,
  TextInput,
} from '@mantine/core';
import { schemaResolver, useForm } from '@mantine/form';
import { createMemoryBodySchema, type MemoryContent } from '@mergewise/shared';

export type MemoryEditorProps = {
  initialValues?: MemoryContent;
  isPending: boolean;
  onSave: (content: MemoryContent) => Promise<void>;
  onCancel: () => void;
};
export const MemoryEditor = (props: MemoryEditorProps) => {
  const { initialValues, isPending, onSave, onCancel } = props;
  const form = useForm({
    initialValues: initialValues ?? {
      title: '',
      explanation: '',
      paths: [] as string[],
    },
    validate: schemaResolver(createMemoryBodySchema, { sync: true }),
  });
  return (
    <form onSubmit={form.onSubmit(onSave)}>
      <Stack>
        <TextInput
          label="Title"
          maxLength={200}
          required
          {...form.getInputProps('title')}
        />
        <Textarea
          label="Reusable lesson"
          description="Explain why it applies and cite the supporting human feedback or decision. Keep the lesson specific."
          maxLength={4000}
          autosize
          minRows={4}
          required
          {...form.getInputProps('explanation')}
        />
        <TagsInput
          label="Relevant file paths"
          description="Optional exact repository paths. Press Enter after each path."
          {...form.getInputProps('paths')}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" loading={isPending}>
            Save memory
          </Button>
        </Group>
      </Stack>
    </form>
  );
};
