# Native Antigravity benchmark collector

Windows developer tooling for recording controlled conversations in the actual Antigravity desktop app. It does not start inference by default. Node.js 22+ is required. Optional code validation uses Python with the `quickjs` package (`python -m pip install quickjs`).

## Run

1. Start Antigravity and LMUGPT. Keep unrelated model traffic idle during collection.
2. Create a fresh conversation for each model. Select the exact GPT model in the desktop composer. Set the same reasoning effort and service tier for every comparison.
3. Send the synthetic prompt below. Record the conversation ID in a local copy of `manifest.example.json`.
4. From the repository root, run:

```sh
node benchmarks/native/collect-native.mjs --manifest work/native-benchmark-manifest.json --output outputs/native-benchmark --private work/native-benchmark-private
```

Adjust the script path if this directory is installed elsewhere. `--output` and `--private` must be separate directories. The local Bridge host key is read from the existing Windows installation and passed only as a local HTTP authorization header. It is never printed.

The collector reads only the specified conversation IDs and their native Swarm members. It writes `results.json` with measured counters and redacted board exchanges. Private transcript captures and generated-code validation inputs stay in `--private`. Do not publish that directory.

## Single-model prompt

```text
LMUGPT controlled coding benchmark. No tools, no delegation, no file access. Implement plain JavaScript function summarizeCart(items, discountPct=0). Each item has priceCents and quantity, both nonnegative safe integers. discountPct is an integer 0..100. Invalid numbers throw RangeError. subtotalCents=sum(priceCents*quantity); discountCents=floor(subtotalCents*discountPct/100); net=subtotalCents-discountCents; shippingCents=0 if net=0 or net>=10000 else 500; totalCents=net+shippingCents. Return exactly {subtotalCents,discountCents,shippingCents,totalCents}. Do not mutate items. No imports/exports/IO. Reply only JSON {"code":"entire function source","status":"BENCHMARK_COMPLETE"}. Keep code concise.
```

The optional validator executes generated JavaScript with no host IO bindings, a two-second time limit and 16 MB memory limit. It preserves the original 12-case score and separately reports `precisionRegression` for a safe-integer discount-rounding defect discovered by the native Swarm reviewer. A validation pass does not establish arbitrary project correctness.

## Native Swarm

Start a fresh composer-selected coordinator with a synthetic task. Explicitly cap the run at two task workers and omit narrator/monitor for this bounded comparison. Use the IDs returned by native `swarm models` (for example `custom-gpt-6-luna`), not Bridge configuration names. A prompt is not an enforced concurrency limit; check the observed roster.

For its manifest entry set `kind: "swarm"`, `promptNeedle` to a unique string in your synthetic request, and `workerModels` to a mapping such as `{ "implementer": "gpt-6-luna", "reviewer": "gpt-6.2-sol" }`. The collector verifies the coordinator and workers against actual transcript models. It captures the native board's authored exchanges and omits planner text, reasoning and tool arguments from public results. Review redacted exchanges before publishing them.

## Interpretation

- Native `agentapi --model` can silently fall back to Gemini for unsupported model names. A tested CLI pilot did this; use the desktop composer for these custom models. The optional `runOne` helper excludes any observed mismatch and returns unknown when model evidence is absent. Its timeout does not cancel a live conversation.
- Transcript `created_at` is planner-start time, often identical to user-input time. It is not completion time. `durationMs` remains null in the conversation result; use the Bridge request's timing fields. The transcript file modification interval is only an approximation.
- Bridge requests are associated by actual model and a bounded timestamp window, not by an established conversation/request ID link. Review multiple candidates; keep unrelated traffic idle.
- Token counters may be missing in native transcripts. Unknown values stay null. Bridge and native counters describe the same workload and must not be added together.
- Tokens do not reveal ChatGPT subscription debit percentage, monetary price or remaining allowance.
- Keep warmups separate. Repeat tasks with interleaved model order before claiming a performance ranking. Current single-case results apply only to that task and settings.

No-inference tests:

```sh
node --test benchmarks/native/native-benchmark.test.mjs benchmarks/native/collect-native.test.mjs benchmarks/native/precision-validator.test.mjs benchmarks/precision-validator.test.mjs
```
