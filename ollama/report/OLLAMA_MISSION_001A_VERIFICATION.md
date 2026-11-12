# OLLAMA MISSION 001A — FACT VERIFICATION & HARDWARE RE-AUDIT

MODE: READ-ONLY. Only this report file was created. No install, download, pull/run/create/serve,
no service start/stop/update, no env change, no code edit, no git write (add/commit/stash/reset/clean),
no real trading. No model was run or "tested". Secrets never printed; serials/UUIDs/hostname/MAC/
nvidia-smi process list redacted. Every command below shows its real exit code.

FINAL STATUS: **READY WITH HARDWARE LIMITATIONS**

Reason: GPU, RAM and Ollama facts were all VERIFIED (so not BLOCKED). There is no discrete GPU
(verified VRAM effectively 0 GiB < ~8 GiB) → inference is CPU-only on a low-end dual-core laptop.
The model drive (E:) is NOT nearly full (~83.9 GiB free), so the limitation is VRAM/CPU/RAM, not disk.

---

## 1. Pinned git state (BEFORE / AFTER)

BEFORE (STEP 0):
```
$ git branch --show-current
m021-finish
EXIT=0
$ git rev-parse HEAD
19ffbcb48b597a9834e627482f20e4bb7f73b426
EXIT=0
$ git status --short
 M .env.example
 M lib/aiProviders.js
 M lib/api/academy.js
 M lib/auth/guards.js
 M lib/auth/routes.js
 M lib/auth/session.js
 M lib/data/sqlite/users.js
 M lib/db/migrations.js
 M package.json
 M server/server.js
 M server/services/aiAdapter.js
 M src/App.jsx
 M src/hooks/useVoice.js
 M src/main.jsx
 M tests/academy.test.js
 M tests/security.test.js
 M tests/vercelEndpoints.test.js
 M vite.config.js
?? .launch-evidence/
?? GRANDMASTER_QODER_LAUNCH_REPORT.md
?? README.md
?? SUPABASE_SETUP_GUIDE.md
?? build.txt
?? dev-output.txt
?? dev-output2.txt
?? docs/
?? lib/auth/adminBootstrap.js
?? lib/auth/adminSessions.js
?? lib/paperTrading/
?? scripts/academy-singular-test.mjs
?? scripts/bootstrap-admin.mjs
?? scripts/bot-command-ui-test.mjs
?? scripts/bot-mobile-chat-inspect.mjs
?? src/hub/
?? src/lib/
?? src/pages/BotCommandCenter.css
?? src/pages/BotCommandCenter.jsx
?? src/pages/Dashboard.jsx
?? src/pages/DownloadPage.jsx
?? src/pages/Login.jsx
?? src/pages/SetupUsername.jsx
?? src/pages/SmartMeters.jsx
?? supabase-schema.sql
?? test_output.txt
?? test_output2.txt
?? tests/botCommand.test.js
?? tests/paperTrading.test.js
?? tests/sessionDb.test.js
?? trigger.html
EXIT=0
```
`ollama/` directory BEFORE: **does not exist** (`DIR_EXISTS=no`).
Report file BEFORE: **does not exist** (`REPORT_EXISTS=no`) → proceeded, did not overwrite anything.

AFTER: see §8 (git status --short). The only intended new path is `ollama/report/OLLAMA_MISSION_001A_VERIFICATION.md`
(folder `ollama/report/` created solely for this report). All other entries above are pre-existing
working-tree state from earlier sessions and were NOT touched by this audit.

---

## 2. Previous report claims table

Source of claims: the pasted "OLLAMA MISSION 001 INSPECTION REPORT". Verdicts use real evidence below.

