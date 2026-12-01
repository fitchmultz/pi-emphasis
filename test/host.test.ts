import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
	createAgentSessionFromServices,
	createAgentSessionRuntime,
	createAgentSessionServices,
	type ExtensionUIContext,
	InteractiveMode,
	SessionManager,
	SettingsManager,
} from "@earendil-works/pi-coding-agent";
import { resetCapabilitiesCache, setCapabilities, stripTerminalSequences, type Terminal } from "@earendil-works/pi-tui";

test("Pi loads Emphasis, styles only replies, and recolors the existing reply after a live theme switch", { timeout: 10_000 }, async (t) => {
	const entry = new URL(import.meta.resolve("@earendil-works/pi-coding-agent"));
	if (process.env.PI_HOST_INDEX) {
		assert.equal(realpathSync(fileURLToPath(entry)), realpathSync(process.env.PI_HOST_INDEX));
	}
	if (process.env.PI_COMPAT_EXPECTED_PACKAGE_DIR) {
		assert.equal(realpathSync(fileURLToPath(new URL("..", entry))), realpathSync(process.env.PI_COMPAT_EXPECTED_PACKAGE_DIR));
	}
	if (process.env.PI_COMPAT_EXPECTED_VERSION) {
		const manifest: { version: string } = JSON.parse(readFileSync(new URL("../package.json", entry), "utf8"));
		assert.equal(manifest.version, process.env.PI_COMPAT_EXPECTED_VERSION);
	}

	const dir = mkdtempSync(join(tmpdir(), "pi-emphasis-test-"));
	const offline = process.env.PI_OFFLINE;
	process.env.PI_OFFLINE = "1";
	t.after(() => {
		if (offline === undefined) delete process.env.PI_OFFLINE;
		else process.env.PI_OFFLINE = offline;
		resetCapabilitiesCache();
		rmSync(dir, { recursive: true, force: true });
	});
	setCapabilities({ images: null, trueColor: true, hyperlinks: true });

	let ui: ExtensionUIContext | undefined;
	let hasRenderHook = false;
	const sessionManager = SessionManager.inMemory(dir);
	const path = "/tmp/name→part";
	sessionManager.appendMessage({ role: "user", content: "USER [[Completed]]", timestamp: 1 });
	sessionManager.appendMessage({
		role: "assistant",
		content: [
			{ type: "thinking", thinking: "THINKING [[Completed]]" },
			{ type: "text", text: `**Cause:** REPLY [[Completed]]\n\nSee ${path} and **${path}**.` },
		],
		api: "openai-responses",
		provider: "openai",
		model: "gpt-4o-mini",
		usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
		stopReason: "stop",
		timestamp: 2,
	});
	const runtime = await createAgentSessionRuntime(async ({ cwd, agentDir, sessionManager }) => {
		const services = await createAgentSessionServices({
			cwd,
			agentDir,
			settingsManager: SettingsManager.inMemory({ quietStartup: true, hideThinkingBlock: false }),
			resourceLoaderOptions: {
				additionalExtensionPaths: [fileURLToPath(new URL("../index.ts", import.meta.url))],
				noExtensions: true,
				noSkills: true,
				noPromptTemplates: true,
				noThemes: true,
				noContextFiles: true,
				extensionFactories: [(pi) => {
					hasRenderHook = "registerMarkdownRenderDecorator" in pi;
					pi.on("session_start", (_event, ctx) => { ui = ctx.ui; });
				}],
			},
		});
		return { ...await createAgentSessionFromServices({ services, sessionManager }), services, diagnostics: services.diagnostics };
	}, { cwd: dir, agentDir: dir, sessionManager });

	let output = "";
	let onPill: (() => void) | undefined;
	const waitForPill = () => output.includes("\u00a0Done")
		? Promise.resolve()
		: new Promise<void>((resolve) => { onPill = resolve; });
	const noop = () => {};
	const terminal: Terminal = {
		columns: 100,
		rows: 30,
		kittyProtocolActive: false,
		start: noop, stop: noop, moveBy: noop, hideCursor: noop, showCursor: noop,
		clearLine: noop, clearFromCursor: noop, clearScreen: noop, setTitle: noop, setProgress: noop, setProgramStatus: noop,
		async drainInput() {},
		write(data) {
			output += data;
			if (onPill && output.includes("\u00a0Done")) {
				onPill();
				onPill = undefined;
			}
		},
	};
	const mode = new InteractiveMode(runtime, { terminal, tuiMode: "regular", initialThemeSetting: "dark" });
	try {
		await mode.init();
		assert.ok(ui);
		const liveTheme = ui.theme;
		const dark = liveTheme.getBgAnsi("toolSuccessBg");
		await waitForPill();
		const visible = stripTerminalSequences(output);
		assert.match(visible, /USER \[\[Completed\]\]/);
		assert.match(visible, /THINKING \[\[Completed\]\]/);
		assert.match(visible, /\uf0e7 Cause: REPLY \ue0b6\uf00c\u00a0Done\ue0b4/);
		assert.ok(output.includes(dark));
		if (hasRenderHook) {
			const targets = [...output.matchAll(/\x1b\]8;;(file:[^\x1b]+)\x1b\\/g)]
				.map((match) => match[1]).filter((target) => target.startsWith("file:///tmp/name"));
			assert.deepEqual(targets, [pathToFileURL(path).href, pathToFileURL(path).href]);
		}

		output = "";
		assert.equal(ui.setTheme("light").success, true);
		assert.equal(ui.theme, liveTheme);
		const light = liveTheme.getBgAnsi("toolSuccessBg");
		assert.notEqual(light, dark);
		await waitForPill();
		assert.match(stripTerminalSequences(output), /REPLY \ue0b6\uf00c\u00a0Done\ue0b4/);
		assert.ok(output.includes(light));
		assert.ok(!output.includes(dark));
	} finally {
		await mode.stop("resume-hint");
		await runtime.dispose();
	}
});
