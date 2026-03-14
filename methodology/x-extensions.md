# x- Extensions Reference

JSON Schema Draft-07 is an Object DSL — type system, logic, composition, control flow.
It can express state definitions and method body logic natively.

Three `x-` extensions add the namespaces the DSL lacks:
method namespace, test namespace, and semantic namespace.

All extensions are Draft-07 compatible: standard validators ignore them,
SDD toolchain reads them fully.

---

## What the DSL Already Has

Draft-07 as a DSL provides:

```
Type system           type / format / enum / const / minimum / pattern    ✓
Composition           properties / items / definitions / $ref             ✓
Logic                 allOf (AND) / anyOf (OR) / oneOf (XOR) / not (NOT) ✓
Control flow          if / then / else / dependencies                     ✓
```

This covers state definition and method body logic.
What the DSL lacks are three namespaces to organize a class:

| Missing Namespace | What It Provides | Added By |
|---|---|---|
| Method namespace — where to attach behavior to the class | Method names mapped to Draft-07 logic bodies | `x-methods` |
| Test namespace — which boundaries matter for each method | Scenario tags per method | `x-tests` |
| Semantic namespace — structured intent for toolchain + LLM | Intent, category, notes | `x-docs` |

---

## x-methods

**Purpose**: Restore the method namespace that serialization removed. Method bodies written in Draft-07 logic — the same logical operators JS methods use, expressed as declarative specs.

```json
"x-methods": {
  "<method_name>": { <Draft-07 schema as method body> }
}
```

Method bodies use native Draft-07 operators:

```json
"x-methods": {
  "is_adult": {
    "properties": {
      "age": {"minimum": 18}
    }
  },

  "has_valid_email": {
    "properties": {
      "email": {"format": "email", "minLength": 1}
    }
  },

  "normalize_email": {
    "if":   {"properties": {"email": {"pattern": "[A-Z]"}}},
    "then": {"properties": {"email": {"pattern": "^[a-z0-9._%+\\-]+@[a-z0-9.\\-]+\\.[a-z]{2,}$"}}}
  },

  "classify_age": {
    "oneOf": [
      {"properties": {"age": {"maximum": 17}}, "title": "minor"},
      {"properties": {"age": {"minimum": 18, "maximum": 64}}, "title": "adult"},
      {"properties": {"age": {"minimum": 65}}, "title": "senior"}
    ]
  }
}
```

**Toolchain behavior**: execute method body as a Draft-07 schema validation against the object.

**LLM behavior**: read method name + body to understand class behavior semantics.

**Rules**:
- Method names use `snake_case`
- Method body must be valid Draft-07 (no invented syntax)
- Method body is a spec — toolchain and LLM implement from it, not execute it literally
- Cross-method reference: `$ref: "#/x-methods/method_name"`

---

## x-tests

**Purpose**: Restore test intent. JS objects had implicit knowledge of what to test; serialization lost it. `x-tests` makes that intent explicit and machine-readable.

```json
"x-tests": {
  "<method_name>": ["<scenario_tag>", ...]
}
```

Standard scenario tags:

| Tag | Meaning |
|-----|---------|
| `null` | field is null |
| `missing` | required field absent |
| `empty` | empty string / empty array |
| `min_boundary` | exactly at minimum |
| `max_boundary` | exactly at maximum |
| `below_min` | one step below minimum |
| `above_max` | one step above maximum |
| `invalid_format` | wrong format (email, uuid, date-time) |
| `valid_normal` | typical valid case |
| `valid_edge` | valid but unusual |

Example:

```json
"x-tests": {
  "is_adult": [
    "min_boundary",
    "below_min",
    "valid_normal",
    "null"
  ],
  "has_valid_email": [
    "invalid_format",
    "empty",
    "missing",
    "valid_normal"
  ],
  "normalize_email": [
    "valid_normal",
    "valid_edge"
  ]
}
```

**Toolchain behavior**: generate test cases from scenario tags + field constraints in `properties`.

**LLM behavior**: understand which boundaries the author considers important.

**Rules**:
- Tags are enumerated, not freeform — use standard tags above
- Custom scenarios allowed as `"custom:<description>"` when standard tags insufficient
- If a method has no entry in `x-tests`, assume `["valid_normal"]` only

---

## x-docs

**Purpose**: Restore semantic context. A JS developer knew why a method existed; that knowledge never made it into JSON. `x-docs` captures intent, category, and non-obvious constraints in a structured form both toolchain and LLM can consume.

```json
"x-docs": {
  "intent":   "<why this object exists — business reason>",
  "category": "<logical grouping for doc generation>",
  "notes":    "<anything that affects behavior but isn't obvious from schema>"
}
```

Example:

```json
"x-docs": {
  "intent":   "Core user entity. Email is the canonical identifier across all services.",
  "category": "auth",
  "notes":    "Age absence means unknown, not zero. Do not default to 0. In GDPR regions, age collection requires explicit consent."
}
```

Field-level `x-docs` (inside a property):

```json
"properties": {
  "age": {
    "type": "integer",
    "minimum": 0,
    "x-docs": {
      "intent": "Actual age in years for eligibility checks and personalization.",
      "notes":  "Negative values rejected — no business meaning. Absence is valid."
    }
  }
}
```

**Toolchain behavior**: inject into generated documentation, organized by `category`.

**LLM behavior**: primary context for understanding intent before generating code, tests, or docs.

**Rules**:
- `intent` is required at object level, optional at field level
- `category` is optional — used for doc organization
- `notes` is for non-obvious constraints or cross-cutting concerns
- Do not repeat what the schema already expresses (no "email must be valid email format")

---

## Complete Example

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "User",
  "type": "object",

  "properties": {
    "email": {
      "type": "string",
      "format": "email",
      "x-docs": {
        "intent": "Canonical identifier. Used for login and all cross-service references."
      }
    },
    "age": {
      "type": "integer",
      "minimum": 0,
      "x-docs": {
        "intent": "Actual age in years.",
        "notes":  "Absence means unknown. Never default to 0."
      }
    },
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
    },
    "has_complete_profile": {
      "allOf": [
        {"required": ["email", "age", "roles"]},
        {"properties": {"age": {"minimum": 0}}}
      ]
    }
  },

  "x-tests": {
    "is_adult": ["min_boundary", "below_min", "null", "valid_normal"],
    "is_admin": ["valid_normal", "valid_edge", "missing"],
    "has_complete_profile": ["valid_normal", "missing", "valid_edge"]
  },

  "x-docs": {
    "intent":   "Core user entity for authentication and authorization.",
    "category": "auth",
    "notes":    "Email is immutable after creation. Role changes require audit log."
  }
}
```

---

## What x- Extensions Do Not Cover

- **Execution order** between methods — toolchain decides, or declare in `x-docs.notes`
- **Side effects** (write to DB, send email) — out of scope, belongs in application layer
- **Inter-schema method calls** — use `$ref` to reference definitions, standard Draft-07

The goal is to restore the complete JS object — state, behavior, intent — in a form
that both toolchain and LLM can read without translation.
