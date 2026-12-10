import { defineConfig } from 'vitepress';

const REPO = 'https://github.com/ars2062/mergewise';

export default defineConfig({
  title: 'mergewise',
  description:
    'Self-hosted AI code review for GitLab merge requests, with threads, autofill and plugins.',
  base: '/mergewise/',
  lang: 'en-US',
  cleanUrls: true,
  lastUpdated: true,
  srcExclude: ['conventions/**'],
  ignoreDeadLinks: 'localhostLinks',
  head: [['link', { rel: 'icon', href: '/mergewise/logo.svg' }]],
  themeConfig: {
    logo: '/logo.svg',
    search: { provider: 'local' },
    socialLinks: [{ icon: 'github', link: REPO }],
    editLink: {
      pattern: `${REPO}/edit/main/docs/:path`,
      text: 'Edit this page',
    },
    footer: {
      message: 'Released under the MIT License.',
    },
    nav: [
      { text: 'Guide', link: '/guide/quickstart' },
      { text: 'Install', link: '/install/docker-compose' },
      { text: 'Configuration', link: '/configuration/environment' },
      { text: 'Plugins', link: '/plugins/skill-packs' },
      { text: 'Reference', link: '/reference/api' },
    ],
    sidebar: [
      {
        text: 'Getting started',
        items: [
          { text: 'Quickstart', link: '/guide/quickstart' },
          { text: 'Concepts', link: '/guide/concepts' },
        ],
      },
      {
        text: 'Install',
        items: [
          { text: 'Docker Compose', link: '/install/docker-compose' },
          { text: 'Kubernetes (Helm)', link: '/install/kubernetes' },
          { text: 'Bare metal / VM', link: '/install/bare-metal' },
          { text: 'Reverse proxy', link: '/install/reverse-proxy' },
          { text: 'Air-gapped and private CA', link: '/install/air-gapped' },
          { text: 'Upgrades and backups', link: '/install/upgrades' },
        ],
      },
      {
        text: 'Integrations',
        items: [
          { text: 'GitLab', link: '/integrations/gitlab' },
          { text: 'AI providers', link: '/integrations/ai-providers' },
          { text: 'Sign-in (SSO)', link: '/integrations/sign-in' },
        ],
      },
      {
        text: 'Configuration',
        items: [
          { text: 'Environment variables', link: '/configuration/environment' },
          { text: 'Project settings', link: '/configuration/project-settings' },
          { text: 'Project memory', link: '/configuration/project-memory' },
          { text: 'Prompts and variables', link: '/configuration/prompts' },
          { text: 'Default prompts', link: '/configuration/default-prompts' },
        ],
      },
      {
        text: 'Plugins',
        items: [
          { text: 'Using skill packs', link: '/plugins/skill-packs' },
          {
            text: 'Writing a skill pack',
            link: '/plugins/writing-skill-packs',
          },
          { text: 'Writing a code plugin', link: '/plugins/code-plugins' },
          { text: 'Security model', link: '/plugins/security' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'REST API', link: '/reference/api' },
          { text: 'FAQ and troubleshooting', link: '/reference/faq' },
        ],
      },
    ],
  },
});
