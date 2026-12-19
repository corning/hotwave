; HotWave Desktop 安装钩子
; 安装桌面端时检查 HotWave 核心运行时：
;   - 未安装 → 安装 npm 最新版
;   - 已安装但不是最新 → 更新到 npm 最新版
;   npm install -g hotwave@latest 本身会在已是最新时跳过更新，因此统一执行即可。
;   使用国内镜像 --registry=https://registry.npmmirror.com，避免国内网络访问 npmjs 缓慢。
;   没有 npm 时提示先安装 Node.js 22+。

!macro NSIS_HOOK_POSTINSTALL
  nsExec::ExecToStack 'cmd /C npm --version >NUL 2>NUL'
  Pop $0
  Pop $1
  IntCmp $0 0 hw_hw_update

  MessageBox MB_ICONINFORMATION|MB_OK "未检测到 Node.js / npm，无法自动安装或更新 HotWave 核心运行时。$\r$\n$\r$\n请先安装 Node.js 22.12 或更高版本（https://nodejs.org/），然后在终端执行：$\r$\n    npm install -g hotwave@latest --registry=https://registry.npmmirror.com" /SD IDOK
  Goto hw_hw_done

hw_hw_update:
  DetailPrint "正在安装/更新 HotWave 核心运行时到最新版（npm install -g hotwave@latest --registry=https://registry.npmmirror.com）..."
  SetDetailsPrint both
  nsExec::ExecToLog 'cmd /C npm install -g hotwave@latest --registry=https://registry.npmmirror.com'
  Pop $0
  SetDetailsPrint listonly
  IntCmp $0 0 hw_hw_done
  MessageBox MB_ICONEXCLAMATION|MB_OK "HotWave 核心运行时安装/更新失败（退出码 $0）。$\r$\n请手动执行：npm install -g hotwave@latest --registry=https://registry.npmmirror.com" /SD IDOK

hw_hw_done:
!macroend
