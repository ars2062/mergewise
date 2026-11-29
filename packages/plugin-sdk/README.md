# @mergewise/plugin-sdk

Types and helpers for writing [mergewise](https://github.com/ars2062/mergewise) code plugins: tools for the reviewer, prompt text, and hooks before and after a review.

```sh
npm install --save-peer @mergewise/plugin-sdk ai zod
```

```js
import { definePlugin } from '@mergewise/plugin-sdk';

export default definePlugin({
  name: 'docs-skip',
  beforeReview: ({ mr }) => (mr.title.startsWith('docs') ? { skip: 'docs only' } : undefined),
});
```

The full API and how installing works: [Writing a code plugin](https://ars2062.github.io/mergewise/plugins/code-plugins).
