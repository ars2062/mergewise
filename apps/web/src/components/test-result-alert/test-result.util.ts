import type {
  AiProviderTestResultDto,
  ScmConnectionTestResultDto,
} from '@mergewise/shared';

export type TestResult = {
  ok: boolean;
  message: string;
};

export const describeAiProviderTest = (
  result: AiProviderTestResultDto,
): TestResult => ({
  ok: result.ok,
  message: result.ok
    ? `Connected in ${result.latencyMs} ms. Tool calls work.`
    : (result.error ?? 'The test failed.'),
});

export const describeScmConnectionTest = (
  result: ScmConnectionTestResultDto,
): TestResult => ({
  ok: result.ok,
  message: result.ok
    ? `Signed in as @${result.username}. Scopes: ${result.scopes?.join(', ')}.`
    : (result.error ?? 'The test failed.'),
});