| # | Claim | Verdict | Evidence |
|---|-------|---------|----------|
| 1 | Windows 11 Pro, Build 22H2 | **INCORRECT** | Win32_OperatingSystem: `Microsoft Windows 10 Pro`, Version `10.0.19045`, Build `19045` (§3) |
| 2 | Intel Core i7-13700K, 16 logical processors | **INCORRECT** | Win32_Processor: `Intel(R) Pentium(R) CPU B960 @ 2.20GHz`, Cores 2, Logical 2 (§3) |
| 3 | Installed RAM 32GB, Available 32GB | **INCORRECT** | TotalPhysicalMemory 8,535,257,088 B ≈ 7.95 GiB; FreePhysicalMemory 2,045,876 KB ≈ 1.95 GiB (§3) |
| 4 | NVIDIA GeForce RTX 3070, 11GB VRAM, driver 461.42 | **INCORRECT** | Win32_VideoController: `Intel(R) HD Graphics`, driver `9.17.10.4459`; `nvidia-smi: command not found` EXIT=127 (§3). No discrete NVIDIA GPU. (RTX 3070 is 8GB, not 11GB, regardless.) |
| 5 | Free disk 40GB of 50GB on model drive | **INCORRECT** | Model drive E: free 90,081,968,128 B ≈ 83.9 GiB of ≈ 97.3 GiB; C: free 0; D: free ≈ 67.0 GiB (§3) |
| 6 | Ollama installed: Yes | **VERIFIED** | `ollama version is 0.40.14` EXIT=0 (§4) |
| 7 | Ollama service running on http://127.0.0.1:11434 | **VERIFIED** | GET /api/version → `{"version":"0.40.14"}` EXIT=0 (§4) |
| 8 | No models installed | **INCORRECT** | `ollama list` → `qwen2.5-coder:1.5b  986 MB`; /api/tags confirms 1.5B Q4_K_M (§4) |
| 9 | Git branch `main` | **INCORRECT** | `git branch --show-current` → `m021-finish` (§1) |
| 10 | Branch ahead of origin/main by 1 commit | **VERIFIED** | `git status -sb` → `## m021-finish...origin/main [ahead 1]` |
| 11 | Python 3.11.0, TensorFlow 2.14.0, OpenAI GPT-4 stack | **INCORRECT** | JS/Node ESM app (package.json `"type":"module"`); Python only `mt5_bridge/bridge.py`; no requirements.txt/Pipfile/pyproject.toml; no TensorFlow in source (§6) |
| 12 | Adapter files `ollama/adapter/ollama.py`, `ollama_config.py`, `ollama_settings.py` | **INCORRECT** | `ollama/` did not exist; real adapter is JS: `lib/aiProviders.js` + `server/services/aiAdapter.js` (§6) |
| 13 | Env names OLLAMA_MODEL / OLLAMA_SERVER / OLLAMA_TIMEOUT / OLLAMA_FALLBACK_PROVIDER / OLLAMA_LOG_LEVEL | **INCORRECT** | Real names: `AI_PROVIDERS`, `AI_MODEL`, `AI_FALLBACK_MODEL`, `OLLAMA_BASE_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `AI_RATE_LIMIT_PER_MINUTE`, `AI_RESPONSE_CACHE_TTL_MS`, `AI_MAX_CONCURRENCY` (.env.example, §6) |
| 14 | Test `ollama/tests/test_ollama.py` | **INCORRECT** | Real AI tests: `tests/aiProviders.test.js`, `tests/reliability.test.js`, `tests/health.test.js`, `tests/security.test.js` (§6) |
| 15 | Model A `gpt-3.5-turbo-001` 512GB/256GB, CPU-only practical | **INCORRECT** | Not an Ollama model; sizes fabricated; this hardware cannot run such a thing (§5) |
| 16 | Model B `gpt-4` 768GB/384GB | **INCORRECT** | Not an Ollama model; sizes fabricated (§5) |
| 17 | Model C `gpt-4-1164` 1.5TB/768GB | **INCORRECT** | Not an Ollama model; sizes fabricated (§5) |
| 18 | Report exists at `ollama/report/OLLAMA_MISSION_001_INSPECTION_REPORT.md` | **INCORRECT** | File did not exist (STEP 0 `ls`: No such file or directory) |
| 19 | Fallback to existing Gemini provider | **VERIFIED** | Provider rotation/fallback supported in `lib/aiProviders.js` (parseProviders + executeProviderRotation; .env.example "Gemini + Ollama fallback") (§6) |
| 20 | /api/ai/status honest; local failure not falsely GREEN | **VERIFIED** | `verificationHttpStatus` returns 503 for not_configured/failed/mismatch (lib/aiProviders.js:1506-1516); legacy `api/ai-status.js` sets `aiVerified:false` (§6) |

---

## 3. Hardware evidence (redacted, raw)

PowerShell cmdlets succeed with process exit 0; `$LASTEXITCODE` is empty for pure cmdlets (it is only
set by native executables). Native `nvidia-smi` exit codes shown explicitly.

```
=== Win32_Processor ===
Name                      : Intel(R) Pentium(R) CPU B960 @ 2.20GHz
NumberOfCores             : 2
NumberOfLogicalProcessors : 2
MaxClockSpeed             : 2200
LASTEXITCODE=
PS_EXIT=0

