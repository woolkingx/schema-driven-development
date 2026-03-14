# Quick Start

JSON Schema is an Object DSL. Write a class definition in it. Use it directly as an object.

---

## Step 1: Write the Schema

One file. State + behavior logic + test intent + semantic context — all in one DSL.

**schemas/user.schema.json**:
```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "User",
  "type": "object",

  "properties": {
    "email": {"type": "string", "format": "email"},
    "age":   {"type": "integer", "minimum": 0},
    "roles": {
      "type": "array",
      "items": {"enum": ["admin", "user", "guest"]},
      "minItems": 1,
      "uniqueItems": true
    }
  },
  "required": ["email", "roles"],

  "x-methods": {
    "is_adult": {
      "properties": {"age": {"minimum": 18}}
    },
    "is_admin": {
      "properties": {"roles": {"contains": {"const": "admin"}}}
    }
  },

  "x-tests": {
    "is_adult": ["min_boundary", "below_min", "null", "valid_normal"],
    "is_admin": ["valid_normal", "valid_edge", "missing"]
  },

  "x-docs": {
    "intent":   "Core user entity for authentication and authorization.",
    "category": "auth",
    "notes":    "Email is immutable after creation."
  }
}
```

---

## Step 2: Use it as an Object

### Python — schema2object

```bash
pip install schema2object
```

```python
import json
from schema2object import ObjectTree

schema = json.load(open("schemas/user.schema.json"))
data   = {"email": "alice@example.com", "age": 30, "roles": ["admin"]}

user = ObjectTree(data, schema=schema)

# Dot-access state
user.email          # "alice@example.com"
user.age            # 30

# Draft-07 logic as methods
branch = user.one_of()          # dispatch by oneOf branch
check  = user.if_then()         # conditional branch
clean  = user.project()         # keep only schema-defined fields

# Evaluate x-methods spec
method_schema = user.schema.x_methods.is_adult.to_dict()
check = ObjectTree(user.to_dict(), schema=method_schema)
check.validate()    # True — age >= 18
```

Full reference: `references/python/schema2object.md`

---

### Rust — schema-value

```toml
# Cargo.toml
schema-value = { path = "schema-value" }
serde_json = "1"
```

```rust
use schema_value::SchemaValue;
use serde_json::{json, Value};
use std::fs;

fn main() {
    let schema: Value = serde_json::from_str(
        &fs::read_to_string("schemas/user.schema.json").unwrap()
    ).unwrap();

    let data = json!({
        "email": "alice@example.com",
        "age": 30,
        "roles": ["admin"]
    });

    let user = SchemaValue::new(data, schema.clone());

    // Index access
    assert_eq!(user["email"], json!("alice@example.com"));

    // Draft-07 logic as methods
    let branch = user.one_of().unwrap();   // XOR dispatch
    let clean  = user.project().unwrap();  // SELECT schema fields

    // Validate
    user.validate().unwrap();

    // Evaluate x-methods spec
    let method_schema = schema["x-methods"]["is_adult"].clone();
    let check = SchemaValue::new(user.as_value().clone(), method_schema);
    check.validate().unwrap();   // age >= 18
}
```

Full reference: `references/rust/schema-value.md`

---

## Step 3: CI/CD — Derive Everything Else

Once the schema is complete, CI/CD derives types, docs, and runs contract tests.

**.github/workflows/schema-validation.yml**:
```yaml
name: Schema Validation

on:
  pull_request:
    paths: ["schemas/**"]

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3

      - name: Validate schema syntax
        run: |
          npm install -g ajv-cli
          ajv compile -s schemas/*.json

      - name: Validate examples
        run: |
          ajv validate -s schemas/user.schema.json -d examples/user.valid.json

      - name: Run tests
        run: |
          cargo test          # Rust
          python -m pytest    # Python
```

Full CI/CD reference: `examples/ci-cd-workflow.yml`

---

## What Each Layer Does

```
schemas/user.schema.json    →  class definition (single source of truth)
        ↓
  properties                →  state (fields + constraints)
  x-methods                 →  behavior specs
  x-tests                   →  test intent
  x-docs                    →  semantic context

        ↓ derived by toolchain + LLM

  ObjectTree / SchemaValue  →  object instance (Python / Rust)
  validate()                →  constraint enforcement
  one_of / if_then / ...    →  Draft-07 logic as methods
  CI/CD                     →  types, docs, contract tests
```

---

## Next Steps

- `methodology/sdd-philosophy.md` — why schema = class definition
- `methodology/x-extensions.md` — x- extension spec
- `references/python/schema2object.md` — full Python API
- `references/rust/schema-value.md` — full Rust API
- `SKILL.md` — complete development workflow
