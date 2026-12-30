import fs from 'node:fs';
import path from 'node:path';

const BACKEND = process.env.CHOCULATERIE_BACKEND ?? '../Choculaterie-Backend/Choculaterie-Backend/Backend';
export const SERVER_MESSAGES = 'tools/server-messages.json';

const FOLDERS = ['Controllers', 'Services', 'Attributes', 'Extensions'];
const NOT_FOR_WEBSITE = /^(LitematicDownloader|SaveManagerAPI|SaveSync|SaveKey|StatusChecker|McAvatar|BlobStore|LocalFileStore|LogRetention|FTP|FileSigning|LitematicIsometric|Monero(Service|Wallet)|Stripe(Service|Pricing)|VideoProcessing|SchemConverter|TicketMail|.*Email|.*Log)/;
const SHOWN = /\b(message|error|detail|instructions) = |(BadRequest|NotFound|Unauthorized|Conflict)\(\s*\$?$|=> \$?$|return \$?$|throw new|(SendAsync|SendManyAsync|NotifyAsync)\(|new CaptchaChallenge\(|\? \$?$|: \$?$/;
const DEVELOPER_ONLY = /buttonText:|reason: |externalRef|LogBilling|AddEvent|Description = |Details = |FOR UPDATE/;
const NOT_SHOWN = /\blog(ger)?\b\s*\.|_log|Log(Information|Warning|Error|Debug)|\[(Http|Route|Description|Tags)|email\.SendAsync|Headers|\.Replace\(|Console\.|Regex|GetSection|config\[/i;

function literals(src) {
    const found = [];
    for (let i = 0; i < src.length; i++) {
        if (src.startsWith('//', i)) { i = src.indexOf('\n', i); if (i < 0) break; continue; }
        if (src.startsWith('/*', i)) { i = src.indexOf('*/', i) + 1; continue; }
        if (src[i] === "'") { i += src[i + 1] === '\\' ? 3 : 2; continue; }
        if (src.startsWith('"""', i)) { i = src.indexOf('"""', i + 3) + 2; continue; }
        if (src[i] !== '"') continue;
        const verbatim = /@\$?$|\$@$/.test(src.slice(i - 2, i));
        const interpolated = src[i - 1] === '$' || (src[i - 1] === '@' && src[i - 2] === '$');
        const start = i;
        let text = '';
        let values = 0;
        const names = [];
        for (i++; i < src.length; i++) {
            if (verbatim && src.startsWith('""', i)) { text += '"'; i++; continue; }
            if (!verbatim && src[i] === '\\') { text += src[++i] === 'n' ? '\n' : src[i]; continue; }
            if (src[i] === '"') break;
            if (!interpolated || (src[i] !== '{' && src[i] !== '}')) { text += src[i]; continue; }
            if (src[i + 1] === src[i]) { text += src[i++]; continue; }
            const from = ++i;
            for (let depth = 0, quoted = false; i < src.length; i++) {
                if (src[i] === '"') quoted = !quoted;
                else if (quoted) continue;
                else if ('({['.includes(src[i])) depth++;
                else if (src[i] === '}' && depth === 0) break;
                else if (')}]'.includes(src[i])) depth--;
            }
            const inner = src.slice(from, i);
            const base = inner.match(/string\.Join\([^,]+,\s*(?:"[^"]*",\s*)?(\w+)\)$/)?.[1]
                ?? inner.replace(/\?\.\w+\(\)/g, '').split(/\?\?|:/)[0].trim().match(/(\w+)\)?$/)?.[1] ?? 'value';
            let name = base === 'Count' || base === 'Length' ? base.toLowerCase() : base;
            for (let n = 2; names.includes(name); n++) name = base + n;
            names.push(name);
            values++;
            text += `\${${name}}`;
        }
        found.push({ text, start, end: i, values });
    }
    return found;
}

export function readServerMessages() {
    if (!fs.existsSync(BACKEND)) return JSON.parse(fs.readFileSync(SERVER_MESSAGES, 'utf8'));
    const messages = new Map();
    for (const folder of FOLDERS) {
        const dir = path.join(BACKEND, folder);
        if (!fs.existsSync(dir)) continue;
        for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.cs') && !NOT_FOR_WEBSITE.test(f)).sort()) {
            const src = fs.readFileSync(path.join(dir, file), 'utf8');
            for (const { text, start } of literals(src)) {
                const plain = text.replace(/\$\{\w+\}/g, '').trim();
                const statement = src.slice(Math.max(src.lastIndexOf(';', start), src.lastIndexOf('{\n', start), src.lastIndexOf('}\n', start)) + 1, start);
                if (!/^["'$A-Z]/.test(text) || !/[a-z] ?.*\s|\s.*[a-z]/.test(text) || !/[a-z]{3}/.test(plain)) continue;
                if (/\bOk\(new[^;]{0,80}$/.test(statement)) continue;
                if (NOT_SHOWN.test(statement) || DEVELOPER_ONLY.test(statement) || !SHOWN.test(statement)) continue;
                if (/^\s*title = $/.test(statement) || (/NotifyAsync\(/.test(statement) && !/[.!]$/.test(text))) continue;
                if (file === 'StripeWebhookController.cs' && !/NotifyAsync\(/.test(statement)) continue;
                if (!messages.has(text)) messages.set(text, `server-messages/${file.replace(/(Controller|Service|Attribute)?\.cs$/, '')}`);
            }
        }
    }
    const list = [...messages].map(([text, source]) => ({ text, source }));
    fs.writeFileSync(SERVER_MESSAGES, JSON.stringify(list, null, 1) + '\n');
    return list;
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(`${readServerMessages().length} server messages`);