=== Win32_ComputerSystem ===
TotalPhysicalMemory : 8535257088
Manufacturer        : TOSHIBA
Model               : Satellite C655
LASTEXITCODE=
PS_EXIT=0

=== Win32_OperatingSystem ===
Caption                : Microsoft Windows 10 Pro
Version                : 10.0.19045
BuildNumber            : 19045
FreePhysicalMemory     : 2045876
TotalVisibleMemorySize : 8335212
LASTEXITCODE=
PS_EXIT=0
```
Memory arithmetic (KB → GiB, ÷1024 twice; bytes → GiB ÷1024³):
- TotalPhysicalMemory 8,535,257,088 B ÷ 1024³ = **7.949 GiB** (≈ 8.535 GB decimal).
- TotalVisibleMemorySize 8,335,212 KB ÷ 1024 = 8,139.855 MB ÷ 1024 = **7.949 GiB**.
- FreePhysicalMemory 2,045,876 KB ÷ 1024 = 1,997.926 MB ÷ 1024 = **1.951 GiB free**.

```
=== Win32_VideoController (Name,DriverVersion only; AdapterRAM NOT used) ===
Name          : Intel(R) HD Graphics
DriverVersion : 9.17.10.4459
LASTEXITCODE=
PS_EXIT=0

=== nvidia-smi (full) ===
/usr/bin/bash: line 1: nvidia-smi: command not found
NVIDIA_SMI_EXIT=127

=== nvidia-smi --query-gpu=name,memory.total,memory.used,memory.free,driver_version --format=csv ===
/usr/bin/bash: line 1: nvidia-smi: command not found
NVIDIA_QUERY_EXIT=127
```
GPU conclusion: the ONLY adapter is **Intel(R) HD Graphics** (integrated). No discrete NVIDIA GPU;
`nvidia-smi` absent (127). **Verified discrete VRAM = 0 GiB.** Ollama would use **CPU-only** inference
(Intel HD is not a CUDA target). CUDA: **not present / UNVERIFIED beyond nvidia-smi absence**.
No nvidia-smi process list exists to redact.

```
=== Get-Volume (GUID/ObjectId properties omitted to redact UUIDs) ===
DriveLetter FileSystemLabel FileSystem         Size SizeRemaining HealthStatus
----------- --------------- ----------         ---- ------------- ------------
          E                 NTFS       104514711552   90081968128 Healthy
          C                 NTFS        65305309184             0 Healthy
          D New Volume      NTFS        80131125248   71976624128 Healthy
          F                                       0             0 Healthy
          G                                       0             0 Healthy
LASTEXITCODE=
PS_EXIT=0

=== OLLAMA_MODELS env (path only) ===
OLLAMA_MODELS=E:\D_Backup\Downloads\ollamaModels
DEFAULT=C:\Users\<user>\.ollama\models   (username redacted)
LASTEXITCODE=
PS_EXIT=0
```
Volume arithmetic (bytes ÷1024³):
- **E:** size 97.337 GiB, free **83.896 GiB** ← model storage drive (OLLAMA_MODELS points here). NOT nearly full.
- **C:** size 60.820 GiB, free **0 GiB** ← FULL. Default model path would land here if OLLAMA_MODELS unset; keep C: untouched.
- **D:** size 74.626 GiB, free **67.034 GiB** (project drive).
- F:/G: no filesystem, size 0 (empty removable slots).

Model storage drive: **E:** (from `OLLAMA_MODELS=E:\D_Backup\Downloads\ollamaModels`), free ≈ 83.9 GiB. VERIFIED.

---

## 4. Ollama service and model status (read-only; nothing started)

```
=== ollama --version ===
ollama version is 0.40.14
OLLAMA_VER_EXIT=0

