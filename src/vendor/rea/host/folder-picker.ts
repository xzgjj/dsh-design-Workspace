/**
 * Operating-system folder picker for the Host.
 *
 * DeepSeek Harness exposes directory picking as a capability seam
 * (`ctx.directoryPicker`). The desktop Host registers the native backend, which
 * opens a real `IFileOpenDialog` on Windows; a plain Node Host has no Electron
 * `dialog`, so requiring `electron` is only a compatibility fallback. Windows
 * PowerShell is the last resort for Hosts that expose neither seam.
 */

import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { promisify } from 'node:util'

import { ERROR_CODES, ReaError } from '../shared/contract.js'

const runFile = promisify(execFile)
const DIALOG_TIMEOUT_MS = 10 * 60_000

/** Native capability of the Harness directory-picker seam. */
export interface NativeDirectoryPicker {
  capability(): {
    kind: string
    pick?(signal: AbortSignal): Promise<string | null>
  }
}

/** Minimal Electron surface used when the Harness seam is absent. */
export interface ElectronDialogHost {
  dialog: {
    showOpenDialog(
      options: Record<string, unknown>,
    ): Promise<{ canceled: boolean; filePaths: string[] }>
    showOpenDialog(
      parent: unknown,
      options: Record<string, unknown>,
    ): Promise<{ canceled: boolean; filePaths: string[] }>
  }
  parentWindow(): unknown | null
}

/** Injectable seams; production omits the optional members. */
export interface FolderPickerDeps {
  directoryPicker?: NativeDirectoryPicker
  loadElectron?: () => ElectronDialogHost | null
  runWindowsDialog?: (defaultPath?: string) => Promise<string | null>
  platform?: NodeJS.Platform
}

/**
 * Open the native folder chooser, preferring the Harness seam.
 *
 * A canceled dialog resolves to null and never creates state by itself.
 *
 * @param defaultPath - initial folder hint; the Harness seam does not accept
 *   one, so this only reaches the Electron and PowerShell fallbacks.
 * @param deps - host services and test seams.
 * @returns the chosen absolute path, or null when the operator cancels.
 * @throws ReaError `PROVIDER_ERROR` when no native chooser is available or the
 *   chooser cannot open.
 */
export async function pickFolder(
  defaultPath?: string,
  deps: FolderPickerDeps = {},
): Promise<string | null> {
  const directoryPicker = deps.directoryPicker
  if (directoryPicker !== undefined) {
    try {
      const capability = directoryPicker.capability()
      if (capability.kind === 'native' && typeof capability.pick === 'function') {
        const pick = capability.pick.bind(capability)
        try {
          return await withDeadline(pick)
        } catch (caught) {
          // A failed native attempt must not block the remaining fallbacks.
          if (caught instanceof ReaError) throw caught
        }
      }
    } catch (caught) {
      // An unavailable seam is a fallback condition, not a picker failure.
      if (caught instanceof ReaError) throw caught
    }
  }

  const electron = (deps.loadElectron ?? loadElectronDialog)()
  if (electron !== null) return showElectronDialog(electron, defaultPath)

  const platform = deps.platform ?? process.platform
  if (platform === 'win32') {
    return (deps.runWindowsDialog ?? runWindowsFolderDialog)(defaultPath)
  }

  throw new ReaError(
    ERROR_CODES.PROVIDER_ERROR,
    'the operating-system folder dialog is not available in this Host',
  )
}

async function withDeadline(
  pick: (signal: AbortSignal) => Promise<string | null>,
): Promise<string | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), DIALOG_TIMEOUT_MS)
  try {
    return await pick(controller.signal)
  } catch (caught) {
    if (controller.signal.aborted) {
      throw new ReaError(ERROR_CODES.PROVIDER_ERROR, 'the folder dialog did not return in time')
    }
    throw caught
  } finally {
    clearTimeout(timer)
  }
}

async function showElectronDialog(
  electron: ElectronDialogHost,
  defaultPath?: string,
): Promise<string | null> {
  const options = {
    title: '选择工作区文件夹',
    properties: ['openDirectory', 'createDirectory'],
    ...(defaultPath === undefined ? {} : { defaultPath }),
  }
  const parent = electron.parentWindow()
  const result = parent === null
    ? await electron.dialog.showOpenDialog(options)
    : await electron.dialog.showOpenDialog(parent, options)
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0] ?? null
}

const WINDOWS_DIALOG_SCRIPT = [
  'Add-Type -AssemblyName System.Windows.Forms',
  '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
  "$dialog.Description = '选择工作区文件夹'",
  '$dialog.UseDescriptionForTitle = $true',
  '$dialog.ShowNewFolderButton = $true',
  'if ($env:DREA_PICK_START) { $dialog.SelectedPath = $env:DREA_PICK_START }',
  'if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {',
  '  [Console]::Out.Write($dialog.SelectedPath)',
  '}',
].join('\n')

/**
 * Last-resort Windows chooser through Windows PowerShell + WinForms.
 *
 * @param defaultPath - initial folder shown by the dialog.
 * @returns the selected path, or null when canceled.
 * @throws ReaError `PROVIDER_ERROR` when PowerShell cannot run the dialog.
 */
export async function runWindowsFolderDialog(defaultPath?: string): Promise<string | null> {
  const encoded = Buffer.from(WINDOWS_DIALOG_SCRIPT, 'utf16le').toString('base64')
  try {
    const { stdout } = await runFile(
      'powershell.exe',
      ['-NoProfile', '-STA', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
      {
        timeout: DIALOG_TIMEOUT_MS,
        windowsHide: true,
        env: {
          ...process.env,
          ...(defaultPath === undefined ? {} : { DREA_PICK_START: defaultPath }),
        },
      },
    )
    const path = stdout.trim()
    return path === '' ? null : path
  } catch (caught) {
    throw new ReaError(
      ERROR_CODES.PROVIDER_ERROR,
      `the Windows folder dialog failed: ${caught instanceof Error ? caught.message : String(caught)}`,
    )
  }
}

/**
 * Load Electron's dialog only when this Host really is an Electron main
 * process. `require('electron')` otherwise resolves to the executable path.
 */
export function loadElectronDialog(): ElectronDialogHost | null {
  try {
    const electron = createRequire(import.meta.url)('electron') as {
      dialog?: { showOpenDialog?: unknown }
      BrowserWindow?: {
        getFocusedWindow?: () => unknown
        getAllWindows?: () => unknown[]
      }
    }
    if (typeof electron?.dialog?.showOpenDialog !== 'function') return null
    const browserWindow = electron.BrowserWindow
    return {
      dialog: electron.dialog as ElectronDialogHost['dialog'],
      parentWindow: () => {
        if (browserWindow?.getFocusedWindow === undefined) return null
        const focused = browserWindow.getFocusedWindow()
        if (focused !== null && focused !== undefined) return focused
        const windows = browserWindow.getAllWindows?.() ?? []
        return windows[0] ?? null
      },
    }
  } catch {
    return null
  }
}
