# Approach note

The core problem is keeping every client process staffed while respecting each person's rest and leave, so I separated the scheduling logic (`engine.js`) from the interface and tested it on its own.

**Architecture:** static HTML and JavaScript, no server, browser storage. This makes the app free to host and easy to try, at the cost of shared data between users.

**Scheduling:** a deterministic heuristic (greedy weekly-off placement, local swaps, then cover allocation). I chose it over an AI model because rosters must be repeatable and every violation explainable. A constraint solver would be the next step for larger teams.

**Safety net:** an independent validator re-checks every roster and manual edit. Gaps are shown, never hidden.

**Tools:** built with AI assistance (Claude).
