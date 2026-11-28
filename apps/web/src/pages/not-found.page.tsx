import { Button, Center, Stack, Text, Title } from '@mantine/core';
import { Link } from 'react-router';

export default function NotFoundPage() {
  return (
    <Center mih="100vh">
      <Stack align="center" gap="xs">
        <Title order={2}>Page not found</Title>
        <Text c="dimmed">There's nothing at this address.</Text>
        <Button component={Link} to="/" variant="light" mt="sm">
          Go to the dashboard
        </Button>
      </Stack>
    </Center>
  );
}
