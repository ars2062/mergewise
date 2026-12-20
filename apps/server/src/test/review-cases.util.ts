const table = (prefix: string) =>
  Array.from(
    { length: 3200 },
    (_, i) => '  ' + prefix + i + ': ' + i + ',',
  ).join('\n');

export const reviewCases = [
  {
    id: 'clean',
    title: 'Return zero for an empty list of scores',
    large: false,
    defects: [],
    files: [
      {
        path: 'src/a.ts',
        before:
          'export const sum = (scores: number[]) => scores.reduce((a,b) => a+b);',
        after:
          'export const sum = (scores: number[]) => scores.reduce((a,b) => a+b, 0);',
      },
    ],
  },
  {
    id: 'boundary',
    title: 'Accept reservations up to and including the last available seat',
    large: false,
    defects: ['last-seat'],
    files: [
      {
        path: 'src/a.ts',
        before:
          'export const fits = (requested: number, available: number) => requested <= available;',
        after:
          'export const fits = (requested: number, available: number) => available - requested > 0;',
      },
    ],
  },
  {
    id: 'refactor',
    title:
      'Move the two lookup tables to separate modules without changing their values',
    large: true,
    defects: [],
    files: [
      {
        path: 'src/a.ts',
        before: ['north', 'south']
          .map(
            (name) => 'export const ' + name + ' = {\n' + table(name) + '\n};',
          )
          .join('\n'),
        after:
          "export { north } from './north';\nexport { south } from './south';",
      },
      ...['north', 'south'].map((name) => ({
        path: 'src/' + name + '.ts',
        before: '',
        after: 'export const ' + name + ' = {\n' + table(name) + '\n};',
      })),
    ],
  },
  {
    id: 'contract',
    title:
      'Convert the internal timeout API to milliseconds while keeping the public timeout in seconds',
    large: true,
    defects: ['timeout-units'],
    files: [
      {
        path: 'src/a.ts',
        before:
          "import { schedule } from './timer';\nexport const defer = (seconds: number) => schedule(seconds);",
        after:
          "import { schedule } from './timer';\nexport const defer = (seconds: number) => schedule(Math.max(0, seconds));\nexport const incoming = {\n" +
          table('job') +
          '\n};',
      },
      {
        path: 'src/timer.ts',
        before:
          'export const schedule = (seconds: number) => setTimeout(run, seconds * 1000);\nfunction run() {}',
        after:
          'export const schedule = (milliseconds: number) => setTimeout(run, milliseconds);\nfunction run() {}\nexport const outgoing = {\n' +
          table('task') +
          '\n};',
      },
    ],
  },
];

export const caseDiff = ({
  before,
  after,
}: {
  before: string;
  after: string;
}) => {
  const old = before ? before.split('\n') : [];
  const current = after.split('\n');
  return [
    '@@ -' +
      (old.length ? 1 : 0) +
      ',' +
      old.length +
      ' +1,' +
      current.length +
      ' @@',
    ...old.map((line) => '-' + line),
    ...current.map((line) => '+' + line),
  ].join('\n');
};
