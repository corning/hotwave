/**
 * DSH 插件通过 ctx.systemPrompt.section() 注册的提示词片段。
 * dsh-compat 插件加载时写入，prompt.ts 构建系统提示时读取。
 */

export type RegisteredPromptSection = {
  name: string;
  order: number;
  text: string | ((context: any) => string);
  interpolate?: boolean;
};

let sections: RegisteredPromptSection[] = [];

export function setDshPromptSections(next: RegisteredPromptSection[]): void {
  sections = [...next];
}

export function clearDshPromptSections(): void {
  sections = [];
}

/**
 * 渲染 DSH 插件提示词片段。
 * - complete=true 的片段不参与拼接（hotwave 有自己完整的系统提示，不能被子插件整段替换）；
 * - text 为函数时以空上下文调用，失败则跳过该片段。
 */
export function dshPromptSectionsText(context: any = {}): string {
  const parts: string[] = [];
  for (const section of sections) {
    let text = '';
    try {
      text = typeof section.text === 'function' ? section.text(context) : String(section.text ?? '');
    } catch {
      continue;
    }
    const trimmed = String(text ?? '').trim();
    if (!trimmed) continue;
    parts.push(trimmed);
  }
  return parts.join('\n\n');
}

/** 当前已注册片段名（调试/测试用） */
export function dshPromptSectionNames(): string[] {
  return sections.map((s) => s.name);
}
