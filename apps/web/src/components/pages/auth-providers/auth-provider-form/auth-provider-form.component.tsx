import {
  Button,
  Group,
  PasswordInput,
  Select,
  Stack,
  Switch,
  TagsInput,
  TextInput,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import {
  type AuthProviderDto,
  type AuthProviderKind,
  type Role,
  ROLES,
} from '@mergewise/shared';

import {
  useCreateAuthProviderMutation,
  useUpdateAuthProviderMutation,
} from '../../../../api';

export type AuthProviderFormProps = {
  /** Edit this provider; omit to add one. */
  provider?: AuthProviderDto;
  onSaved: () => void;
  onCancel: () => void;
};

type Values = {
  kind: AuthProviderKind;
  name: string;
  slug: string;
  issuerUrl: string;
  clientId: string;
  clientSecret: string;
  defaultRole: Role;
  allowSignup: boolean;
  allowedEmailDomains: string[];
  isEnabled: boolean;
};

const KIND_INFO: Record<
  AuthProviderKind,
  { label: string; urlLabel: string; urlPlaceholder: string; slug: string }
> = {
  oidc: {
    label: 'OpenID Connect (Keycloak, Authentik, Entra ID, Google, …)',
    urlLabel: 'Issuer URL',
    urlPlaceholder: 'https://sso.example.com/realms/main',
    slug: 'sso',
  },
  gitlab: {
    label: 'GitLab',
    urlLabel: 'GitLab URL',
    urlPlaceholder: 'Leave empty for gitlab.com',
    slug: 'gitlab',
  },
  github: {
    label: 'GitHub',
    urlLabel: 'GitHub Enterprise URL',
    urlPlaceholder: 'Leave empty for github.com',
    slug: 'github',
  },
};

const KIND_OPTIONS = Object.entries(KIND_INFO).map(([value, info]) => ({
  value,
  label: info.label,
}));

const toValues = (provider?: AuthProviderDto): Values => ({
  kind: provider?.kind ?? 'oidc',
  name: provider?.name ?? '',
  slug: provider?.slug ?? '',
  issuerUrl: provider?.issuerUrl ?? '',
  clientId: provider?.clientId ?? '',
  clientSecret: '',
  defaultRole: provider?.defaultRole ?? 'viewer',
  allowSignup: provider?.allowSignup ?? true,
  allowedEmailDomains: provider?.allowedEmailDomains ?? [],
  isEnabled: provider?.isEnabled ?? true,
});

/**
 * Add or edit a sign-on provider. The server validates everything; on edit, a blank secret keeps
 * the stored one.
 */
export const AuthProviderForm = (props: AuthProviderFormProps) => {
  const { provider, onSaved, onCancel } = props;
  const createProvider = useCreateAuthProviderMutation();
  const updateProvider = useUpdateAuthProviderMutation();
  const isEditing = provider !== undefined;
  const form = useForm<Values>({ initialValues: toValues(provider) });
  const info = KIND_INFO[form.values.kind];

  const submit = async (values: Values) => {
    if (isEditing) {
      const { kind: _kind, slug: _slug, clientSecret, ...rest } = values;
      await updateProvider.mutateAsync({
        id: provider.id,
        ...rest,
        ...(clientSecret.trim() && { clientSecret }),
      });
    } else {
      await createProvider.mutateAsync({
        ...values,
        slug: values.slug || info.slug,
      });
    }
    onSaved();
  };

  return (
    <form onSubmit={form.onSubmit(submit)}>
      <Stack>
        <Select
          label="Provider"
          data={KIND_OPTIONS}
          allowDeselect={false}
          disabled={isEditing}
          {...form.getInputProps('kind')}
        />
        <TextInput
          label="Button label"
          placeholder="Company SSO"
          data-autofocus
          {...form.getInputProps('name')}
        />
        <TextInput
          label="Slug"
          description="Part of the callback URL. Can't change later."
          placeholder={info.slug}
          disabled={isEditing}
          {...form.getInputProps('slug')}
        />
        <TextInput
          label={info.urlLabel}
          placeholder={info.urlPlaceholder}
          {...form.getInputProps('issuerUrl')}
        />
        <TextInput label="Client ID" {...form.getInputProps('clientId')} />
        <PasswordInput
          label="Client secret"
          placeholder={
            isEditing ? 'Leave empty to keep the current secret' : ''
          }
          description="Stored encrypted."
          autoComplete="off"
          {...form.getInputProps('clientSecret')}
        />
        <Select
          label="Role for new people"
          data={[...ROLES]}
          allowDeselect={false}
          {...form.getInputProps('defaultRole')}
        />
        <TagsInput
          label="Allowed email domains"
          description="Only these domains can sign in. Empty allows any verified email."
          placeholder="example.com"
          {...form.getInputProps('allowedEmailDomains')}
        />
        <Switch
          label="Create accounts on first sign-in"
          description="Off: an admin adds people first, and they link by verified email."
          {...form.getInputProps('allowSignup', { type: 'checkbox' })}
        />
        <Switch
          label="Show on the login page"
          {...form.getInputProps('isEnabled', { type: 'checkbox' })}
        />
        <Group justify="flex-end">
          <Button variant="default" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="submit"
            loading={createProvider.isPending || updateProvider.isPending}
          >
            Save
          </Button>
        </Group>
      </Stack>
    </form>
  );
};
