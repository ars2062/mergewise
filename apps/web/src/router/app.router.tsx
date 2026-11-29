import { createBrowserRouter } from 'react-router';

import { AppLayout } from '../components/app-layout';
import { RequireAuth } from '../components/require-auth';

const page = (load: () => Promise<{ default: React.ComponentType }>) => ({
  lazy: async () => ({ Component: (await load()).default }),
});

export const appRouter = createBrowserRouter([
  { path: '/setup', ...page(() => import('../pages/setup.page')) },
  { path: '/login', ...page(() => import('../pages/login.page')) },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, ...page(() => import('../pages/dashboard.page')) },
          { path: 'projects', ...page(() => import('../pages/projects.page')) },
          { path: 'prompts', ...page(() => import('../pages/prompts.page')) },
          { path: 'inbox', ...page(() => import('../pages/inbox.page')) },
          { path: 'reviews', ...page(() => import('../pages/reviews.page')) },
          {
            path: 'reviews/:id',
            ...page(() => import('../pages/review.page')),
          },
          {
            path: 'projects/:id',
            ...page(() => import('../pages/project.page')),
          },
          {
            element: <RequireAuth role="admin" />,
            children: [
              {
                path: 'settings/ai-providers',
                ...page(() => import('../pages/ai-providers.page')),
              },
              {
                path: 'settings/connections',
                ...page(() => import('../pages/scm-connections.page')),
              },
              {
                path: 'settings/plugins',
                ...page(() => import('../pages/plugins.page')),
              },
              {
                path: 'settings/audit-log',
                ...page(() => import('../pages/audit-log.page')),
              },
              {
                path: 'settings/sign-in',
                ...page(() => import('../pages/auth-providers.page')),
              },
              {
                path: 'settings/users',
                ...page(() => import('../pages/users.page')),
              },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', ...page(() => import('../pages/not-found.page')) },
]);
