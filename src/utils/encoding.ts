/**
 * 编码修复工具
 * 处理 Windows 环境下 UTF-8 文件名被解码为 Latin-1 的问题
 */

/**
 * 检测并修复可能被 Latin-1 误码的 UTF-8 字符串
 *
 * 当 Windows 上读取含中文的文件名时，
 * 可能将 UTF-8 字节序列按 Latin-1 解码，导致乱码。
 * 此函数尝试将 Latin-1 字符重新编码为 UTF-8 字节，再解码为正确字符串。
 */
export function fixEncoding(str: string): string {
    if (!str || typeof str !== 'string') return str;

    // 检查是否包含 Latin-1 扩展区字符（0x80-0xFF），这些可能是被误码的 UTF-8 字节
    let hasExtended = false;
    for (let i = 0; i < str.length; i++) {
        if (str.charCodeAt(i) > 127) {
            hasExtended = true;
            break;
        }
    }
    if (!hasExtended) return str;

    try {
        // 将字符串按 Latin-1 编码为字节，再按 UTF-8 解码
        const buf = Buffer.from(str, 'latin1');
        const decoded = buf.toString('utf-8');

        // 验证解码结果：不应包含替换字符（U+FFFD），且应与原文不同
        if (decoded === str || decoded.includes('\uFFFD')) {
            return str;
        }

        // 进一步验证：检查解码结果是否包含常见的 CJK 中文字符范围
        // CJK 统一表意文字：U+4E00 - U+9FFF
        // CJK 扩展 A：U+3400 - U+4DBF
        // 全角标点等：U+3000 - U+303F
        let hasCJK = false;
        for (let i = 0; i < decoded.length; i++) {
            const code = decoded.charCodeAt(i);
            if ((code >= 0x4e00 && code <= 0x9fff) ||
                (code >= 0x3400 && code <= 0x4dbf) ||
                (code >= 0x3000 && code <= 0x303f)) {
                hasCJK = true;
                break;
            }
        }

        // 如果解码后包含 CJK 字符，说明确实是 Latin-1 误码，返回修复后的结果
        if (hasCJK) {
            return decoded;
        }

        return str;
    } catch {
        return str;
    }
}
