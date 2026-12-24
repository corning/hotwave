import { ocrPredict } from './ocr.js';
// 识别结果（字段名沿用旧契约，调用方按 data.code 取值）
interface CaptchaResponse {
    success: boolean;
    code?: string;      // 识别出的验证码
    data?: any;
    msg?: string;   // 错误信息（可选）
}

/** OCR 返回了文本，但不是东财验证码要求的 4 位纯数字 */
export class CaptchaFormatError extends Error {
    readonly raw: string;

    constructor(raw: string) {
        super(`验证码识别结果不是 4 位数字: ${JSON.stringify(raw)}`);
        this.name = 'CaptchaFormatError';
        this.raw = raw;
    }
}

/** 清理 OCR 文本（去掉空白） */
export function normalizeCaptchaCode(raw: string): string {
    return raw.replace(/\s+/g, '');
}

/** 东财图片验证码是 4 位纯数字 */
export function isValidCaptchaCode(raw: string): boolean {
    return /^\d{4}$/.test(normalizeCaptchaCode(raw));
}

/**
 * 识别验证码图片（内置 ddddocr-node：spawn src/trader/captcha/worker.mjs Node 工作进程，无 HTTP 服务、无端口）
 * @param base64Image - Base64 编码的图片（可带 data URL 前缀）
 * @returns 识别结果
 */
export async function recognizeCaptcha(base64Image: string): Promise<CaptchaResponse> {
    if (!base64Image || typeof base64Image !== 'string') {
        throw new Error('无效的 Base64 图片数据');
    }

    // 移除可能存在的 data URL 前缀（如 "data:image/jpeg;base64,"）
    const cleanBase64 = base64Image.replace(/^data:image\/[a-z]+;base64,/, '');

    try {
        // digitsOnly：ddddocr 默认字符集包含字母，数字会被误判成 o/i/z 等形状相近的字母；
        // worker 会在 logits 上把候选限制为数字 + blank 后重新解码。
        const code = normalizeCaptchaCode(await ocrPredict(cleanBase64, { digitsOnly: true }));
        // 兜底：仍然不是 4 位纯数字就抛错，绝不把非法结果交给登录接口（重试由上层换新图）
        if (!isValidCaptchaCode(code)) {
            throw new CaptchaFormatError(code);
        }
        return { success: true, code, data: { code } };
    } catch (error) {
        console.error('💥 OCR 识别失败:', error instanceof Error ? error.message : String(error));
        throw error;
    }
}
