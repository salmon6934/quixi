import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const POWERSHELL_EXE = 'powershell.exe';
const MAX_TEXT_LENGTH = 2000;

export function createTypeTextTool({ execFileFn = execFileAsync } = {}) {
  return {
    name: 'type_text',
    description:
      'Types or dictates text into the currently focused Windows application/input field. Optionally presses Enter afterward.',
    permissionLevel: 'action',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          minLength: 1,
          maxLength: MAX_TEXT_LENGTH,
          description: 'The exact text to type into the active window.',
        },
        pressEnter: {
          type: 'boolean',
          description: 'Optional. True to press Enter after typing the text.',
        },
      },
      required: ['text'],
      additionalProperties: false,
    },
    async execute({ text, pressEnter = false }) {
      const value = typeof text === 'string' ? text : '';
      if (!value.trim()) {
        const err = new Error('Text to type cannot be empty.');
        err.code = 'INVALID_TYPE_TEXT';
        throw err;
      }
      if (value.length > MAX_TEXT_LENGTH) {
        const err = new Error(`Text exceeds maximum length of ${MAX_TEXT_LENGTH} characters.`);
        err.code = 'INVALID_TYPE_TEXT';
        throw err;
      }
      if (process.platform !== 'win32') {
        const err = new Error('type_text is only supported on Windows.');
        err.code = 'UNSUPPORTED_PLATFORM';
        throw err;
      }

      // Base64-encode UTF-8 so arbitrary quotes, newlines, and SendKeys metacharacters cannot inject or break PowerShell.
      const encoded = Buffer.from(value, 'utf8').toString('base64');
      const enterStep = pressEnter ? "Start-Sleep -Milliseconds 30; [System.Windows.Forms.SendKeys]::SendWait('{ENTER}');" : '';
      const script = [
        'Add-Type -AssemblyName System.Windows.Forms;',
        `$text = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'));`,
        'Set-Clipboard -Value $text;',
        'Start-Sleep -Milliseconds 30;',
        "[System.Windows.Forms.SendKeys]::SendWait('^v');",
        enterStep,
      ]
        .filter(Boolean)
        .join(' ');

      await execFileFn(
        POWERSHELL_EXE,
        ['-NoProfile', '-NonInteractive', '-STA', '-Command', script],
        { windowsHide: true, timeout: 10_000 }
      );

      return {
        typed: true,
        length: value.length,
        pressEnter: Boolean(pressEnter),
        message: pressEnter ? 'Done! Typed the text and pressed Enter.' : 'Done! Typed the text.',
      };
    },
  };
}

export const typeTextTool = createTypeTextTool();
