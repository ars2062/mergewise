import { Badge, Loader, Stack, Table, Text } from '@mantine/core';
import type { SkillMode } from '@mergewise/shared';

import {
  useProjectSkillsQuery,
  useSetSkillModeMutation,
} from '../../../../api';
import { EmptyState } from '../../../empty-state';
import { SkillModeInput, type SkillModeValue } from '../../../skill-mode-input';

export type ProjectSkillsProps = {
  projectId: string;
  canEdit: boolean;
};

const MODE_LABELS: Record<SkillMode, string> = {
  always: 'Always',
  on_demand: 'On demand',
  off: 'Off',
};

/**
 * Per-project skill modes: inherit the global mode or override it.
 */
export const ProjectSkills = (props: ProjectSkillsProps) => {
  const { projectId, canEdit } = props;
  const skills = useProjectSkillsQuery(projectId);
  const setSkillMode = useSetSkillModeMutation();

  const change = (skillId: string, mode: SkillModeValue) =>
    setSkillMode.mutate({ skillId, projectId, mode });

  if (!skills.data) return <Loader />;
  if (skills.data.length === 0) {
    return (
      <EmptyState
        title="No skills installed"
        description="An admin can install skill packs under Settings → Plugins."
      />
    );
  }
  return (
    <Stack>
      <Text size="sm" c="dimmed">
        Always: in every prompt. On demand: listed, loaded when the reviewer
        thinks it fits. Off: not used.
      </Text>
      <Table.ScrollContainer minWidth={640}>
        <Table verticalSpacing="sm">
          <Table.Tbody>
            {skills.data.map((skill) => (
              <Table.Tr key={skill.id}>
                <Table.Td>
                  <Text size="sm" fw={500} ff="monospace">
                    {skill.name}
                  </Text>
                  <Text size="xs" c="dimmed" lineClamp={2}>
                    {skill.pluginName} · {skill.description}
                  </Text>
                </Table.Td>
                <Table.Td w={120}>
                  <Badge variant="light" color="gray">
                    Global: {MODE_LABELS[skill.globalMode]}
                  </Badge>
                </Table.Td>
                <Table.Td w={330}>
                  <SkillModeInput
                    value={skill.projectMode ?? 'inherit'}
                    onChange={(mode) => change(skill.id, mode)}
                    hasInherit
                    isDisabled={!canEdit}
                  />
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Stack>
  );
};
