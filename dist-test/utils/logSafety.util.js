"use strict";
var __rest = (this && this.__rest) || function (s, e) {
    var t = {};
    for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p) && e.indexOf(p) < 0)
        t[p] = s[p];
    if (s != null && typeof Object.getOwnPropertySymbols === "function")
        for (var i = 0, p = Object.getOwnPropertySymbols(s); i < p.length; i++) {
            if (e.indexOf(p[i]) < 0 && Object.prototype.propertyIsEnumerable.call(s, p[i]))
                t[p[i]] = s[p[i]];
        }
    return t;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOG_SERIALIZATION_ERROR = exports.MAX_LOG_META_LENGTH = exports.PERSONAL_DATA_MASK = exports.REDACTED_FIELD_MASK = void 0;
exports.maskConnectionUriSecret = maskConnectionUriSecret;
exports.maskConnectionUrisInText = maskConnectionUrisInText;
exports.sanitizeConnectionError = sanitizeConnectionError;
exports.toSafeError = toSafeError;
exports.maskSensitiveValues = maskSensitiveValues;
exports.isSensitiveFieldName = isSensitiveFieldName;
exports.redactSensitiveFields = redactSensitiveFields;
exports.redactSensitiveText = redactSensitiveText;
exports.isPersonalDataFieldName = isPersonalDataFieldName;
exports.redactPersonalData = redactPersonalData;
exports.redactPersonalDataText = redactPersonalDataText;
exports.redactNationalIdAndIbanPatterns = redactNationalIdAndIbanPatterns;
exports.redactPersonalDataPatterns = redactPersonalDataPatterns;
exports.escapeRegExp = escapeRegExp;
exports.isLoggableError = isLoggableError;
exports.toSafeLogError = toSafeLogError;
exports.serializeLogMeta = serializeLogMeta;
exports.isSensitiveLogMetaField = isSensitiveLogMetaField;
exports.maskLogMessageText = maskLogMessageText;
exports.maskDuplicateKeyValue = maskDuplicateKeyValue;
exports.maskErrorText = maskErrorText;
exports.sanitizeRequestUrl = sanitizeRequestUrl;
exports.maskResourceId = maskResourceId;
exports.hashTenantId = hashTenantId;
const crypto_1 = require("crypto");
const MASK = '****';
// Prevents log-line forging (CR/LF injection etc.): stripped from segments carried into the output unchanged.
const CONTROL_CHAR_PATTERN = /[\x00-\x1F\x7F]/g;
const SCHEME_PATTERN = /^[A-Za-z][A-Za-z0-9+.-]*:\/\//;
// A comma followed by a new scheme starts a separate address (NATS: `<scheme>://a:4222,<scheme>://b:4222`).
// A Mongo multi-host comma is not followed by a scheme, so it stays inside the host list.
const URI_LIST_SEPARATOR = /(,\s*)(?=[A-Za-z][A-Za-z0-9+.-]*:\/\/)/;
const HOST_PATTERN = /^(?:[A-Za-z0-9._~%-]+|\[[A-Za-z0-9:.%]+\])(?::\d+)?$/;
const PATH_PATTERN = /^\/[A-Za-z0-9._~%/-]*$/;
const QUERY_KEY_PATTERN = /^[A-Za-z0-9_.-]+$/;
// Connection options known not to carry secrets (lowercase). Any query value not listed here is masked.
const SAFE_QUERY_KEYS = new Set([
    'appname', 'authmechanism', 'authsource', 'connecttimeoutms', 'directconnection', 'maxpoolsize',
    'readpreference', 'replicaset', 'retryreads', 'retrywrites', 'serverselectiontimeoutms',
    'sockettimeoutms', 'ssl', 'tls', 'w'
]);
// Start of an address in free text: a scheme (`redis://`) or the start of a word containing `@` (userinfo without scheme).
// Both alternatives are anchored at a word start (lookbehind): unanchored, `search()` rescanned the rest of a
// long whitespace-free text from every position, which is quadratic (32 KB took over a second).
// The scheme may follow a prefix of digits/`+.-` (`6379.redis://h?password=x`): the prefix class must NOT contain
// letters, otherwise `[A-Za-z0-9+.-]*[A-Za-z]` is two-star and quadratic again.
const URI_START_IN_TEXT = /(?<![A-Za-z0-9+.-])[0-9+.-]*[A-Za-z][A-Za-z0-9+.-]*:\/\/|(?<![^\s@])[^\s@]*@/;
const WHITESPACE_PATTERN = /\s/;
const SAFE_ERROR_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const SAFE_ERROR_CODE_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;
/**
 * Makes a connection address (MongoDB / Redis / NATS URI or a comma-separated address list) safe to log.
 *
 * The address is parsed structurally, following the WHATWG URL rule used by the Redis client: the userinfo
 * delimiter is the LAST `@`, the username delimiter is the FIRST `:`. Parsing is done by hand because the
 * WHATWG `URL` cannot parse Mongo multi-host addresses.
 *
 * Kept visible: scheme, host:port list, path (db name/number), known-safe query options and the username
 * in `name:password@` form.
 * Masked:
 * - password (`name:****@`)
 * - single-part userinfo (`****@`): it is a token in NATS and cannot be told apart from a username
 * - every query value not in the known-safe list (`key=****`)
 *
 * Fail-closed: if userinfo contains `/`, `?` or `#`, if the host list or path is not in the expected shape,
 * or if the address has a fragment (`#`), only the scheme is kept and the rest becomes `****`. A valueless
 * or malformed query part not in the list becomes `****` entirely. If userinfo contains whitespace or the
 * username contains an unescaped `@`, userinfo becomes `****@` entirely (extra rule over the products version).
 *
 * Log-line-forging prevention: control characters (`\x00`-`\x1F`, `\x7F` — CR/LF injection, terminal escape
 * sequences, etc.) are stripped from the two segments carried into the output unchanged: the username in
 * `name:****@` and a known-safe query value. They are not credentials, but left in place they could inject
 * a fake log line or an escape sequence. The whitespace/`@` extra rule above already masks a username
 * carrying CR/LF/TAB entirely, so this mainly guards other control characters (NUL, ESC) in the username and
 * all of them in a safe query value.
 *
 * All other rules match products `maskConnectionUriSecret` (PR #702).
 */
function maskConnectionUriSecret(value) {
    if (!value) {
        return value;
    }
    return maskUriList(value);
}
/**
 * Masks connection addresses inside free text (such as an error message) using the `maskConnectionUriSecret` rules.
 *
 * An address region starts with a scheme or a word containing `@`. Because a password may contain whitespace,
 * the region extends to the end of the word holding the LAST `@` in the remaining text; if the text in between
 * cannot be parsed, it becomes `****` under the fail-closed rule. Text outside addresses is left unchanged.
 *
 * Known limit: in userinfo without a scheme, the part of a password before a whitespace is not treated as an address.
 */
