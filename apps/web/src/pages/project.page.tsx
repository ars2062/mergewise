import { Anchor, Breadcrumbs, Loader, Stack, Tabs, Title } from '@mantine/core';
import { hasRole } from '@mergewise/shared';
import { IconExternalLink } from '@tabler/icons-react';
import { Link, useParams } from 'react-router';

import { useCurrentUser, useProjectQuery } from '../api';
import {
  GeneralSettings,
  ProjectMemory,
  ProjectSkills,
  ReviewSettings,
  TriggerSettings,
} from '../components/pages/project';
import { PromptKindTabs } from '../components/prompt-kind-tabs';
import { MergeRequests } from '../components/run-controls';

export default function ProjectPage() {
  const { id = '' } = useParams();
  const user = useCurrentUser();
  const project = useProjectQuery(id);
  const canEdit = hasRole(user.role, 'maintainer');

  if (!project.data) return <Loader />;

  return (
    <Stack>
      <Breadcrumbs>
        <Anchor component={Link} to="/projects" size="sm">
          Projects
        </Anchor>
        <Anchor href={project.data.webUrl} target="_blank" size="sm">
          {project.data.pathWithNamespace} <IconExternalLink size={12} />
        </Anchor>
      </Breadcrumbs>
      <Title order={2}>{project.data.pathWithNamespace}</Title>
      <Tabs defaultValue="general" keepMounted={false}>
        <Tabs.List mb="lg">
          <Tabs.Tab value="general">General</Tabs.Tab>
          <Tabs.Tab value="mrs">Merge requests</Tabs.Tab>
          <Tabs.Tab value="triggers">Triggers</Tabs.Tab>
          <Tabs.Tab value="review">Review</Tabs.Tab>
          <Tabs.Tab value="prompts">Prompts</Tabs.Tab>
          <Tabs.Tab value="skills">Skills</Tabs.Tab>
          <Tabs.Tab value="memory">Memory</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="mrs">
          <MergeRequests project={project.data} />
        </Tabs.Panel>
        <Tabs.Panel value="general">
          <GeneralSettings project={project.data} canEdit={canEdit} />
        </Tabs.Panel>
        <Tabs.Panel value="triggers">
          <TriggerSettings project={project.data} canEdit={canEdit} />
        </Tabs.Panel>
        <Tabs.Panel value="review">
          <ReviewSettings project={project.data} canEdit={canEdit} />
        </Tabs.Panel>
        <Tabs.Panel value="memory">
          <ProjectMemory project={project.data} canEdit={canEdit} />
        </Tabs.Panel>
        <Tabs.Panel value="skills">
          <ProjectSkills projectId={project.data.id} canEdit={canEdit} />
        </Tabs.Panel>
        <Tabs.Panel value="prompts">
          <PromptKindTabs
            scope="project"
            projectId={project.data.id}
            canEdit={canEdit}
            canPreview={canEdit}
          />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}
