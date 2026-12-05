# 测试注册表
`tests/` 下的每个 `*.test.mjs` 必须在这里登记一行；CI 的 registry 关按此表执行，未登记的测试文件直接判红。
| Scope | Level | Runner | Args | Metadata |
| --- | --- | --- | --- | --- |
| `scripts/ci` | unit | node | `tests/ci/ci.test.mjs` | fast |
| `src/host` | unit | node | `tests/unit/request-trust.test.mjs` | fast, isolated |
| `src/host` | integration | node | `tests/integration/status.test.mjs` | fast, fake-ctx |
| `src/client` | unit | node | `tests/unit/model-route.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/client-entry.test.mjs` | fast |
| `src/shared` | unit | node | `tests/unit/contract.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/contract-routes.test.mjs` | fast, isolated |
| `src/host` | unit | node | `tests/unit/status-degradation.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/ops.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/client-panel.test.mjs` | fast, fake-ctx |
| `src/client` | unit | node | `tests/unit/client-heartbeat.test.mjs` | fast, fake-ctx |
| `src/client` | unit | node | `tests/unit/theme.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/client-place-pill.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/nav-mode.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/conversation-composer.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/conversation-sessions.test.mjs` | fast, isolated |
| `src/host` | unit | node | `tests/unit/export-dest.test.mjs` | fast, tmpdir |
| `src/client` | unit | node | `tests/unit/conversation-picker.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/conversation-workspace.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/conversation-registry.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/station-workspace-layout.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/station-profile.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/station-workspace-route.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/start-split-layout.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/export-dialog.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/conversation-inline.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/settings-export.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/web-samples.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/annotation-brief.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/annotation-dispatch.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/station-composer-width.test.mjs` | fast, isolated |
| `src/host` | integration | node | `tests/integration/stations-export-dest.test.mjs` | fast, tmpdir |
| `src/shared` | unit | node | `tests/unit/motion.test.mjs` | fast, isolated |
| `src/host` | unit | node | `tests/unit/thread-store.test.mjs` | fast, tmpdir |
| `src/host` | unit | node | `tests/unit/model-chat.test.mjs` | fast, fake-ctx |
| `src/host` | unit | node | `tests/unit/config-max-tokens.test.mjs` | fast, isolated |
| `src/host` | integration | node | `tests/integration/conversation-mechanism.test.mjs` | fast, fake-ctx, tmpdir |
| `src/host` | integration | node | `tests/integration/chat-api.test.mjs` | fast, fake-ctx |
| `src/host` | integration | node | `tests/integration/status-channels.test.mjs` | fast, fake-ctx |
| `scripts/ci` | unit | node | `tests/unit/launch-contract.test.mjs` | fast, isolated |
| `src/host` | unit | node | `tests/unit/storage-paths.test.mjs` | fast, isolated |
| `src/host` | unit | node | `tests/unit/project-repo.test.mjs` | fast, tmpdir |
| `src/host` | unit | node | `tests/unit/library-repo.test.mjs` | fast, tmpdir |
| `src/host` | unit | node | `tests/unit/migrate.test.mjs` | fast, tmpdir |
| `src/host` | unit | node | `tests/unit/gc.test.mjs` | fast, tmpdir |
| `src/host` | integration | node | `tests/integration/projects-api.test.mjs` | fast, fake-ctx |
| `src/host` | unit | node | `tests/unit/frames.test.mjs` | fast, isolated |
| `src/host` | unit | node | `tests/unit/engine-adapter.test.mjs` | fast, tmpdir |
| `src/host` | integration | node | `tests/integration/ppt-api.test.mjs` | fast, fake-ctx |
| `src/shared` | unit | node | `tests/unit/station-payload.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/station-diff.test.mjs` | fast, isolated |
| `src/host` | integration | node | `tests/integration/stations-api.test.mjs` | fast, fake-ctx |
| `src/cli` | integration | node | `tests/integration/cli.test.mjs` | slow, fake-ctx |
| `locale` | unit | node | `tests/unit/locale-keys.test.mjs` | fast, isolated |
| `src/host` | unit | node | `tests/unit/recovery.test.mjs` | fast, tmpdir |
| `src/host` | unit | node | `tests/unit/agent-preset.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/deck-plan.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/web-page.test.mjs` | fast, isolated |
| `src/host` | unit | node | `tests/unit/web-engine.test.mjs` | fast, tmpdir |
| `src/host` | unit | node | `tests/unit/style-catalog.test.mjs` | fast, isolated |
| `src/host` | unit | node | `tests/unit/export-queue.test.mjs` | fast, isolated |
| `src/host` | integration | node | `tests/integration/engine-routes.test.mjs` | fast, tmpdir |
| `src/host/conversation` | integration | node | `tests/integration/rea-routes.test.mjs` | fast, fake-ctx |
| `src/client/conversation` | unit | node | `tests/unit/conversation-view.test.mjs` | fast, isolated |
| `src/host/services` | integration | node | `tests/integration/annotations-api.test.mjs` | fast, tmpdir, fake-ctx |
| `src/host/routes` | integration | node | `tests/integration/page-assets.test.mjs` | fast, tmpdir, fake-ctx |
| `src/client/web` | unit | node | `tests/unit/web-preview.test.mjs` | fast, isolated |
| `src/client/canvas` | unit | node | `tests/unit/canvas-view.test.mjs` | fast, isolated |
| `src/host/routes` | integration | node | `tests/integration/canvas-legacy-removed.test.mjs` | fast, tmpdir, fake-ctx |
| `src/shared` | unit | node | `tests/unit/settings.test.mjs` | fast, isolated |
| `src/host/routes` | integration | node | `tests/integration/settings-api.test.mjs` | fast, tmpdir, fake-ctx |
| `src/host/conversation` | unit | node | `tests/unit/model-catalog.test.mjs` | fast, isolated |
| `src/host/routes` | integration | node | `tests/integration/media-api.test.mjs` | fast, tmpdir, fake-ctx |
| `src/host` | unit | node | `tests/unit/host-seam.test.mjs` | fast, isolated |
| `src/client/settings` | unit | node | `tests/unit/settings-image-panel.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/client-fetch.test.mjs` | fast, isolated |
| `src/host/conversation` | integration | node | `tests/integration/rea-catalog.test.mjs` | fast, fake-ctx |
| `src/host/trace` | unit | node | `tests/unit/trace.test.mjs` | fast, isolated |
| `src/host/routes` | integration | node | `tests/integration/trace-api.test.mjs` | fast, fake-ctx |
| `src/cli` | unit | node | `tests/unit/trace-cli.test.mjs` | fast, isolated |
| `src/client/settings` | unit | node | `tests/unit/settings-dialog.test.mjs` | fast, isolated |
| `src/client/conversation` | unit | node | `tests/unit/conversation-activity.test.mjs` | fast, isolated |
| `src/client/conversation` | unit | node | `tests/unit/conversation-questions.test.mjs` | fast, isolated |
| `src/client/conversation` | unit | node | `tests/unit/conversation-files.test.mjs` | fast, isolated |
| `src/client/conversation` | unit | node | `tests/unit/conversation-works.test.mjs` | fast, isolated |
| `src/client/conversation` | unit | node | `tests/unit/conversation-models.test.mjs` | fast, isolated |
| `src/client/conversation` | unit | node | `tests/unit/conversation-skills.test.mjs` | fast, isolated |
| `src/client/conversation` | unit | node | `tests/unit/conversation-subagents.test.mjs` | fast, isolated |
| `src/host/conversation` | unit | node | `tests/unit/design-agent.test.mjs` | fast, isolated |
| `src/host/conversation` | unit | node | `tests/unit/page-tools.test.mjs` | fast, isolated |
| `src/client/conversation` | unit | node | `tests/unit/inline-host.test.mjs` | fast |
| `src/host/conversation` | unit | node | `tests/unit/skill-catalog.test.mjs` | fast, isolated |
| `src/host/conversation` | unit | node | `tests/unit/design-skills.test.mjs` | fast, tmpdir |
| `src/host/conversation` | unit | node | `tests/unit/effort-relay.test.mjs` | fast, isolated |
| `src/host/conversation` | unit | node | `tests/unit/effort-relay-scope.test.mjs` | fast, isolated |
| `src/host/conversation` | integration | node | `tests/integration/rea-effort-stale.test.mjs` | fast, fake-ctx, tmpdir |
| `src/host/conversation` | integration | node | `tests/integration/chat-budget.test.mjs` | fast, fake-ctx, tmpdir |
| `src/client` | unit | node | `tests/unit/client-locale-parity.test.mjs` | fast, isolated |
| `src/client/conversation` | unit | node | `tests/unit/conversation-style-shards.test.mjs` | fast, isolated |
| `scripts/vendor-drawai` | unit | node | `tests/ci/vendor-drawai.test.mjs` | fast, isolated |
| `src/host` | integration | node | `tests/integration/canvas-drawai-api.test.mjs` | fast, tmpdir |
| `src/client/canvas` | unit | node | `tests/unit/canvas-save.test.mjs` | fast, isolated |
| `src/canvas-drawai` | unit | node | `tests/unit/canvas-save-bridge.test.mjs` | fast, tmpdir, fake-ctx |
| `src/canvas-drawai` | unit | node | `tests/unit/canvas-save-state.test.mjs` | fast, fake-ctx |
| `src/host/routes` | integration | node | `tests/integration/canvas-save-closure.test.mjs` | fast, tmpdir, fake-ctx |
| `scripts/vendor-drawai` | unit | node | `tests/unit/canvas-vendor-fix.test.mjs` | fast, isolated |
| `src/host/routes` | integration | node | `tests/integration/canvas-protocol-repair.test.mjs` | fast, tmpdir, fake-ctx |
| `src/shared` | unit | node | `tests/unit/card-plan.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/card-render.test.mjs` | fast, isolated |
| `src/host/services` | integration | node | `tests/integration/card-engine.test.mjs` | fast, tmpdir, fake-ctx |
| `src/client/conversation` | unit | node | `tests/unit/conversation-scroll.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/conversation-live.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/conversation-dialogue.test.mjs` | fast, isolated |
| `src/host/conversation` | unit | node | `tests/unit/sse-response.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/bridge-contract.test.mjs` | fast, isolated |
| `src/host/bridge` | unit | node | `tests/unit/bridge-policy.test.mjs` | fast, isolated |
| `src/host/bridge` | unit | node | `tests/unit/bridge-log.test.mjs` | fast, tmpdir |
| `src/cli` | unit | node | `tests/unit/bridge-cli.test.mjs` | fast, tmpdir |
| `src/host/bridge` | integration | node | `tests/integration/bridge-api.test.mjs` | fast, tmpdir |
| `src/host/bridge` | integration | node | `tests/integration/bridge-stdio.test.mjs` | fast, tmpdir |
| `src/host` | integration | node | `tests/integration/settings-save-root.test.mjs` | fast, tmpdir |
| `src/client` | unit | node | `tests/unit/bridge-ui.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/conversation-inline-question.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/conversation-question-nav.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/work-navigation.test.mjs` | fast, isolated |
| `src/client/browser` | unit | node | `tests/unit/browser-dock.test.mjs` | fast, isolated |
| `src/client/browser` | unit | node | `tests/unit/browser-tabs.test.mjs` | fast, isolated |
| `src/client/browser` | unit | node | `tests/unit/browser-tab-strip.test.mjs` | fast, isolated |
| `src/client/browser` | unit | node | `tests/unit/browser-view.test.mjs` | fast, isolated |
| `src/client/browser` | unit | node | `tests/unit/annotation-zoom.test.mjs` | fast, isolated |
| `src/client/station` | unit | node | `tests/unit/station-dock.test.mjs` | fast, isolated |
| `src/client/station` | unit | node | `tests/unit/station-dock-layout.test.mjs` | fast, isolated |
| `src/client/station` | unit | node | `tests/unit/station-save-actions.test.mjs` | fast, isolated |
| `src/client/conversation` | unit | node | `tests/unit/conversation-chat-bridge.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/ppt-plan.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/ppt-frame.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/new-project-panel.test.mjs` | fast, isolated |
| `src/host/services` | unit | node | `tests/unit/deck-job.test.mjs` | fast, tmpdir |
| `src/shared` | unit | node | `tests/unit/ppt-pick.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/ppt-review.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/ppt-data.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/ppt-workbench.test.mjs` | fast, isolated |
| `src/host/services` | unit | node | `tests/unit/theme-store.test.mjs` | fast, tmpdir |
| `src/host` | integration | node | `tests/integration/ppt01.test.mjs` | fast, tmpdir |
| `src/host` | e2e | node | `tests/e2e/ppt-workbench.test.mjs` | slow, tmpdir, needs-browser |
| `src/shared` | unit | node | `tests/unit/ppt-export.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/ppt-stage.test.mjs` | fast, isolated |
| `src/shared` | unit | node | `tests/unit/ppt-layouts.test.mjs` | fast, isolated |
| `src/host` | integration | node | `tests/integration/ppt-upload.test.mjs` | fast, tmpdir, isolated, needs-host |
| `src/cli` | unit | node | `tests/unit/ppt01-cli.test.mjs` | fast, tmpdir, isolated, needs-host |
| `src/host` | e2e | node | `tests/e2e/ppt-flow.test.mjs` | slow, tmpdir, needs-host |
| `src/client` | e2e | node | `tests/e2e/workbench-mount.test.mjs` | slow, tmpdir, needs-browser |
| `src/client` | unit | node | `tests/unit/canvas-page-layer.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/canvas-split.test.mjs` | fast, isolated |
| `src/host` | unit | node | `tests/unit/derived-artifact.test.mjs` | fast, tmpdir, isolated |
| `src/shared` | unit | node | `tests/unit/frame-id.test.mjs` | fast, isolated |
| `src/host` | unit | node | `tests/unit/project-repo-errors.test.mjs` | fast, tmpdir, isolated |
| `src/host` | integration | node | `tests/integration/stations-write-closure.test.mjs` | fast, tmpdir |
| `src/host` | unit | node | `tests/unit/json-body-limit.test.mjs` | fast, isolated |
| `src/host` | integration | node | `tests/integration/http-body-limit.test.mjs` | fast, tmpdir, needs-host |
| `src/shared` | unit | node | `tests/unit/station-kind.test.mjs` | fast, isolated |
| `src/host` | unit | node | `tests/unit/station-repo-injection.test.mjs` | fast, tmpdir, isolated |
| `src/shared` | unit | node | `tests/unit/ppt-pick-table.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/conversation-skills-parse.test.mjs` | fast, isolated |
| `src/client` | unit | node | `tests/unit/bridge-sections.test.mjs` | fast, isolated |
| `src/host` | unit | node | `tests/unit/error-codes-assert.test.mjs` | fast, tmpdir, isolated |
| `src/client/conversation` | unit | node | `tests/unit/question-flow.test.mjs` | fast, isolated |
| `src/host` | integration | node | `tests/integration/transport-sse.test.mjs` | fast, tmpdir, needs-host |