function maskConnectionUrisInText(text) {
    // Cheap pre-check: an address needs `://` or `@`, so most log lines skip the scan entirely.
    if (!text || (!text.includes('://') && !text.includes('@'))) {
        return text;
    }
    // Indices into `text` instead of re-slicing: `rest.lastIndexOf('@')` per match rescanned the whole remainder
    // (quadratic on many `@`-less addresses). The last `@` is found once; one before `pos` can never win `Math.max`.
    const startPattern = new RegExp(URI_START_IN_TEXT.source, 'g');
    const lastAt = text.lastIndexOf('@');
    let result = '';
    let pos = 0;
    for (;;) {
        startPattern.lastIndex = pos;
        const match = startPattern.exec(text);
        if (!match) {
            break;
        }
        const start = match.index;
        const anchor = Math.max(start, lastAt);
        let end = anchor;
        while (end < text.length && !WHITESPACE_PATTERN.test(text[end])) {
            end++;
        }
        result += text.slice(pos, start) + maskUriList(text.slice(start, end));
        pos = end;
    }
    return result + text.slice(pos);
}
/**
 * Converts a connection error into a log-safe object made only of safe fields.
 *
 * - `message`: addresses inside it are masked (`maskConnectionUrisInText`)
 * - `input`, `url`: treated as addresses and masked (an `ERR_INVALID_URL` error carries the address in `input`)
 * - `name`, `code`: carried over only when they match the expected shape
 *
 * Other fields of the raw error (stack, cause, driver configuration) are deliberately dropped. If a non-error
 * value was thrown, it is converted to text and masked.
 */
function sanitizeConnectionError(error) {
    if (typeof error !== 'object' || error === null) {
        return { message: maskUriTextOrEmpty(String(error)) };
    }
    const source = error;
    const safeError = {
        message: typeof source.message === 'string' ? maskUriTextOrEmpty(source.message) : ''
    };
    if (typeof source.name === 'string' && SAFE_ERROR_NAME_PATTERN.test(source.name)) {
        safeError.name = source.name;
    }
    if (typeof source.code === 'number' || (typeof source.code === 'string' && SAFE_ERROR_CODE_PATTERN.test(source.code))) {
        safeError.code = source.code;
    }
    if (typeof source.input === 'string') {
        safeError.input = maskConnectionUriSecret(source.input);
    }
    if (typeof source.url === 'string') {
        safeError.url = maskConnectionUriSecret(source.url);
    }
    return safeError;
}
/**
 * Turns an already-sanitized `SafeConnectionError` into a throwable `Error`, so a caller that rethrows or
 * logs it (e.g. via `util.inspect`) never sees the address. `name` and `code` are carried over; the raw
 * error is never attached as `cause`, because `util.inspect` prints `cause` and would undo the masking.
 */
