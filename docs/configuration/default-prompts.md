# Default prompts

These are the built-in prompts, shown exactly as they ship. They are templates: the parts in double curly braces are filled in per merge request (see [variables](/configuration/prompts#variables)). The tool names in them (`get_file_diff`, `add_finding`, `conclude_thread`…) are the tools mergewise gives the model.

## Review

<<< ../../apps/server/src/prompts/defaults/review.md{md}

### Large reviews

The editor previews the full review prompt above. For large changes, Mergewise keeps the introduction, skills, writing style and repository guidance across phases. Investigation and cross-group verification use these shorter checks in place of **How to work** and keep the original **Findings** section.

<<< ../../apps/server/src/prompts/defaults/review-hybrid.md{md}

Each investigation group and retry also receives these instructions.

<<< ../../apps/server/src/prompts/defaults/review-group.md{md}

The final reporting phase summarizes saved results. Mergewise supplies the number of unchecked files and whether cross-group verification finished. This phase can only call `finish_review`.

Appended instructions apply to every phase. A replacement prompt takes the place of the built-in template in every phase. Mergewise still supplies the phase assignment and enforces the available tools.

## Thread reply

<<< ../../apps/server/src/prompts/defaults/thread-reply.md{md}

## MR title

<<< ../../apps/server/src/prompts/defaults/mr-title.md{md}

## MR description

<<< ../../apps/server/src/prompts/defaults/mr-description.md{md}

## Questions

<<< ../../apps/server/src/prompts/defaults/ask.md{md}