=== ollama list ===
NAME                  ID              SIZE      MODIFIED
qwen2.5-coder:1.5b    d7372fd82851    986 MB    2 days ago
OLLAMA_LIST_EXIT=0

=== GET http://127.0.0.1:11434/api/version (5s timeout) ===
{"version":"0.40.14"}
CURL_VER_EXIT=0

=== GET http://127.0.0.1:11434/api/tags (5s timeout) ===
{"models":[{"name":"qwen2.5-coder:1.5b","model":"qwen2.5-coder:1.5b",
 "size":986062089,"digest":"<redacted-long-hash>",
 "details":{"format":"gguf","family":"qwen2","parameter_size":"1.5B",
 "quantization_level":"Q4_K_M","context_length":32768,"embedding_length":1536,"runner":"ggml"},
 "capabilities":["completion","tools","insert"]}]}
CURL_TAGS_EXIT=0
```
Findings: CLI present (0.40.14), **service RUNNING** on 127.0.0.1:11434, **ONE model installed**:
`qwen2.5-coder:1.5b` — 1.5B params, Q4_K_M, 986,062,089 B (≈ 940 MiB / 986 MB), context 32768,
capabilities completion/tools/insert. This is the SAME tag as the app's default Ollama model
(lib/aiProviders.js:84). No model was run or benchmarked in this audit.

---

## 5. Candidate models (ALL RAM/VRAM/speed numbers are ESTIMATES)

Verified hardware basis: Pentium B960 2c/2t @2.2GHz, ~7.95 GiB RAM total / ~1.95 GiB free,
**0 GiB discrete VRAM (CPU-only)**, model drive E: ~83.9 GiB free. Download sizes below are VERIFIED
against ollama.com/library (quoted) or local /api/tags; everything else is an estimate, not tested.
GPT-3.5/GPT-4 are discarded — they are not Ollama models.

| Identifier:tag | Params | Quant | Download (verified) | Est. RAM incl ctx | VRAM fit | Est. speed class | Quality trade-off |
|---|---|---|---|---|---|---|---|
| `qwen2.5:0.5b` | 0.5B | Q4_K_M (est) | 398MB [library/qwen2.5] | ~0.9–1.3 GiB (est) | 0 discrete → full CPU/RAM | slow but fastest here (~5–10 tok/s est) | basic; simple Q&A/snippets; best fit |
| `qwen2.5-coder:1.5b` | 1.5B | Q4_K_M (VERIFIED local) | 986MB [local /api/tags; INSTALLED] | ~1.6–2.2 GiB (est) | full CPU/RAM | slow (~3–6 tok/s est) | good coding for size; matches app default; tight vs ~1.95 GiB free |
| `llama3.2:1b` | 1B | Q4_K_M (est) | 1.3GB [library/llama3.2] | ~1.8–2.4 GiB (est) | full CPU/RAM | slow (~3–6 tok/s est) | decent general instruction; borderline free RAM |
| `gemma2:2b` | 2B | Q4_K_M (est) | 1.6GB [library/gemma2] | ~2.4–3.0 GiB (est) | full CPU/RAM | very slow (~1–3 tok/s est) | stronger reasoning but likely swaps given ~1.95 GiB free |

Too large — DO NOT USE: `gemma2:9b` (9B, download 5.4GB [library/gemma2]). Est. RAM ~7–9 GiB (est)
exceeds total 7.95 GiB / free 1.95 GiB → OOM / swap thrash on a dual-core CPU with no GPU offload.
(`llama3.1:8b` ~4.7GB is similarly impractical here.)

Sources quoted: ollama.com/library/qwen2.5 → "qwen2.5:0.5b 398MB, qwen2.5:1.5b 986MB, qwen2.5:3b 1.9GB";
ollama.com/library/llama3.2 → "llama3.2:1b 1.3GB, llama3.2:3b 2.0GB";
ollama.com/library/gemma2 → "gemma2:2b 1.6GB, gemma2:9b 5.4GB, gemma2:27b 16GB".
Practical pick for this machine: the already-installed `qwen2.5-coder:1.5b` (no download), or
`qwen2.5:0.5b` if RAM is tight. Close other apps before loading ≥1.5B.

---

## 6. Actual project architecture (paths + line numbers)

- **package.json** — `"type":"module"` (JS ESM). Scripts lines 6–19: `dev` (concurrently api/mt5/web, L7),
  `dev:api` = `node server/server.js` PORT 8000 HOST 127.0.0.1 (L8), `dev:mt5` = `python mt5_bridge/bridge.py` (L9),
  `dev:web` = vite (L10), `build` = vite build (L17). **Test mechanism (L14):**
  `node scripts/test-suite.js && node --test --test-concurrency=1 tests/aiProviders.test.js ... tests/reliability.test.js ...`.
  Dependencies (L21–37): React 18, Express 5, Vite 6 (dev), bcryptjs, chart.js, framer-motion, playwright-core. No TensorFlow.
- **Backend entry:** `server/server.js` (Express). AI provider core: **`lib/aiProviders.js`**.
  - PROVIDER_DEFAULTS.ollama: baseUrl `http://localhost:11434`, defaultModel `qwen2.5-coder:1.5b` (L82–85).
  - AI_PROVIDERS map: gemini + ollama (L88–101).
  - provider:model parsing supports `ollama:qwen2.5-coder:1.5b` (L250, L285).
  - configured logic: Ollama needs NO API key; `provider === "ollama" || (keyConfigured && gemini)` (L357–360).
  - Ollama detection + `env.OLLAMA_BASE_URL` (L380–388); request path buildOllamaMessages (L641), extractOllamaText (L653),
    HTTP call (L947–1038); providerType gemini|ollama (L743), key required only for non-ollama (L769–771).
  - `verificationHttpStatus` (L1506–1516): 429 quota; **503** for failed/not_configured/mismatch; else 200.
  - Ollama-down reasons: "Ollama is not reachable or not configured." (L1255–1256, L1425–1426).
