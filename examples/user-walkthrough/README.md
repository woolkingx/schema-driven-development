# User Walkthrough

Complete SDD workflow in one script. No external dependencies.

## Run

```bash
python run.py
```

## What It Does

Walks through all six agent workflow phases:

| Phase | What happens |
|-------|-------------|
| PERCEIVE | (Already captured in schema) |
| SCHEMA | Load `user.schema.json` — properties + x-methods + x-tests + x-docs |
| VALIDATE | Check completeness, cross-reference methods ↔ tests |
| DERIVE | Generate 10 concrete test cases from x-tests + property constraints |
| IMPLEMENT | Evaluate x-methods against data |
| VERIFY | Run all derived tests, confirm pass/fail |

## Files

- `user.schema.json` — complete class definition (the single source of truth)
- `user.valid.json` — valid example data
- `user.invalid.json` — invalid example data
- `run.py` — workflow execution (zero dependencies, stdlib only)
