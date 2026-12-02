# 测试注册表

`tests/` 下的每个 `*.test.mjs` 必须在这里登记一行；CI 的 registry 关按此表执行，未登记的测试文件直接判红。

| Scope | Level | Runner | Args | Metadata |
| --- | --- | --- | --- | --- |
| `scripts/ci` | unit | node | `tests/ci/ci.test.mjs` | fast |
| `src/host` | unit | node | `tests/unit/request-trust.test.mjs` | fast, isolated |
| `src/host` | integration | node | `tests/integration/status.test.mjs` | fast, fake-ctx |
| `src/client` | unit | node | `tests/unit/client-entry.test.mjs` | fast |
