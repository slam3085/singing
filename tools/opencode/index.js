import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify, stripVTControlCharacters } from 'node:util';

const exec = promisify(execFile);

function compact(value) {
  const lines = stripVTControlCharacters(value).trim().split('\n');
  return (
    lines.length > 75 ? [...lines.slice(0, 60), '… output truncated …', ...lines.slice(-14)] : lines
  )
    .join('\n')
    .slice(0, 6500);
}

export default {
  id: 'singing-engineering',
  async setup(context) {
    const cwd = context.location.directory;
    async function run(script, args, signal) {
      try {
        const result = await exec('npm', ['run', script, '--', ...args], {
          cwd,
          signal,
          timeout: 120_000,
          maxBuffer: 1024 * 1024,
          env: { ...process.env, NO_COLOR: '1' },
        });
        return { ok: true, output: compact(result.stdout + result.stderr) };
      } catch (error) {
        if (signal?.aborted) throw error;
        return {
          ok: false,
          output: compact(`${error.stdout || ''}\n${error.stderr || ''}\n${error.message}`),
        };
      }
    }
    await context.tool.transform((editor) => {
      for (const [name, description] of Object.entries({
        check:
          'Check strict TypeScript and Biome. Returns compact errors with files and line numbers.',
        test: 'Run Vitest, or Playwright with suite=e2e. Optional file selects tests.',
        build: 'Typecheck and build production assets, including the offline cache.',
        format: 'Format project source with Biome.',
        ast_search: 'Search TypeScript structurally with ast-grep. Supply an AST pattern.',
      })) {
        const properties =
          name === 'test'
            ? {
                file: { type: 'string', description: 'Optional project-relative test file.' },
                suite: { type: 'string', enum: ['unit', 'e2e'] },
              }
            : name === 'ast_search'
              ? {
                  pattern: { type: 'string', description: 'ast-grep pattern, e.g. fetch($URL).' },
                }
              : {};
        editor.add({
          name,
          description,
          options: { codemode: false },
          input: {
            type: 'object',
            properties,
            required: name === 'ast_search' ? ['pattern'] : [],
            additionalProperties: false,
          },
          async execute(args, ctx) {
            let result;
            if (name === 'check') {
              const checks = await Promise.all(
                ['typecheck', 'lint'].map((script) => run(script, [], ctx.signal)),
              );
              result = {
                ok: checks.every((check) => check.ok),
                output: checks.map((check) => check.output).join('\n'),
              };
            } else if (name === 'test') {
              if (
                args.file &&
                (args.file.startsWith('-') ||
                  path.isAbsolute(args.file) ||
                  args.file.split('/').includes('..'))
              ) {
                return {
                  content: JSON.stringify({
                    ok: false,
                    output: 'Use a project-relative test path.',
                  }),
                };
              }
              result = await run(
                args.suite === 'e2e' ? 'test:e2e' : 'test',
                args.file ? [args.file] : [],
                ctx.signal,
              );
            } else if (name === 'ast_search') {
              result = await run(
                'ast',
                ['run', '--lang', 'typescript', '--pattern', args.pattern, 'src'],
                ctx.signal,
              );
            } else {
              result = await run(name, [], ctx.signal);
            }
            return { content: JSON.stringify({ ...result, output: compact(result.output) }) };
          },
        });
      }
    });
  },
};
