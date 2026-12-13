// Transpiles a frontend TypeScript module (and its relative imports) and runs it
// in a sandbox. Bare imports such as 'millennium' or 'react' come from `modules`.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const root = fileURLToPath(new URL('../../../', import.meta.url));

export function loadTs(path, { modules = {}, globals = {} } = {}) {
  const cache = new Map();
  const context = vm.createContext({ console, queueMicrotask, setTimeout, clearTimeout, Promise, JSON, Math, Number, String, Object, Array, Set, Map, WeakMap, Error, ...globals });
  const load = (file) => {
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    const output = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      fileName: file,
    }).outputText;
    const require = (specifier) => {
      if (specifier.startsWith('.')) {
        const base = resolve(dirname(file), specifier);
        const candidate = ['.ts', '.tsx', '/index.ts', '/index.tsx'].map((ext) => base + ext).find(existsSync);
        if (!candidate) throw new Error(`Cannot resolve ${specifier} from ${file}`);
        return load(candidate);
      }
      if (specifier in modules) return modules[specifier];
      throw new Error(`Unexpected import ${specifier} in ${file}`);
    };
    vm.runInContext(`(function (exports, require, module) {${output}\n})`, context)(module.exports, require, module);
    return module.exports;
  };
  return load(resolve(root, path));
}