function toSafeError(safe) {
    const error = new Error(safe.message);
    if (safe.name) {
        error.name = safe.name;
    }
    if (safe.code !== undefined) {
        error.code = safe.code;
    }
    if (safe.input !== undefined) {
        error.input = safe.input;
    }
    if (safe.url !== undefined) {
        error.url = safe.url;
    }
    return error;
}
function maskUriTextOrEmpty(text) {
    var _a;
    return (_a = maskConnectionUrisInText(text)) !== null && _a !== void 0 ? _a : '';
}
function maskUriList(value) {
    return value
        .split(URI_LIST_SEPARATOR)
        .map((part, index) => (index % 2 === 1 ? part : maskSingleUri(part)))
        .join('');
}
function maskSingleUri(uri) {
    var _a, _b;
    const scheme = (_b = (_a = SCHEME_PATTERN.exec(uri)) === null || _a === void 0 ? void 0 : _a[0]) !== null && _b !== void 0 ? _b : '';
    const rest = uri.slice(scheme.length);
    const atIndex = rest.lastIndexOf('@');
    const userInfo = atIndex === -1 ? undefined : rest.slice(0, atIndex);
    // `/?#` cannot be told apart as part of the password or as path/query.
    if (userInfo !== undefined && /[/?#]/.test(userInfo)) {
        return scheme + MASK;
    }
    const address = rest.slice(atIndex + 1);
    const tailIndex = address.search(/[/?#]/);
    const hosts = tailIndex === -1 ? address : address.slice(0, tailIndex);
    const tail = maskTail(tailIndex === -1 ? '' : address.slice(tailIndex));
    if (tail === undefined || !hosts.split(',').every((host) => HOST_PATTERN.test(host))) {
        return scheme + MASK;
    }
    return scheme + maskUserInfo(userInfo) + hosts + tail;
}
function maskUserInfo(userInfo) {
    if (userInfo === undefined) {
        return '';
    }
    const colonIndex = userInfo.indexOf(':');
    if (colonIndex === -1) {
        return userInfo ? `${MASK}@` : '@';
    }
    const username = userInfo.slice(0, colonIndex);
    // With whitespace or an unescaped `@` in the username, the username cannot be split off safely (in free
    // text several addresses may have merged into one region): userinfo is masked entirely.
    if (username.includes('@') || WHITESPACE_PATTERN.test(userInfo)) {
        return `${MASK}@`;
    }
    return `${username.replace(CONTROL_CHAR_PATTERN, '')}:${MASK}@`;
}
/** Path + query. Returns undefined when it cannot be parsed (fail-closed). */
function maskTail(tail) {
    if (tail.includes('#')) {
        return undefined;
    }
    const queryIndex = tail.indexOf('?');
    const path = queryIndex === -1 ? tail : tail.slice(0, queryIndex);
    if (path && !PATH_PATTERN.test(path)) {
        return undefined;
    }
    if (queryIndex === -1) {
        return path;
    }
    const query = tail.slice(queryIndex + 1).split('&').map(maskQueryParam).join('&');
    return `${path}?${query}`;
}
function maskQueryParam(param) {
    const equalsIndex = param.indexOf('=');
    const key = equalsIndex === -1 ? param : param.slice(0, equalsIndex);
    if (!param || SAFE_QUERY_KEYS.has(key.toLowerCase())) {
        return param.replace(CONTROL_CHAR_PATTERN, '');
    }
    // A valueless part or a malformed key may be the secret itself.
    return equalsIndex === -1 || !QUERY_KEY_PATTERN.test(key) ? MASK : `${key}=${MASK}`;
}
// --- Request shape redaction -------------------------------------------------------------------
// Limits for `maskSensitiveValues`. They bound both the log line's size and the work done on a
// hostile input: the value being redacted is attacker-controlled (a rejected request body).
const MAX_SHAPE_DEPTH = 4;
const MAX_SHAPE_KEYS = 20;
const MAX_SHAPE_ITEMS = 5;
const MAX_SHAPE_KEY_LENGTH = 64;
/**
 * Turns a request-shaped value (body, params, query) into something safe to log: the SHAPE is kept,
 * every leaf VALUE becomes `****`.
 *
 * It exists for the NoSQL-injection path, where the rejected input has to be described in a log line
 * without carrying what it contained. A rejected `/api/users/signin` body is exactly the case that
 * matters: `{"email":{"$ne":null},"password":"<value>"}` (the user's password) must be logged as
 * `{"email":{"$ne":"****"},"password":"****"}` — the operator and the field stay readable, the
 * credential does not survive.
 *
 * Fail-closed on values: EVERY leaf (string, number, boolean, null, undefined, function, symbol,
 * Date, Buffer, …) becomes `****`. No value is ever considered harmless, because what is harmless
 * depends on the route, not on the type. The diagnostic value comes from the keys.
 *
 * Kept visible: object keys and array structure — this is what names the operator (`$ne`) and the
 * field it sits on. Keys come from the attacker too, so they are stripped of control characters
 * (log-line forging, the same rule as `maskConnectionUriSecret`) and cut to `MAX_SHAPE_KEY_LENGTH`.
 *
 * Bounded: at most `MAX_SHAPE_KEYS` keys per object and `MAX_SHAPE_ITEMS` items per array (the rest
 * is summarised as `…(+N)`), at most `MAX_SHAPE_DEPTH` levels deep (deeper levels become `…`). A
 * 10 MB body therefore cannot turn into a 10 MB log line.
 */
function maskSensitiveValues(value, depth = 0) {
    if (typeof value !== 'object' || value === null) {
        return MASK;
    }
    if (depth >= MAX_SHAPE_DEPTH) {
        return '…';
    }
    if (Array.isArray(value)) {
        const items = value.slice(0, MAX_SHAPE_ITEMS).map((item) => maskSensitiveValues(item, depth + 1));
        if (value.length > MAX_SHAPE_ITEMS) {
            items.push(`…(+${value.length - MAX_SHAPE_ITEMS})`);
        }
        return items;
    }
    const entries = Object.entries(value);
    const masked = {};
    for (const [key, item] of entries.slice(0, MAX_SHAPE_KEYS)) {
        masked[maskShapeKey(key)] = maskSensitiveValues(item, depth + 1);
    }
    if (entries.length > MAX_SHAPE_KEYS) {
        masked['…'] = `+${entries.length - MAX_SHAPE_KEYS}`;
    }
    return masked;
}
function maskShapeKey(key) {
    return key.replace(CONTROL_CHAR_PATTERN, '').slice(0, MAX_SHAPE_KEY_LENGTH);
}
// --- Credential field redaction ----------------------------------------------------------------
// Used by IntegrationRequestLogService: an integration log keeps the platform payload readable for
// debugging, so only the values of credential-named fields are replaced. `maskSensitiveValues`
// above masks every leaf and would make those logs useless, which is why this is a separate rule.
/** Marker written in place of a credential value. Kept equal to the marker IntegrationLog always used. */
exports.REDACTED_FIELD_MASK = '***REDACTED***';
const TURKISH_TO_ASCII = {
    ç: 'c', Ç: 'c', ğ: 'g', Ğ: 'g', ı: 'i', İ: 'i', ö: 'o', Ö: 'o', ş: 's', Ş: 's', ü: 'u', Ü: 'u'
};
// Matched anywhere inside the normalized name: `ApiKey`, `x-ibm-client-secret`, `restrictedDataToken`, `WebServisSifre`.
// `session`, `jwt` and `signature` carry a login session id, a bearer JWT or a request signature
// (`sessionId`, `SessionToken`, `x-wc-webhook-signature`); `pwd` and `passw` cover `userPwd` and `passwort`.
const SENSITIVE_NAME_PARTS = [
    'password', 'passwd', 'passw', 'passphrase', 'parola', 'sifre', 'secret', 'token', 'key', 'authorization',
    'credential', 'cookie', 'bearer', 'uyekodu', 'yetkikodu', 'session', 'jwt', 'signature', 'pwd'
];
// Matched only as the whole normalized name: too short or too common to be searched inside other names.
// The login names are half of a username/password pair (Aras, Yurtiçi, Paraşüt, Mikro, Sürat).
const SENSITIVE_NAMES = new Set([
    'pass', 'auth', 'xauth', 'username', 'wsusername', 'kullaniciadi', 'kullanicikodu', 'firmakodu', 'customercode',
    // PTT Kargo kabulEkle2 giriş çifti (UC-4934 B2): `musteriId` (`kullanici` EKLENMEDİ: mevcut test «Kullanıcı: ali» etiketini görünür bekliyor)
    'musteriid'
]);
// Non-secret fields that contain a part above, measured on the integrations' payloads: product SEO
// text (`metaKeywords`, `SeoKeywords`), the cargo tracking key, pagination cursors (Trendyol
// `nextPageToken`, Amazon `NextToken`), the Shopify `sortKey` enum and the WooCommerce OAuth 1.0a
// algorithm name (`oauth_signature_method`). They are cut out of the name before the part check, so
// `keywordSecret` is still masked for its `secret`.
const NON_SENSITIVE_NAME_PARTS = ['keyword', 'cargokey', 'sortkey', 'nexttoken', 'nextpagetoken', 'signaturemethod'];
const NON_ALPHANUMERIC_PATTERN = /[^a-z0-9]/g;
// XML start tag, optionally namespace-prefixed and with attributes: `<tem:UyeKodu xsi:type="x">`.
const XML_START_TAG_PATTERN = /<((?:[A-Za-z_][\w.-]*:)?([A-Za-z_][\w.-]*))(\s[^<>]*)?>/;
// `"name": value` pair in text that is not parseable JSON (a JSON fragment inside an error message).
// A pair never starts at an escaped quote (`\"`): a JSON name is never opened by one, and without the
// lookbehind every `\"` of an escaped or double-encoded text started a match that scanned on to the
// next real quote — quadratic time (a 1 MB text blocked the event loop for minutes). With it, every
// quote that starts a match also ends every scan that reaches it, so the scans never overlap: linear.
const JSON_PAIR_PATTERN = /(?<!\\)"((?:[^"\\]|\\.)*)"(\s*:\s*)("(?:[^"\\]|\\.)*"|-?\d[\d.eE+-]*|true|false|null)/g;
// `name=` of a form-urlencoded body or query string. Only a credential's value is consumed, so a
// value is still scanned for the next name (`scope=read,client_secret=…`, `redirect=…?token=…`).
const FORM_NAME_PATTERN = /(^|[?&;,\s"'])([^\s=&?;,"'<>]+)=/;
// A quoted value — `name="…"`, `name='…'`, an XML attribute, or `name=\"…\"` inside a JSON string —
// runs to the same quote sequence, whitespace and `&` included.
const FORM_VALUE_QUOTE_PATTERN = /^\\*["']/;
// An unquoted value stops at `&`, at angle brackets, or at a quote that closes the text around it
// (followed by a JSON/XML delimiter or the end), so an XML or JSON text around it stays intact.
// Whitespace and line breaks belong to the value (a passphrase, a PEM key): fail-closed.
const FORM_VALUE_END_PATTERN = /[&<>]|["'](?=[\s,;:)}\]>/]|$)/;
// `Name: value` of a header dump (`Authorization: Bearer …`), of `util.inspect` output (`token: '…'`)
// or of an escaped JSON pair (`{\"token\":\"…\"}`). The name starts a line or follows a delimiter, and
// may be quoted with the same quote sequence on both sides. `://` is a URL scheme, not a pair.
const HEADER_NAME_PATTERN = /(?<=^|[\s{,;(\[])(\\*["']?)([A-Za-z_çğıöşüÇĞİÖŞÜ][\wçğıöşüÇĞİÖŞÜ.-]*)\1[ \t]*:(?!\/\/)[ \t]*/;
// `Bearer <token>` / `Basic <base64>`: the scheme word stays readable, only the token is masked.
const HEADER_AUTH_SCHEME_PATTERN = /^(?:Bearer|Basic)[ \t]+[A-Za-z0-9._~+/=-]+/i;
const LINE_END_PATTERN = /[\r\n]/;
// A JWT/JWS/JWE without a name around it: three to five base64url parts, the first one a JSON header
// (`{"` encodes as `eyJ`). The lookbehind keeps it linear: a match only starts at the start of a word.
const JWT_PATTERN = /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]*){2,4}/g;
// Userinfo of a URL in free text (`https://user:pass@host`): the delimiter is the LAST `@` before the
// path. The lookbehind keeps it linear: a scheme only starts at the start of a word.
const URL_USERINFO_IN_TEXT_PATTERN = /(?<![A-Za-z0-9+.-])([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^\s/?#"<>]+@/g;
// `Bearer <token>` with no name before it (an echoed header value). Runs after the pair rules, which
// keep the scheme word and already masked the token (`***` is not a token character).
const BARE_BEARER_PATTERN = /\b(Bearer)[ \t]+[A-Za-z0-9._~+/=-]+/gi;
/**
 * Whether a field, header, XML element or form key name holds a credential.
 *
 * The name is normalized first — Turkish letters folded to ASCII, lower-cased, everything except
 * letters and digits removed — so `Api-Key`, `API_KEY`, `apiKey`, `ŞİFRE` and `x-api-key` all compare
 * the same way. It is sensitive when the normalized name contains a `SENSITIVE_NAME_PARTS` entry
 * (after the known non-secret parts are cut out) or equals a `SENSITIVE_NAMES` entry.
 *
 * Fail-closed on purpose: an unknown name that merely contains `key` or `token` is masked. A
 * false positive costs a readable log value; a false negative writes a credential to IntegrationLog.
 */
function isSensitiveFieldName(name) {
    const normalized = normalizeFieldName(name);
    if (SENSITIVE_NAMES.has(normalized)) {
        return true;
    }
    const withoutKnownSafeParts = NON_SENSITIVE_NAME_PARTS.reduce((rest, part) => rest.split(part).join(''), normalized);
    return SENSITIVE_NAME_PARTS.some((part) => withoutKnownSafeParts.includes(part));
}
/**
 * Returns a copy of a JSON-shaped value in which every credential-named field is replaced by
 * `REDACTED_FIELD_MASK`, whatever its type (a whole `credentials` object is masked as one value).
 * Other strings go through `redactSensitiveText`, because a string may itself be a JSON document,
 * a SOAP envelope or a form body. Everything else is kept as it is.
 */
function redactSensitiveFields(value) {
    if (typeof value === 'string') {
        return redactSensitiveText(value);
    }
    if (Array.isArray(value)) {
        return value.map((item) => redactSensitiveFields(item));
    }
    if (typeof value !== 'object' || value === null) {
        return value;
    }
    // fromEntries defines own properties, so a `__proto__` key coming from the payload stays a plain field.
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
        key,
        isSensitiveFieldName(key) ? exports.REDACTED_FIELD_MASK : redactSensitiveFields(item)
    ]));
}
/**
 * Masks credential values inside a text body.
 *
 * - A text that parses as a JSON object or array is redacted structurally and serialized again; it
 *   is returned unchanged when it holds no credential field, so its original formatting stays.
 * - Otherwise these shapes are masked in place: XML elements (namespace prefix, attributes, CDATA
 *   and multi-line values included), `"name": value` pairs, `name=value` pairs — form bodies,
 *   query strings and XML attributes (`<auth key="…"/>`); a quoted value is masked up to its closing
 *   quote, an unquoted one up to the next `&`, angle bracket or closing quote, whitespace included —
 *   and `Name: value` pairs: header dumps, `util.inspect` output and escaped JSON pairs (`{\"Sifre\":…}`).
 *   A `Bearer`/`Basic` header value keeps its scheme word; any other unquoted value is masked up to the
 *   end of the line. A value that opens with `{` or `[` is a structure, not a header value (Mongo's
 *   `dup key: { sku: "…" }`), and is left to the other rules.
 * - Wherever they stand, a JWT (`eyJ….….…`), the userinfo of a URL (`https://user:pass@host`) and the
 *   token after a `Bearer` scheme word are masked too, whatever name is around them or none.
 *
 * Fail-closed: a credential-named XML element without a closing tag, and a quoted credential value
 * without a closing quote, are masked up to the end of the text.
 * Every rule runs in linear time: the text may come from a tenant-controlled site.
 * Known limits: attributes with whitespace around `=` (`key = "…"`), a `Basic <base64>` with no name
 * before it (in a product text it cannot be told apart from the word after a plain-English "basic";
 * `maskErrorText` masks it in error messages), and URL userinfo holding an unescaped `/`, `?`, `#`,
 * `"`, `<`, `>` or whitespace (an invalid URL: a parser reads it as the path) are not recognized.
 */
function redactSensitiveText(text) {
    const trimmed = text.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
            const parsed = JSON.parse(trimmed);
            const redacted = JSON.stringify(redactSensitiveFields(parsed));
            return redacted === JSON.stringify(parsed) ? text : redacted;
        }
        catch (_a) {
            // Not JSON after all (or a JSON fragment): fall through to the text rules.
        }
    }
    // The name-free rules run last: masked first, a JWT after `Authorization: Bearer` would no longer
    // look like a token, and the header rule would then mask the rest of the line instead.
    return redactHeaderPairs(redactFormPairs(redactJsonPairs(redactXmlElements(text))))
        .replace(JWT_PATTERN, exports.REDACTED_FIELD_MASK)
        .replace(URL_USERINFO_IN_TEXT_PATTERN, `$1${exports.REDACTED_FIELD_MASK}@`)
        .replace(BARE_BEARER_PATTERN, `$1 ${exports.REDACTED_FIELD_MASK}`);
}
// Field names repeat on every log line, so normalized names are cached (bounded: names can be data-derived keys).
const NORMALIZED_FIELD_NAME_CACHE = new Map();
const NORMALIZED_FIELD_NAME_CACHE_LIMIT = 2000;
function normalizeFieldName(name) {
    const cached = NORMALIZED_FIELD_NAME_CACHE.get(name);
    if (cached !== undefined) {
        return cached;
    }
    const normalized = name
        .replace(/[çÇğĞıİöÖşŞüÜ]/g, (letter) => TURKISH_TO_ASCII[letter])
        .toLowerCase()
        .replace(NON_ALPHANUMERIC_PATTERN, '');
    if (NORMALIZED_FIELD_NAME_CACHE.size >= NORMALIZED_FIELD_NAME_CACHE_LIMIT) {
        NORMALIZED_FIELD_NAME_CACHE.clear();
    }
    NORMALIZED_FIELD_NAME_CACHE.set(name, normalized);
    return normalized;
}
/** Marker written in place of a personal-data value (UC-979), kept apart from the credential marker. */
exports.PERSONAL_DATA_MASK = '***PII***';
// Personal data of a buyer or recipient (UC-979), matched anywhere inside the normalized name:
// `firstName`, `customerfullName` (N11), `shippingAddress`, `customerContactMail` (İdefix),
// `tcIdentityNumber` (N11), `customerTcNumber` (İdefix), `taxId`, `gsm`, `Telefon`.
// An address or contact object is masked as one value.
const PERSONAL_NAME_PARTS = [
    'firstname', 'lastname', 'fullname', 'surname', 'contactname', 'customername', 'receivername', 'recipientname',
    'address', 'adres', 'phone', 'telefon', 'gsm', 'email', 'mail', 'identitynumber', 'identityno', 'tckimlik',
    'tcnumber', 'tckn', 'taxnumber', 'taxid', 'vergino', 'vergikimlik',
    'buyername', 'customerusername', 'recipientperson', 'receivercustname', 'customerip',
    // PTT Kargo kabulEkle2 (UC-4934 B2): alıcı adı/telefonu/SMS, gönderen adı/soyadı
    'aliciadi', 'alicitel', 'alicisms', 'gondericiadi', 'gondericisoyadi'
];
/**
 * Whether a field or XML element name holds personal data (UC-979). Same normalization as
 * `isSensitiveFieldName`, and fail-closed in the same way (`ipAddress` is masked too).
 */
function isPersonalDataFieldName(name) {
    const normalized = normalizeFieldName(name);
    return PERSONAL_NAME_PARTS.some((part) => normalized.includes(part));
}
/**
 * Returns a copy of a JSON-shaped value in which every personal-data field (`isPersonalDataFieldName`)
 * is replaced by `PERSONAL_DATA_MASK`, nested objects and arrays included. An empty value (null,
 * undefined, '') is kept, so the log still shows the field was empty. Strings go through
 * `redactPersonalDataText`. Credentials are not handled here: `redactSensitiveFields` runs first.
 */
function redactPersonalData(value) {
    if (typeof value === 'string') {
        return redactPersonalDataText(value);
    }
    if (Array.isArray(value)) {
        return value.map((item) => redactPersonalData(item));
    }
    if (typeof value !== 'object' || value === null || value instanceof Date) {
        return value;
    }
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
        key,
        isPersonalDataFieldName(key) && item !== null && item !== undefined && item !== ''
            ? exports.PERSONAL_DATA_MASK
            : redactPersonalData(item)
    ]));
}
/**
 * Masks personal data inside a text body: a JSON text structurally (returned unchanged when it holds
 * none), otherwise XML elements and `"name": value` pairs in place.
 * UC-2275: e-mail addresses and phone numbers that carry no field name (`"message": "ali@x.com
 * adresine gönderilemedi"`) are masked by shape (`redactPersonalDataPatterns`), also inside JSON string
 * values.
 * Known limits: form (`name=value`) and header (`Name: value`) pairs are not masked for personal data
 * (in the integrations' payloads those shapes carry credentials, not buyer data), and in a text that
 * is not JSON an address object (`"address": {…}`) keeps its inner fields other than the named ones.
 * A bare 10-digit mobile number with no `0`/`+90` prefix (`5321234567`) is not masked: that shape
 * is also an order number.
 */
function redactPersonalDataText(text) {
    const trimmed = text.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
            const parsed = JSON.parse(trimmed);
            const redacted = JSON.stringify(redactPersonalData(parsed));
            return redacted === JSON.stringify(parsed) ? text : redacted;
        }
        catch (_a) {
            // Not JSON after all: fall through to the text rules.
        }
    }
    return redactPersonalDataPatterns(redactJsonPairs(redactXmlElements(text, isPersonalDataFieldName, exports.PERSONAL_DATA_MASK), isPersonalDataFieldName, exports.PERSONAL_DATA_MASK));
}
// UC-2275: e-mail by shape. The look-behind lets a match start only at the start of a local-part
// run, so a long run with no `@` is scanned once (linear time). The domain must end in a letter TLD,
// checked in the callback to keep the pattern free of nested quantifiers.
const EMAIL_CANDIDATE_PATTERN = /(?<![\w.%+-])[\w.%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const EMAIL_DOMAIN_TLD_PATTERN = /\.[A-Za-z]{2,}$/;
// UC-2275: phone numbers by shape, every quantifier bounded (constant work per start position):
// - Turkish number with an international prefix: `+90 532 123 45 67`, `0090…`, `+905321234567`;
// - Turkish number with the trunk `0` (mobile and land lines, area code 2xx–5xx): `0532 123 45 67`,
//   `0 (532) 123-45-67`, `05321234567`;
// - any other international number written with `+`: `+44 20 7946 0958`.
// No digit may touch either end, so a 13-digit barcode (`0532123456789`) never matches a 11-digit
// part of it. Order numbers, dates and amounts have no `+`/`00` prefix or no trunk `0` + 10 digits.
const PHONE_PATTERN = new RegExp('(?<![\\d+])(?:' +
    '(?:\\+|00)\\s?90[\\s.-]?\\(?\\d{3}\\)?[\\s.-]?\\d{3}[\\s.-]?\\d{2}[\\s.-]?\\d{2}' +
    '|0\\s?\\(?[2-5]\\d{2}\\)?[\\s.-]?\\d{3}[\\s.-]?\\d{2}[\\s.-]?\\d{2}' +
    '|\\+\\d{1,3}(?:[\\s.-]?\\d{2,4}){2,5}' +
    ')(?!\\d)', 'g');
/**
 * Masks e-mail addresses and phone numbers that appear in a text without a field name (UC-2275).
 * Used by `redactPersonalDataText` (and through it on every string value of `redactPersonalData`).
 *
 * Known limits (Exxe UC-2298 B-2; shape-based, logs only, accepted):
 * - False positives (masked although not personal data): an amount with a leading `+`
 *   (`+1.234.567,89` → `***PII***,89`), an image name like `logo@2x.png`, a SKU such as
 *   `SKU-0532-123-45-67`, an 11-digit tracking number starting with `0[2-5]`.
 * - False negatives (left visible): `+1 (212) 555-0100` (parenthesised non-TR area code),
 *   `905321234567` (country code without `+`/`00`), `532 123 45 67` (no trunk `0`),
 *   URL-encoded `ali%40x.com`.
 * Named fields (`email`, `phone`, …) are masked by name regardless of these limits.
 */
// UC-2412: TC kimlik numarası adayı — 11 hane, ilk hane 0 değil, iki ucunda rakam yok. Asıl karar
// sağlama toplamında (isValidTurkishNationalId): geçersiz 11 haneli sayı (sipariş/takip no) okunur kalır.
const TURKISH_NATIONAL_ID_CANDIDATE_PATTERN = /(?<!\d)[1-9]\d{10}(?!\d)/g;
// UC-2412: TR IBAN — `TR` + 24 rakam, bitişik ya da 4'lü gruplar arasında tek boşlukla. Her niceleyici sınırlı.
const TURKISH_IBAN_PATTERN = /(?<![A-Za-z0-9])TR\d{2}(?: ?\d{4}){5} ?\d{2}(?!\d)/gi;
function isValidTurkishNationalId(candidate) {
    const d = candidate.split('').map(Number);
    const odd = d[0] + d[2] + d[4] + d[6] + d[8];
    const even = d[1] + d[3] + d[5] + d[7];
    const tenth = (((odd * 7 - even) % 10) + 10) % 10;
    const eleventh = d.slice(0, 10).reduce((sum, digit) => sum + digit, 0) % 10;
    return d[9] === tenth && d[10] === eleventh;
}
/**
 * UC-2412: metindeki TR IBAN'ları ve sağlama toplamı geçerli TC kimlik numaralarını `PERSONAL_DATA_MASK`
 * yapar. UC-2413'ten beri `redactPersonalDataPatterns` da çağırır (kütüphane geneli: entegrasyon istek/yanıt
 * günlüğü, auth hata özeti, errorHandler). Yanlış pozitif sınırı: sağlaması tutan 11 haneli bir sipariş/takip
 * numarası (rastgele 11 hanenin ~%1'i) günlükte maskeli görünür; 10/12/13 haneli sayılar ve `0` ile başlayan
 * telefon/barkod etkilenmez.
 * Sınır: yabancı IBAN, noktalı/tireli yazılmış TC (`123.456.789-50`) ve sağlaması geçersiz TC maskelenmez.
 */
function redactNationalIdAndIbanPatterns(text) {
    return text
        .replace(TURKISH_IBAN_PATTERN, exports.PERSONAL_DATA_MASK)
        .replace(TURKISH_NATIONAL_ID_CANDIDATE_PATTERN, (match) => isValidTurkishNationalId(match) ? exports.PERSONAL_DATA_MASK : match);
}
function redactPersonalDataPatterns(text) {
    // UC-2413: IBAN/TC önce — IBAN'ın rakam grupları telefon kalıbına parça parça düşmesin.
    return redactNationalIdAndIbanPatterns(text)
        .replace(EMAIL_CANDIDATE_PATTERN, (match) => {
        const domain = match.slice(match.lastIndexOf('@') + 1);
        return EMAIL_DOMAIN_TLD_PATTERN.test(domain) ? exports.PERSONAL_DATA_MASK : match;
    })
        .replace(PHONE_PATTERN, exports.PERSONAL_DATA_MASK);
}
function redactXmlElements(text, isMaskedName = isSensitiveFieldName, mask = exports.REDACTED_FIELD_MASK) {
    const startTag = new RegExp(XML_START_TAG_PATTERN.source, 'g');
    let result = '';
    let copiedUpTo = 0;
    let match;
    while ((match = startTag.exec(text)) !== null) {
        const [tag, qualifiedName, localName, attributes] = match;
        if ((attributes !== null && attributes !== void 0 ? attributes : '').endsWith('/') || !isMaskedName(localName)) {
            continue;
        }
        const contentStart = match.index + tag.length;
        const closingTag = new RegExp(`</${escapeRegExp(qualifiedName)}\\s*>`, 'i');
        const closing = closingTag.exec(text.slice(contentStart));
        const contentEnd = closing ? contentStart + closing.index : text.length;
        result += text.slice(copiedUpTo, contentStart) + mask;
        copiedUpTo = contentEnd;
        startTag.lastIndex = closing ? contentEnd + closing[0].length : text.length;
    }
    return result + text.slice(copiedUpTo);
}
function redactJsonPairs(text, isMaskedName = isSensitiveFieldName, mask = exports.REDACTED_FIELD_MASK) {
    return text.replace(JSON_PAIR_PATTERN, (pair, name, separator) => isMaskedName(name) ? `"${name}"${separator}"${mask}"` : pair);
}
function redactFormPairs(text) {
    var _a;
    const formName = new RegExp(FORM_NAME_PATTERN.source, 'g');
    let result = '';
    let copiedUpTo = 0;
    let match;
    while ((match = formName.exec(text)) !== null) {
        if (!isSensitiveFieldName(match[2])) {
            continue;
        }
        const valueStart = match.index + match[0].length;
        const value = text.slice(valueStart);
        const quote = (_a = FORM_VALUE_QUOTE_PATTERN.exec(value)) === null || _a === void 0 ? void 0 : _a[0];
        let valueLength;
        if (quote) {
            // Fail-closed: a quoted value that is never closed is masked up to the end of the text.
            const closingIndex = value.indexOf(quote, quote.length);
            valueLength = closingIndex === -1 ? value.length : closingIndex + quote.length;
            result += text.slice(copiedUpTo, valueStart) + quote + exports.REDACTED_FIELD_MASK + (closingIndex === -1 ? '' : quote);
        }
        else {
            const valueEnd = value.search(FORM_VALUE_END_PATTERN);
            valueLength = valueEnd === -1 ? value.length : valueEnd;
            result += text.slice(copiedUpTo, valueStart) + exports.REDACTED_FIELD_MASK;
        }
        copiedUpTo = valueStart + valueLength;
        formName.lastIndex = copiedUpTo;
    }
    return result + text.slice(copiedUpTo);
}
function redactHeaderPairs(text) {
    var _a, _b;
    const headerName = new RegExp(HEADER_NAME_PATTERN.source, 'g');
    let result = '';
    let copiedUpTo = 0;
    let match;
    while ((match = headerName.exec(text)) !== null) {
        const valueStart = match.index + match[0].length;
        const value = text.slice(valueStart);
        if (!isSensitiveFieldName(match[2]) || /^[{[]/.test(value)) {
            continue;
        }
        const quote = (_a = FORM_VALUE_QUOTE_PATTERN.exec(value)) === null || _a === void 0 ? void 0 : _a[0];
        const scheme = (_b = HEADER_AUTH_SCHEME_PATTERN.exec(value)) === null || _b === void 0 ? void 0 : _b[0];
        let masked;
        let valueLength;
        if (quote) {
            // Fail-closed: a quoted value that is never closed is masked up to the end of the text.
            const closingIndex = value.indexOf(quote, quote.length);
            valueLength = closingIndex === -1 ? value.length : closingIndex + quote.length;
            masked = quote + exports.REDACTED_FIELD_MASK + (closingIndex === -1 ? '' : quote);
        }
        else if (scheme) {
            valueLength = scheme.length;
            masked = `${scheme.split(/[ \t]/, 1)[0]} ${exports.REDACTED_FIELD_MASK}`;
        }
        else {
            const lineEnd = value.search(LINE_END_PATTERN);
            valueLength = lineEnd === -1 ? value.length : lineEnd;
            masked = exports.REDACTED_FIELD_MASK;
        }
        if (valueLength === 0) {
            continue;
        }
        result += text.slice(copiedUpTo, valueStart) + masked;
        copiedUpTo = valueStart + valueLength;
        headerName.lastIndex = copiedUpTo;
    }
    return result + text.slice(copiedUpTo);
}
function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
// --- Log meta serialization --------------------------------------------------------------------
// Used by the shared winston logger. `JSON.stringify(meta)` threw on circular errors (an AxiosError
// references itself through config/request/response), which replaced the caller's error with
// "Converting circular structure to JSON"; and `AxiosError.toJSON()` wrote the request config —
// headers included — into the log line. An error is therefore reduced to a whitelist of fields.
/** Upper bound of the serialized meta, in characters. Longer output is cut and marked. */
exports.MAX_LOG_META_LENGTH = 8192;
/** Written in place of meta that could not be serialized; the logger itself never throws. */
exports.LOG_SERIALIZATION_ERROR = '{"logSerializationError":true}';
const MAX_ERROR_CAUSE_DEPTH = 3;
const SAFE_HTTP_METHOD_PATTERN = /^[A-Za-z]{1,16}$/;
const STACK_FRAME_PATTERN = /^\s+at /;
const URL_USERINFO_PATTERN = /^([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^/]*@/;
// `Bearer <token>` / `Basic <base64>` in free text (a header echoed into an error message). Fail-closed:
// the word after a plain-English "basic" is masked too, because a base64 value cannot be told apart from it.
const AUTH_SCHEME_TOKEN_PATTERN = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi;
// Log meta names that `isSensitiveFieldName` flags but that hold a Redis/lock/cache key, measured on the
// services' logger calls (UC-832): `{ key }`, `{ cacheKey }`, `{ lockKey }` are the most common hits.
const LOG_META_NON_SENSITIVE_NAMES = new Set(['key', 'cachekey', 'lockkey', 'rediskey', 'dedupkey', 'dedupekey', 'idempotencykey']);
// `<name>Keys` holds `Object.keys(…)` output — field names, not values (`credentialsKeys`, `responseKeys`),
// unless the name is key material in plural form (`apiKeys`, `secretKeys`).
const FIELD_NAME_LIST_SUFFIX = 'keys';
const KEY_MATERIAL_PREFIXES = ['api', 'access', 'private', 'secret', 'client', 'encryption', 'signing', 'license', 'master', 'auth'];
/** Whether a value is an `Error` or an axios error (checked on the raw value, before any `toJSON`). */
function isLoggableError(value) {
    if (value instanceof Error) {
        return true;
    }
    return typeof value === 'object' && value !== null && value.isAxiosError === true;
}
/**
 * Reduces an error (plain `Error`, `AxiosError`, driver error, or a non-error thrown value) to fields
 * that are safe to log:
 *
 * - `message`: connection addresses, credential pairs and `Bearer`/`Basic` tokens inside it are masked
 * - `name`, `code`: carried over only when they match the expected shape
 * - `status`: the HTTP status (`response.status`, `status` or `statusCode`)
 * - `method`, `url`: from the axios request config; the URL loses its query string, fragment and userinfo
 *   (`?api_key=…` must not reach the log)
 * - `cause`: reduced the same way, at most `MAX_ERROR_CAUSE_DEPTH` levels deep (a cause may point back)
 * - `stack`: only when `LOG_STACK` is not `0`/`false`; its first line is rebuilt from the masked message
 *   and only the `at …` frames are kept, since the raw first line repeats the unmasked message
 *
 * Everything else — headers, request/response bodies, `config.data`, sockets — is deliberately dropped.
 */
function toSafeLogError(error, depth = 0) {
    var _a;
    if (typeof error !== 'object' || error === null) {
        return { message: maskErrorText(String(error)) };
    }
    const source = error;
    const safeError = {
        message: typeof source.message === 'string' ? maskErrorText(source.message) : ''
    };
    if (typeof source.name === 'string' && SAFE_ERROR_NAME_PATTERN.test(source.name)) {
        safeError.name = source.name;
    }
    if (typeof source.code === 'number' || (typeof source.code === 'string' && SAFE_ERROR_CODE_PATTERN.test(source.code))) {
        safeError.code = source.code;
    }
    const response = asRecord(source.response);
    const status = [response === null || response === void 0 ? void 0 : response.status, source.status, source.statusCode].find((value) => typeof value === 'number');
    if (status !== undefined) {
        safeError.status = status;
    }
    const config = asRecord(source.config);
    if (config) {
        if (typeof config.method === 'string' && SAFE_HTTP_METHOD_PATTERN.test(config.method)) {
            safeError.method = config.method.toUpperCase();
        }
        if (typeof config.url === 'string') {
            safeError.url = sanitizeRequestUrl(joinRequestUrl(config.baseURL, config.url));
        }
    }
    if (source.cause !== undefined && source.cause !== null && depth < MAX_ERROR_CAUSE_DEPTH) {
        safeError.cause = toSafeLogError(source.cause, depth + 1);
    }
    if (isStackLoggingEnabled() && typeof source.stack === 'string') {
        const frames = source.stack.split('\n').filter((line) => STACK_FRAME_PATTERN.test(line));
        safeError.stack = [`${(_a = safeError.name) !== null && _a !== void 0 ? _a : 'Error'}: ${safeError.message}`, ...frames].join('\n');
    }
    return safeError;
}
/**
 * Serializes log meta to JSON without ever throwing.
 *
 * - Errors are caught on the RAW value (`this[key]`), before `toJSON` output replaces them: the value
 *   the replacer receives for an `AxiosError` is already `toJSON()`'s copy of the request config.
 *   They are written as `toSafeLogError` output.
 * - The value of a credential-named field (`apiKey`, `headers.Authorization`, `credentials`) becomes
 *   `REDACTED_FIELD_MASK`; see `isSensitiveLogMetaField` for what is kept.
 * - Cycles become `"[Circular]"`. Detection uses the stack of ancestors of the current value, not a
 *   `WeakSet` of every visited value: the same object referenced twice without a cycle is written twice.
 * - `bigint` is written as a string, a `Buffer` as its length only.
 * - Output longer than `maxLength` is cut and marked with the number of characters dropped.
 * - Anything that still throws (a throwing getter or `toJSON`) yields `LOG_SERIALIZATION_ERROR`.
 */
function serializeLogMeta(meta, maxLength = exports.MAX_LOG_META_LENGTH) {
    let json;
    try {
        const ancestors = [];
        json = JSON.stringify(meta, function (key, value) {
            const raw = this[key];
            let result = value;
            if (key && isSensitiveLogMetaField(key, raw)) {
                return exports.REDACTED_FIELD_MASK;
            }
            if (isLoggableError(raw)) {
                result = toSafeLogError(raw);
            }
            else if (looksLikeHttpResponse(raw)) {
                // An axios response carries its request config (headers) and the socket-bound request.
                const _a = toSafeLogError(raw), { message: _unused } = _a, safeResponse = __rest(_a, ["message"]);
                result = safeResponse;
            }
            else if (looksLikeHttpRequestConfig(raw)) {
                const _b = toSafeLogError({ config: raw }), { message: _unused } = _b, safeConfig = __rest(_b, ["message"]);
                result = safeConfig;
            }
            else if (typeof value === 'bigint') {
                return value.toString();
            }
            else if (typeof Buffer !== 'undefined' && Buffer.isBuffer(raw)) {
                return `[Buffer ${raw.length} bytes]`;
            }
            if (typeof result === 'string') {
                result = maskDuplicateKeyValue(result);
            }
            if (typeof result === 'object' && result !== null) {
                while (ancestors.length > 0 && ancestors[ancestors.length - 1] !== this) {
                    ancestors.pop();
                }
                if (ancestors.includes(result)) {
                    return '[Circular]';
                }
                ancestors.push(result);
            }
            return result;
        });
    }
    catch (_a) {
        return exports.LOG_SERIALIZATION_ERROR;
    }
    if (json === undefined) {
        return '';
    }
    return json.length > maxLength ? `${json.slice(0, maxLength)}…[truncated ${json.length - maxLength} chars]` : json;
}
/**
 * Whether a log meta field's value is masked: its name is credential-like (`isSensitiveFieldName`) and
 * its value can hold a secret. Kept readable, as measured on the services' logger calls (UC-832):
 * - booleans, numbers, `null`/`undefined` — flags and counts (`hasRefreshToken`, `revokedTokens: 3`)
 * - errors — they are reduced by `toSafeLogError` instead (`tokenRefreshError`)
 * - Redis/lock/cache keys (`key`, `cacheKey`, `lockKey`) and field-name lists (`credentialsKeys`)
 */
function isSensitiveLogMetaField(name, value) {
    if (value === null || value === undefined || typeof value === 'boolean' || typeof value === 'number') {
        return false;
    }
    if (isLoggableError(value) || !isSensitiveFieldName(name)) {
        return false;
    }
    const normalized = normalizeFieldName(name);
    if (LOG_META_NON_SENSITIVE_NAMES.has(normalized)) {
        return false;
    }
    if (normalized.endsWith(FIELD_NAME_LIST_SUFFIX)) {
        const prefix = normalized.slice(0, -FIELD_NAME_LIST_SUFFIX.length);
        return prefix === '' || KEY_MATERIAL_PREFIXES.some((material) => prefix.endsWith(material));
    }
    return true;
}
/**
 * Masks secrets in a log message: connection addresses (userinfo and query values), JWTs and `Bearer`
 * tokens. Unlike `maskErrorText`, the name-based pair rules of `redactSensitiveText`
 * are not applied: on the services' 11,316 logger messages (UC-832) they changed 46, all diagnostic ids
 * (`LockKey: …`, `syncSessionId: …`, `dedup key: …`, "basic info") and no credential.
 * UC-3277: TR IBAN'lar ve sağlaması geçerli TC kimlik numaraları da `PERSONAL_DATA_MASK` olur
 * (`redactNationalIdAndIbanPatterns`; yanlış pozitif sınırı orada yazılı). E-postanın yerel kısmı zaten
 * userinfo kuralıyla `****@alan` olur. Telefon deseni bilerek uygulanmaz (tutar/SKU yanlış pozitifi).
 */
function maskLogMessageText(text) {
    return redactNationalIdAndIbanPatterns(maskUriTextOrEmpty(text)
        .replace(JWT_PATTERN, exports.REDACTED_FIELD_MASK)
        .replace(BARE_BEARER_PATTERN, `$1 ${exports.REDACTED_FIELD_MASK}`));
}
// MongoDB E11000 message: the conflicting value (an e-mail, a code) sits between the braces after `dup key:`.
const DUPLICATE_KEY_VALUE_PATTERN = /(dup key:\s*\{)[^}]*\}/g;
/**
 * Masks the conflicting value of a MongoDB duplicate-key (E11000) message: `dup key: { email: "…" }` becomes
 * `dup key: { **** }`. Collection and index name stay. Known limit: a value that itself holds `}` is cut there.
 */
function maskDuplicateKeyValue(text) {
    return text.replace(DUPLICATE_KEY_VALUE_PATTERN, `$1 ${MASK} }`);
}
/** Masks connection addresses, credential pairs and authorization tokens in an error message. */
function maskErrorText(text) {
    return redactSensitiveText(maskUriTextOrEmpty(text)).replace(AUTH_SCHEME_TOKEN_PATTERN, `$1 ${MASK}`);
}
/** Drops the query string, fragment and userinfo of a request URL. */
function sanitizeRequestUrl(url) {
    return url.split(/[?#]/, 1)[0].replace(URL_USERINFO_PATTERN, `$1${MASK}@`).replace(CONTROL_CHAR_PATTERN, '');
}
function joinRequestUrl(baseURL, url) {
    if (SCHEME_PATTERN.test(url) || typeof baseURL !== 'string' || !baseURL) {
        return url;
    }
    return `${baseURL.replace(/\/+$/, '')}/${url.replace(/^\/+/, '')}`;
}
function asRecord(value) {
    return typeof value === 'object' && value !== null ? value : undefined;
}
function isStackLoggingEnabled() {
    var _a;
    const setting = ((_a = process.env.LOG_STACK) !== null && _a !== void 0 ? _a : '').trim().toLowerCase();
    return setting !== '0' && setting !== 'false';
}
// An axios request config: headers plus the request line. Plain `{ headers }` meta is not reduced.
function looksLikeHttpRequestConfig(value) {
    const record = asRecord(value);
    return !!record && asRecord(record.headers) !== undefined && typeof record.url === 'string' &&
        ('method' in record || 'adapter' in record || 'transitional' in record);
}
// An axios response: a numeric status next to the request config and the request object.
function looksLikeHttpResponse(value) {
    const record = asRecord(value);
    return !!record && typeof record.status === 'number' && looksLikeHttpRequestConfig(record.config) && 'request' in record;
}
// --- Identifier masking for ownership-denial logs --------------------------------------------------
/**
 * Masks a resource identifier for logs: only the last 4 characters stay, so the record cannot be
 * reconstructed from a log line. Anything that is not a string (or is 4 characters or shorter)
 * becomes `****` entirely. Control characters are stripped first (log-line forging).
 */
function maskResourceId(value) {
    if (typeof value !== 'string') {
        return '****';
    }
    const clean = value.replace(CONTROL_CHAR_PATTERN, '');
    return clean.length > 4 ? `****${clean.slice(-4)}` : '****';
}
/**
 * One-way, short (12 hex) identifier for a tenant/user id in logs: repeated denials from the same
 * tenant can be correlated without writing the id itself. Only meant for debug-level logs.
 */
function hashTenantId(value) {
    if (typeof value !== 'string' || value.length === 0) {
        return 'unknown';
    }
    return (0, crypto_1.createHash)('sha256').update(value).digest('hex').slice(0, 12);
}
//# sourceMappingURL=logSafety.util.js.map