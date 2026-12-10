---
author: "Jim Bennett"
date: 2026-12-10
publishDate: 2026-12-10
description: "SubQ Savant has a 4M token context window and claims linear-scaling attention. I benchmarked it against Claude Sonnet, Claude Haiku, DeepSeek and Nemotron to see if all that context is actually usable, or just one louder."
draft: false
slug: "is-a-large-context-window-useful"
title: "Is a large context window actually useful, or just \"one louder\"?"
tags: ["ai", "llms", "context-windows", "sparse-attention", "benchmarks", "evals"]
featured_image: cover.png
hero_alt: "Close-up of a worn guitar amp faceplate. The volume scale runs 1 to 10, then a hand-painted 4M! sits just past the 10, and the chrome pointer knob is cranked all the way round to point at it, while smoke curls up and a spark smoulders in the scorched speaker cloth"
images:
  - cover.png
---

Recently [Subquadratic released their Savant model](https://subq.ai/introducing-subq-savant), with two main features. The big one is a 4M token context window. To counteract the speed decrease associated with more tokens, they say that for this model "both selection and attention scale linearly with sequence length" so the time to first token increases linearly rather than quadratically.

4M tokens is 4x what most frontier models are doing now, and combined with linear-scaling attention means it should be fast and cheap at these larger context window sizes.

Now I'm a professional cynic, so I was wondering if the 4M token context window was actually usable, or just "one louder".

![Nigel Tufnel telling Marty DiBergi in This Is Spinal Tap: "...but these go to 11."](/blogs/is-a-large-context-window-useful/spinal-tap-goes-to-11.gif)

There's no point in having a large context window size, or a fast model, if the model is unable to use these tokens correctly. Is it the old project manager’s triangle - fast, cheap, features, pick any two? Does the linear-scaling attention reduce the model’s ability to reason over the tokens, or does the context window size mean it gets lost in the middle?

So I decided to put it to the test with some long-context benchmarks. For up to 1M tokens, I also compared it against a couple of frontier models, and a couple of other open-weight models that have subquadratic attention.

**TL;DR:**

- The 4M token context window is real and usable. It finds things in the context, but can lack details.
- It's cheap! $0.09 to give an answer with the entire Arize Phoenix repo as context
- Speed scales linearly as the context increases, but it's slower than frontier models

## The models

| Model | Mechanism | Input / output price (per 1M tokens) | Max context (tokens) |
| --- | --- | --- | --- |
| [SubQ Savant 1.4](https://docs.subq.ai/using-the-api/models/) | Sparse attention (SSA): content decides which few tokens each query attends to. Claimed linear; mechanism undisclosed. | $0.10 / $0.50 | 4M |
| [DeepSeek V4 Pro](https://huggingface.co/deepseek-ai/DeepSeek-V4-Pro) | Compressed then sparse: merges neighboring tokens, then picks the top-k (CSA), alternating with heavily compressed dense layers (HCA). | $1.30 / $2.60 | 1M |
| [Nemotron 3.5 Super](https://arxiv.org/abs/2610.38095) | Hybrid: mostly Mamba state-space layers that keep a fixed-size running summary, plus a few standard attention layers. | $0.10 / $0.40 | 1M |
| Claude Sonnet 5.5 | Undisclosed | $2.00 / $10.00 | 1M |
| Claude Haiku 5.5 | Undisclosed | $0.50 / $2.50 above 100K tokens | 1M |

## The benchmarks

I ran a series of tests against six hypotheses:

| Hypothesis | Prediction | Test |
| --- | --- | --- |
| Linear in practice | Time to first token for Savant grows about linearly | Scaling and controlled latency |
| Retrieval holds | Exact recall of planted facts stays high to the context window limit | Needles |
| Multi-fact question answering | Fact-level accuracy on real codebase questions is comparable to the frontier reference | Multi-fact question answering |
| Precision holds | Picking the right one of several near-identical copies stays accurate as the prompt grows | MRCR |
| No context rot | Q&A accuracy at each length stays close to a short-context control | Q&A length sweep |
| Reduced cost | Reading the same material costs much less | Billed usage during the Multi-fact question answering test |

![The test matrix. Columns are prompt sizes: control, 128K, 256K, 512K, about 825K, about 1.85M to 1.99M, about 3.24M, about 3.67M and about 3.77M. Rows are the five models. Every model runs the scaling, needles, MRCR and Q&A sweep tests up to about 825K, plus latency, Q&A and cost at about 825K. Past that, only SubQ Savant 1.4 runs, and the cells for the other four models are hatched as past their window.](/blogs/is-a-large-context-window-useful/fig-b-test-matrix.png)

I tested at a range of context window sizes. For DeepSeek, Nemotron, and the two Claude models, I tested up to 825K tokens, their limit. For Savant I tested all the way up to nearly 4M tokens to see how well its large context window claims hold.

I wanted this test to reflect some real-world data that was large enough to fill the biggest context window, so I used the [Arize Phoenix repository](https://github.com/arize-ai/phoenix). This repo contains a good mix of code and written documentation, and mirrors the kind of context that a coding agent or software factory would need to handle.

### A note on tokens

Not all tokenization algorithms are the same. Over 409K characters of the Phoenix repo, the different models had different token counts, with Claude coming in with 57% more tokens than Savant or DeepSeek.

All tests used content with an equal prompt token size, rather than equal prompt, to make the comparisons as fair as possible. This means Claude read 36% less of the Phoenix repo in each test.

![The same 409K characters of the Phoenix repo, tokenized by each model. SubQ Savant 1.4 and DeepSeek V4 Pro both count 109K tokens, at 3.74 characters per token. Nemotron 3.5 Super counts 108K, at 3.78. Claude Sonnet 5.5 and Haiku 5.5 count 172K, at 2.38 characters per token, 57% more than Savant.](/blogs/is-a-large-context-window-useful/fig-h-tokenizer.png)

## Hypothesis 1 - linear in practice

The first test is a test of TTFT (time to first token) as the context window grows. The transformer architecture that has been the core of LLMs [for almost 10 years](https://arxiv.org/abs/1706.03762) compares every token with every previous token. This allows the model to understand the entire context as it predicts the next token, at the expense of having to compare every single token with every single previous token. This means that as the number of tokens goes up, the number of comparisons grows quadratically.

10x the number of tokens means 100x the attention work. Scaling from 128K tokens of context to 4M is 31x the tokens, but with 977x the attention work.

{{< scroll-video src="anim-1-quadratic.mp4" poster="anim-1-quadratic-poster.png" label="A square grid shows the attention work for a prompt, with one small dark square for all the attention work of a 128K-token prompt. As the prompt grows, the grid grows in both directions, filling with lighter copies of that square. At 275K tokens, 2.1 times the prompt, it is 5 times the work. At 4M tokens, 31.2 times the prompt, it is 977 times the work. Prefill, reading the prompt, does all of this before the first token comes out." >}}

This is the first step before tokens can be output, so this quadratic increase is seen in the TTFT. So 10x the number of tokens means 100x the attention work, and this can drastically slow down the time to first token.

There are methods to reduce this amount of work, mainly by reducing the tokens used in the attention step. The method that Subquadratic uses for Savant claims to scale linearly, so 10x the tokens should only be 10x the attention work before the first token is served.

The scaling test here focuses on sending large prompts that require a tiny output to just get that first token. I sent prompts across a range of token sizes, from 123K to 3.67M tokens. The clock starts when the call is made, and stops at the first output or reasoning response.

![Time to first token against prompt size, both on log scales, with dashed guides for linear (slope 1) and quadratic (slope 2) growth. Fitted slopes are Nemotron 3.5 Super 1.22 (47.3 seconds at 820K), DeepSeek V4 Pro 1.13 (59.5 seconds at 828K), SubQ Savant 1.4 0.94 (69.7 seconds at 3.67M), Claude Haiku 5.5 0.60 (3.9 seconds at 823K) and Claude Sonnet 5.5 -0.20 (2.9 seconds at 823K). The region past 1M is shaded, as only Savant's window reaches that far.](/blogs/is-a-large-context-window-useful/fig-c-scaling.png)

The data shows that Savant is roughly consistent with its claims of being linear with the context window size. The hypothesis generally passes with a fitted slope of 0.94, where 1 is linear, and 2 is quadratic.

![Time to first token for repeated uncached prompts of 800K to 850K tokens. Each model's runs sit close together: Claude Sonnet 5.5 has a median of 2.8 seconds, Claude Haiku 5.5 4.7 seconds, Nemotron 3.5 Super 45.2 seconds and DeepSeek V4 Pro 61.4 seconds. SubQ Savant 1.4 has a median of 20.1 seconds, but its runs spread from 16.0 to 36.2 seconds.](/blogs/is-a-large-context-window-useful/fig-d-latency.png)

Despite being on average linear, Savant can be inconsistent. When tested with multiple prompts of 800K to 850K tokens, built from a random file order and a random string to avoid caching, every model except Savant was consistent in its time to first token.

These were well within a few percent (more in the case of Claude models, but these were so fast even one Haiku run at 20% slower, taking around 0.9s longer). Savant came in at 16.0 to 36.2 seconds, a large range.

The actual times here are not a useful comparison. Each model is running on a completely different hardware setup, so the wall clock values are a reflection on the provider more than the actual model itself.

## Hypothesis 2 - retrieval holds

The second test looks at the accurate retrieval of planted facts in a corpus of text passed in as a prompt. These facts were planted at different locations in the text, to catch if text is [lost in the middle](https://arxiv.org/abs/2307.03172) or the models suffer from any other position bias.

This test had two versions. The first had a single needle, at 10%, 50% or 90% of the way through, similar to [Greg Kamradt's Needle In A Haystack repo](https://github.com/gkamradt/needle-in-a-haystack). The second follows the [RULER pattern](https://arxiv.org/abs/2404.06654) with three needles, at 15%, 50% and 85% of the way through, and the prompt asking for all three. These tests were again run at a range of context sizes, about 128K, 512K, and 825K for every model, plus about 1.85M and 3.67M for Savant.

These needles are small made-up files added to the context. Each file has content like:

```
Service: heron
Current rotation key: <random UUID>
Rotate quarterly. Do not commit this file.
```

The prompt names each service, and asks for the key exactly as written. The prompts are scored on finding the exact key, failing if the model says the key is not found, or it returns an incorrect key.

![Needle recall by model and prompt size. Every tested cell scores 1.00. Each cell holds six prompts, except Savant at about 3.67M and Sonnet at about 820K, which each have five prompts plus one refusal. Cells at about 1.85M and 3.67M are past the window for every model except SubQ Savant 1.4.](/blogs/is-a-large-context-window-useful/fig-e-needles.png)

100 scored prompts, 198 needles found. No model returned an incorrect key, and none said a key was missing.

Every model found the planted needles in the haystack, even Savant up to almost 4M tokens. This shows that the sparse attention mechanisms don't hurt simple retrieval. There were no "lost in the middle" issues or position bias, as needles were found equally across all positions.

One note on the testing if you want to recreate this yourself. In two instances, the models correctly named the file with the key, but refused to print the keys, citing them as secrets. Those two prompts were left out of the scores since the models had found the files and a refusal isn't a retrieval miss. For future testing, don't use anything that looks like a credential. This was a test design flaw on my side.

## Hypothesis 3 - multi-fact question answering holds

The last test looked for specific facts across the entire context. This test looks at multi-fact question answering. Ten questions were asked against all models at about 825K tokens, and also against Savant at 3.24M tokens.

Each question relied on between four and six facts from the repo, with a total of 49 facts needed for the 10 questions. The facts needed for the answers were in the context for every prompt. These were not all grouped together. Most questions needed facts from two to five files spread throughout the context.

A [GPT-6.2 Sol judge](https://arize.com/docs/ax/evaluate/evaluators/llm-as-a-judge) scored the models, comparing the answers against the facts as ground truth, without the rest of the context. Using a model not under test keeps the grading fairer as it has no stake in the comparison. The judge marked each fact as:

- present: the answer states the fact
- missing: the answer doesn't mention the fact
- contradicted: the answer says something that conflicts with the fact

The judge also checked for wrong claims, to see if the model provided any other incorrect facts in its response.

| Model | Fact recall (10 Qs, \~825K) | Wrong claims |
| --- | --- | --- |
| Sonnet 5.5 | 1.00 | 0 |
| Haiku 5.5 | 1.00 | 0 |
| Savant 1.4 | 0.98 | 0 |
| DeepSeek V4 Pro | 0.91 | 0 |
| Nemotron 3.5 Super | 0.91 | 0 |

| Model | Fact recall (10 Qs, \~3.24M) | Wrong claims |
| --- | --- | --- |
| Savant 1.4 | 1.00 | 4 |

![Mean fact recall over 10 questions at about 825K tokens, with 95% intervals. Claude Sonnet 5.5 and Claude Haiku 5.5 score 1.00 plus or minus 0.00, SubQ Savant 1.4 0.98 plus or minus 0.04, DeepSeek V4 Pro 0.91 plus or minus 0.10 and Nemotron 3.5 Super 0.91 plus or minus 0.11. SubQ Savant 1.4 with the whole repo, about 3.24M tokens, scores 1.00 plus or minus 0.00.](/blogs/is-a-large-context-window-useful/fig-i-qa-intervals.png)

Every model found at least 91% of the facts needed to answer the questions, with most misses from DeepSeek and Nemotron. With only 10 questions, the gap between 0.91 and 1.00 is within the noise.

The facts that were missed were mostly small details that are easy to skip, like:

- a check interval
- a strict "greater than"
- ±60 seconds of jitter
- an edge case where 0 turns a rule off

Checking the misses against the repo, it looks like the models found the right code and summarized it, but left out the finer details.

Savant still found every fact at 3.24M tokens, but added four incorrect statements across two answers. At 825K tokens, it made no wrong claims.

## Hypothesis 4 - precision holds

The earlier needle-in-a-haystack test asked only "is the text there". This test adds a "which one is it" type check when the context holds several near-identical copies of the same file. Telling look-alikes apart by position is a good test of precision that sparse attention might give up.

This test is a coding version of multi-round co-reference resolution (MRCR), from [DeepMind's Michelangelo](https://arxiv.org/abs/2409.12640). Three fake config files were written to the context, one with two copies, one with four, and one with eight copies, spread out in the context. An example file is:

```
# Deploy override. Applied by the on-call engineer; supersedes chart defaults.
service: search
region: sa-east-1
timeout_seconds: 127
max_attempts: 10
backoff: exponential
owner: observability
change_ticket: OPS-5640
```

The copies only differ in their values. The model was then asked for a copy by number, such as "reproduce the 4th copy of the YAML file, counting from the top."

Following the [OpenAI MRCR method](https://huggingface.co/datasets/openai/mrcr), the reply also had to start with a random 10-character prefix, which shows the model obeyed the instruction and didn't just paste what it found. This method also scores the found data with text similarity in the response to the expected result. A reply counts as the right copy when it starts with the prefix and is at least 95% similar to the copy asked for.

Eight questions were asked per size, looking for the first, middle, and last copies of each file. All models were tested at about 128K, 512K, and 825K tokens, with Savant also tested at about 2M and 3.77M.

The right copies out of eight per prompt size are:

| Model | \~128K | \~512K | \~825K | \~2M | \~3.77M |
| --- | --- | --- | --- | --- | --- |
| Sonnet 5.5 | 7 | 8 | 5 |  |  |
| Haiku 5.5 | 8 | 8 | 6 |  |  |
| Savant 1.4 | 5 | 6 | 5 | 5 | 6 |
| DeepSeek V4 Pro | 7 | 7 | 6 |  |  |
| Nemotron 3.5 Super | 8 | 7 | 6 |  |  |

![MRCR right copies out of eight questions, by prompt size. Claude Haiku 5.5, DeepSeek V4 Pro, Nemotron 3.5 Super and Claude Sonnet 5.5 score seven or eight up to 512K, then fall to five or six by about 820K. SubQ Savant 1.4 scores five at 128K, six at 512K, five at about 820K, five at about 1.99M and six at about 3.77M. A dashed line at 1M marks the end of every other model's window.](/blogs/is-a-large-context-window-useful/fig-j-mrcr.png)

All the models except Savant scored seven or eight up to 512K context sizes, after which they drop off to five or six. Savant scored the lowest, but stayed consistent at five to six across larger context sizes.

The misses were mostly counting errors. For 20 out of 26 failures, the model returned a real copy of the file, just not the one that was asked for, typically an earlier copy. Savant was already missing two or three of eight at 128K, so its errors look like a fixed precision cost of its sparse attention, not something that builds up as the context grows.

The hypothesis half-holds. Savant has lower precision, but this is maintained across all context sizes, and doesn't drop off at 825K tokens like the other models.

## Hypothesis 5 - no context rot

This test checks for context rot. [Context rot](https://www.trychroma.com/research/context-rot) is the idea that a model’s answers get worse the longer the context gets, even when the information needed to answer the prompt is available in the context.

For this test, the same questions are asked at different context lengths. The context sizes are 256K, 512K, and 825K for all models, and 1.99M and 3.24M for Savant. This test uses the same 10 questions as the multi-fact question test, with the source files for the facts in the context at all sizes, scoring with the same GPT-6.2 Sol judge.

There is also a control run for each question, where just the files with the relevant facts are in the context with nothing else. This control run measures that the model is capable of answering the question correctly without a large context.

A rot event happens when the recall at a given length is scored 0.2 or more below its own control, equivalent to roughly one missed fact out of five.

![A grid for each model of Q&A score per question, Q00 to Q13, at each prompt size next to its short-context control. Red cells are rot events, scoring 0.2 or more below the control. SubQ Savant 1.4 has six rot events: Q04 at 256K, Q10 at 512K and Q13 at 256K, 512K, about 825K and about 1.99M, with none at about 3.24M. Claude Sonnet 5.5 has none, Claude Haiku 5.5 has one, DeepSeek V4 Pro has three and Nemotron 3.5 Super has four.](/blogs/is-a-large-context-window-useful/fig-k-qa-rot.png)

The test also measured statements made by the models that the judge graded as wrong, including those that contradicted a fact from the ground truth.

![A grid for each model of incorrect claims per question and prompt size, control included. SubQ Savant 1.4 makes 15 incorrect claims: 1 in the control, 3 at 256K, 3 at 512K, none at about 825K, 4 at about 1.99M and 4 at about 3.24M, with Q05 wrong at almost every size. Claude Sonnet 5.5 makes none, Claude Haiku 5.5 one, DeepSeek V4 Pro five and Nemotron 3.5 Super four.](/blogs/is-a-large-context-window-useful/fig-l-qa-wrong-claims.png)

Claude nailed this test, with Sonnet giving a perfect score, and Haiku close behind with one rot event. DeepSeek and Nemotron had three and four rot events respectively. These models were scored on 30 answers.

Savant came in last with five rot events across the same three sizes the other models ran, and six rot events in total across the full 50 answers. These occurred mainly at the smaller context sizes, with two at 256K, two at 512K, one at about 825K, one at about 1.99M and none at 3.24M.

If context rot were building up then the count of rot events should grow with context size, but it doesn't, with a perfect score at 3.24M tokens. The questions where rot events happen also didn't get a perfect score on other models, suggesting the issue is caused by harder questions.

For incorrect claims, Savant made around 15 incorrect claims across 60 answers, scoring the worst of all models. For one question, Q05, five of the incorrect claims were all related to a Unicode character, a mistake it also made in the control run. For the others, the general theme was small boundary details. Things like ≥ versus >, "or more" versus "longer than", "always" versus "only if". This is consistent with the multi-fact question test where Savant got the right code, but made mistakes in the details.

This hypothesis partly holds. Savant's accuracy didn't decay as the context grew, but it dropped more single facts than the other models, and made the most incorrect claims, particularly on small details.

## Hypothesis 6 - reduced cost

The final test asks if Savant comes in cheaper, based on billed usage. Using the Q&A runs from the multi-fact question test is a good place to capture cost data, as that mixes both cached and uncached runs, reflecting the real-world use case.

![Top, cost per correct answer at about 825K tokens: SubQ Savant 1.4 $0.024, Nemotron 3.5 Super $0.076, Claude Haiku 5.5 $0.140, DeepSeek V4 Pro $0.310 and Claude Sonnet 5.5 $0.489, with Savant on the whole repo, about 3.24M tokens, at $0.091. Bottom, input tokens over 10 answers, split into full price and read from cache: about 8.1M to 8.3M for every model at about 825K, mostly from cache, and 32.4M for Savant on the whole repo. Output ranges from 6.2K to 14.6K tokens.](/blogs/is-a-large-context-window-useful/fig-f-cost.png)

For these runs, the test sums up the number of tokens used, and the total cost per correct answer. This cost is calculated by dividing the models total cost with the number of correct answers.

All models used about the same amounts of tokens at each context window size, with similar cache usage. The hypothesis holds. Savant is substantially cheaper than the other models per correct answer, 20x cheaper than Sonnet, 13x than DeepSeek, 6x than Haiku, and 3x cheaper than Nemotron. Even on a full run at 3.24M tokens, it was over 5x cheaper to get an answer than Sonnet using only 825K tokens, $0.091 vs $0.489.

## Conclusion

These are the results of the tests:

| Hypothesis | Verdict | Evidence |
| --- | --- | --- |
| Linear in practice | Holds | Fitted slope of 0.94, where 1 is linear. Time to first token varied a lot, though: 13 to 36 seconds at the same size. |
| Retrieval holds | Holds | No missed needles and no position bias, all the way to about 3.67M. |
| Multi-fact question answering | Holds | 0.98 recall at about 825K and 1.00 at 3.24M, but four incorrect statements at 3.24M. |
| Precision holds | Half-holds | Five or six right copies out of eight at every size. The others start higher but drop to the same level by about 825K. |
| No context rot | Partly holds | No decay as the context grew, but the most single-fact drops and incorrect claims of any model. |
| Reduced cost | Holds | 20 times cheaper than Sonnet per correct answer. |

So back to the original question, is the extra context window size actually usable, or just a bigger number to look good? The answer is that it is usable. This is the only model in our tests that can read the entire Phoenix repo, and it is able to find every fact at an order of magnitude cheaper than frontier models like Sonnet. It's cheap, and doesn't have a massive speed overhead for increased context window sizes with the TTFT scaling linearly as the number of tokens increases.

Savant can find data that it needs, but it is less precise than other models. Finding text and facts holds up, but it falls short on the fine print, lacking accuracy on details. This lack of accuracy is the same across all context window sizes, so it is not related to the large context window, and probably has more to do with the linear-scaling attention.

![Five triangles scoring each model on cheap, fast and features, from 0 to 1. SubQ Savant 1.4 scores cheap 0.81, fast 0.35, features 0.85. Claude Sonnet 5.5 scores 0.16, 0.77, 0.71. Claude Haiku 5.5 scores 0.43, 0.67, 0.74. DeepSeek V4 Pro scores 0.25, 0.11, 0.70. Nemotron 3.5 Super scores 0.56, 0.17, 0.69.](/blogs/is-a-large-context-window-useful/fig-m-triangle.png)

Going back to the project manager's triangle, cheap, fast, features. This diagram shows how the models stack up. Cheap is cost per correct answer, fast is time to first token with no cache, and features averages the context window, Q&A recall, MRCR right copies and freedom from context rot.

Savant is definitely on the cheap end. Despite the linear scaling of the TTFT, it is not fast. Feature-wise, it lacks the precision of the frontier models, but makes up for it in the large context window.

So should you use it? For use cases where you need the large context window, such as whole codebase questions, absolutely. Just check the answers where exact answers or edge cases matter.

Unlike the amp in Spinal Tap, this one really does go up to 4M.
