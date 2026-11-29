---
layout: home

hero:
  name: mergewise
  text: AI code review for your GitLab
  tagline: Self-hosted. One webhook per project. Tagged comments as drafts you approve, replies that know when to resolve, and descriptions written for you.
  image:
    src: /logo.svg
    alt: mergewise
  actions:
    - theme: brand
      text: Quickstart
      link: /guide/quickstart
    - theme: alt
      text: How it works
      link: /guide/concepts
    - theme: alt
      text: GitHub
      link: https://github.com/ars2062/mergewise

features:
  - title: Reviews like a teammate
    details: Every comment is tagged bug, suggested, question or nit, short and to the point, anchored to the exact diff line. Guardrails in code, not in the prompt, refuse untagged comments, lines outside the diff and repeats.
  - title: You stay in control
    details: Comments land as GitLab draft notes you submit, go straight out, or wait in a review inbox where you pick, retag and reword them first.
  - title: Conversations, not drive-bys
    details: Reply to a comment and the bot answers, accepts a good reason, confirms a fix, or holds its ground. "Won't fix" resolves the thread without asking the model.
  - title: Any model
    details: LiteLLM, vLLM, Ollama, OpenRouter, OpenAI, Azure, Anthropic, Gemini or Bedrock. Every run shows its tool calls, tokens and cost.
  - title: Your prompts, your conventions
    details: A strong default review prompt, layered with global, project and repository overrides. Reads AGENTS.md and your convention docs from the target branch.
  - title: Extensible
    details: Install skill packs from git (ponytail and superpowers presets included) or code plugins that add tools and hooks, behind admin-only guardrails and an audit log.
---
