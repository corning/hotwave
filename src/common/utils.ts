import { ocrPredict } from './ocr.js';
// 识别结果（字段名沿用旧契约，调用方按 data.code 取值）
interface CaptchaResponse {
    success: boolean;
    code?: string;      // 识别出的验证码
    data?: any;
    msg?: string;   // 错误信息（可选）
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
        const code = await ocrPredict(cleanBase64, { expectedLength: 4 });
        return { success: true, code, data: { code } };
    } catch (error) {
        console.error('💥 OCR 识别失败:', error instanceof Error ? error.message : String(error));
        throw error;
    }
}