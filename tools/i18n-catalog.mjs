import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { readServerMessages } from './i18n-server-messages.mjs';

export const CATALOG_ASSET = 'public/assets/i18n-messages.json';

function decodeXml(v) {
    return v.replace(/&quot;/g, '"').replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

const TEXT_CALLS = /(^|\.)(translateText|tKeys?|confirmThen)$|toast\.(success|error|info)$|\.(error|errorMsg)\.set$/;
const DIALOG_TEXTS = new Set(['title', 'message', 'confirmText', 'cancelText', 'bullets']);

function scanScriptStrings(file, src, found) {
    const source = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
    const add = (text) => {
        if (/[A-Za-z]{2}/.test(text) && !text.startsWith('/') && !found.has(text)) found.set(text, file);
    };
    const template = (node) => {
        const names = [];
        let text = node.head.text;
        for (const span of node.templateSpans) {
            const base = span.expression.getText().match(/^[\w.]+$/)?.[0].split('.').pop() ?? 'value';
            let name = base;
            for (let i = 2; names.includes(name); i++) name = base + i;
            names.push(name);
            text += `\${${name}}${span.literal.text}`;
        }
        if (/[A-Za-z]{3}/.test(text.replace(/\$\{\w+\}/g, ''))) add(text);
    };
    const collect = (node) => {
        if (ts.isStringLiteralLike(node)) add(node.text);
        else if (ts.isTemplateExpression(node)) template(node);
        else if (ts.isConditionalExpression(node)) { collect(node.whenTrue); collect(node.whenFalse); }
        else if (ts.isBinaryExpression(node)) {
            if (/^(\?\?|\|\|)$/.test(node.operatorToken.getText())) { collect(node.left); collect(node.right); }
        }
        else if (ts.isParenthesizedExpression(node)) collect(node.expression);
        else if (ts.isArrayLiteralExpression(node)) node.elements.forEach(collect);
    };
    const visit = (node) => {
        if (ts.isCallExpression(node) && TEXT_CALLS.test(node.expression.getText())) node.arguments.forEach(collect);
        if (ts.isVariableDeclaration(node) && /^(?!LEGAL).*_LABELS$/.test(node.name.getText()) && node.initializer
            && ts.isObjectLiteralExpression(node.initializer)) {
            for (const p of node.initializer.properties) if (ts.isPropertyAssignment(p)) collect(p.initializer);
        }
        if (ts.isObjectLiteralExpression(node)) {
            const props = new Map(node.properties.filter(ts.isPropertyAssignment).map((p) => [p.name.getText(), p.initializer]));
            const dialog = props.has('title') && (props.has('message') || props.has('files'));
            const option = props.has('value') && props.has('label');
            for (const [name, value] of props) {
                if ((dialog && DIALOG_TEXTS.has(name)) || (option && name === 'label')) collect(value);
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(source);
}

function scanPipeStrings(dir = 'src', found = new Map()) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { scanPipeStrings(full, found); continue; }
        if (!/\.(html|ts)$/.test(entry.name)) continue;

        const src = fs.readFileSync(full, 'utf8');
        for (const m of src.matchAll(/'((?:[^'\\]|\\.)*)'\s*\|\s*t\b/g)) {
            const text = m[1].replace(/\\'/g, "'");
            if (text.trim()) found.set(text, full);
        }
        for (const m of src.matchAll(/"((?:[^"\\]|\\.)*)"\s*\|\s*t\b/g)) {
            const text = m[1].replace(/\\"/g, '"');
            if (text.trim()) found.set(text, full);
        }

        for (const m of src.matchAll(/\(((?:[^()]|\([^()]*\))*)\)\s*\|\s*t\b/g)) {
            for (const q of m[1].matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)) {
                const text = (q[1] ?? q[2]).replace(/\\'/g, "'").replace(/\\"/g, '"');
                if (text.trim()) found.set(text, full);
            }
        }
        for (const m of src.matchAll(/\btranslateText\(\s*'((?:[^'\\]|\\.)*)'/g)) {
            const text = m[1].replace(/\\'/g, "'");
            if (text.trim()) found.set(text, full);
        }
        for (const m of src.matchAll(/\btranslateText\(\s*"((?:[^"\\]|\\.)*)"/g)) {
            const text = m[1].replace(/\\"/g, '"');
            if (text.trim()) found.set(text, full);
        }
        if (full.endsWith('.ts')) scanScriptStrings(full, src, found);
    }
    return found;
}

function pipeId(text) {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
    return `t${(h >>> 0).toString(36)}`;
}

export function buildCatalog() {
    execFileSync('npx', ['ng', 'extract-i18n', '--format=json', '--out-file=/tmp/i18n-msgs.json'],
        { stdio: 'ignore' });
    const messages = JSON.parse(fs.readFileSync('/tmp/i18n-msgs.json', 'utf8')).translations ?? {};

    let locations = {};
    let placeholders = {};
    try {
        execFileSync('npx', ['ng', 'extract-i18n', '--format=xlf2', '--out-file=/tmp/i18n-msgs.xlf'],
            { stdio: 'ignore' });
        const xml = fs.readFileSync('/tmp/i18n-msgs.xlf', 'utf8');
        for (const m of xml.matchAll(/<unit id="([^"]+)">([\s\S]*?)<\/unit>/g)) {
            const loc = m[2].match(/<note category="location">([^<]+)<\/note>/);
            if (loc) locations[m[1]] = loc[1];

            const phs = [...m[2].matchAll(/<ph\b[^>]*equiv="([^"]+)"[^>]*disp="([^"]*)"/g)]
                .map(x => ({ token: `{$${x[1]}}`, expr: decodeXml(x[2]) }));
            if (phs.length) {
                const seen = new Set();
                placeholders[m[1]] = phs.filter(x => !seen.has(x.token) && seen.add(x.token));
            }
        }
    } catch {
    }

    const scanned = scanPipeStrings();

    const labelsFile = 'src/app/i18n/labels.ts';
    if (fs.existsSync(labelsFile)) {
        const src = fs.readFileSync(labelsFile, 'utf8');
        for (const m of src.matchAll(/^\s*[A-Za-z0-9_]+:\s*'((?:[^'\\]|\\.)*)'/gm)) {
            const text = m[1].replace(/\\'/g, "'");
            if (text.trim()) scanned.set(text, labelsFile);
        }
        for (const m of src.matchAll(/=>\s*`((?:[^`\\]|\\.)*)`/g)) {
            if (m[1].trim()) scanned.set(m[1], labelsFile);
        }
    }

    for (const { text, source } of readServerMessages()) if (!scanned.has(text)) scanned.set(text, source);

    const pipeKeys = [...scanned].map(([text, file]) => ({
        id: pipeId(text),
        sourceText: text,
        sourceLocation: file,
        placeholders: null,
    }));
    for (const k of pipeKeys) messages[k.id] = k.sourceText;

    return {
        messages,
        keys: pipeKeys.concat(Object.keys(messages)
            .filter((id) => !id.startsWith('t'))
            .map((id) => ({
            id,
            sourceText: messages[id],
            sourceLocation: locations[id] ?? null,
            placeholders: placeholders[id] ?? null,
        }))),
    };
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const { keys } = buildCatalog();
    const out = path.resolve(CATALOG_ASSET);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify({ keys }));
    console.log(`${keys.length} keys → ${CATALOG_ASSET}`);
}
