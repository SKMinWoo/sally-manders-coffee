# Evals for the morning brief

A model writes the manager's brief each morning ([ADR 5](../../docs/decisions/0005-the-brief-and-its-guard.md)).
Two questions, scored apart: is every number the database's, and is the sentence around it true and
readable?

## What's scored

`mornings.json` is every morning the live shop asked a model, 30 November to 23 December 2026: the
day's figures, and the draft `gemini-flash-lite-latest` wrote from them, copied from the briefs table.
Where the guard turned the draft back, only its reason was stored, so those can't be graded.

- **Numbers:** the guard (`server/brief/guard.ts`), which also runs in production.
- **Wording:** seven checks (`server/brief/quality.ts`), which only score. They are plain rules, not
  a second model, so a score is free and never changes between runs.

## Results on the recorded mornings

| | |
|---|---|
| Mornings asked | 24 |
| Drafts turned back by the guard | 3 |
| Drafts kept | 21 |
| Kept drafts with a number of the model's own | 0 |
| **Kept drafts that pass every wording check** | **7 of 21** |

| Fault | Drafts | Example |
|---|---|---|
| Gives the day twice | 8 | "On Tuesday, Tue 1 Dec" |
| Says the direction, then the figure says it again | 6 | "an increase of up 11%" |
| Claims something no figure shows | 5 | "once again our top seller" |
| Puts a whole day's figure in the busiest hour | 1 | the day's 64 lattes, sold "during the 8 am rush" (15 Dec) |
| Never gives a total | 1 | 11 Dec |
| Names the wrong best seller | 0 | |
| Wrong length, or a greeting | 0 | |

A draft can have more than one fault. The template passes every check on all 24 days.

All three refusals were for the word "twenty". The likely cause is ours: the prompt describes the
longest waits as "the slowest one order in twenty", and the model repeats it. It isn't changed here,
so that the next run measures the prompt as it stands; reword it, run again and compare.

## Running them

```
npm test                                    # the recorded mornings, on every change; no model called
npm run eval:brief                          # the scorecard above
GEMINI_API_KEY=... npm run eval:brief -- --ask    # ask the model again for the same 24 days
```

`--ask` makes 24 requests over about two minutes, from the same daily quota as the live brief. CI
never runs it. Days the model doesn't answer are counted apart, not scored as bad drafts.

## What this can't show

- The checks were written after reading these 21 drafts, and Claude labelled the drafts by hand while
  writing them. That they agree shows the rules work, not that they'd catch a fault nobody has seen.
  A fresh `--ask` run is the fair test.
- They look for known faults by pattern. A false sentence in words they don't know passes.
- One model, one prompt, one draft a day: 21 drafts can't tell two prompts apart unless the gap is wide.
- The board's morning calls use the same guard, but their wording isn't scored here.
