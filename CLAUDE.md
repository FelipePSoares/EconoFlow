# CLAUDE.md

Read [AGENTS.md](AGENTS.md) first. It contains the shared hard rules, routing table and most-used
commands. Use the [documentation index](docs/README.md) to open only the architecture or
requirements pages relevant to the change.

## Claude Code workflow

The shared four-step workflow in [AGENTS.md](AGENTS.md) applies, except for the Step 4 override
below. Keep the definition of done in [the workflow guide](docs/development/workflow.md).

### Step 4 — Code review gate

Once all tests are green and lint is clean, spawn the `codereview` subagent (defined in
[.claude/agents/codereview.md](.claude/agents/codereview.md)). It runs in a fresh, isolated context
with no knowledge of the implementation, which makes the review objective.

1. Read the report the subagent returns.
2. Fix **every item listed under "Action Items"** — these are blocking.
3. Re-run the relevant tests after each fix to confirm nothing regressed.
4. Spawn `codereview` again and repeat until the report shows **no Action Items**.

The task is not complete until the codereview report has no Action Items. In Claude Code this gate
replaces the architecture self-review checklist in AGENTS.md Step 4; the reviewer still checks
those architecture rules.

## Where to look

| Need | Read |
|---|---|
| Architecture by layer or concern | [docs/architecture/_index.md](docs/architecture/_index.md) |
| Behaviour by feature domain | [docs/requirements/_index.md](docs/requirements/_index.md) |
| Commands, local setup and releases | [docs/development/_index.md](docs/development/_index.md) |
| Security and CRA material | [docs/security/_index.md](docs/security/_index.md) |
