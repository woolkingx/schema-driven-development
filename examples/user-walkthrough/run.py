"""
SDD Workflow Example — User Entity

Walks through the full agent workflow:
  PERCEIVE → SCHEMA → VALIDATE → DERIVE → IMPLEMENT → VERIFY

Usage:
  python run.py
"""

import json
import sys
from pathlib import Path

# ---------------------------------------------------------------------------
# Phase 1: PERCEIVE — already done. The schema captures the result:
#   Entity=User, fields=[email, age, roles], rules=[email required, roles non-empty]
# ---------------------------------------------------------------------------

SCHEMA_PATH = Path(__file__).parent / "user.schema.json"
VALID_PATH = Path(__file__).parent / "user.valid.json"
INVALID_PATH = Path(__file__).parent / "user.invalid.json"


def load_json(path):
    with open(path) as f:
        return json.load(f)


# ---------------------------------------------------------------------------
# Phase 2: SCHEMA — load the class definition
# ---------------------------------------------------------------------------

schema = load_json(SCHEMA_PATH)
print(f"== Phase 2: SCHEMA loaded — {schema['title']} ==")
print(f"   properties: {list(schema['properties'].keys())}")
print(f"   x-methods:  {list(schema['x-methods'].keys())}")
print(f"   x-tests:    {list(schema['x-tests'].keys())}")
print(f"   x-docs:     {schema['x-docs']['intent']}")
print()


# ---------------------------------------------------------------------------
# Phase 3: VALIDATE — check schema completeness
# ---------------------------------------------------------------------------

def validate_completeness(s):
    """Check all four sections present."""
    errors = []
    if "properties" not in s:
        errors.append("missing properties")
    if "x-methods" not in s:
        errors.append("missing x-methods")
    if "x-tests" not in s:
        errors.append("missing x-tests")
    if "x-docs" not in s:
        errors.append("missing x-docs")

    # Cross-reference: every method has test entry
    methods = set(s.get("x-methods", {}).keys())
    tests = set(s.get("x-tests", {}).keys())
    untested = methods - tests
    if untested:
        errors.append(f"methods without tests: {untested}")

    return errors


print("== Phase 3: VALIDATE ==")
errors = validate_completeness(schema)
if errors:
    print(f"   FAIL: {errors}")
    sys.exit(1)
print("   completeness: PASS")
print("   cross-reference: every method has test entry")
print()


# ---------------------------------------------------------------------------
# Phase 4: DERIVE — generate test cases from x-tests + properties
# ---------------------------------------------------------------------------

def derive_test_value(tag, field_name, properties, method_schema):
    """Derive a concrete test value from a scenario tag + field constraints."""
    prop = properties.get(field_name, {})
    field_type = prop.get("type", "string")
    method_prop = method_schema.get("properties", {}).get(field_name, {})

    if field_type == "integer" or field_type == "number":
        minimum = method_prop.get("minimum", prop.get("minimum", 0))
        return {
            "valid_normal":   minimum + 12,
            "min_boundary":   minimum,
            "below_min":      minimum - 1,
            "above_max":      prop.get("maximum", 999) + 1,
            "null":           None,
            "missing":        "__MISSING__",
            "empty":          0,
            "valid_edge":     minimum,
            "invalid_format": "not-a-number",
        }.get(tag, "__UNKNOWN__")

    if field_type == "array":
        items_enum = prop.get("items", {}).get("enum", ["item"])
        return {
            "valid_normal":   [items_enum[0]],
            "valid_edge":     items_enum[:],        # all valid values
            "missing":        "__MISSING__",
            "empty":          [],
            "null":           None,
        }.get(tag, [items_enum[0]])

    # string / other
    return {
        "valid_normal":   f"test@example.com" if prop.get("format") == "email" else "valid",
        "valid_edge":     f"edge.case+tag@example.com" if prop.get("format") == "email" else "x",
        "missing":        "__MISSING__",
        "empty":          "",
        "null":           None,
        "invalid_format": "not-valid",
    }.get(tag, "default")


