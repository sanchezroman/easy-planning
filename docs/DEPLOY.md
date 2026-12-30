# Deploy — local install on two Windows machines

Decision: **no hosted server.** The app is installed locally on two machines: the owner's brother's
laptop, and a school computer where the brother is the IT teacher, so installs are permitted.

## Requirements
- Windows 10 or 11, 64-bit
- Node.js 20 LTS or 22 (tested on 22.23.2)
- A stable internet connection: every generation calls the model API and takes 3-4 minutes

## What to copy
Copy the project folder, excluding:
- `node_modules/` (rebuilt by npm install)
- `.next/` (rebuilt by npm run build)
- `out/` (generated artifacts and test data)
- `docs/` and `scripts/` (development material, not needed to run)

## Install, once per machine
Open PowerShell in the project folder:

```
npm install
npm run build
npm start
```

`npm start` serves the app at http://localhost:3100.

## start.bat
Put this beside package.json so the teacher has one file to double-click:

```
@echo off
cd /d "%~dp0"
if not exist .next\BUILD_ID (
  echo First run: building once, this takes a few minutes...
  call npm run build
)
start "" http://localhost:3100
call npm start
```

The terminal window must stay open. `npm start` runs in it, so closing that window stops the app.
Minimise it, do not close it.


## .env
Place it in the project root, beside package.json. Three variables, no quotes:

```
LLM_BASE_URL=https://api.example.com/v1
LLM_MODEL=model-name
LLM_API_KEY=sk-...
```

Never email this file or put it in a shared folder.

## API keys: one per machine
Issue a separate key for each machine, each with its own spending cap, so that:
- usage is attributable to a machine;
- one machine going wrong cannot drain the other's budget;
- either key can be revoked without breaking the other install.

Set the cap before the first run. At 3-4 minutes per generation, a full day of classroom use is
tens of generations, not thousands.

## Smoke test, once per machine
1. `start.bat` opens the browser and the app loads.
2. One full generation completes and returns a plan (expect 3-4 minutes; do not click twice).
3. Export produces a DOCX that opens in Word, with eight Part II rows and no em dashes.
4. A plan with a deliberately broken answer key is refused by the check screen.

## When a generation finishes but export is blocked

Some plans come back with named defects: the plan is visible and readable, but the export button is
refused until the defects are cleared. This is expected, not a fault.

The teacher's action is to **generate again** from the same inputs. That costs another 3-4 minutes.
Nothing is lost: the blocked plan stays on screen to read while the new one runs, and about one case
in twelve needs this (3 of 35 generations in the reference sweep).



