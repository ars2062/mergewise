import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import '@mantine/charts/styles.css';

import {
  createTheme,
  type CSSVariablesResolver,
  MantineProvider,
} from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { Notifications, notifications } from '@mantine/notifications';
import {
  MutationCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { RouterProvider } from 'react-router/dom';

import { ApiError } from './api';
import { appRouter } from './router/app.router';

const theme = createTheme({
  primaryColor: 'violet',
  defaultRadius: 'md',
});

/** Chart series color, stepped per scheme (validated for contrast on each surface). */
const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {},
  light: { '--mw-series-1': '#257de0' },
  dark: { '--mw-series-1': '#338ced' },
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) =>
        !(error instanceof ApiError && error.status < 500) && failureCount < 2,
      refetchOnWindowFocus: false,
    },
  },
  mutationCache: new MutationCache({
    onError: (error) =>
      notifications.show({ color: 'red', message: error.message }),
  }),
});

export const App = () => (
  <MantineProvider
    theme={theme}
    defaultColorScheme="auto"
    cssVariablesResolver={cssVariablesResolver}
  >
    <Notifications position="top-right" />
    <QueryClientProvider client={queryClient}>
      <ModalsProvider>
        <RouterProvider router={appRouter} />
      </ModalsProvider>
    </QueryClientProvider>
  </MantineProvider>
);
