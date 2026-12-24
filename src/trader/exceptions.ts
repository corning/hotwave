/**
 * 交易异常
 */

export class TradeError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'TradeError';
    }
}

export class NotLoginError extends Error {
    result: any;

    constructor(result?: any) {
        // 兼容原调用方式：传字符串时作为可读错误信息，传对象时保留在 result 中
        super(typeof result === 'string' ? result : '未登录或登录已过期');
        this.name = 'NotLoginError';
        this.result = result;
    }
}
