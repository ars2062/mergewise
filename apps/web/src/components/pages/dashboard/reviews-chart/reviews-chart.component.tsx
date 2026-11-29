import { BarChart } from '@mantine/charts';
import {
  Paper,
  Stack,
  Table,
  Text,
  Title,
  VisuallyHidden,
} from '@mantine/core';
import type { DashboardDto } from '@mergewise/shared';

export type ReviewsChartProps = {
  data: DashboardDto['reviewsPerDay'];
};

const DAY = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

/**
 * Reviews per day as one bar series with a hover tooltip, plus the same numbers as a table for
 * screen readers.
 */
export const ReviewsChart = (props: ReviewsChartProps) => {
  const { data } = props;
  const rows = data.map((day) => ({
    day: DAY.format(new Date(`${day.date}T00:00:00Z`)),
    reviews: day.reviews,
  }));
  const total = data.reduce((sum, day) => sum + day.reviews, 0);

  return (
    <Paper withBorder p="md" radius="md">
      <Stack gap="sm">
        <Title order={5}>Reviews per day</Title>
        {total === 0 ? (
          <Text c="dimmed" size="sm">
            No reviews in this period.
          </Text>
        ) : (
          <BarChart
            h={220}
            data={rows}
            dataKey="day"
            series={[
              {
                name: 'reviews',
                label: 'Reviews',
                color: 'var(--mw-series-1)',
              },
            ]}
            gridAxis="y"
            tickLine="none"
            withLegend={false}
            maxBarWidth={16}
            barProps={{ radius: [4, 4, 0, 0] }}
            yAxisProps={{ allowDecimals: false, width: 32 }}
            xAxisProps={{ interval: 'preserveStartEnd', minTickGap: 24 }}
            aria-label="Reviews per day"
          />
        )}
        <VisuallyHidden>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Day</Table.Th>
                <Table.Th>Reviews</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((row) => (
                <Table.Tr key={row.day}>
                  <Table.Td>{row.day}</Table.Td>
                  <Table.Td>{row.reviews}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </VisuallyHidden>
      </Stack>
    </Paper>
  );
};