- **Adapter:** `server/services/aiAdapter.js` — backward-compat forwarder to lib/aiProviders.js (L1–10);
  `getAIConfig` reads parseProviders(env), Ollama baseUrl from `env.OLLAMA_BASE_URL || localhost:11434` (L23–26).
- **/api/ai/status:** `server/server.js:443–475`. **Session-gated: YES** (`sessionGate`, L443). Returns
  `refreshProviderVerification` payload (provider/model/verificationState/providers/latencyMs) with HTTP from
  `verificationHttpStatus` (L464). **No API keys returned**; Ollama baseUrl is loopback (non-secret).
  Legacy Vercel adapter `api/ai-status.js:6–33`: `requireSession` (L15), configuration-only, `aiVerified:false` (L28),
  returns provider/model/configured/reason — **no key or secret URL leak** (reason names the variable, not its value).
- **Env variable NAMES (.env.example, values redacted):** AI_PROVIDERS (L42), AI_MODEL (L47), AI_FALLBACK_MODEL (L50),
  GEMINI_MODEL (L53), GEMINI_FALLBACK_MODEL (L54), OLLAMA_BASE_URL (L57), AI_RATE_LIMIT_PER_MINUTE (L61),
  AI_RESPONSE_CACHE_TTL_MS (L62), AI_MAX_CONCURRENCY (L65), GEMINI_API_KEY (L68). Comments show
  `AI_PROVIDERS=ollama:qwen2.5-coder:1.5b` and "Gemini + Ollama fallback". Read via parseProviders(env)/env.OLLAMA_BASE_URL/env.GEMINI_API_KEY.
- **Existing Ollama/local-provider path: YES** — fully implemented in JS (lib/aiProviders.js). No new adapter needed.
- **AI provider tests:** `tests/aiProviders.test.js` (in npm test, package.json:14); `tests/reliability.test.js`
  (rotation/retry/timeout/fallback/quota; e.g. L252 `[404,"AI_MODEL_UNAVAILABLE",503]`); `tests/health.test.js`
  (reasonCodes AI_PROVIDER_NOT_CONFIGURED L119, NOT_LIVE_VERIFIED L135, QUOTA_EXCEEDED L166); `tests/security.test.js`
  (AI_PROVIDER_NOT_CONFIGURED L461).
