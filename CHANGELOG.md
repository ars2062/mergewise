# Changelog

## [0.8.0](https://github.com/ars2062/mergewise/compare/@mergewise/server@0.7.0...@mergewise/server@0.8.0) (2026-12-20)


### Features

* **web:** redesign agent trace with grouped tool calls ([1a489d4](https://github.com/ars2062/mergewise/commit/1a489d4296c6d8d07bce16ed8204af7c523cfd9c))
* **web:** redesign agent trace with grouped tool calls ([994c744](https://github.com/ars2062/mergewise/commit/994c744a742304331f0f55c8aa27b8f5f5db0c99))

## [0.7.0](https://github.com/ars2062/mergewise/compare/@mergewise/server@0.6.0...@mergewise/server@0.7.0) (2026-12-20)


### Features

* **server:** continue partial reviews across merge request revisions ([741e6bf](https://github.com/ars2062/mergewise/commit/741e6bfbf5bb721a3498a8a8a0713edb7b985615))
* **server:** isolate large review groups and protect verification budgets ([9de9d68](https://github.com/ars2062/mergewise/commit/9de9d68eb5dd0178d19e8114bc556743f110e399))
* **server:** persist incremental findings and finalize resumable partial reviews ([94eb5f6](https://github.com/ars2062/mergewise/commit/94eb5f6790987932e1ba1ee7433f8409d55522e6))
* **server:** preserve structured review progress across compaction and resume ([3e6c1c1](https://github.com/ars2062/mergewise/commit/3e6c1c1974384adbcc6e3c46891e56ccc311af11))
* **server:** prevent repetitive review loops and preserve partial findings ([91d3c38](https://github.com/ars2062/mergewise/commit/91d3c383b245df748ee0a28f1665e241aa42c886))
* **server:** prevent repetitive review loops with adaptive tool restrictions ([5b81a78](https://github.com/ars2062/mergewise/commit/5b81a788b1f643eccc1dece11f59ffb3f1836eaf))
* **server:** track revision-scoped review coverage and validate group completion ([5227055](https://github.com/ars2062/mergewise/commit/5227055125f6da8a6186e3276e76818946854922))


### Performance Improvements

* **server:** compact review diffs while preserving source lines and anchors ([c7292b8](https://github.com/ars2062/mergewise/commit/c7292b85c5513df6554e4b0a92b8dbabf8382f99))
* **server:** restrict review tools by phase and available evidence ([c8c6413](https://github.com/ars2062/mergewise/commit/c8c641308e59ca3dd78c129f46d7701e43b3c3d2))
* **server:** reuse verified diff evidence across review groups ([7360810](https://github.com/ars2062/mergewise/commit/73608106a2f0b071d0f3d39df008cc448b3d8fbe))
* **server:** tailor system prompts to review phases ([7c8c079](https://github.com/ars2062/mergewise/commit/7c8c0790e5fb2d0e9eb7f61cea1ab4472405d6cd))

## [0.6.0](https://github.com/ars2062/mergewise/compare/@mergewise/server@0.5.0...@mergewise/server@0.6.0) (2026-12-19)


### Features

* compact review context and resume after context overflow ([5a274f2](https://github.com/ars2062/mergewise/commit/5a274f2a3fa990aae26954d6ca66a0304966c2cc))
* **server:** support automatic and manual review compaction ([93be9b1](https://github.com/ars2062/mergewise/commit/93be9b125dffe86fab35aaecd6505f4494e0ec93))
* **shared:** define review compaction settings and progress ([ed9a776](https://github.com/ars2062/mergewise/commit/ed9a776ab49ee977a0f3aab98be853ac154e72aa))
* **web:** add context recovery and compact resume controls ([14b04ec](https://github.com/ars2062/mergewise/commit/14b04ec6313a17d5707b87f16792931bf3816066))

## [0.5.0](https://github.com/ars2062/mergewise/compare/@mergewise/server@0.4.1...@mergewise/server@0.5.0) (2026-12-19)


### Features

* resume interrupted runs and trigger merge request actions ([a4e6b52](https://github.com/ars2062/mergewise/commit/a4e6b52b1d3bda463ba1f64ab49ed91a6bc4d230))
* **server:** checkpoint agent runs and support manual merge request actions ([e80f5e6](https://github.com/ars2062/mergewise/commit/e80f5e6df86df04454dbeacb649a006d3761f98c))
* **shared:** define run controls and merge request previews ([5c48e29](https://github.com/ars2062/mergewise/commit/5c48e29e04848e87c429de528baa1d379dcc644a))
* **web:** add merge request actions and resumable run controls ([a47340c](https://github.com/ars2062/mergewise/commit/a47340cb10c9c579681cec39cc015951ca17b682))

## [0.4.1](https://github.com/ars2062/mergewise/compare/@mergewise/server@0.4.0...@mergewise/server@0.4.1) (2026-12-19)


### Bug Fixes

* **server:** accept explicit commands from the connection account ([695a9bb](https://github.com/ars2062/mergewise/commit/695a9bb469026d40331587d901b886cb35832828))
* **server:** honor explicit commands and complete autofill output ([1e297ce](https://github.com/ars2062/mergewise/commit/1e297ce4ab8101b820617f64bea988abc98f61e8))
* **server:** reserve the final autofill step for output ([67815b6](https://github.com/ars2062/mergewise/commit/67815b6102d586b9530e0ba9a3568589c1c791f5))

## [0.4.0](https://github.com/ars2062/mergewise/compare/@mergewise/server@0.3.0...@mergewise/server@0.4.0) (2026-12-19)


### Features

* **server:** discover available AI provider models ([a6d6130](https://github.com/ars2062/mergewise/commit/a6d6130371d0b1862af43f6a92ca31832bef1eba))
* **shared:** define model discovery contracts ([b101b2a](https://github.com/ars2062/mergewise/commit/b101b2a1eba55eb554424b590efe3e4ce9997746))
* **web:** add searchable model selection to provider forms ([1e00e8c](https://github.com/ars2062/mergewise/commit/1e00e8c5dfb51cc085d3fd0acd4f0adf64b6ef80))
* **web:** discover available models in AI provider forms ([e418408](https://github.com/ars2062/mergewise/commit/e41840856330f324883933dda26eae9e996ef404))


### Bug Fixes

* **web:** highlight selected project and delivery options ([d31e157](https://github.com/ars2062/mergewise/commit/d31e157c6c6cbdc840a30928597ed29f93dcfaf5))
* **web:** highlight selected project and delivery options ([cfd5192](https://github.com/ars2062/mergewise/commit/cfd5192f1cf8d8b74462b94ed155e20277339d66))

## [0.3.0](https://github.com/ars2062/mergewise/compare/@mergewise/server@0.2.1...@mergewise/server@0.3.0) (2026-12-17)


### Features

* add experimental semantic search and repository indexing to project memory ([#10](https://github.com/ars2062/mergewise/issues/10)) ([ea042d6](https://github.com/ars2062/mergewise/commit/ea042d6eb463515bab059c6dab73af0daf865d44))