def get_primary_field(method_schema, fallback_props):
    """Determine the primary field a method operates on."""
    # Direct properties
    method_props = method_schema.get("properties", {})
    if method_props:
        return list(method_props.keys())[0]
    # allOf — find first sub-schema with properties
    for sub in method_schema.get("allOf", []):
        sub_props = sub.get("properties", {})
        if sub_props:
            return list(sub_props.keys())[0]
        if "required" in sub:
            return sub["required"][0]
    return list(fallback_props.keys())[0]


def derive_tests(s):
    """Derive concrete test cases from x-tests + x-methods + properties."""
    derived = {}
    for method_name, tags in s["x-tests"].items():
        method_schema = s["x-methods"][method_name]
        field = get_primary_field(method_schema, s["properties"])
        cases = []
        for tag in tags:
            value = derive_test_value(tag, field, s["properties"], method_schema)
            expect = tag in ("valid_normal", "min_boundary", "max_boundary", "valid_edge")
            cases.append({"tag": tag, "field": field, "value": value, "expect_pass": expect})
        derived[method_name] = cases
    return derived


print("== Phase 4: DERIVE — test cases from x-tests ==")
test_cases = derive_tests(schema)
for method, cases in test_cases.items():
    print(f"   {method}:")
    for c in cases:
        status = "PASS" if c["expect_pass"] else "FAIL"
        print(f"     {c['tag']:20s} → {c['field']}={c['value']!r:10s} → expect {status}")
print()


# ---------------------------------------------------------------------------
# Phase 5: IMPLEMENT — use schema as object, evaluate x-methods
# ---------------------------------------------------------------------------

def evaluate_method(data, method_schema):
    """Evaluate an x-method body against data. Returns True if data satisfies."""
    props = method_schema.get("properties", {})
    for field, constraints in props.items():
        value = data.get(field)
        if value is None:
            return False
        if "minimum" in constraints and value < constraints["minimum"]:
            return False
        if "maximum" in constraints and value > constraints["maximum"]:
            return False
        if "contains" in constraints:
            target = constraints["contains"].get("const")
            if target not in value:
                return False
    # allOf
    if "allOf" in method_schema:
        for sub in method_schema["allOf"]:
            if not evaluate_method(data, sub):
                return False
            if "required" in sub:
                for req in sub["required"]:
                    if req not in data:
                        return False
    return True


print("== Phase 5: IMPLEMENT — evaluate x-methods ==")
valid_data = load_json(VALID_PATH)
print(f"   data: {valid_data}")
print()

for method_name, method_body in schema["x-methods"].items():
    result = evaluate_method(valid_data, method_body)
    print(f"   {method_name}: {result}")
print()


# ---------------------------------------------------------------------------
# Phase 6: VERIFY — run derived tests, confirm results
# ---------------------------------------------------------------------------

def build_test_data(base_data, field, value):
    """Build test data by modifying one field."""
    if value == "__MISSING__":
        data = {k: v for k, v in base_data.items() if k != field}
        return data
    data = dict(base_data)
    data[field] = value
    return data


print("== Phase 6: VERIFY — run derived tests ==")
base = load_json(VALID_PATH)
all_passed = True

for method_name, cases in test_cases.items():
    method_body = schema["x-methods"][method_name]
    for c in cases:
        test_data = build_test_data(base, c["field"], c["value"])
        actual = evaluate_method(test_data, method_body)
        ok = actual == c["expect_pass"]
        mark = "OK" if ok else "FAIL"
        if not ok:
            all_passed = False
        print(f"   [{mark}] {method_name}.{c['tag']:20s} expected={c['expect_pass']} actual={actual}")

print()
if all_passed:
    print("== RESULT: ALL TESTS PASSED ==")
else:
    print("== RESULT: SOME TESTS FAILED ==")
    sys.exit(1)
