import { readFileSync } from 'node:fs';

import { reviewCases } from './review-cases.util.js';
import { scoreReviews } from './review-score.util.js';

const [command, path] = process.argv.slice(2);
if (command === 'cases') {
  process.stdout.write(JSON.stringify(reviewCases, null, 2) + '\n');
} else if (command === 'score' && path) {
  const report = scoreReviews(JSON.parse(readFileSync(path, 'utf8')));
  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  if (report.blockers.length) process.exitCode = 1;
} else throw new Error('Expected cases or score <file.json>');