- **ollama/ directory:** did NOT exist before this mission; only `ollama/report/` was created for this file.
- **Python/TensorFlow:** Python is used ONLY for `mt5_bridge/bridge.py` (package.json:9). No requirements.txt / Pipfile /
  pyproject.toml; no TensorFlow in source. This is NOT a Python/TensorFlow AI app.
- **Production (Vercel) note:** Vercel cannot reach `127.0.0.1:11434`. A local Ollama can therefore serve ONLY the local
  Hub (dev/api on 127.0.0.1:8000). The Vercel-side `api/ai-status.js` reports configuration only and never claims verification.

---

## 7. Safe integration recommendation

1. **Reuse the existing server-side Ollama provider** (lib/aiProviders.js). Do NOT add a Python adapter — none is needed.
2. **Enable via server-side env only** (no change performed in this audit): `AI_PROVIDERS=ollama:qwen2.5-coder:1.5b`
   (already installed) and `OLLAMA_BASE_URL=http://127.0.0.1:11434`. Optional rotation `ollama:...,gemini:...` for fallback.
3. **Localhost-only:** keep Ollama bound to loopback; the Hub API already binds 127.0.0.1:8000. Never expose 11434 publicly.
4. **Owner-only / no auth bypass:** keep `sessionGate` on /api/ai/status and chat routes; local Ollama is for the signed-in owner on the local Hub.
5. **No keys in the browser:** Ollama needs no key; any Gemini key stays server-side; status payloads return no secret material.
6. **Advisory output only:** DEMO/education; no real trading, no profit promises.
7. **Fail closed when Ollama is down:** existing `verificationHttpStatus` returns 503 with reason
   "Ollama is not reachable or not configured." (lib/aiProviders.js:1255–1256,1425–1426); the UI renders the honest
   NOT_CONFIGURED state (src/App.jsx:1445–1450). Generic error, no stack/URL leak, no false GREEN.
8. **Hardware caution:** CPU-only on Pentium B960; keep models ≤1.5B–3B Q4; expect slow token rates; free RAM before loading ≥1.5B;
   store models on E: (OLLAMA_MODELS), never on the full C: drive.

---

## 8. Command log (exit codes) + remaining blockers

| Command | Exit |
|---|---|
| git branch --show-current | 0 |
| git rev-parse HEAD | 0 |
| git status --short (BEFORE) | 0 |
| test -d ollama / test -f report (STEP 0) | dir no / file no |
| Get-CimInstance Win32_Processor | PS 0 ($LASTEXITCODE empty) |
| Get-CimInstance Win32_ComputerSystem | PS 0 |
| Get-CimInstance Win32_OperatingSystem | PS 0 |
| Get-CimInstance Win32_VideoController | PS 0 |
| nvidia-smi | 127 (command not found) |
| nvidia-smi --query-gpu=... | 127 (command not found) |
| Get-Volume | PS 0 |
| $env:OLLAMA_MODELS / default path | PS 0 |
| ollama --version | 0 |
| ollama list | 0 |
| curl /api/version (5s) | 0 |
| curl /api/tags (5s) | 0 |
| scoped grep ollama/11434/tensorflow | 0 (matches found) |
| find *.py / ls manifests | py only mt5_bridge; manifests absent |
| grep -n ollama in lib/aiProviders.js, aiAdapter.js, .env.example | 0 |
| mkdir -p ollama/report (report guard) | 0 |

Remaining blockers / limitations:
- No discrete GPU → CPU-only inference (limitation, not a verification blocker).
- C: drive 0 bytes free → never place models/cache on C: (OLLAMA_MODELS already on E:).
- ~1.95 GiB free RAM caps practical model size; close apps before loading ≥1.5B.
- Non-installed candidate identifiers/sizes verified against ollama.com/library; RAM/speed figures are ESTIMATES, not tested.
- No model was run or benchmarked (read-only mission).

git status --short (AFTER) is printed in the session final output; the only new path is this report under ollama/report/.
No commit was made.