/**
 * 东方财富证券交易客户端
 */
import "../common/env.js";
import path from 'node:path';
import { hotwavePaths } from '../common/paths.js';
import { WebTrader } from './webtrader.js';
import { Balance, Position, Entrust, Deal } from './model.js';
import { TradeError, NotLoginError } from './exceptions.js';
import { eastMoneyConfig, EastMoneyConfig } from './config.js';
import { beijingDateStr } from '../common/market-time.js';
import { pureStockCode } from '../data/providers/direct/stock-symbol.js';
import type { CaptchaRecognizerObject } from './captcha/types.js';
import { CaptchaRecognizer } from './captcha/captcha-recognizer.js';
import * as crypto from 'crypto';
import * as fs from 'fs';

// session.js
import axios, { Axios } from 'axios';
import { CookieJar } from 'tough-cookie';
import { wrapper } from 'axios-cookiejar-support';

// RSA公钥
const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDHdsyxT66pDG4p73yope7jxA92
c0AT4qIJ/xtbBcHkFPK77upnsfDTJiVEuQDH+MiMeb+XhCLNKZGp0yaUU6GlxZdp
+nLW8b7Kmijr3iepaDhcbVTsYBWchaWUXauj9Lrhz58/6AE/NF0aMolxIGpsi+ST
2hSHPu3GSXMdhPCkWQIDAQAB
-----END PUBLIC KEY-----`;

const HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_14_6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/106.0.0.0 Safari/536.66",
    "Host": "jywg.18.cn",
    "Pragma": "no-cache",
    "Connection": "keep-alive",
    "Accept": "*/*",
    "Accept-Encoding": "gzip, deflate, br",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8,zh-TW;q=0.7",
    "Cache-Control": "no-cache",
    "Referer": "https://jywg.18.cn/Login?el=1&clear=1",
    "X-Requested-With": "XMLHttpRequest",
}

/**
 * 订单状态枚举
 */
export enum EntrustStatus {
    Waiting = '未报', // 未报,等待券商提交处理
    Pending = '已报', // 已报,等待成交
    Listing = '正报', // 正报，开盘前
    Canceled = '已撤', // 已撤单
    Partial = 1, // 部分成交
    Completed = 2, // 全部成交
    Rejected = 4, // 拒单
    PartialCanceled = 5, // 部分撤单
    PartialRejected = 6, // 部分拒单
    PartialCompleted = 7, // 部分成交撤销
}

/**
 * 登录响应接口
 */
interface LoginResponse {
    Status: number;
    [key: string]: any;
}

/**
 * API响应接口
 */
interface ApiResponse {
    Status: number;
    Data: any;
    Message?: string;
    Errcode?: number;
    Count?: number;
}

/**
 * 股票信息接口
 */
interface StockInfo {
    Code: string;
    Name: string;
    Market: string;
    MaxPrice: number;
    MinPrice: number;
}

interface StockCacheInfo {
    [key: string]: {
        info: StockInfo;
        /** 北京日期 + 时间戳：跨日/新 ST 必须重新取涨跌停价 */
        date: string;
        cachedAt: number;
    }
}

const STOCK_INFO_TTL_MS = 10 * 60 * 1000;

/** 登录态内存缓存时长（与本地 session 文件有效期一致） */
const SESSION_TTL_MS = 25 * 60 * 1000;
/** 会话心跳间隔：每 300s（5 分钟）做一次只读资产查询，确认服务端仍认这个登录态 */
const HEARTBEAT_INTERVAL_MS = 300_000;
/** 连续心跳失败达到该次数才判定会话失效（避免一次网络抖动就触发带验证码的重新登录） */
const HEARTBEAT_FAILURE_THRESHOLD = 3;
/** 自动登录最多尝试次数（有界重试，替代原来的 while(true) 无限重试） */
const MAX_LOGIN_ATTEMPTS = 3;
/** 自动登录相邻两次尝试之间的等待（毫秒） */
const LOGIN_RETRY_DELAY_MS = 3000;

/**
 * RSA加密密码
 */
function encryptData(pwd: string): string {
    try {
        const buffer = Buffer.from(pwd, 'utf8');
        const encrypted = crypto.publicEncrypt({
            key: PUBLIC_KEY,
            padding: crypto.constants.RSA_PKCS1_PADDING
        }, buffer);
        return encrypted.toString('base64');
    } catch (error) {
        console.error('RSA加密失败:', error);
        throw new Error('密码加密失败');
    }
}

/**
 * 解析东财接口的数字字段。
 * 空串 / 缺失 / 非法值返回 NaN，由调用方决定是否走回退算法。
 */
function parseNumber(value: unknown): number {
    if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
    if (typeof value !== 'string') return NaN;
    const text = value.replace(/,/g, '').trim();
    if (!text) return NaN;
    const n = Number(text);
    return Number.isFinite(n) ? n : NaN;
}

/** 金额四舍五入到分，避免浮点乘法产生 0.000000000002 这类尾差 */
function roundMoney(value: number): number {
    return Math.round(value * 100) / 100;
}

/**
 * 东方财富交易客户端选项
 */
export interface EastMoneyTraderOptions {
    /**
     * 验证码识别器
     * 如果不提供，将使用默认识别器
     */
    captchaRecognizer?: CaptchaRecognizerObject;
}

/**
 * 从配置文件中读取用户名密码
 */
const USERNAME = process.env.STOCK_ACCOUNT_USERNAME;
const PASSWORD = process.env.STOCK_ACCOUNT_PASSWORD;

export class EastMoneyTrader extends WebTrader {
    protected config: EastMoneyConfig = eastMoneyConfig;
    private validateKey: string | null = null;
    /** 登录态：落 ~/.hotwave/sessions（不随仓库/安装目录丢失） */
    private sessionFile: string = path.join(hotwavePaths().sessions, 'eastmoney_trader.session');
    private randomNumber: string = '0.9033461201665647898';
    private captchaRecognizer: CaptchaRecognizerObject;
    private client: Axios;
    private stockCache: StockCacheInfo = {};
    private static instance: EastMoneyTrader | null = null;
    /** 最近一次确认登录态有效（登录成功 / 心跳成功）的时间 */
    private lastVerifiedAt = 0;
    /** 并发登录去重：工具调用、心跳、对账定时器可能同时触发登录 */
    private loginPromise: Promise<void> | null = null;
    /** 会话心跳定时器（unref，不阻止进程退出） */
    private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    private heartbeatInFlight = false;
    private heartbeatFailures = 0;


    // HTTP会话
    private session: any; // 使用简单的对象存储cookie等，实际可使用fetch with cookie jar
    constructor(options?: EastMoneyTraderOptions) {
        super();

        // 启用 cookie 支持
        const jar = new CookieJar();
        this.client = wrapper(axios.create({
            jar,
            headers: HEADERS,
            withCredentials: true,  // 关键：发送 cookies
            // 实盘下单超时：内部常量，不暴露为用户配置（放宽会放大已报单未确认风险）
            timeout: 12_000,
        }));
        this.session = jar;

        // 验证码识别器
        this.captchaRecognizer = new CaptchaRecognizer();

        // 从环境变量读取配置
        if (USERNAME && PASSWORD) {
            this.accountConfig = { user: USERNAME, password: PASSWORD };
        } else {
            console.warn('未配置股票交易账户，请设置 STOCK_ACCOUNT_USERNAME 和 STOCK_ACCOUNT_PASSWORD 环境变量');
        }
    }

    /**
     * 等待登录完成
     */
    private async ensureLoggedIn(): Promise<void> {
        if (!this.accountConfig) {
            throw new NotLoginError('未配置交易账户，请设置 STOCK_ACCOUNT_USERNAME 和 STOCK_ACCOUNT_PASSWORD 环境变量');
        }
        await this.autoLogin();
    }

    /**
     * 获取或创建交易客户端实例
     */
    static async getInstance(): Promise<EastMoneyTrader> {
        if (!this.instance) {
            this.instance = new EastMoneyTrader();
        }
        await this.instance.ensureLoggedIn();
        return this.instance;
    }

    /**
     * 识别验证码
     * 实际下载验证码图片并使用识别器进行识别
     */
    private async _recognizeVerificationCode(): Promise<string> {
        // 生成随机数用于验证码URL
        this.randomNumber = '0.305' + Math.floor(100000 + Math.random() * 900000);

        const maxRetries = 3;
        const retryDelay = 2000; // 2秒

        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                // 下载验证码图片
                const response = await this.client.get(`${this.config.yzm}${this.randomNumber}`, { responseType: 'arraybuffer' });
                if (!response.status) {
                    throw new Error(`验证码下载失败: HTTP ${response.status}`);
                }

                const imageBuffer = Buffer.from(await response.data);

                // 使用验证码识别器识别
                const code = await this.captchaRecognizer.recognize(imageBuffer);

                // 清理识别结果：移除空格和换行
                const cleanedCode = code.replace(/\s+/g, '');

                // 验证码必须是 4 位纯数字（字母/长度不符一律换一张新图，不提交登录）
                if (/^\d{4}$/.test(cleanedCode)) {
                    console.log(`验证码识别成功 (尝试 ${attempt}): ${cleanedCode}`);
                    return cleanedCode;
                } else {
                    console.warn(`验证码格式异常: 期望 4 位数字, 实际 ${cleanedCode.length} 位, 内容: ${cleanedCode}`);

                    if (attempt < maxRetries) {
                        console.log(`等待 ${retryDelay}ms 后重试...`);
                        await new Promise(resolve => setTimeout(resolve, retryDelay));
                        continue;
                    }
                }
            } catch (error) {
                console.error(`验证码识别尝试 ${attempt} 失败:`, error);

                if (attempt < maxRetries) {
                    console.log(`等待 ${retryDelay}ms 后重试...`);
                    await new Promise(resolve => setTimeout(resolve, retryDelay));
                } else {
                    throw new Error(`验证码识别失败，最大重试次数 ${maxRetries} 已用完: ${error}`);
                }
            }
        }

        // 如果所有重试都失败，抛出错误
        throw new Error('验证码识别失败');
    }

    /**
     * 保存会话到缓存文件
     */
    private async _saveSession(): Promise<void> {
        const sessionData = {
            validateKey: this.validateKey,
            cookies: await this.getCookies(),
            timestamp: Date.now()
        };

        try {
            fs.writeFileSync(this.sessionFile, JSON.stringify(sessionData, null, 2), { mode: 0o600 });
            try { fs.chmodSync(this.sessionFile, 0o600); } catch { /* ignore */ }
            console.log(`updated session cache-file ${this.sessionFile}`);
        } catch (error) {
            console.error('保存会话失败:', error);
        }
    }

    /**
     * 从缓存文件恢复会话
     */
    private async _reloadSession(): Promise<boolean> {
        try {
            if (fs.existsSync(this.sessionFile)) {
                const data = fs.readFileSync(this.sessionFile, 'utf8');
                const sessionData = JSON.parse(data);
                const cookies = sessionData.cookies;
                // 反序列化到新 CookieJar
                const restoredJar = await CookieJar.deserialize({ cookies });
                const nowTime = Date.now()
                const timestamp = sessionData.timestamp;
                // 判断 cookies 是否过期（关键！），默认30分钟内有效
                console.log(`Cookies 更新时间: ${(Math.floor(nowTime - timestamp) / 1000 / 60)}分钟前`);
                if (!(nowTime - timestamp <= SESSION_TTL_MS)) {
                    console.log('⚠️  Cookies 已超过25分钟，跳过恢复');
                    return false;
                } else {
                    // 恢复 cookies
                    this.validateKey = String(sessionData.validateKey || '') || null;
                    this.session = restoredJar;
                    (this.client.defaults as any).jar = this.session;
                    console.log(`通过会话文件${this.sessionFile}恢复Session`);
                    return true;
                }
            }
        } catch (error) {
            console.error('加载会话失败:', error);
            return false;
        }
        return false;
    }

    /**
     * 获取当前cookies
     */
    private async getCookies(): Promise<Record<string, string>> {
        // 获取当前cookies
        if (!this.session) return Promise.resolve({});
        // 简化实现，实际需要从HTTP客户端获取cookies
        try {
            // 序列化 CookieJar（保留所有属性）
            const serialized = await this.session.serialize({ format: 'json' });
            return serialized.cookies;
        } catch (error) {
            console.error('序列化CookieJar失败:', error);
            throw error;
        }
    }

    /**
     * 发送POST请求
     * @param url 
     * @param formData 
     * @returns 
     */
    private async _postData(url: string, formData: any): Promise<any> {
        const response = await this.client.post(url, formData, {
            headers: {
                "Content-Type": 'application/x-www-form-urlencoded',  // 必须设置！
                "gw_reqtimestamp": Math.floor(10 + Math.random() * 1000),
            }
        });
        return response;
    }

    /**
     * 自动登录
     *
     * - 内存已有确认有效的登录态时直接返回（getInstance 每次操作都会调用这里，不能每次读盘/探测）
     * - 并发调用共享同一个 loginPromise，避免多个验证码登录互相覆盖 cookie
     * - 本地 session 文件恢复后要用心跳向服务端确认，失效则重新登录
     */
    async autoLogin(_kwargs?: any): Promise<void> {
        if (this.validateKey && Date.now() - this.lastVerifiedAt < SESSION_TTL_MS) {
            this._startHeartbeat();
            return;
        }
        if (this.loginPromise) return this.loginPromise;
        this.loginPromise = this._ensureSession().finally(() => {
            this.loginPromise = null;
        });
        return this.loginPromise;
    }

    /**
     * 恢复本地会话或重新登录。
     * 本地 session 文件的时间戳只是“可能有效”的本地证据，服务端可能提前失效，
     * 所以恢复后要先发一次心跳确认。
     */
    private async _ensureSession(): Promise<void> {
        if (await this._reloadSession()) {
            if (await this.heartbeat()) {
                this.lastVerifiedAt = Date.now();
                this._startHeartbeat();
                return;
            }
            console.warn('[EastMoney] 本地缓存的登录态已失效，重新登录');
            this.validateKey = null;
        }

        await this._loginWithCaptcha();
        await this._getValidKey();
        this.lastVerifiedAt = Date.now();
        this._saveSession();
        this._startHeartbeat();
    }

    /** 验证码登录（有界重试）：每次都会重新下载验证码，成功则返回，超过上限抛错 */
    private async _loginWithCaptcha(): Promise<void> {
        let lastError = '';
        for (let attempt = 1; attempt <= MAX_LOGIN_ATTEMPTS; attempt++) {
            try {
                const password = encryptData(this.accountConfig.password);
                const identifyCode = await this._recognizeVerificationCode();
                const secInfo = ''; // 安全信息，实际可能需要获取

                const formData = new URLSearchParams();
                formData.append('duration', '1800');
                formData.append('password', password);
                formData.append('identifyCode', identifyCode);
                formData.append('type', 'Z');
                formData.append('userId', this.accountConfig.user);
                formData.append('randNumber', this.randomNumber);
                formData.append('authCode', '');
                formData.append('secInfo', secInfo);

                const response = await this._postData(this.config.authentication, formData);
                const loginRes = await response.data as LoginResponse;
                if (loginRes.Status === 0) {
                    return;
                }
                lastError = JSON.stringify(loginRes);
                console.warn(`[EastMoney] 登录失败（${attempt}/${MAX_LOGIN_ATTEMPTS}）: ${lastError}`);
            } catch (error) {
                lastError = (error as Error)?.message || String(error);
                console.warn(`[EastMoney] 登录异常（${attempt}/${MAX_LOGIN_ATTEMPTS}）: ${lastError}`);
            }
            if (attempt < MAX_LOGIN_ATTEMPTS) {
                await new Promise(resolve => setTimeout(resolve, LOGIN_RETRY_DELAY_MS));
            }
        }
        throw new NotLoginError(`东方财富自动登录失败（已尝试 ${MAX_LOGIN_ATTEMPTS} 次）: ${lastError}`);
    }

    /**
     * 获取验证key
     */
    private async _getValidKey(): Promise<void> {
        try {
            const response = await this.client.get(this.config.authentication_check, {
                responseType: 'text'  // 关键：必须设置为 'text'
            });
            const content = String(await response.data);
            const match = content.match(/id=["']em_validatekey["'][^>]*value=["']([^"']+)["']/i)
                ?? content.match(/value=["']([^"']+)["'][^>]*id=["']em_validatekey["']/i);
            if (!match?.[1]) {
                throw new Error('页面中未找到 em_validatekey（登录态可能无效）');
            }
            this.validateKey = match[1];
        } catch (error) {
            console.error('获取验证key失败:', error);
            throw new Error('获取验证key失败: ' + ((error as Error)?.message || String(error)));
        }
    }

    /**
     * 准备账户信息
     */
    protected _prepareAccount(user?: string, password?: string, kwargs?: any): void {
        if (!user || !password) {
            throw new Error('用户名和密码不能为空');
        }

        this.accountConfig = {
            user: user,
            password: password
        };
    }

    /**
     * 获取API URL
     */
    private _getApiUrl(key: keyof EastMoneyConfig): string {
        if (!this.validateKey) {
            throw new NotLoginError('未登录，请先登录');
        }
        return this.config[key].replace('%s', this.validateKey);
    }

    /**
     * 请求数据
     */
    private async _requestData(apiName: keyof EastMoneyConfig, params?: any, opts: { quiet?: boolean } = {}): Promise<any> {
        const api = this._getApiUrl(apiName);
        const url = new URL(api);

        if (params) {
            Object.keys(params).forEach(key => {
                url.searchParams.append(key, params[key]);
            });
        }

        const response = await this.client.get(url.toString(), {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            }
        });

        // 会话过期时可能被重定向到登录页，response.data 会是 HTML 字符串而不是 ApiResponse
        const result: any = response.data;
        if (result?.Status === 0) {
            return result.Data;
        }

        if (!opts.quiet) {
            // 过期会话通常会被重定向到登录页（HTML），只打印一小段，避免刷屏
            console.error('请求失败:', typeof result === 'string' ? result.slice(0, 200) : result);
        }
        return null;
    }

    /**
     * 获取股票信息
     */
    async getStockInfo(stockCode: string): Promise<StockInfo> {
        const code = pureStockCode(stockCode);
        const cached = this.stockCache[code];
        if (cached && cached.date === beijingDateStr() && Date.now() - cached.cachedAt < STOCK_INFO_TTL_MS) {
            return cached.info;
        }
        const formData = new URLSearchParams();
        formData.append('stockCode', code);
        const response = await this._postData(this._getApiUrl('get_stock_today_info'), formData);

        const result = response.data as ApiResponse;

        if (!result.Data) {
            throw new TradeError(`获取股票信息失败: ${JSON.stringify(result)}`);
        }

        const ZqInfo = result.Data?.ZqInfo || {};
        console.log(`获取 ${code} 股票信息结果：${JSON.stringify(ZqInfo)}`);

        const stockInfo = {
            Code: ZqInfo.Zqdm,
            Name: ZqInfo.Zqmc,
            Market: ZqInfo.Market,
            MaxPrice: parseFloat(ZqInfo.Ztjg),
            MinPrice: parseFloat(ZqInfo.Dtjg),
        } as StockInfo;

        this.stockCache[code] = { info: stockInfo, date: beijingDateStr(), cachedAt: Date.now() };
        return stockInfo;
    }

    /**
     * 获取账户资金状况
     */
    async getBalance(): Promise<Balance[]> {
        const assets = await this._requestData('assets');

        if (!assets) {
            throw new TradeError('获取资金失败');
        }

        const assetData = assets[0];
        return [
            new Balance(
                parseFloat(assetData.Zzc),      // 总资产
                parseFloat(assetData.Kqzj),     // 可取资金
                parseFloat(assetData.Kyzj),     // 可用资金
                parseFloat(assetData.Djzj),     // 冻结资金
                parseFloat(assetData.Zzc) - parseFloat(assetData.Kyzj), // 市值
                '人民币'                         // 币种
            )
        ];
    }

    /**
     * 获取持仓
     */
    async getPosition(): Promise<Position[]> {
        const serverPositions = await this._requestData('get_stock_list');

        if (!serverPositions) {
            throw new TradeError('获取持仓失败');
        }

        const positionList: Position[] = [];
        for (const pos of serverPositions) {
            const amount = parseInt(pos.Zqsl, 10) || 0;
            const costPrice = parseNumber(pos.Cbjg);
            const lastPrice = parseNumber(pos.Zxjg);

            // 浮动盈亏：东财持仓列表的 Ljyk 是券商按持仓成本（含费用）算好的盈亏，
            // 不是当日盈亏（Drljyk）；优先原样展示，缺失时才按（现价 - 成本价）× 数量估算。
            const brokerPnl = parseNumber(pos.Ljyk);
            const estimatedPnl = (lastPrice - costPrice) * amount;
            const incomeBalance = Number.isFinite(brokerPnl)
                ? brokerPnl
                : Number.isFinite(estimatedPnl) ? roundMoney(estimatedPnl) : 0;

            // 市值同样优先用券商返回的 Zxsz，缺失时再按最新价估算
            const brokerMarketValue = parseNumber(pos.Zxsz);
            const marketValue = Number.isFinite(brokerMarketValue)
                ? brokerMarketValue
                : Number.isFinite(lastPrice) ? roundMoney(lastPrice * amount) : 0;

            positionList.push(new Position(
                amount,                       // 当前数量
                parseInt(pos.Kysl, 10) || 0,  // 可用数量
                incomeBalance,                // 浮动盈亏
                costPrice,                    // 成本价
                lastPrice,                    // 最新价
                marketValue,                  // 市值
                'random',                     // 持仓字符串
                pos.Zqdm,                     // 股票代码
                pos.Zqmc                      // 股票名称
            ));
        }

        return positionList;
    }

    /**
     * 格式化时间 HHmmss -> HH:mm:ss
     */
    private _formatTime(timeStr: string): string {
        if (timeStr.length >= 6) {
            return `${timeStr.substring(0, 2)}:${timeStr.substring(2, 4)}:${timeStr.substring(4, 6)}`;
        }
        return timeStr;
    }

    /**
     * 获取委托单
     */
    async getEntrust(): Promise<Entrust[]> {
        const xqEntrustList = await this._requestData('get_orders_data');
        const entrustList: Entrust[] = [];

        for (const xqEntrust of xqEntrustList) {
            entrustList.push(new Entrust(
                xqEntrust.Wtbh,               // 委托编号
                xqEntrust.Mmlb,               // 买卖类别
                parseInt(xqEntrust.Wtsl),     // 委托数量
                parseFloat(xqEntrust.Wtjg),   // 委托价格
                this._formatTime(xqEntrust.Bpsj), // 申报时间
                xqEntrust.Wtzt,               // 委托状态
                xqEntrust.Zqdm,               // 股票代码
                xqEntrust.Zqmc,               // 股票名称
                0,
                String(xqEntrust.Market ?? ''), // 市场（撤单必须复用）
                String(xqEntrust.Mmlb ?? ''),   // 买卖原始码（撤单必须复用）
                String(xqEntrust.Wtrq ?? ''),   // 委托日期 YYYYMMDD（撤单必须复用）
            ));
        }

        return entrustList;
    }

    /**
     * 获取当日成交列表
     */
    async getCurrentDeal(): Promise<Deal[]> {
        const dataList = await this._requestData('get_deal_data');
        const result: Deal[] = [];

        for (const item of dataList) {
            result.push(new Deal(
                item.Cjbh,                    // 成交编号
                item.Wtbh,                    // 委托编号
                item.Mmlb,                    // 买卖类别
                parseInt(item.Wtsl),          // 委托数量
                parseInt(item.Cjsl),          // 成交数量
                parseFloat(item.Cjjg),        // 成交价格
                parseFloat(item.Wtjg),        // 委托价格
                this._formatTime(item.Cjsj),  // 成交时间
                item.Zqdm,                    // 股票代码
                item.Zqmc                     // 股票名称
            ));
        }

        return result;
    }

    /**
     * 撤销委托
     *
     * 关键：wtrq/market/mmlb 不能写死。深市/买委托写死 HA/0S 会导致撤不掉。
     * 优先从当日委托列表里查回原始字段；查不到则拒绝，而不是发出错误请求。
     */
    async cancelEntrust(entrustNo: string): Promise<boolean> {
        let found: Entrust | undefined;
        try {
            found = (await this.getEntrust()).find((e) => e.entrustNo === entrustNo);
        } catch (e) {
            console.warn(`[EastMoney] 撤单前查询委托失败: ${(e as Error).message}`);
        }
        if (!found) {
            console.warn(`[EastMoney] 撤单失败：当日委托中找不到 ${entrustNo}，拒绝盲撤`);
            return false;
        }
        const dateStr = found.entrustDate || beijingDateStr().replace(/-/g, '');
        const market = found.market || 'HA';
        const mmlb = found.mmlb || (found.bsType === 'B' ? '0B' : '0S');
        const formData = new URLSearchParams();
        formData.append('wtrq', dateStr);
        formData.append('wtbh', entrustNo);
        formData.append('market', market);
        formData.append('mmlb', mmlb);
        const response = await this._postData(this._getApiUrl('cancel_stock'), formData);
        const result = response.data as ApiResponse;
        if (result.Status !== 0) {
            console.log(`撤销失败, ${JSON.stringify(result)}`);
            return false;
        }
        console.log(`撤销委托 ${entrustNo} 成功（market=${market}, mmlb=${mmlb}, wtrq=${dateStr}）`);
        return true;
    }

    /** 从券商返回中提取委托编号（不同接口可能是字符串/数组/对象） */
    private extractEntrustNo(data: any): string {
        if (!data) return '';
        if (typeof data === 'string') return data.trim();
        if (Array.isArray(data)) {
            for (const item of data) {
                const id = this.extractEntrustNo(item);
                if (id) return id;
            }
            return '';
        }
        if (typeof data === 'object') {
            for (const key of ['Wtbh', 'wtbh', 'EntrustNo', 'entrustNo', 'OrderId', 'orderId']) {
                const value = data[key];
                if (value !== undefined && String(value).trim()) return String(value).trim();
            }
            if ('Data' in data) return this.extractEntrustNo(data.Data);
        }
        return '';
    }

    /** 提交超时/网络错误后，用当日委托反查是否已受理，避免盲目重试重复下单 */
    private async findMatchingEntrust(security: string, price: number, amount: number, entrustBs: string): Promise<string> {
        const list = await this.getEntrust();
        const code = pureStockCode(security);
        const found = list.find((e) =>
            pureStockCode(e.stockCode) === code &&
            e.entrustAmount === amount &&
            Math.abs(e.entrustPrice - price) < 0.001 &&
            (e.mmlb ? e.mmlb.includes(entrustBs) : e.bsType === entrustBs) &&
            !e.entrustStatus.includes('撤') &&
            !e.entrustStatus.includes('废'),
        );
        return found?.entrustNo ?? '';
    }

    /**
     * 交易核心方法
     */
    private async _trade(security: string, price: number = 0, amount: number = 0, volume: number = 0, entrustBs: string = 'B'): Promise<string> {

        const stockInfo = await this.getStockInfo(security)

        if (!Number.isFinite(price) || price <= 0) {
            throw new TradeError('价格必须为正数');
        }
        if (!Number.isInteger(amount) || amount <= 0) {
            throw new TradeError('数量必须为正整数');
        }
        if (entrustBs === 'B' && amount % 100 !== 0) {
            throw new TradeError('买入数量必须是 100 的整数倍');
        }

        // 挂买单才需要去核验是否够金额
        if (entrustBs === 'B') {
            const balance = (await this.getBalance())[0];
            if (!volume) {
                volume = Math.floor(price * amount);
            }

            if (balance.enableBalance < volume) {
                throw new TradeError('没有足够的现金进行操作');
            }

            if (price < stockInfo.MinPrice) {
                throw new TradeError('价格低于最小允许价格');
            }

        } else {
            if (price > stockInfo.MaxPrice) {
                throw new TradeError('价格超过最大允许价格');
            }
        }

        const formData = new URLSearchParams();
        formData.append('stockCode', pureStockCode(security));
        formData.append('price', price.toString());
        formData.append('amount', amount.toString());
        formData.append('zqmc', stockInfo.Name);
        formData.append('tradeType', entrustBs);
        formData.append('market', stockInfo.Market);

        let response: any;
        try {
            response = await this._postData(this._getApiUrl('submit'), formData);
        } catch (err) {
            const message = (err as Error).message || String(err);
            // 超时/网络异常：先反查当日委托，避免"已报单但客户端认为失败"后模型重试
            try {
                const existing = await this.findMatchingEntrust(security, price, amount, entrustBs);
                if (existing) {
                    console.warn(`[EastMoney] 提交异常但查得已受理委托 ${existing}，按成功处理`);
                    return existing;
                }
            } catch { /* 查询也失败 */ }
            throw new TradeError(`下单请求超时/网络异常，结果未知；请先用 trader_entrust 查询确认，不要盲目重试：${message}`);
        }

        const result = response.data as ApiResponse;
        if (result.Status !== 0) {
            throw new TradeError(`下单失败, ${JSON.stringify(result)}`);
        }

        const entrustNo = this.extractEntrustNo(result.Data);
        if (!entrustNo) {
            // 受理成功但未返回委托号：保留 pending 由对账按股票/价格/数量匹配，避免丢失
            console.warn(`[EastMoney] 下单成功但未返回委托号，等待对账匹配: ${security} ${price} ${amount}`);
        }
        console.log(`下单成功 ${security} ${entrustBs} ${amount}@${price} wtbh=${entrustNo || '(unknown)'}`);
        return entrustNo;
    }

    /**
     * 买入股票
     */
    async buy(stockCode: string, price: number, amount: number): Promise<string> {
        return this._trade(stockCode, price, amount, 0, 'B');
    }

    /**
     * 卖出股票
     */
    async sell(stockCode: string, price: number, amount: number): Promise<string> {
        return this._trade(stockCode, price, amount, 0, 'S');
    }

    /**
     * 登录方法
     */
    async login(): Promise<boolean> {
        try {
            await this.autoLogin();
            return true;
        } catch (error) {
            console.error('登录失败:', error);
            return false;
        }
    }

    /**
     * 会话心跳（keepalive）：用一条只读资产查询确认服务端是否仍认当前登录态。
     * @returns true 表示会话仍有效；false 表示会话已失效或请求失败
     */
    async heartbeat(): Promise<boolean> {
        if (!this.validateKey) return false;
        try {
            const data = await this._requestData('assets', undefined, { quiet: true });
            return data != null;
        } catch (error) {
            console.warn('[EastMoney] 心跳请求异常:', (error as Error)?.message || String(error));
            return false;
        }
    }

    /** 启动会话心跳（幂等）；定时器 unref，不阻止进程退出 */
    private _startHeartbeat(): void {
        if (this.heartbeatTimer) return;
        this.heartbeatTimer = setInterval(() => {
            void this._heartbeatTick();
        }, HEARTBEAT_INTERVAL_MS);
        this.heartbeatTimer.unref?.();
        console.log(`[EastMoney] 会话心跳已启动（每 ${HEARTBEAT_INTERVAL_MS / 1000}s 一次）`);
    }

    /** 停止会话心跳 */
    private _stopHeartbeat(): void {
        if (!this.heartbeatTimer) return;
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
    }

    /** 单次心跳：成功则续期；连续失败达到阈值才判定会话失效并重新登录 */
    private async _heartbeatTick(): Promise<void> {
        if (this.heartbeatInFlight || this.loginPromise) return;
        this.heartbeatInFlight = true;
        try {
            if (await this.heartbeat()) {
                this.lastVerifiedAt = Date.now();
                this.heartbeatFailures = 0;
                return;
            }

            this.heartbeatFailures += 1;
            console.warn(`[EastMoney] 会话心跳失败（连续 ${this.heartbeatFailures}/${HEARTBEAT_FAILURE_THRESHOLD} 次）`);
            if (this.heartbeatFailures < HEARTBEAT_FAILURE_THRESHOLD) return;

            // 清掉内存里的有效期，否则 autoLogin 会被 fast-path 直接放行
            this.heartbeatFailures = 0;
            this.lastVerifiedAt = 0;
            console.warn('[EastMoney] 会话心跳连续失败，尝试重新登录');
            try {
                await this.autoLogin();
            } catch (error) {
                console.warn('[EastMoney] 心跳触发的重新登录失败:', (error as Error)?.message || String(error));
            }
        } finally {
            this.heartbeatInFlight = false;
        }
    }

    /** 结束保持登录态的心跳定时器 */
    exit(): void {
        this._stopHeartbeat();
    }
}
