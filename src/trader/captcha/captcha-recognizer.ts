import type { CaptchaRecognizerObject, CaptchaRecognitionResult, CaptchaRecognizerOptions } from './types.js';
import { CaptchaFormatError, recognizeCaptcha } from '../../common/utils.js';

export class CaptchaRecognizer implements CaptchaRecognizerObject {
    readonly name = 'CaptchaRecognizer';
    private options: Required<CaptchaRecognizerOptions>;
    private instance: any = null;

    constructor(options: CaptchaRecognizerOptions = {}) {
        this.options = {
            maxRetries: options.maxRetries ?? 3,
            retryDelay: options.retryDelay ?? 1000,
            expectedLength: options.expectedLength ?? 4,
            charset: options.charset ?? '0123456789'
        };
    }

    /**
     * 初始化 instance.js
     */
    private async initialize(): Promise<void> {
        if (this.instance) {
            return;
        }

        try {

            this.instance = new CaptchaRecognizer();
        } catch (error) {
            throw new Error(`Failed to initialize error: ${error}.`);
        }
    }

    /**
     * 识别验证码图片
     */
    async recognize(imageBuffer: Buffer): Promise<string> {
        const result = await this.recognizeWithDetails(imageBuffer);
        return result.text;
    }

    /**
     * 识别验证码图片并返回详细信息
     */
    async recognizeWithDetails(imageBuffer: Buffer): Promise<CaptchaRecognitionResult> {
        await this.initialize();

        const startTime = Date.now();
        let lastError: Error | null = null;

        for (let attempt = 1; attempt <= this.options.maxRetries; attempt++) {
            try {

                const resultData = await recognizeCaptcha(imageBuffer.toString('base64'));
                const text = resultData.data?.code || resultData.code || '';
                // 清理识别结果：移除空格和换行
                const cleanedText = text.replace(/\s+/g, '');

                // 验证结果：长度 + 字符集（默认 4 位数字）
                if (!this.isValidCode(cleanedText)) {
                    console.warn(`验证码格式不符: 期望 ${this.options.expectedLength} 位 [${this.options.charset}], 实际 ${cleanedText.length} 位, 文本: ${cleanedText}`);
                    throw new CaptchaFormatError(cleanedText);
                }
                const processingTime = Date.now() - startTime;
                return {
                    text: cleanedText,
                    recognizer: this.name,
                    processingTime
                };

            } catch (error) {
                lastError = error as Error;
                console.warn(`识别尝试 ${attempt} 失败:`, error);

                // 同一张图重复 OCR 结果不变（ddddocr 是确定性的）：格式错误直接交给上层换一张新图
                if (error instanceof CaptchaFormatError) {
                    throw error;
                }
                if (attempt < this.options.maxRetries) {
                    await new Promise(resolve => setTimeout(resolve, this.options.retryDelay));
                }
            }
        }

        throw new Error(`验证码识别失败，最大重试次数 ${this.options.maxRetries} 已用完: ${lastError?.message}`);
    }

    /** 结果必须是 expectedLength 位，且每个字符都在 charset 内 */
    private isValidCode(code: string): boolean {
        if (!code) return false;
        if (this.options.expectedLength && code.length !== this.options.expectedLength) return false;
        const allowed = new Set(this.options.charset);
        for (const ch of code) {
            if (!allowed.has(ch)) return false;
        }
        return true;
    }

    /**
     * 释放资源
     */
    async terminate(): Promise<void> {
        if (this.instance) {
            await this.instance.terminate();
            this.instance = null;
        }
    }

}
