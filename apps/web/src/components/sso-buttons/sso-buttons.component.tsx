import { Button, Divider, Stack } from '@mantine/core';
import type { AuthProviderKind } from '@mergewise/shared';
import {
  IconBrandGithub,
  IconBrandGitlab,
  IconKey,
  type TablerIcon,
} from '@tabler/icons-react';

import { ssoStartUrl, useLoginProvidersQuery } from '../../api';

export type SsoButtonsProps = {
  /** Path to return to after signing in. */
  returnTo: string;
};

const ICONS: Record<AuthProviderKind, TablerIcon> = {
  oidc: IconKey,
  gitlab: IconBrandGitlab,
  github: IconBrandGithub,
};

/**
 * One "Continue with …" button per enabled sign-on provider. Renders nothing when there are none.
 */
export const SsoButtons = (props: SsoButtonsProps) => {
  const { returnTo } = props;
  const providers = useLoginProvidersQuery();
  if (!providers.data?.length) return null;

  return (
    <Stack gap="xs">
      {providers.data.map((provider) => {
        const Icon = ICONS[provider.kind];
        return (
          <Button
            key={provider.slug}
            component="a"
            href={ssoStartUrl(provider.slug, returnTo)}
            variant="default"
            leftSection={<Icon size={18} />}
            fullWidth
          >
            Continue with {provider.name}
          </Button>
        );
      })}
      <Divider label="or with a password" labelPosition="center" my="xs" />
    </Stack>
  );
};
