import {
  Anchor,
  Button,
  Group,
  PasswordInput,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { schemaResolver, useForm } from '@mantine/form';
import {
  createScmConnectionBodySchema,
  REQUIRED_GITLAB_SCOPES,
  type ScmConnectionDto,
  updateScmConnectionBodySchema,
} from '@mergewise/shared';

import {
  useCreateScmConnectionMutation,
  useUpdateScmConnectionMutation,
} from '../../api';

export type ScmConnectionFormProps = {
  /** Edit this connection; omit to create a new one. */
  connection?: ScmConnectionDto;
  submitLabel?: string;
  onSaved: (connection: ScmConnectionDto) => void;
  onCancel?: () => void;
};

type Values = {
  name: string;
  baseUrl: string;
  token: string;
};

const validateCreate = schemaResolver(createScmConnectionBodySchema, {
  sync: true,
});
const validateUpdate = schemaResolver(updateScmConnectionBodySchema, {
  sync: true,
});

/** Drops a blank token so an edit keeps the stored one. */
const toUpdate = (values: Values) => ({
  name: values.name,
  baseUrl: values.baseUrl,
  ...(values.token.trim() && { token: values.token }),
});

/**
 * Create/edit form for a GitLab connection. On edit, a blank token keeps the stored one.
 */
export const ScmConnectionForm = (props: ScmConnectionFormProps) => {
  const { connection, submitLabel = 'Save', onSaved, onCancel } = props;
  const createConnection = useCreateScmConnectionMutation();
  const updateConnection = useUpdateScmConnectionMutation();
  const isEditing = connection !== undefined;
  const form = useForm<Values>({
    initialValues: {
      name: connection?.name ?? '',
      baseUrl: connection?.baseUrl ?? '',
      token: '',
    },
    validate: (values) =>
      isEditing
        ? validateUpdate(toUpdate(values))
        : validateCreate({ ...values, kind: 'gitlab' }),
  });

  const submit = async (values: Values) => {
    const saved = isEditing
      ? await updateConnection.mutateAsync({
          id: connection.id,
          ...toUpdate(values),
        })
      : await createConnection.mutateAsync({ ...values, kind: 'gitlab' });
    onSaved(saved);
  };

  return (
    <form onSubmit={form.onSubmit(submit)}>
      <Stack>
        <TextInput
          label="Name"
          placeholder="Company GitLab"
          data-autofocus
          {...form.getInputProps('name')}
        />
        <TextInput
          label="GitLab URL"
          placeholder="https://gitlab.example.com"
          {...form.getInputProps('baseUrl')}
        />
        <PasswordInput
          label="Bot token"
          placeholder={isEditing ? 'Leave empty to keep the current token' : ''}
          description={
            <Text span size="xs">
              An access token of the bot user with the{' '}
              <code>{REQUIRED_GITLAB_SCOPES.join(', ')}</code> scope. Stored
              encrypted.{' '}
              <Anchor
                size="xs"
                href="https://docs.gitlab.com/user/profile/personal_access_tokens/"
                target="_blank"
              >
                How to create one
              </Anchor>
            </Text>
          }
          autoComplete="off"
          {...form.getInputProps('token')}
        />
        <Group justify="flex-end">
          {onCancel && (
            <Button variant="default" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            loading={createConnection.isPending || updateConnection.isPending}
          >
            {submitLabel}
          </Button>
        </Group>
      </Stack>
    </form>
  );
};
